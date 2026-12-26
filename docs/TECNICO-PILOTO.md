# MurlotApp · Convenciones técnicas del piloto

Contrato técnico que siguen todos los bloques del piloto (D-021). Complementa a CLAUDE.md y docs/07. Si algo aquí contradice a docs/07, manda docs/07; avisa en docs/AVANCE.md.

## 1. Comandos (todos deben quedar en verde antes de cada commit)

| Comando | Qué hace |
|---|---|
| `npm run lint` | oxlint con `--deny-warnings` sobre `src`, `tests`, `supabase/tests`, `scripts` |
| `npm run typecheck` | `tsc -b` (TypeScript 7, modo estricto) |
| `npm test` | Vitest (jsdom + fake-indexeddb). Incluye las pruebas de permisos por fila con PGlite |
| `npm run build` | `tsc -b && vite build` → `dist/` (Cloudflare Pages) |

No se usa `any` salvo con comentario que lo justifique. Las Edge Functions (Deno) viven en `supabase/functions/` y quedan fuera de `tsc` y del lint del proyecto web.

## 2. Estructura

```
src/
  main.tsx, App.tsx, router.tsx
  components/            Componentes Trentera reutilizables (Boton, Tarjeta, Trentera, BarraConexion, EstadoVacio, CampoNumero, ...)
  features/acceso/       Entrar, cambiar contraseña, guardas de sesión
  features/centros/      Espacio Centros (celular, barra inferior: Hoy · Capturar · Parvadas · Inventario · Más)
  features/mando/        Espacio Mando (menú lateral noche)
  features/admin/        Administración (usuarios, umbrales, catálogos)
  features/clientes/     Mando → Clientes: organizaciones, granjas, cuentas, biblioteca, casos, solicitudes, catálogo y apertura del portal
  features/casos/        Lo que comparten el portal, Mando y Centros en un caso: conversación, fotos y borradores
  features/portal/       Portal de clientes (celular, barra inferior: Inicio · Biblioteca · Incidencias · Solicitudes), en «usted»
  features/recorrido/    Recorrido de primer uso: pasos por rol, tarjeta, velo y cuándo se ve
  features/ayuda/        Ayuda (dudas por pantalla) e instalar la app
  lib/supabase/          Cliente, tipos de la base, sesión y roles
  lib/offline/           Dexie, cola de envío, sincronización, fotos
  lib/recorrido/         Lo visto y el paso en curso, por persona
  lib/routines/          Tipos de plantilla, validaciones, generación de tareas del día
  lib/dominio/           Lógica pura (edad de parvada, días de alimento, % postura, % nacimiento, ...)
supabase/
  migrations/            SQL numerado: 0001_base.sql, 0002_..., nunca se edita una ya aplicada
  seed/                  Datos INVENTADOS (seed.sql) — sin personas reales
  functions/             Edge Functions (Deno)
  tests/                 Pruebas de permisos (Vitest + PGlite)
  APLICAR.md             Cómo aplicar las migraciones en el SQL Editor
routines/                catalogo.csv (fuente) y campos/R-XX.json (definición de campos)
scripts/                 importar-catalogo.ts y otros (Node 22, TypeScript con type stripping)
tests/                   Pruebas de interfaz y de la cola sin señal
```

## 3. Base de datos (Supabase / PostgreSQL 15+)

- Nombres en español y `snake_case`, como en docs/04.
- Columnas comunes en cada tabla de operación: `id uuid primary key default gen_random_uuid()` (el celular puede mandar su propio UUID), `creado_en timestamptz default now()`, `creado_por uuid default auth.uid()`, `actualizado_en`, `actualizado_por`, y `archivado_en` donde aplique (no se borra).
- **RLS activado en todas las tablas**, sin excepción, incluidas las de catálogo. Las políticas llaman a funciones auxiliares `security definer` con `set search_path = ''` (evitan recursión en `membresias`):
  - `public.mi_persona_id()` → id de `personas` del usuario (`personas.id = auth.uid()`; la persona usa el mismo UUID que `auth.users`).
  - `public.tengo_rol(roles public.rol_app[])` → tiene alguno de esos roles en cualquier membresía vigente.
  - `public.es_admin_app()`.
  - `public.puedo_ver_centro(centro uuid)` → tiene membresía vigente en ese centro, o un rol de red.
  - `public.tengo_rol_en_centro(centro uuid, roles public.rol_app[])` → rol en ese centro, o rol de red de esa lista. Desde 0013, con una contraseña temporal pendiente todas estas funciones responden que no (docs/04, 1.1).
- **Roles** (`public.rol_app`): `direccion, mvz, responsable_centro, campo, logistica, compras, comercial, administracion, formacion, cliente_admin, cliente_usuario, agente, admin_app`.
- **Roles de red** (membresía con `centro_id` nulo = ven todos los centros): `direccion, mvz, compras, comercial, administracion, admin_app`. SUPUESTO: en el piloto estos roles son de toda la red.
- Una membresía vigente: `(hasta is null or hasta >= public.hoy_mx())` y `desde <= public.hoy_mx()`. «Hoy» es siempre la fecha de la Ciudad de México (`public.hoy_mx()` en SQL, `fechaHoyMexico()` en la app), nunca `current_date`: el servidor está en UTC. Lo mismo para las columnas `fecha` con valor por omisión.
- Toda función nueva lleva su `revoke ... from public, anon` y su `grant execute ... to authenticated`: 0001 quita el EXECUTE que PostgreSQL da a PUBLIC por omisión, así que sin `grant` la app no puede usarla.
- Permisos de escritura según la matriz de docs/02 sección 9. La pantalla nunca es la única barrera.
- **Esquema `finanzas`** separado: solo `direccion` y `administracion` leen todo; quien captura ve sus propios movimientos mientras siga activa (`creado_por = public.mi_persona_id()`; «lo propio» siempre con `mi_persona_id()`, que es nulo para una persona desactivada o con una contraseña temporal pendiente). Hay que exponerlo en la API de Supabase (Settings → API → Exposed schemas) — se explica en `supabase/APLICAR.md`.
- **Auditoría** (`public.auditoria`): un disparador genérico `public.auditar()` en cada tabla de operación y de finanzas guarda tabla, registro, acción, persona, antes y después (jsonb). Solo `direccion` de red y `admin_app` (sin lo de finanzas) la leen; nadie la edita.
- **Idempotencia:** el celular crea el UUID; el servidor inserta con `on conflict (id) do nothing` (o una RPC que lo haga) y responde igual si ya existía. Reenviar nunca duplica.
- **Cambio de contraseña obligatorio:** el cliente no puede modificar `app_metadata`. La marca se pone con `public.exigir_cambio_de_contrasena(uuid)` (solo SQL Editor o llave de servicio), que guarda además una huella de la contraseña temporal. La RPC `public.marcar_contrasena_cambiada()` (`security definer`) quita `must_change_password` de `auth.users.raw_app_meta_data` solo para `auth.uid()` y solo si la contraseña ya no es la temporal (error `MU001` si sigue igual; `MU002` si venció o no hay con qué compararla). Después el cliente refresca la sesión.
- Ninguna tabla guarda facturación, crédito ni utilidad. Montos solo en `finanzas`.

### Pruebas de permisos (PGlite)

`supabase/tests/harness.ts` arranca PGlite en memoria, crea un **sustituto mínimo** de lo que Supabase ya trae (roles `anon`, `authenticated`, `service_role`; esquema `auth` con `auth.users` (id, email, raw_app_meta_data, raw_user_meta_data), `auth.uid()` y `auth.jwt()` leyendo `request.jwt.claim.sub` / `request.jwt.claims`; esquema `storage` con `storage.buckets` y `storage.objects` si las migraciones los usan), aplica **todas** las migraciones en orden (o las que se pidan con `migraciones`) y el seed, y ofrece `comoUsuario(uid, fn)` que dentro de una transacción hace `set local role authenticated` y fija los claims. El sustituto es solo de pruebas: las migraciones nunca crean el esquema `auth`.

## 4. Acceso

- `normalizarUsuario(texto)`: recorta, pasa a minúsculas y, si no lleva `@`, añade `@equipo.grupomurlota.com`.
- `supabase.auth.signInWithPassword`. Sin registro público (en la app no existe pantalla de registro).
- Si `session.user.app_metadata.must_change_password === true`, la única ruta permitida es `/cambiar-contrasena` (mínimo 10 caracteres, confirmación). Tras `updateUser({ password })` se llama a la RPC y a `refreshSession()`.
- Si faltan `VITE_SUPABASE_URL` o `VITE_SUPABASE_PUBLISHABLE_KEY`, la app muestra una pantalla clara "Falta configurar la conexión" en lugar de romperse.
- Tras entrar: roles de red → Mando (`/mando`); el resto → Centros (`/centros/hoy`). Quien tiene ambos puede cambiar de espacio.

## 5. Sin señal (espacio Centros)

- Dexie, base `murlotapp`. Tablas mínimas: `cola` (envíos pendientes: `id` UUID, `tipo`, `payload`, `intentos`, `estado` = pendiente|enviando|error|enviado, `ultimoError`, `siguienteIntento`, `creadoEn`), `fotos` (blob comprimido + metadatos), y cachés de lectura (`plantillas`, `centros`, `areas`, `parvadas`, `tareas`, ...).
- Toda captura se guarda primero en Dexie y después se intenta enviar. Reintentos con espera exponencial (máximo ~5 min), al volver el evento `online`, al abrir la app y con el botón "Reintentar".
- La capa de transporte es inyectable (`Transporte`) para que las pruebas simulen pérdida de señal, errores 5xx y respuestas duplicadas.
- Conflictos (RF-CEN-05): gana el último cambio por campo (marca de tiempo por campo en el celular) y queda constancia en `conflictos_sincronizacion`.
- Fotos: se comprimen en el celular con canvas (JPEG, lado mayor 1600 px, ~200 KB), guardan fecha, hora y autor, y suben a Storage (bucket privado `evidencias`, ruta `centro/AAAA-MM/uuid.jpg`) de forma idempotente.
- Versión nueva de la app: la página se recarga sola, pero espera si hay algo sin guardar (`src/lib/actualizacion.ts`). Todo formulario que no guarde un borrador en el celular usa `useSinGuardar(hayAlgoEscrito)`; agrégalo a la lista de `tests/actualizacion.test.tsx`.

## 6. Rutinas

- Plantilla = fila de `plantillas_rutina` con `codigo` (R-01…), `version` (entero), `vigente`, `campos` (JSON), `validaciones`, `foto` (no|opcional|obligatoria), `sop`, `frecuencia`, `modulo`, `centros` aplicables.
- Formato JSON de campos (tipado en `src/lib/routines/tipos.ts`): `{ id, etiqueta, tipo: 'entero'|'decimal'|'texto'|'opcion'|'opciones'|'fecha'|'hora'|'booleano'|'foto'|'parvada'|'area'|'centro'|'calculado', unidad?, min?, max?, obligatorio?, opciones?, formula?, paso? (bloque de captura), ayuda? }`.
- Una validación `rango` o `no_mayor_que` con `si` se revisa solo cuando se cumple esa condición. Con `severidad: 'aviso'` la persona puede seguir.
- Las definiciones de campos viven en `routines/campos/R-XX.json`; `scripts/importar-catalogo.ts` combina el CSV con esos JSON y genera la migración/seed de plantillas.
- Las tareas del día se calculan con una función pura y determinista (`generarTareasDelDia(centro, fecha, plantillas, planSemanal, areas/parvadas)`) que funciona igual en el celular sin señal. El id de la tarea es un UUID v5 de `(centro, plantilla, fecha, área|parvada)`: así el celular y el servidor coinciden sin hablar.
- Cada captura guarda la `version` de la plantilla con la que se hizo.
- **El celular guarda todas las versiones de cada rutina.** Lo nuevo empieza con la que se usa ese día: `plantillasDelDia` (`versiones.ts`) parte de la vigente y retrocede si todavía no entra (`vigente_desde`, 0050). Lo ya capturado (borrador, error o lote) se abre con la suya, con `plantillaPorId(catalogo, id)`: la base no acepta que una captura cambie de plantilla. No busques en `catalogo.plantillas` la plantilla de algo guardado.
- `esperada_desde` (opcional, `AAAA-MM-DD`): antes de ese día la rutina no genera tareas, así que no sale en Hoy ni cuenta como faltante. Vacía o ausente = siempre. La columna llega con 0024. **No pasa sola a la versión siguiente:** la migración que publique otra versión de R-26 debe copiar su fecha; si no, Mando cuenta aperturas faltantes de días en que no existía.
- **Capturado después** (`esCapturaTardia` en `src/lib/dominio/capturaTardia.ts`, `es_captura_tardia` en 0024): desde las 4:00 del día siguiente, con la hora más temprana en que se capturó (`capturado_inicial_en` o `capturas_hora_temprana`, que llena un disparador al llegar otro envío de la misma captura). Si cambias una, cambia la otra; `supabase/tests/permisos.tardias.test.ts` compara las dos.
- **Días anteriores** (`src/features/centros/diasAnteriores.ts`): los últimos 7 (`DIAS_ATRAS`), con el mismo motor que Hoy y Mando. La captura lleva la fecha y el id de tarea de su día. No recibe las aves de hoy como referencia: daría avisos falsos. El servidor no limita a 7 días, porque un celular puede pasar más tiempo sin señal.
- **Regresar una versión de rutina:** `supabase/emergencia/regresar_plantillas_captura.sql`, `regresar_plantillas_alimento.sql` y `regresar_plantilla_informe.sql` (R-21). Primero se quita `vigente` a la nueva y luego se le pone a la anterior: solo puede haber una por código. Si una de sus rutinas ya tiene una versión hecha en la app, los dos primeros se detienen sin cambiar nada (R-21 no se cambia ahí).
- **R-07, movimientos de parvada (versión 2).** `parvada` va antes que `parvada_destino`: el formulario toma la primera como la parvada de la captura. `hembras` y `machos` son obligatorios, con 0 si no hay; `aves` es su suma. Mover toda la parvada y cerrarla van sin número. Lo capturado con la versión 1 (solo `aves`) se sigue aceptando y se cuenta como hembras. En R-05 y R-07, pasar de las aves calculadas es aviso, no error.
- **`catalogo: 'insumos'`** en un campo de texto: la app lo dibuja como lista (`CampoProducto`) y guarda el **nombre** del producto, no su id. Así valen igual lo capturado antes, el exporte y una app anterior, que ve un cuadro de texto.
- **`recordar: true`** en un campo de opción: propone lo de la captura anterior, a la vista y editable. No se permite en cantidades.
- **Agua en R-01 y R-02 (versión 2):** opcional. Nada debe suponer que viene; sin medir no es 0.
- **Qué parvadas esperan rutinas ese día:** `parvadaEspera(parvada, fecha)` en `src/lib/routines/tareas.ts`, la misma para Hoy y Mando. Entre su alta y el día anterior a su cierre; una separada, desde el día en que se registró la separación.

## 7. Diseño

- El aspecto es Costal; la referencia de colores, forma y botones es `docs/05-Diseno-UX-UI.md`, sección 3. Colores en `src/index.css` (`@theme`): `costal`, `pulpa`, `pulpa-oscura`, `tinta`, `tinta-2`, `murlota`, `noche`, `yema` + `yema-texto` (solo el botón principal), `enlace`, `error`, `exito`, `linea`; los `huevo-*` y `hueco-borde` solo pintan huevos. Fuentes `font-sans` (Libre Franklin), `font-titulo` (Bricolage Grotesque), `font-marcador` (Permanent Marker, solo estados vacíos y celebraciones).
- Una barra fija nueva usa `useMargenBarra` (`src/lib/useMargenBarra.ts`), para que lo que recibe el foco no quede tapado.
- Texto mínimo 16 px (18 px en captura). Zonas táctiles 48 px (56 px en captura). El color nunca va solo: ícono + palabra.
- Español de México. Centros de "tú". Sin promesas de producción, rentabilidad o sobrevivencia. Nunca "orgánico".

## 8. Datos de prueba

Todo inventado: personas ficticias con correos `@ejemplo.test`, nunca `@grupomurlota.com`; números de aves y huevo verosímiles pero inventados; ningún monto real. Las contraseñas de prueba solo existen en el harness de PGlite, nunca en `seed.sql` que se aplica en Supabase.

## 9. Funciones y herramientas agregadas en el bloque 1

- `public.id_tarea(...)` recalcula en la base el UUID v5 de cada tarea (extensión `uuid-ossp` en el esquema `extensions`) y rechaza ids que no coincidan.
- `public.puedo_capturar_rutina(...)`: solo quien tiene un rol en `roles_captura` de la plantilla crea una tarea o la pasa a borrador o enviada.
- Importador: `npm run rutinas:importar -- --salida supabase/migrations/00NN_....sql`. Solo emite versiones nuevas de plantillas y se niega a sobrescribir una migración existente. Las versiones 1 a 100 son de migraciones y las de la app empiezan en 101: si una rutina ya se cambió en la app, la migración se detiene.

## 10. Modo demostración (base local con datos inventados)

Mientras no haya proyecto de Supabase, la app funciona completa con una base local:

- **Cuándo se activa:** si faltan `VITE_SUPABASE_URL` o `VITE_SUPABASE_PUBLISHABLE_KEY`, o si `VITE_MODO_DEMO=1`. Con las variables reales configuradas, el código de demostración **no se descarga** (import dinámico).
- **Base:** PGlite (PostgreSQL en WebAssembly) guardada en IndexedDB (`idb://murlotapp-demo`). Aplica el mismo sustituto de Supabase que las pruebas, **todas** las migraciones, `seed.sql`, `seed/demo.sql`, las personas de demostración y un historial generado. Si cambian las migraciones, la base local se reconstruye.
- **Cliente:** `src/lib/demo/` expone un cliente con la misma forma que el de supabase-js para lo que usa la app: `from()` con `select, insert, upsert, update, delete, eq, neq, gt, gte, lt, lte, in, is, like, ilike, order, limit, range, single, maybeSingle` y `.select()` después de escribir; `schema('finanzas')`; `rpc()`; `auth` (`getSession, getUser, onAuthStateChange, signInWithPassword, signOut, updateUser, refreshSession`); `storage.from(bucket)` (`upload, download, createSignedUrl, remove`) y `functions.invoke()` con manejadores locales. Cada consulta corre en una transacción con `set local role authenticated` y los claims de la persona: **RLS se aplica igual que en Supabase**. Los errores traen el mismo `code` de PostgreSQL (`42501`, `23505`, …).
- **Reglas para los bloques siguientes:**
  - Las consultas de la app se limitan a lo que soporta el cliente de demostración (sin relaciones anidadas `tabla(columna)` en `select`). Si un bloque necesita algo más, lo agrega al cliente de demostración con su prueba.
  - Cada bloque agrega datos inventados de sus tablas al generador de demostración (`src/lib/demo/datos.ts`), con un generador pseudoaleatorio con semilla para que sean reproducibles, y fechas relativas a hoy (`fechaHoyMexico()`).
  - Hay 12 semanas de historial en los cinco centros: Veranda y CDMX desde el primer día, Veracruz y Tetela desde hace unas 8 semanas y Colmena desde hace unas 3 (`datosRed.ts`). La bodega y la caja chica, solo las últimas 6 semanas. La historia que se debe poder leer: Veracruz baja en postura y Tetela mejora en rutinas.
  - Los últimos dos informes semanales firmados llevan su copia (`datosInformes.ts`); los de antes van firmados sin copia, porque calcular cada una tarda más que sembrar todo lo demás.
  - El generador corre con los disparadores apagados: lo que en la base hace un disparador lo inserta él. Por ejemplo, la parvada que nace de una separación (con el id de su captura) y los datos de un cierre.
  - Los pendientes del centro se siembran con su historia y ya en su estado final, calculado con `aplicarCambios`, la misma regla del celular. Las solicitudes R-24 que haga la persona en la demostración sí crean su pendiente, porque ahí los disparadores están encendidos.
  - Los clientes se siembran al construir la base (`datosClientes.ts`), con los disparadores encendidos: una productora con su granja, una socia, un aviso de ejemplo sin aceptar y el portal abierto. Solo la demostración empieza así. `datosPortal.ts` agrega documentos, tres casos, el catálogo y una solicitud cotizada, con importes evidentemente inventados; va sin disparadores para poder fechar cada cosa. La socia ve CDMX. `datosPedidosProgramas.ts` agrega, igual, los pedidos de una empresa y el programa de un gobierno. Sus personas llevan `organizacionId` y no llevan centro. Ofelia es de dos organizaciones, para ver cómo se cambia de una a otra. `datosRutinas.ts` siembra una rutina ya cambiada en la app, con respuestas a su pregunta nueva, y un borrador.
  - Cada Edge Function nueva tiene su manejador local en el modo demostración. Excepción: `correos`. La llama Supabase Auth, no la app, así que no tiene manejador local; el código para entrar se simula en `src/lib/demo/authDemo.ts`.
- **Pantalla:** aviso fijo "Modo demostración: datos inventados, guardados solo en este dispositivo", entrada con botones por persona y rol (sin contraseña) y botón "Reiniciar datos de demostración".
- **Detalles de implementación:** la base de demostración la usa una sola pestaña a la vez (candado `navigator.locks` + `BroadcastChannel`; gana la última que se abre y la otra pide recargar). Al abrirla otro día, el historial se pone al día sin tocar lo capturado. `schema()` solo acepta `public` y `finanzas` (otro esquema responde `PGRST106`). Un manejador de `functions.invoke` no debe llamar al cliente desde dentro de `comoServicio` (el candado no es reentrante). El cliente aún no soporta `or()`, `not()`, `match()`, `contains()` ni alias en `select`: se agregan con su prueba cuando un bloque los necesite.

## 11. Captura (bloque 2)

- Las capturas solo se escriben con `public.enviar_captura(p jsonb)` (`security definer`, revisa permisos explícitamente); `authenticated` no tiene INSERT/UPDATE directo en `capturas`.
- Para leerlas, la política `capturas_ver` usa `rutinas_que_veo()` (0051). Si cambia quién ve una rutina, se cambia `puedo_ver_captura()`; `permisos.lecturaCapturas.test.ts` revisa que las dos digan lo mismo.
- `capturas.fotos_meta` guarda ruta, campo y hora de cada foto; `tomada_por` lo pone el servidor.
- Los campos calculados se recalculan en la base con `public.calcular_campos_captura`, con las mismas fórmulas que `src/lib/routines/calcular.ts` (una prueba compara ambos).
- **Conteo de la bodega** (`PaginaConteo`, `operacion/conteo.ts`): una captura R-08 por producto. El borrador vive en la tabla Dexie `conteos` (versión 4), una fila por centro y persona, con los UUID ya puestos. `encolarConteo` guarda todas las capturas y borra el borrador en una transacción: o sale completo o no sale. Cada una lleva la hora y el día en que se contó ese producto, no los del envío. Un borrador cuenta como «a medias» en `leerEstadoCola`.
- En el celular, las capturas viven en la tabla Dexie `capturas` (versión 2) con `autorId`; la tabla genérica `cola` lleva la caja chica, los pendientes del centro (sección 16) y las entregas a clientes (sección 17). Ruta para abrir una captura guardada: `/centros/capturas/:id`.
- **La parvada que nace de una separación tiene como id el de la captura que la creó.** Reenviar no la duplica, y el celular puede capturar en ella antes de tener señal.
- **Orden de envío** (`src/lib/offline/dependencias.ts`): una captura espera mientras alguna parvada que menciona (`dependeDe`) venga de una separación de ese celular que el servidor no ha confirmado (`faltaCrear`). Las demás siguen saliendo, y las que esperan no gastan intentos. Al descartar la separación se descartan también las capturas que dependen de ella, y la pantalla lo dice antes. Las anulaciones salen en el orden en que se hicieron; una rechazada no detiene a las siguientes.
- **Anular** un movimiento es volver a enviar la misma captura (mismo id, plantilla, versión, fecha, área y parvada) con `datos.anulado = true` y `datos.motivo_anulacion`.

## 12. Operación diaria (bloque 3)

- **Vistas, no tablas proyectadas.** Las rutinas siguen entrando solo por `enviar_captura`. Movimientos, vacunas, lotes, inventario, vehículos, entregas y acopio son vistas `security_invoker` sobre `capturas` (heredan su RLS), así que reenviar o fusionar nunca duplica nada. Solo `authenticated` tiene `select`.
- **Reglas duras en la base:** el disparador `capturas_reglas_operacion` rechaza con `22023` y un mensaje en español el kilometraje menor al anterior (R-14) y, en R-05 y R-07, una parvada de otro centro, juntar una parvada con ella misma, una salida al mismo centro, cambiar el tipo o la parvada de una separación guardada y anular una separación cuya parvada nueva ya tiene capturas. **No compara con las aves presentes:** un rechazo dejaría atorado en el celular algo que sí pasó; la diferencia queda en `sin_cuadrar`. Un traslado de R-07, o un sexado con corral, cambia `parvadas.area_id` (disparador AFTER).
- **Libro de aves.** `libro_aves` (0020) calcula las aves con las capturas; no hay tabla de saldos. Las reglas están en docs/04, 3.1. `src/lib/dominio/aves.ts` las repite en el celular: si cambias una, cambia la otra. `tests/aves.libro.test.ts` comprueba con los casos de `tests/apoyo/casosAves.ts` que las dos den lo mismo, también si la historia se parte entre lo descargado y lo capturado.
- **Lo que provoca un movimiento** (`aplicar_movimiento_parvada`, 0021): separar crea la parvada, cerrar la cierra y anular lo deshace. Recalcula con las capturas vigentes; no acumula. Después corre `capturas_recuperar_separacion` (0033): una captura vigente que nombra a una parvada cuya separación está anulada le quita la anulación y deja un renglón en `conflictos_sincronizacion`. Así da lo mismo qué llega primero. «anulado» conserva su marca de hora, para que un reenvío de la misma anulación responda `sin_cambios`.
- **Bodega** (0027 y 0028; las reglas están en docs/04, 3.3). Existencias, lo esperado y las diferencias se calculan **solo en SQL**; el celular muestra lo último descargado y `compararFila` solo resta. No compara si falta algo por enviar, si en alimento falta una bitácora desde el último conteo (`diasSinBitacora`), si la descarga o el conteo no son de hoy o si hubo un movimiento después de contar. Dos reglas sí están repetidas en `src/lib/dominio/insumos.ts`: reconocer un producto y convertir unidades. Si cambias una, cambia la otra; `tests/insumos.test.ts` las compara.
- **Un nombre de producto repetido** lo rechazan disparadores de `insumos` e `insumos_nombres` (0027), con código 23505 y detalle `nombre_de_insumo`: con ese detalle, `mensajeErrorCatalogo` muestra el mensaje de la base tal cual. No es un índice único porque el catálogo puede traer repetidos de antes.
- **`operacion.insumos` trae también los inactivos,** para reconocer su historial. Al ofrecer productos, filtra por `activo`.
- **Día de conteo:** sale de `catalogo.centro.dia_conteo`, no del centro de la sesión, que no trae esa columna. `tocaContar` lo revisa para Hoy e Inventario; sin dato es lunes. Deja de tocar con al menos la mitad de los productos en existencia contados ese día, enviados o no.
- **Rutinas por evento con parvada:** la parvada va en `datos.parvada` (`parvada_de_captura()`). Un lote de incubación (R-04) es una sola captura que se completa en tres momentos (carga, nacedora, eclosión) con el mismo id.
- **Celular:** Dexie versión 3 agrega `operacion` (una fila por centro con lo que devuelven las vistas, para verlo sin señal) y `useOperacionCentro`. `referenciasDeCaptura` pasa al validador `contexto.aves_presentes`, `contexto.hembras_actuales`, `contexto.machos_actuales`, `contexto.km_anterior` y `contexto.existencia_kg`.
- **Dosis de vacuna:** cada una tiene un periodo propio y una aplicación cuenta para una sola (docs/04, 3.2). Aplazar o aclarar es la rutina R-27, de tipo `calendario`: no crea tarea ni sale en Capturar, se abre desde Vacunas con sus valores en la liga. `useDecisionesDeVacunas` pone encima lo que ese celular decidió y la descarga todavía no trae.
- **Capas locales** (`src/lib/offline/capasLocales.ts`): `aplicarCapasLocales` pone encima de lo descargado los movimientos y bitácoras de la persona que la base todavía no trae: parvadas separadas, cierres, corral, aves, anulaciones y vacunas aplazadas o declaradas (R-27; sus reglas están en `src/lib/dominio/vacunas.ts`). No guarda nada. Cuando el celular no puede saber el número exacto lo marca `aproximado` y la pantalla dice «Se recalcula al enviar». Lo ya enviado que puede faltar en una descarga se reconoce por la lista de envíos que había al empezarla (`enviadas`), no por la hora: el reloj del celular puede corregirse entre una cosa y otra.
- **Base atrasada:** lo que se descarga de una vista, columna o función nueva pasa por `siExiste` (`src/lib/offline/operacion.ts`): si la base todavía no la tiene, queda lo anterior y la descarga termina. Cualquier otro error se lanza.
- **Lotes capturados en el celular:** la captura de un lote lleva el mismo id que el lote. `useCapturasDeLotes` las lee y `loteEnElCelular` dice cómo está el lote y cómo queda al enviarse, con las mismas reglas que `v_lotes_incubacion`; si cambian en la vista, cambian ahí. También cuenta lo ya enviado que la última descarga puede no traer: `enviadaEn` contra `operacion.sincronizadoEn`, que es la hora en que **empezó** la descarga. La incubadora es el `area_id` de la captura y la base no acepta que cambie: `incubadoraFija` la deja fija en cuanto el servidor tiene el lote.
- **Ligas con valores:** `/centros/capturar/nueva/R-XX?v.campo=valor` abre la captura con esos valores (`urlCaptura`). Con valores en la liga, una rutina por evento solo retoma un borrador que traiga esos mismos valores.
- **Caja chica:** formulario propio en `/centros/caja`. Se guarda en la tabla genérica `cola` (tipo `caja_chica`) con la foto en `fotos`; el motor sube el comprobante a `evidencias/{centro}/finanzas/{foto}.jpg` y hace `upsert` con `ignoreDuplicates` en `finanzas.movimientos_caja`. Al confirmarse, el monto se borra del celular. Nunca pasa por `capturas`.
- **Permisos de pantalla** en `src/features/centros/permisosCentros.ts` (`ROLES_PARVADA`, `ROLES_VACUNA`, `ROLES_INVENTARIO`, `ROLES_MOVIMIENTO`, `ROLES_CAJA`); la base lo vuelve a revisar.

## 13. Mando y administración (bloque 4)

- El Mando trabaja solo en línea (`src/features/mando/useDatosMando.ts`): una carga con catálogo, tareas de 30 días, `v_alertas`, umbrales y atenciones. El cumplimiento usa `generarTareasDelDia` (el mismo motor que Hoy) en `src/lib/mando/cumplimiento.ts`. Enviada, revisada y omitida cuentan como hechas. Lo de `v_tareas_tardias` cuenta como hecho, pero no a tiempo: no abre alerta ni sube el porcentaje. Si la vista no existe, todo cuenta a tiempo; un error de permisos sí se muestra.
- Las alertas por umbral las calcula la vista `v_alertas` (0008; 0026 agrega la caída de postura, el mínimo de aves y `apagado`). `v_tendencia_parvada` va aparte y acotada a 22 días para no recorrer toda la historia; solo los últimos 14 tienen su promedio completo. `umbralDe` elige el límite igual que la vista. «Rutinas sin capturar» se calcula en el cliente porque las tareas esperadas no existen en la base hasta que alguien captura; su clave (`falta_captura:{centro}:{fecha}`) es la misma que guarda `alertas_atencion`.
- Un indicador que la app no conoce (`esIndicadorConocido`) se deja fuera de Alertas y Umbrales, sin romper la pantalla: la base puede traer uno nuevo antes de que la app se actualice.
- **Secciones de Administración:** una lista, `SECCIONES_ADMIN` (`src/features/mando/PaginaAdministracion.tsx`), con los roles de cada una. Cada quien ve solo las suyas y, con una sola, no hay pestañas. Una sección nueva se agrega ahí. Compras solo ve Productos; `ROLES_ADMINISTRACION` ya no significa «ve los umbrales»: para eso está `ROLES_VEN_UMBRALES`.
- **Productos** (`src/features/admin/datosAlimento.ts`): ligar es un `upsert` sobre `clave` con `activo: true`, así que un nombre desligado se vuelve a ligar en su misma fila. Antes lee si ya está ligado a otro producto y, si lo está, pregunta. Si la base todavía no lo tiene, la sección lo dice y no se rompe.
- **Informe semanal** (0030). Las cifras se calculan **solo en SQL** (`contenido_informe`) y se leen con `informe_semanal`; `src/lib/mando/informe.ts` tiene los tipos, las rutinas faltantes y las diferencias contra la copia firmada. `VistaInforme` es la misma en Centros y en Mando. La semana está en dos lugares: `corte_informe` y `corteDelInforme` (`src/lib/dominio/informe.ts`).
- **Lo que se lee en cada pantalla:** Reportes usa `useDatosReportes` (centros, rutinas que les tocan y arranque); `useDatosMando` agrega las tareas de 30 días y las alertas. No uses el segundo si basta el primero.
- **Tableros** (0032). `useTablero(corte, semanas)` lee `indicadores_red` y las rutinas, siempre en línea. **Solo `src/lib/mando/tablero.ts` suma entre centros y divide**; una pantalla nueva usa `cifraDeLaRed`, `compararRed`, `compararCentro` y `textoDe`, y no calcula nada. El informe y el tablero repiten las reglas en SQL: si cambias una, cambia la otra (`tests/demo.tableros.test.ts` las compara).
- **Lo que falta tiene cuatro nombres:** «Sin dato» (nadie lo capturó), «No aplica» (`noAplica`: el centro no tiene esas aves), «No se mide» (`noSeMide`: su rutina no lo pide) y «Tu rol no incluye» (`frasesSinPermiso`).
- **Si la base todavía no trae `indicadores_red`** (`PGRST202`), Indicadores abre el detalle por centro y Reportes, el informe por centro.
- **Imprimir.** `window.print` imprime toda la página: lo que no va lleva `print:hidden`. Por eso Reportes muestra la hoja de la red o el informe de un centro (`?centro=VER`), nunca los dos. `Imprimir` y `EncabezadoImpreso` están en `src/features/informe/Papel.tsx`, y `useTituloAlImprimir` pone el nombre del PDF; en una pantalla solo debe haber uno. La hoja de la red usa `zoom` en papel para caber en una carta: si le agregas algo, vuelve a guardarla en PDF con los cinco centros.
- Edge Functions: el código compartido vive en `supabase/functions/_shared/*.ts` **sin imports**, para que lo usen Deno, la app (gemelos del modo demostración) y las pruebas. `supabase/functions/*/index.ts` no entra al lint ni a `tsc` (es Deno).
- `admin-usuarios`: la llave de servicio solo para `auth.admin` y `exigir_cambio_de_contrasena`. Personas y membresías se escriben con el cliente de quien llama (`aplicarMembresias`, `guardarPersona`) para que apliquen RLS y auditoría. Gemelo: `src/lib/demo/funcionAdminUsuarios.ts`, registrado al crear el cliente de demostración. La acción `crear_cliente` da de alta una cuenta de cliente en una organización: antes pregunta `puedo_crear_cliente` con la sesión de quien administra. Las demás acciones sirven igual para clientes.
- Exporte: `_shared/exporte.ts` tiene la lista cerrada de vistas (`revisarVistas` rechaza finanzas, cuentas y auditoría) y quita columnas de dinero (`aTabla`).

## 14. Código por correo (función `correos`)

- **Quién la llama.** Supabase Auth, con el «Send Email Hook», cada vez que necesita mandar un correo. La app nunca la llama. No llega con la sesión de una persona: se despliega sin verificación de JWT y cada pedido se acepta solo si trae la firma del secreto del hook (Standard Webhooks, `verificarFirma`). Pasos en `supabase/APLICAR.md`, sección 12.
- **Reglas** en `supabase/functions/_shared/correos.ts`, sin imports ni `Deno`, para probarlas con Vitest. `decidir(pedido, ahora)` responde una de tres cosas:

  | `email_action_type` | Qué hace |
  |---|---|
  | `magiclink` | Envía el código (`email_data.token`) a `user.email` |
  | `magiclink` a una cuenta `@equipo.grupomurlota.com` o desactivada | Lo descarta: responde que todo salió bien y no sale ningún correo |
  | Los avisos que terminan en `_notification` | Los descarta |
  | `recovery`, `email_change`, `signup`, `invite`, `reauthentication` y cualquier otro | Lo rechaza (`CORREO_NO_DISPONIBLE`): la app no los usa |
  | Pedido incompleto, o un código que no son `LONGITUD_CODIGO` (8) dígitos | Lo rechaza (`CORREO_NO_ENVIADO`) |

- **Orden** en `supabase/functions/correos/index.ts`: solo POST, configuración, firma sobre el texto tal como llegó, `decidir`, `apartar_correo()` (tope de 10 al día por dirección, docs/04, 1.1) y el envío con Resend. Auth espera 5 segundos en total, así que la base tiene 1 segundo y Resend 2.5. El envío lleva `Idempotency-Key` con `metadata.uuid`: si Auth repite el pedido, no sale dos veces el mismo correo.
- **Respuestas.** Listo: `200 {}`. No se pudo: también `200`, con `{"error":{"http_code":n,"message":CLAVE}}`; con otro estado Auth no lee la clave y la app recibiría un error sin explicación. Las claves son fijas (`ERRORES_CORREO`): `TOPE_DE_CORREOS` (429), `CORREO_NO_ENVIADO` y `CORREO_NO_DISPONIBLE` (400). El texto para la persona no vive en la función. Sin firma válida: 401. Sin configurar: 500. Ninguna respuesta lleva `Retry-After`.
- **El correo** (`redactar`): en español, en texto y en HTML de puros párrafos, sin enlaces ni imágenes. El asunto no lleva el código.
- **Secretos**, solo en el entorno de la función: `RESEND_API_KEY`, `SEND_EMAIL_HOOK_SECRET` y `CORREO_REMITENTE`. La dirección del proyecto y la llave de servicio las pone Supabase (`_shared/llaves.ts`).
- **Registros.** Una falla deja el tipo de correo, el identificador del pedido y qué falló. Nunca el código, la dirección ni una llave. La tabla del tope, `correos_por_dia`, tampoco guarda la dirección: solo su huella.
- **Largo del código:** `LONGITUD_CODIGO` en `_shared/correos.ts`. Debe ser el mismo que «Email OTP length» en Supabase; con otro largo no sale ningún correo.
- **Pruebas:** `tests/correos.reglas.test.ts` (firma, decisión por tipo y texto) y `tests/correos.funcion.test.ts` (la función completa, con Supabase y Resend de mentira).
- **Desplegar desde el panel:** `npm run funcion:unir -- NOMBRE --salida ../NOMBRE.ts` une cualquier función con lo que usa de `_shared` en un solo archivo.

## 15. Recorrido y ayuda

- **Dónde está.** Cada marco pone `<Recorrido espacio="…" />` una vez, como último hijo de su `div` raíz: mientras está abierto, sus hermanos quedan `inert`. Los pasos y textos están en `src/features/recorrido/pasos.ts`, uno por rol (`RECORRIDOS`), con 5 pasos como máximo; en el portal, uno por tipo de cliente (`recorridoPortal`). Solo se dibuja en su ruta: `/centros/hoy`, `/mando/red` o `/portal`.
- **Marcar un ancla.** Pon `data-recorrido="nombre"` en el elemento real (`hoy-…`, `red-…`, `pestana-…`, `menu-…`, `portal-…`) y agrega ese nombre a `anclas` del paso. Van en orden: gana la primera que tenga un elemento a la vista. Si es el botón amarillo de la pantalla, agrégala también a `ANCLAS_AMARILLAS`. Una prueba busca cada ancla en las pantallas reales.
- **Textos por situación.** `titulo` y `texto` son los normales. `porAncla` los cambia cuando gana esa ancla (en el celular, los pasos del menú señalan «Menú» y lo dicen). `sinAncla` se usa cuando no hay nada que señalar o no cabe: no debe decir «este botón» ni «aquí».
- **Cuándo empieza.** La pantalla avisa que ya tiene datos con `data-recorrido-lista` en su rama cargada, también en la vacía; nunca cargando ni con error. Con señal se espera hasta 4 segundos a que la cuenta diga si ya se vio. Las reglas están en `decidir.ts`, sin interfaz.
- **Subir `version`.** A mano, cuando cambia una pantalla que el recorrido señala y conviene explicarla otra vez: le vuelve a salir a todas las personas de ese recorrido. Corregir un texto no la sube.
- **Dónde se guarda.** `src/lib/recorrido/memoria.ts` guarda lo visto en el celular, por persona (`murlotapp.recorrido.<uid>`), y lo copia a `recorridos_vistos` si la base tiene esa tabla; sin ella, la app funciona igual. La versión vista nunca baja. Terminar y saltar se recuerdan igual. La indicación de la primera foto usa la misma memoria (`indicacion.foto`).
- **En las pruebas** el recorrido no empieza solo, porque el cliente es inyectado. Para probarlo: `montarApp(cliente, ruta, { recorridoSolo: true })`. Como jsdom no acomoda nada, `medirAnclas` (`tests/apoyo/medirAnclas.ts`) dice cuánto mide cada ancla; llama a su `deshacer` al terminar. En la demostración sí empieza solo.
- **Ayuda.** Las dudas están en `src/features/ayuda/temas.ts`, por pantalla y rol, y las del portal en `temasPortal.ts`, por tipo de cliente; van dentro de la app para leerse sin señal. Si cambia lo que dice una pantalla, cambia su respuesta.
- **Instalar.** `src/lib/instalar.ts` guarda el aviso del navegador desde `main.tsx`, antes de dibujar la app. `/instalar` es pública. En iPhone se cuenta lo guardado por todas las personas que usaron ese celular antes de mostrar los pasos.

## 16. Pendientes del centro

- **Dos cosas con nombres parecidos.** «Pendientes del centro» (`incidencias`, `/centros/pendientes-centro`) es lo que falta resolver. «Por enviar» (`/centros/pendientes`) es lo que espera señal. No uses «pendientes» a secas en la pantalla de Centros.
- **Reglas** en `src/lib/dominio/incidencias.ts` (estado, orden, días abiertos) y textos en `textosIncidencias.ts`. La base repite dos: `aplicar_cambio_de_incidencia` y `dias_abierta` (0034). Si cambias una, cambia la otra.
- **Nunca se edita un pendiente.** Un cambio es una fila de `incidencias_cambios`; con sesión no hay `update` ni `delete`.
- **Tipos de la tabla `cola`:** `caja_chica`, `incidencia` e `incidencia_cambio`. Los dos nuevos llevan en `payload` la fila tal como va a la base, el autor y, en el alta, el id de la foto. El motor solo envía los tipos que conoce (`seEnvia`); uno desconocido se queda guardado y no lo despierta.
- **Orden de envío:** primero la foto, luego el pendiente y al final sus cambios. Un cambio cuyo pendiente no ha llegado espera sin gastar intentos (`cambiosEnEspera`).
- **Rechazos:** `clasificarErrorDeRegistro` y `MENSAJES_REGISTRO`, sin hablar de capturas ni rutinas. Si el problema es la foto, se puede enviar sin ella. Todo rechazo se puede reenviar o descartar en Por enviar (`RegistroSinEnviar`). Descartar un pendiente descarta también sus cambios.
- **`creado_por` siempre va en el envío.** Si falta, la base lo toma como de quien tiene la sesión y no nota que cambió la persona.
- **Dexie versión 6** agrega `pendientesCentro`: por centro, los abiertos, los cerrados de 14 días y sus cambios. Se descarga aparte de la operación. Si la base no tiene la tabla, la lista sale vacía y lo anotado espera.
- **Mando** (`usePendientesRed.ts`) lee `v_incidencias` y guarda solo en línea. Reintentar usa el mismo id; `23505` cuenta como guardado.
- **No regreses a una versión anterior de la app** si algún celular ya guardó pendientes. El motor anterior no conoce esos tipos: no los envía y se despierta cada 250 ms, lo que gasta la batería. Publica una versión que oculte las entradas y conserve la cola. Pasos en `supabase/APLICAR.md`, sección 18.4.

## 17. Portal de clientes

- **El cliente no recibe políticas en las tablas.** Lee y escribe con funciones `public.portal_*`: `security definer`, `search_path` vacío, `perform public.exigir_cliente(organización)` como primera línea y campos nombrados uno por uno. Solo `portal_inicio` y `portal_aceptar_aviso` corren antes de tener acceso.
- **Una función `portal_*` nueva lleva su caso** en `supabase/tests/portal/casos.<tema>.ts`. `permisos.portal.test.ts` los junta solo y falla si a una función le falta el suyo. Una tabla nueva lleva un renglón en `supabase/tests/datosDeTodas.ts`.
- **Entrada:** `RequierePortal` pregunta `portal_inicio` al abrir, al volver a la app y al regresar la señal. Solo se guarda en el celular la respuesta «abierto» (`murlotapp.portal.<persona>`). Dentro, `usePortal()` da la organización elegida; si una función contesta `42501`, `useRevisarPortal()` vuelve a preguntar.
- **«Tú» o «usted»:** `useTrato()` y `textosTrato.ts`, solo en las pantallas que comparten equipo y clientes.
- **Una parte nueva** agrega su renglón en `SECCIONES` (`BarraPortal.tsx`) y, si es el inicio de un tipo de cliente, su pantalla en `PANTALLAS` (`PaginaInicioPortal.tsx`); en el Mando, en `PARTES` de `PaginaClientes.tsx`. La barra no admite más de cuatro sin volver a medir los nombres a 320 px.
- **Identificadores:** la app crea el id de casos, mensajes, solicitudes y cotizaciones, y reintentar usa el mismo. El folio sale de los primeros 8 caracteres: con `23505` se crea otro id. En un caso, la ruta de las fotos lleva ese id, así que se vuelven a subir.
- **Fotos de un caso:** `comprimirFoto(…, { exigirRedibujo: true })` entrega siempre la foto redibujada, sin ubicación, o falla. Se suben antes que el mensaje, sin `upsert`; un 409 cuenta como subida.
- **Sin leer:** `useIncidenciasPortal` lo llama una vez `LayoutPortal`; las pantallas usan `useIncidencias`. Lo visto vive en `localStorage`, por persona.
- **PDF guardados:** `guardados.ts`, en la caché `murlota-biblioteca:<persona>` del navegador, no en Dexie. Se bajan con `download`, no con enlaces firmados, que siguen sirviendo aunque se retire el documento. Ahí mismo, con el nombre `granja`, va lo último de `portal_mi_granja`: las pantallas lo piden con `useGranjas`.
- **Reporte sin enviar:** `borradorReporte.ts`, en `localStorage` (`murlotapp.portalBorrador.<persona>.<organización>`), sin fotos. Lleva los identificadores del último intento, guardados antes de enviar: si se pierde la respuesta y se cierra la app, repetirlo no abre otro caso. Se borra al enviarse, al salir y cuando la organización deja de ser suya, según `suyas` de `portal_inicio` (0051); si no viene o va nulo, no se borra. Cerrar el portal no lo borra.
- **Teléfono de atención:** llega en `portal_inicio` y se lee con `useContactoPortal()`; lo pinta `EnlaceTelefono`. Sin teléfono no se manda llamar a ninguno.
- **Qué le falta a un cliente:** `cargarPreparacion` y `queLeFalta` (`datosClientes.ts`). Si la base no tiene la función, contesta nulo y las pantallas quedan sin ese dato; si falla la lectura, Apertura lo dice.
- **Entregas de pedidos:** `fechas_de_pedido` las calcula al leer; `entregas_pedido` solo guarda las que alguien tocó. La llave es pedido y fecha original, así que registrar dos veces actualiza la misma. La app sube las fotos antes de llamar a `registrar_entrega`, sin `upsert`.
- **Cifras de programas:** `medicion_de_granjas` y `cifras_de_programa` no revisan quién pregunta. Solo las llaman las funciones que sí lo hacen; no se les da permiso. Lo que se junta u oculta para el cliente está solo en `portal_mi_programa`.
- **`mis_avisos()`, `entregas_del_equipo()` y `registrar_entrega()`** quedan definidas en 0045; **`enviar_captura()`**, en 0050; **`portal_inicio()`**, en 0051; **`portal_puede_subir_foto()` e `informe_semanal()`**, en 0052; **`portal_incidencias()`, `portal_crear_solicitud()`, `portal_solicitudes()`, `portal_solicitud()` y `portal_avisos()`**, en 0046. Un cambio nuevo parte de esa versión, no de las anteriores.
- **Registrar a petición de un cliente:** `useRegistro` crea el id, lo conserva al reintentar y, si se perdió la respuesta y cambió lo escrito, primero busca si el anterior llegó. La solicitud del cliente y la del equipo se guardan con la misma función, `guardar_solicitud()`. La app nueva lee la columna `medio`: necesita 0046 aplicada.
- **Avisos del cliente:** `useBandejaPortal` lo llama una vez `LayoutPortal`, y la campana y la página usan `ContextoAvisos`, como en Centros. Un aviso nuevo es un bloque más en `portal_avisos` y su ícono en `PaginaAvisos.tsx`. Sin la función en la base no hay campana. `useOtrasConAvisos` pregunta lo mismo por las demás organizaciones de la persona, si tiene varias.
- **Recorrido completo:** `tests/demo.portal.test.tsx` va del alta de un cliente a su primera entrada, con la app completa y las migraciones de verdad.
- **Entregas sin señal, solo en Centros** (`src/lib/offline/entregasCentro.ts`): lo registrado va a la tabla `cola` con el tipo `entrega_pedido` y el motor lo manda con `registrar_entrega`. Las fotos nuevas suben antes, al bucket `portal`, en la carpeta del pedido y sin metadatos. Registrar otra vez la misma entrega reemplaza el envío que esperaba. El Mando usa el mismo formulario, pero guarda directo y pide señal: ahí no corre el motor.
- **`antes` y `visto_en`:** cada envío lleva el estado y el `actualizado_en` que tenía la entrega cuando la persona la vio. Si otra persona la cambió después, en lo que sea, la base contesta `22023`, y la app vuelve a descargar la lista. Sirve para que la base no deje encimar en silencio lo que alguien más registró mientras tanto: gana la primera y a la segunda se le dice. La excepción: una entrega ya hecha entra si la otra persona solo la movió y el pedido después se pausó, terminó o se acortó, porque entonces nadie la ve en la lista. El texto de un error `22023` de esa función se enseña tal cual.
- **Una entrega ya hecha que llega tarde:** si su fecha ya no está en el plan, `registrar_entrega` la busca en las versiones anteriores del pedido, que están en `auditoria`. Si algún día se depura esa tabla, conserva las de `pedidos_huevo`.
- **La lista en el celular** (tabla `entregas`, versión 8): una copia por persona y centro, solo con las que faltan por hacer. Las resueltas y las recepciones de acopio piden señal. Si la base contesta `42501`, la copia se borra. Un envío rechazado no cambia la entrega en pantalla: se ve como está en la base, con su error.
- Los borradores de respuesta de un caso se guardan en `localStorage` por persona y caso. Al salir se quedan en ese celular, y solo los ve esa persona cuando vuelve a entrar; no se envían solos.

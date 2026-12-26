# MurlotApp · Avance

Este archivo lo mantiene Claude Code al terminar cada bloque: qué quedó, cómo probarlo, supuestos, preguntas para Murlota y siguiente paso.

## Para Jorge: qué sigue (resumen al cerrar el bloque 4)

Los bloques 0 a 4 están terminados y **la app ya está publicada: https://murlotapp.vercel.app** (23 de diciembre de 2026), desde `main` de `grupomurlota/murlotapp` (repositorio **público**; no tiene llaves ni datos reales, pero sí se ven los documentos y el diseño de permisos).

Lo que ya quedó:

1. **Base de datos (Supabase, `murlotapp-piloto`, región Oregon, plan gratuito).** Migraciones 0001 a 0013 y seed aplicados (0012 y 0013, aplicadas el 22 de diciembre de 2026); 0020 a 0022 y 0023 a 0026, aplicadas el 24 de diciembre de 2026, `finanzas` expuesto, registro público apagado, mínimo 10 caracteres, bucket `evidencias` privado. Sin datos de demostración. Permisos de 0001 a 0009 comparados con los de las pruebas: iguales.
2. **Primer usuario**, con `admin_app` y `direccion` de toda la red. Entró y cambió su contraseña temporal en la app publicada.
3. **Función `admin-usuarios`** desplegada desde el panel de Supabase (un solo archivo con `_shared` incluido). Comprobado en vivo: rechaza a quien no tiene sesión y reconoce a quien administra (rechazó un alta con correo repetido). Actualizada el 22 de diciembre de 2026 con la entrega B de acceso. Esta versión también se comprobó ese día con la sesión de quien administra: un alta con un usuario que ya existe se rechaza (409) y no cambia nada. La prueba de APLICAR §11.4 cubre un alta completa, una contraseña temporal nueva y una baja. El exporte nocturno sigue **apagado** (APLICAR §10).
4. **Vercel** conectado a `main`, con las dos variables solo en Production; *Site URL* de Supabase con la dirección publicada.

Lo que falta:

- **Fecha de arranque por centro (migración 0010).** El Mando ya no cuenta como faltantes los días anteriores a que un centro use la app: cuenta desde su primera rutina o desde la fecha que se ponga en **Administración → Centros**, al abrir el centro. A quien no puede ver rutinas (comercial y administración) el Mando se lo dice, en vez de mostrarle faltantes que no son ciertos. La migración ya está aplicada. **Pendiente:** confirmar la fecha de Veranda y CDMX.
- **Acceso, cuentas y recorrido inicial.** El diseño está en `docs/08-Diseno-acceso-y-recorrido.md`, **aprobado** el 23 de diciembre de 2026. La etapa 1 (correcciones) está publicada completa (ver «Acceso · Etapa 1» al final). De la etapa 5 ya están construidos el recorrido de Centros y de Mando, la Ayuda y la instalación (ver «Acceso · Etapa 5» al final). Siguen las etapas 2 a 4: entrar con código, invitaciones y segundo paso.
- **Planes de pago antes de abrirla al personal:** Vercel y Supabase.
- **Probar en un celular de gama de entrada.** Abre la dirección de Vercel, instala la app ("Agregar a pantalla de inicio") y entra con una cuenta de campo de Veranda. Captura una bitácora con el modo avión puesto y comprueba que se envía sola al volver la señal. Después revisa en el Mando que aparezca en Red e Indicadores.
- **Con el MVZ.** Confirmar los umbrales de alerta (Mando → Administración → Umbrales; hoy son provisionales) y el plan de vacunación (bloque 3).

Sin Supabase todo se puede probar en **modo demostración** (`npm run dev`, botones "Entrar como…"), con datos inventados guardados solo en ese navegador.

---

## Estado

- `main` publicada en Vercel y conectada a Supabase real (con las entregas A, B y C de acceso).
- Acceso, etapa 1: publicada completa. La base tiene 0012 y 0013 aplicadas el 22 de diciembre de 2026.
- Acceso, etapa 2: listas la migración 0014 y la función `correos`, que manda por correo el código para entrar (ver «Acceso · Etapa 2» al final). Se ponen en el proyecto con `supabase/APLICAR.md`, sección 12.
- Bloques 0 a 4 y modo demostración terminados. Siguiente paso: las etapas 2 a 5 de acceso y probar en un celular (ver «Para Jorge»). Las cuentas del personal esperan a que estén publicadas las cinco etapas de acceso (docs/08, sección 9).
- Mejoras de Centros (limpieza por áreas, vacunas sin registro, fechas de incubación y avisos en Hoy): publicadas el 24 de diciembre de 2026 (PR 13; ver «Centros · Mejoras de captura» al final).
- Parvadas que cuadran (separar, juntar, contar, cerrar y anular): publicadas el 24 de diciembre de 2026, con sus migraciones 0020 a 0022 aplicadas (PR 14; ver «Parvadas · Que las aves cuadren» al final).
- Captura y alertas (apertura y cierre, días anteriores, vacunas aplazadas, base del nacimiento y caída de postura): publicadas el 24 de diciembre de 2026, con sus migraciones 0023 a 0026 aplicadas (PR 15; ver «Centros y Mando · Captura y alertas» al final).
- Bodega y alimento (productos de una lista, costales de 40 y 50 kg, conteo en una pantalla y nombres por ligar): **publicado** el 24 de diciembre de 2026, con las migraciones 0027 a 0029 aplicadas (ver «Centros · Bodega y alimento» al final).
- Informe semanal y tableros de toda la red: **publicados** el 25 de diciembre de 2026, con las migraciones 0030 a 0032 aplicadas (PR 17; ver «Centros y Mando · Informe semanal y tableros» al final).
- Arreglos menores de Centros, Mando y Administración, y separaciones que se anulan antes de que llegue una captura: **publicados** el 25 de diciembre de 2026, con la migración 0033 aplicada (PR 17; ver «Arreglos antes de publicar» al final).
- Pendientes del centro (lo que falta, lo que hay que enviar y lo que hay que arreglar): **publicados** el 26 de diciembre de 2026, con la migración 0034 aplicada (PR 18; ver «Centros y Mando · Pendientes del centro» al final).
- Avisos dentro de la app y mapa de la red: **publicados** el 26 de diciembre de 2026, con la migración 0035 aplicada (PR 18; ver «Centros y Mando · Avisos dentro de la app» al final).
- Portal de clientes, primera parte (cimientos, sección Clientes del Mando, cuentas y Mi granja): la base tiene 0036 y 0037 y la función `admin-usuarios` desde el 26 de diciembre de 2026, y la app se publica con ella. **El portal está cerrado y no hay aviso de privacidad publicado** (ver «Portal de clientes · Primera parte» al final).
- Portal de clientes, segunda parte (biblioteca, incidencias, solicitudes y cotizaciones, y Mi centro): la base tiene 0038 a 0041 desde el 26 de diciembre de 2026, y la app se publica con ella. **El portal sigue cerrado** (ver «Portal de clientes · Segunda parte» al final).
- Portal de clientes, tercera parte (Mis pedidos para empresas y Mi programa para gobiernos y fundaciones): la base tiene 0042 y 0043 desde el 26 de diciembre de 2026, y la app se publica con ella. **El portal sigue cerrado** (ver «Portal de clientes · Tercera parte» al final).
- Portal de clientes, cuarta parte (avisos del cliente, entregas sin señal en Centros, recorrido y Ayuda del portal): la base tiene 0045 desde el 26 de diciembre de 2026, y la app se publica con ella. **El portal sigue cerrado** (ver «Portal de clientes · Cuarta parte» al final).
- Atención a clientes que llaman o escriben (registrar casos y solicitudes a su petición, y cotizaciones vencidas): la base tiene 0046 desde el 26 de diciembre de 2026, y la app se publica con ella (ver «Clientes · Atención a quien llama o escribe» al final).
- Abasto (qué pedir para cuatro semanas): la base tiene 0047 desde el 26 de diciembre de 2026, y la app se publica con ella (ver «Mando · Abasto» al final).
- Teléfono de atención, qué le falta a cada cliente y lo que el portal guarda en el celular: la base tiene 0048 desde el 26 de diciembre de 2026, y la app se publica con ella (ver «Clientes · Antes de abrir el portal» al final). **El portal sigue cerrado.**
- Datos por revisar y visitas al centro: la base tiene 0049 desde el 26 de diciembre de 2026, y la app se publica con ella (ver «Centros · Datos por revisar y visitas» al final).
- Cambiar las rutinas en la app: la base tiene 0050 desde el 26 de diciembre de 2026, y la app se publica con ella. Falta que cada centro abra la app nueva antes de publicar el primer cambio (ver «Administración · Cambiar las rutinas» al final).
- Ajustes del portal y lecturas completas: la base tiene 0051 desde el 26 de diciembre de 2026, y la app se publica con ella (ver «Portal de clientes · Ajustes» al final). **El portal sigue cerrado.**
- Ajustes de uso en Centros, Mando, Clientes y portal: se publican en la misma app el 26 de diciembre de 2026. No piden nada nuevo a la base (ver «Ajustes de uso» al final).
- Portal en inglés (RF-POR-15): se publica el 26 de diciembre de 2026, con el portal cerrado. No pide nada a la base (ver «Portal de clientes · En inglés» al final).
- Convenciones técnicas para todos los bloques: `docs/TECNICO-PILOTO.md`.

---

## Bloque 0 · Base

### Qué quedó

- **Proyecto:** Vite 8 + React 19 + TypeScript 7 + Tailwind 4 + React Router 8. PWA instalable (vite-plugin-pwa, íconos, manifiesto en español, service worker con actualización automática). Fuentes con @fontsource y colores Trentera como tokens (`bg-costal`, `bg-boton`, `text-tinta`, …) en `src/index.css`.
- **Acceso:** pantalla Entrar con "Correo o usuario" (si no lleva @ se completa con `@equipo.grupomurlota.com`), contraseña con Mostrar/Ocultar y errores en palabras simples. Sin registro público. Cambio de contraseña obligatorio en el primer acceso (mínimo 10 caracteres). Guardas de ruta por sesión y rol; pantallas de cuenta desactivada, sin acceso y falta de configuración.
- **Espacios:** Centros (barra inferior Hoy · Capturar · Parvadas · Inventario · Más, barra de conexión fija) y Mando (menú lateral noche; desplegable en celular). Las páginas son esqueletos que llenan los bloques 1 a 4.
- **Base de datos** (`supabase/migrations/0001` a `0003`): personas (mismo id que la cuenta de acceso), organizaciones, centros, membresías con 13 roles (los de docs/04 más `admin_app`), dispositivos, auditoría con disparador genérico (antes y después), esquema `finanzas` con `movimientos_caja`, funciones auxiliares de permisos y RPC para el cambio de contraseña. **RLS en todas las tablas**; `anon` no ve nada.
- **Pruebas:** 98 en verde. Las de permisos corren en PGlite (PostgreSQL en memoria, sin Supabase) y demuestran por rol que cada quien solo ve y edita lo suyo; se comprobó que fallan si se quita cada política.
- **Revisión automática:** `.github/workflows/ci.yml` (lint, tipos, pruebas, build). `public/_redirects` para Cloudflare Pages.

### Cómo probarlo

```bash
npm install
npm run lint && npm run typecheck && npm test && npm run build
npm run dev   # sin .env.local muestra "Falta configurar la conexión"
```

Con `.env.local` (copiar `.env.example`) y las migraciones aplicadas según `supabase/APLICAR.md`, entrar con un usuario sin @ y comprobar el cambio obligatorio de contraseña.

### Supuestos (marcados `SUPUESTO:` en el código)

- Los roles de red (`direccion, mvz, compras, comercial, administracion, admin_app`) ven toda la red cuando su membresía no tiene centro.
- Una persona desactivada o con membresía vencida pierde todos sus permisos.
- "Hoy" es siempre la fecha de la Ciudad de México (`public.hoy_mx()`), no la del servidor (UTC).
- Solo `admin_app` da de alta personas y membresías; no puede tocar sus propias membresías, y los roles `direccion` y `administracion` solo los asigna quien además es dirección de red.
- `admin_app` no ve montos de caja chica.
- Caja chica: el responsable de centro ve solo lo que él capturó (CLAUDE.md), no todo su centro (la matriz de docs/02 dice "propio").
- La marca de cambio de contraseña guarda una huella de la temporal: no se puede "cambiar" a la misma contraseña.
- Centros es para `responsable_centro, campo, logistica, formacion`; Mando para los roles de red. Un MVZ solo con rol de red entra a Mando.
- Administración del Mando la ven `direccion` y `admin_app`.
- Estados y municipios de los centros en el seed: CDMX/Tlalpan, Veranda Veracruz/Xalapa, Veracruz Veracruz/Veracruz, Tetela Puebla/Tetela de Ocampo, Colmena Puebla/Zacatlán (inventados, por confirmar).

### Preguntas para Murlota

1. ¿En qué estado y municipio está cada CIIDENNA? ¿Quién es el socio y el responsable de cada centro?
2. Caja chica: ¿el responsable de centro ve todos los movimientos de su centro o solo los suyos?
3. ¿El MVZ (u otros roles de red) debe poder capturar en el espacio Centros, por ejemplo vacunas?
4. ¿Quién ve Administración en el Mando: solo `admin_app` y Dirección, o también Administración?
5. ¿El personal de un centro debe ver en la lista de personas a Dirección y al MVZ?

### Siguiente paso

Bloque 1: módulos, áreas, líneas genéticas, parvadas, motor de plantillas de rutina e importación del catálogo, pantalla Hoy con la trentera del día.

---

## Bloque 1 · Centros y rutinas

### Qué quedó

- **Base de datos** (`0004_centros_rutinas.sql`): módulos de cada centro, áreas (casetas, corrales, incubadoras, bodegas), líneas genéticas, plan semanal, parvadas, plantillas de rutina versionadas y tareas del día. RLS según la matriz de docs/02: cada rol ve solo lo de su centro y solo captura las rutinas que le tocan (`roles_captura` de la plantilla). Una tarea no puede apuntar a otro centro ni falsear su identificador.
- **Plantillas de fase 1** (`0005_plantillas_fase1.sql`, generada): las 16 rutinas de fase 1 que aplican a Veranda o CDMX (R-01, 02, 03, 04, 05, 07, 08, 10, 14, 15, 16, 17, 19, 20, 21, 24). Cada una tiene su definición de campos en `routines/campos/R-XX.json` (pasos de captura, unidades, rangos, campos calculados como total de huevo, % de postura, % de nacimiento y merma, y validaciones). `scripts/importar-catalogo.ts` combina el catálogo CSV con esos JSON; solo emite versiones nuevas y nunca cambia una versión ya publicada.
- **Motor de rutinas** (`src/lib/routines`): validaciones de captura con mensajes de "tú", cálculos sin `eval`, y generación de las tareas del día que funciona igual sin señal: el identificador de cada tarea es un UUID v5 de (centro, rutina, fecha, área o parvada), así el celular y el servidor coinciden sin hablar.
- **Centros:** pantalla **Hoy** con la trentera del día (cada rutina es un huevo: vacío, borrador, enviado, alerta; "¡trentera llena!" al completar), la actividad del plan semanal y las tarjetas de rutina. **Capturar** con las rutinas por evento agrupadas por módulo. **Parvadas** con lista, edad calculada y detalle. Todo se guarda en el celular (Dexie) y abre sin señal. La captura real llega en el bloque 2 (por ahora, vista previa de los campos).
- **Mando → Administración → Catálogos:** centros, módulos (activar o desactivar), áreas (alta, edición, archivar), plan semanal y líneas genéticas (RF-ADM-01).
- **Datos:** `seed.sql` agrega módulos, líneas genéticas y plan semanal; `seed/demo.sql` (opcional) trae 17 áreas y 6 parvadas inventadas, con el SQL para borrarlas.
- **Pruebas:** 265 en verde (35 nuevas de permisos de centros).

### Cómo probarlo

```bash
npm test                                   # incluye permisos de centros y la migración 0005 aplicada en PGlite
npm run rutinas:importar -- --salida supabase/migrations/0006_plantillas_vN.sql   # solo al cambiar una plantilla
```

En Supabase: aplicar 0004 y 0005, luego `seed.sql` y, para ver contenido, `seed/demo.sql` (ver `supabase/APLICAR.md`).

### Supuestos

- Plan semanal de CDMX inventado (lunes limpieza, martes recolección y empaque, miércoles vacunas, jueves inventario, viernes limpieza de corrales, sábado informes, domingo recolección); el de Veranda sale de R-20.
- Líneas Domi, Tetra y Coral sin color de huevo ni origen, por confirmar con el MVZ.
- Campo no da de alta parvadas; solo responsable de centro y MVZ.
- Quién captura cada rutina: campo y responsable (R-01, 02, 03, 10); responsable y campo (R-04); responsable y MVZ (R-05, 07); responsable, campo y logística (R-08); logística (R-14, 15, 16); responsable, campo, logística y administración (R-17); responsable (R-19, 20, 21, 24).
- R-10 (limpieza) es una tarea por centro los lunes y viernes; R-19 (apertura y cierre) una diaria con hora sugerida 16:15.
- Los rangos máximos de aves, alimento, agua, km, huevos y frascos son provisionales para detectar errores de dedo; los rangos "razonables" dan aviso, no error.
- % de postura = huevo total / hembras presentes × 100; % de nacimiento = nacidos vivos / huevos ingresados × 100; merma de acopio = rota + picada + frágil.
- Caja chica (R-17): sin monto máximo en el código; el comprobante es obligatorio.
- Comercial y administración no ven bitácoras; logística no ve parvadas (la pestaña le aparece vacía).
- Números: la coma separa miles ("1,250" = 1250).

### Preguntas para Murlota

1. ¿Qué color de huevo y origen tienen las líneas Domi, Tetra y Coral?
2. ¿Cuál es el plan semanal real de CDMX?
3. ¿Qué rangos usa el MVZ para temperatura de criadora, aves por caseta o corral y alimento diario?
4. ¿Qué tipos de alimento y qué vías de vacunación se usan?
5. ¿Qué categorías de caja chica quiere Administración? ¿Se permite un gasto sin comprobante, con aviso?
6. Limpieza (R-10): ¿una tarea por centro o una por área? Apertura y cierre (R-19): ¿dos tareas al día o basta el cierre?
7. ¿El % de nacimiento se calcula sobre huevos ingresados o sobre huevos fértiles?
8. ¿Quién captura acopio, entregas y vehículos en CDMX: solo logística o también el responsable?
9. ¿Una rutina omitida con motivo cuenta como cumplida en la trentera?
10. ¿Quién edita los catálogos de cada centro (áreas, módulos)? ¿También el MVZ o el responsable?

### Siguiente paso

Modo demostración con base local y datos inventados; después, bloque 2 (captura sin señal).

---

## Modo demostración (base local con datos inventados)

Pedido por Jorge el 18 de diciembre: mientras no haya Supabase, la app se puede usar completa con datos inventados.

### Qué quedó

- Si faltan las variables de Supabase (o con `VITE_MODO_DEMO=1`), la app corre **PostgreSQL dentro del navegador** (PGlite, guardado en IndexedDB) con **las mismas migraciones** que Supabase: los permisos por rol (RLS) funcionan igual que en el servidor.
- Un cliente local con la misma forma que el de Supabase responde consultas, funciones, acceso, archivos y Edge Functions. Con Supabase configurado, nada de esto se descarga.
- **Entrada sin contraseña:** botones por persona inventada y rol (Dirección, Admin de la app, MVZ, Responsable y Campo de Veranda, Responsable, Campo y Logística de CDMX, Administración, y "Nueva en la app" para probar el cambio obligatorio de contraseña).
- **Datos inventados reproducibles:** áreas, parvadas y 30 días de historial de rutinas (la mayoría enviadas o revisadas, algunas faltantes u omitidas). Al abrir la app otro día, el historial se pone al día.
- Aviso fijo "Demostración · datos inventados" y botón **Reiniciar datos de demostración** (Centros → Más y menú del Mando).

### Cómo probarlo

```bash
npm run dev     # sin .env.local: abre en modo demostración
```

Abrir http://localhost:5173, elegir una persona y recorrer la app. En Cloudflare Pages, publicar **sin** variables de Supabase da la misma demostración.

### Supuestos

- La contraseña de las personas de demostración es interna; en pantalla se entra con botones.
- El Admin de la app de demostración tiene solo `admin_app` (no ve montos de caja chica ni asigna los roles Dirección o Administración).
- Una rutina faltante no tiene fila en la base (la fila nace al capturar).
- La demostración funciona en una sola pestaña a la vez.

### Pendiente

- Probar el uso sin señal de la demostración (modo avión después de abrirla una vez) en un celular real.

---

## Bloque 2 · Captura sin señal

### Qué quedó

- **Formulario de captura por pasos** para todas las rutinas (Aves, Mortalidad, Alimento, Agua, Huevo, Observaciones, Revisa y envía…): botones +/− de 56 px, teclado numérico, el valor de ayer como pista, campos calculados al vuelo (total de huevo, % de postura, % incubable, costales convertidos a kg), errores que bloquean el paso ("Las hembras muertas no pueden ser más que las presentes") y avisos que dejan seguir (rango raro, "igual que ayer"). Borrador automático: si cierras la app, sigues donde te quedaste.
- **Fotos** desde la cámara del celular, comprimidas en el celular (~200 KB), con fecha, hora y autor; la foto obligatoria bloquea el envío.
- **Sin señal:** todo se guarda primero en el celular (IndexedDB) y se envía solo al volver la señal, con reintentos cada vez más espaciados. Un solo envío a la vez; si la app se cierra a medio envío, se reenvía sin duplicar (el servidor es idempotente). En un celular compartido, cada captura se envía solo con la sesión de quien la hizo.
- **Pendientes por enviar** (desde la barra de conexión o Más): lista con estado, último intento, "Reintentar" y "Descartar". La barra dice "Sin señal · 1 por enviar" o "En línea · todo enviado".
- **Choques entre celulares** (RF-CEN-05): gana el último cambio por campo y queda constancia; el responsable y el MVZ los revisan en Más → "Revisar choques de datos".
- **Base de datos** (`0006_capturas.sql`): capturas y conflictos con RLS; solo se escribe con la función `enviar_captura`, que revisa permisos, versión de plantilla, fecha, carpeta de las fotos y que caja chica no traiga montos; recalcula los campos calculados en el servidor. Bucket privado `evidencias`: cada quien sube en su centro y ve solo las fotos de capturas que puede ver.
- **Demostración:** las tareas del historial inventado ya tienen su captura (con algunos días de mortalidad alta o postura baja para las alertas del bloque 4) y dos choques de ejemplo.
- **Pruebas:** 424 en verde, incluidas las que simulan pérdida de señal, respuesta perdida, recarga a mitad de envío y doble envío.

### Cómo probarlo

En modo demostración (`npm run dev`), entrar como Efraín (campo de Veranda), capturar una bitácora de Hoy de punta a punta. Para probar sin señal: DevTools → Network → Offline, capturar otra y ver "Guardada en tu celular"; al volver a Online se envía sola. Revisado así en el navegador el 18 de diciembre.

### Supuestos

- La captura de una rutina de hoy usa el mismo identificador que su tarea: si dos celulares la capturan sin señal, se juntan campo por campo en vez de duplicarse.
- Lo que está guardado en el celular y falta por enviar cuenta como hecho en la trentera ("Por enviar" con reloj).
- Una tarea revisada no vuelve a "enviada", pero una corrección tardía sí se fusiona en la captura.
- Las marcas de hora del celular se recortan a 10 minutos en el futuro (celulares con la hora mal).
- El aviso "igual que ayer" solo sale en el resumen final.
- El celular guarda 7 días de capturas enviadas (RNF-01).
- Caja chica (R-17) se captura aparte en el bloque 3, porque sus montos van a `finanzas`.

### Preguntas para Murlota

1. Una bitácora guardada en el celular que aún no llega, ¿cuenta como hecha en el cumplimiento o debe esperar a llegar al servidor?
2. ¿Se puede corregir una bitácora después de enviarla? ¿Quién y hasta cuándo?
3. En un choque de datos, ¿el responsable solo lo marca como revisado o debe poder elegir qué valor se queda?
4. Si el servidor rechaza una captura, ¿la persona puede descartarla o la debe revisar el responsable?
5. El aviso "igual que ayer", ¿basta como aviso o el responsable debe enterarse?
6. ¿Qué valores de mortalidad diaria y caída de postura son alerta? (P-035)

### Pendiente

- Probar en un Android de gama de entrada: cámara real, tiempo de compresión de fotos de 12 MP y espacio con 200 fotos.
- ~~El MVZ ve las fotos de vehículos (R-14)~~: resuelto en el bloque 3 (0007), el MVZ ya no ve logística ni caja.

---

## Bloque 3 · Operación diaria

### Qué quedó

- **Parvadas** (RF-CEN-08): lista con aves de hoy ("Hembras 466 de 560"), detalle con mortalidad acumulada, salidas, historial de traslados, salidas y descartes, y las vacunas de la parvada. El responsable y el MVZ dan de alta y editan parvadas (necesita señal). Desde el detalle: "Registrar movimiento" y "Registrar vacuna" abren la captura con la parvada ya elegida. Un traslado cambia el área de la parvada.
- **Vacunas** (RF-CEN-09): calendario por parvada a partir de un plan **provisional, por definir con el MVZ**: vencidas, de esta semana, próximas y últimas aplicadas, con botón para registrar cada una. En Hoy sale un aviso si hay vacunas vencidas o que tocan hoy.
- **Incubación** (RF-CEN-10): lotes en proceso con su día; "Pasar a nacedora" y "Registrar eclosión" siguen el mismo lote (no se duplica). Lotes eclosionados con su % de nacimiento.
- **Inventario** (RF-CEN-11): días de alimento con semáforo (Suficiente / Pocos días / Se acaba, con ícono y palabra), existencias por insumo, entradas en bultos convertidas a kg y conteo del lunes.
- **Vehículos, entregas y acopio** (RF-CEN-12 y 13): último kilometraje de cada vehículo, "En ruta" si salió sin regreso, salidas recientes; entregas; recepción de acopio con % de merma por productor. La base rechaza kilometraje hacia atrás.
- **Caja chica** (RF-CEN-14): formulario propio con comprobante obligatorio; funciona sin señal y se envía solo, directo a `finanzas` (nunca a las capturas generales). "Mis movimientos" muestra solo lo tuyo; sin totales. Al enviarse, el monto se borra del celular.
- **Más** ahora tiene la sección Operación con lo que aplica a tu centro y tu rol.
- **Base de datos** (`0007_operacion_diaria.sql`): catálogos de plan de vacunación, vehículos e insumos; vistas sobre capturas (idempotentes); reglas de aves y kilometraje; quién ve cada rutina (logística y acopio solo para quien le toca).
- **Demostración:** historial inventado de movimientos, vacunas (con una vencida en Veranda), lotes de incubación, inventario (CDMX con pocos días de alimento), viajes de las F150, F350 y F550 de CDMX, entregas, acopio de 4 productores inventados y caja chica.
- **Pruebas:** 456 en verde (22 nuevas de permisos de operación, 7 de datos de demostración, caja chica sin señal contra la base de demostración y pantallas sin señal).

### Cómo probarlo

En modo demostración (`npm run dev`):

- Graciela (responsable de Veranda): Parvadas → CRE-2026-42 (vacuna vencida, historial). "Nueva parvada" → dar de alta una → "Registrar movimiento" con más aves que las presentes: la app avisa y deja seguir. Más → Vacunas, Incubación.
- Rocío (logística de CDMX): Más → Vehículos (la F350 sale "En ruta"), Entregas, Acopio y Caja chica.
- Efraín (campo de Veranda): Más → Caja chica; con DevTools → Network → Offline, guardar un movimiento: "Guardado en tu celular"; al volver a Online se envía solo.

Revisado así en el navegador el 19 de diciembre (salvo la foto del comprobante, que se probó en pruebas automáticas).

### Supuestos

- Lo del bloque 3 son vistas sobre las capturas, no tablas aparte: un solo canal sin señal, sin duplicados.
- Plan de vacunación provisional (Marek semana 0, Gumboro 2, Bronquitis 3, Newcastle + Bronquitis 4 y 16, Viruela 8, Triple 10, Encefalomielitis 12). Una vacuna es "vencida" hasta 28 días después de su fecha; después ya no se marca. Una aplicación cuenta para la dosis más cercana dentro de 21 días.
- Días de alimento: existencia del último conteo menos lo que dicen las bitácoras desde entonces; consumo = promedio de los últimos 7 días con dato. Semáforo: 14 días o más suficiente, 7 a 13 pocos, menos de 7 se acaba. Sigue igual con la bodega nueva: una sola cuenta por centro.
- Las salidas y descartes de R-07 capturados sin sexo (versión 1) se restan de las hembras.
- Dar de alta o editar una parvada necesita señal; toda parvada activa debe tener área.
- Caja chica: un movimiento capturado sin señal guarda su monto en el celular solo hasta que llega al servidor. Los comprobantes van en `evidencias/{centro}/finanzas/` y los ven Dirección, Administración y quien lo subió. Categorías provisionales.
- Vehículos: se registra la salida con el kilometraje inicial; el regreso se completa en la misma captura (sin pantalla aparte de "registrar regreso").
- Una rutina por evento abierta desde un botón con datos ("Registrar vacuna" de una parvada) solo retoma un borrador con esos mismos datos.

### Preguntas para Murlota

1. ¿Cuál es el plan de vacunación real por línea genética? (lo debe definir el MVZ)
2. ¿Con cuántos días de alimento se considera "pocos" y "se acaba"?
3. ¿El consumo de alimento se toma de las bitácoras o se debe pesar aparte? *Mientras tanto, cada bitácora dirá si se pesó o se calculó (ver «Centros · Bodega y alimento» al final).*
4. Las salidas a cliente y descartes, ¿salen de hembras, de machos o se capturan por separado? (la versión 2 de R-07 ya los pide por separado; falta confirmarlo)
5. ¿Quién da de alta parvadas: solo el responsable y el MVZ?
6. ¿Qué categorías de caja chica usan, y hay un tope por movimiento que requiera autorización?
7. Quien captura caja chica, ¿debe poder ver después sus propios comprobantes?

### Pendiente

- Probar en un Android de gama de entrada la foto del comprobante y las pantallas con muchos movimientos.
- Avisos de vacunas y días de alimento al Mando (bloque 4, alertas).

---

## Bloque 4 · Mando básico

### Qué quedó

- **Red** (RF-MAN-01 y 02): una tarjeta por centro con semáforo de ícono y palabra (Al día / Atención / Crítico), rutinas de hoy hechas contra esperadas, % de la semana (de lunes a hoy), alertas abiertas y la trentera del mes con un huevo por día. Al lado, las alertas abiertas más recientes.
- **Cumplimiento:** se calcula con el mismo motor de tareas que la pantalla Hoy (`src/lib/mando/cumplimiento.ts`). Por eso cuenta también las rutinas que nadie abrió, no solo las capturadas.
- **Alertas** (RF-MAN-04): agrupadas en críticas y avisos, con filtro de estado y "Solo las que me tocan". Cada alerta muestra el valor y el umbral que cruzó ("1.46 % (umbral: más de 1 %)") y la marca "Umbral provisional, por definir con el MVZ". El responsable del centro, el MVZ o Dirección escriben qué se hizo y la marcan atendida o la cierran; queda quién y cuándo. Indicadores revisados:
  - mortalidad del día;
  - postura baja (reproductoras);
  - nacimiento bajo;
  - pocos días de alimento;
  - rutinas sin capturar.
- **Indicadores** (RF-MAN-03): tabla de los últimos 14 días por centro con rutinas, aves, mortalidad, postura y alimento, y la fuente explicada (bitácoras R-01 y R-02).
- **Administración** ahora tiene tres secciones:
  - **Catálogos**, como en el bloque 1.
  - **Usuarios** (RF-ACC-05): alta con usuario o correo (sin @ se completa con `@equipo.grupomurlota.com`), nombre, rol y centro. La contraseña temporal se muestra una sola vez y se pide cambiarla al entrar. También cambiar rol, dar nueva contraseña temporal y desactivar o reactivar, sin borrar nunca a nadie. Dirección ve la lista; solo `admin_app` hace cambios.
  - **Umbrales** (RF-ADM-04): el MVZ y `admin_app` cambian valores y los marcan "Confirmado por el MVZ". Dirección solo los ve.
- **Edge Function `admin-usuarios`:**
  - Revisa que quien llama tenga `admin_app` vigente.
  - Usa la llave secreta solo para las cuentas de acceso (crear, contraseña, bloquear al desactivar).
  - Personas y roles los guarda con la sesión de quien administra. Así siguen mandando las reglas por fila del bloque 0 (nadie cambia sus propios roles; Dirección y Administración solo los da Dirección) y la auditoría registra quién hizo el cambio.
  - Las reglas compartidas están en `supabase/functions/_shared/usuarios.ts`. El modo demostración tiene un gemelo con las mismas reglas.
- **Exporte nocturno** (`supabase/functions/exporte-nocturno`): preparado y **apagado**. Copia 13 vistas operativas a una hoja de Google del Brain, una pestaña por vista y los últimos 35 días. Nunca exporta `finanzas`, cuentas ni auditoría, y quita cualquier columna que parezca dinero. Solo funciona con `EXPORTE_ACTIVO=true`, un secreto en el encabezado y la cuenta de servicio de Google en variables de entorno.
- **Base de datos** (`0008_mando.sql`):
  - tabla `umbrales_alerta`: provisionales, por indicador, etapa y centro; el de un centro gana sobre el de la red;
  - tabla `alertas_atencion`;
  - vistas `v_indicadores_parvada_dia`, `v_cumplimiento_rutinas` y `v_alertas` (últimos 14 días).
  - RLS: cada quien ve las alertas de los centros que ve.
- **Pruebas:** 483 en verde. Nuevas:
  - 11 de permisos del Mando;
  - 3 de alertas con datos de demostración;
  - 9 de administración de cuentas, que incluyen que `admin_app` sin Dirección no puede dar el rol de Dirección y que queda en la auditoría;
  - 4 del exporte.

### Cómo probarlo

En modo demostración (`npm run dev`):

- **Lucía (Dirección):**
  - Mando → Red: semáforo, trentera del mes y alertas.
  - Alertas → "Atender" → escribir qué se hizo → "Marcar atendida": pasa a "Atendidas y cerradas".
  - Indicadores: cambiar entre CDMX y Veranda.
- **Ernesto (admin_app):**
  - Administración → Usuarios → crear una cuenta inventada: sale la contraseña temporal. Sal y entra con esa cuenta: te pide cambiar la contraseña.
  - Administración → Umbrales: cambiar un valor y marcarlo confirmado.

Si tu navegador ya tenía datos de demostración de antes, usa "Reiniciar datos de demostración" para ver la mortalidad diaria más realista de este bloque.

Revisado así en el navegador el 20 de diciembre: Red, Alertas (atender), Indicadores, Usuarios (alta) y Umbrales.

### Supuestos

- Red lleva el mapa de México (RF-MAN-01) arriba de la lista de centros, dibujado en la app, sin internet. Los puntos salen del estado y municipio de cada centro, que en la semilla son supuestos: falta confirmarlos en Administración → Centros. Solo se conocen los municipios de la semilla; con otro municipio, el punto va al centro de su estado y se dice debajo del mapa.
- Semáforo: Crítico si hay alertas críticas abiertas; Atención si hay avisos abiertos o ayer faltaron rutinas; si no, Al día.
- Umbrales provisionales:

  | Indicador | Aviso | Crítica |
  | --- | --- | --- |
  | Mortalidad diaria | más de 0.3 % | más de 1 % |
  | Postura de reproductoras | menos de 60 % | menos de 45 % |
  | Nacimiento | menos de 75 % | menos de 65 % |
  | Días de alimento | menos de 7 | menos de 3 |
  | Rutinas sin capturar en un día | 1 o más | 3 o más |

- Alertas de los últimos 14 días; las de rutinas sin capturar, de los últimos 7 sin contar hoy.
- Atienden alertas el responsable del centro, el MVZ y Dirección. Las demás personas de la red las ven.
- El MVZ entra a Administración, pero solo a Umbrales.
- Desactivar a una persona también bloquea su cuenta de acceso; reactivarla la desbloquea.
- Un rol quitado termina ayer. Si se dio y se quitó el mismo día, queda con inicio y fin de ayer, y la auditoría guarda el cambio.
- El exporte lleva los últimos 35 días de lo diario y la foto completa de lo que es estado actual (aves, existencias, lotes).
- Los datos de demostración ahora tienen mortalidad diaria de 0 a 1 ave, salvo los días de "mortalidad alta". Antes casi todo salía como aviso.

### Preguntas para Murlota

1. Umbrales reales de mortalidad, postura, nacimiento y días de alimento por etapa (MVZ).
2. ¿Quién recibe cada alerta? Hoy: mortalidad y postura → responsable, MVZ y Dirección; alimento → responsable, Compras y Dirección; rutinas sin capturar → responsable y Dirección.
3. ¿Administración (el rol) debe ver la lista de usuarios?
4. ¿Qué hoja del Brain recibe el exporte y quién crea la cuenta de servicio de Google?
5. ¿Hace falta el informe semanal del centro (RF-CEN-15) en pantalla para el piloto, o basta con el Mando?

### Pendiente

- Avisos por WhatsApp o correo cuando se abre una alerta crítica (después del piloto).
- Informe semanal del centro en Centros (RF-CEN-15) y una vista de caja chica para Dirección y Administración en el Mando.
- Que el responsable vea sus alertas desde Centros (hoy solo las ve quien entra al Mando; el responsable ve los avisos de vacunas y alimento en Hoy).
- Probar en un celular de gama de entrada.

---

## Acceso · Etapa 1: correcciones (23 de diciembre de 2026)

Corrige los diez defectos de `docs/08-Diseno-acceso-y-recorrido.md`, sección 3. Cubre RF-ACC-02, 03, 05 y 10, y RF-CEN-04.

### Qué quedó

- **Entrega A, publicada.** El comprobante de caja chica se queda en el celular hasta que se envía el movimiento.
- **Entrega B, publicada el 22 de diciembre de 2026** (PR 5; `0011_acceso_funciones.sql`, función `admin-usuarios` y app):
  - Usuarios muestra y guarda todos los roles de la persona, todo o nada, y avisa si cambiaron mientras se editaban.
  - `admin_app` también es un rol reservado: solo lo da o quita Dirección.
  - `npm run funcion:unir` prepara `admin-usuarios` en un solo archivo, para desplegarla desde el panel (APLICAR §9).
  - La app pregunta el estado de la cuenta antes de reemplazar lo guardado y antes de cada envío. En pausa no borra nada y las capturas quedan pendientes.
  - «Salir» avisa qué falta por enviar. En un celular compartido, cada envío sale solo con la sesión de quien capturó.
- **Entrega C, aplicada el 22 de diciembre de 2026** (`0012_cuentas_protegidas.sql` y `0013_envios_en_pausa.sql`): la base exige las mismas reglas aunque se escriba directo en las tablas. Con contraseña temporal no se ven datos ni se envía hasta cambiarla, y la temporal vence a los 7 días.
- **Emergencia:** `supabase/emergencia/regresar_0013.sql` quita la pausa de la base por contraseña temporal; `volver_a_0013.sql` la vuelve a poner.
- **Actualizar no borra lo escrito (publicado el 23 de diciembre de 2026, PR 7).** Al llegar una versión nueva, la recarga espera mientras haya algo sin guardar: lo escrito, la foto o la cámara abierta. Se hace unos segundos después de guardar o de salir de la pantalla; también entra al cerrar y abrir la app. Vale para caja chica, parvadas, acceso y contraseña, Administración y alertas. Las rutinas guardan borrador y solo esperan si no se pudo guardar.
- **Abrir sin señal con la sesión vencida (publicado el 23 de diciembre de 2026, PR 7).** Centros abre con lo guardado: de inmediato si el celular dice que no hay señal, y a los 3 segundos si dice que sí pero la red no responde. Al volver la señal, la sesión se renueva y se revisa la cuenta. Una sesión cerrada no se vuelve a abrir.
- **Pruebas:** 1060 en verde, incluidas las que recorren todas las tablas y vistas con una cuenta en pausa. Corren en PGlite, no en el proyecto real.

### Cómo probarlo

- En local: `npm test`, `npm run lint` y `npm run typecheck`. Las pantallas se ven en modo demostración (`npm run dev`).
- En el proyecto real: `supabase/APLICAR.md` §11, con sus revisiones previas.
- La actualización solo se ve con la app compilada (`npm run build` y `npm run preview`): deja un movimiento de caja chica a medias, compila otra versión y espera. Lo escrito sigue ahí; al guardar, la app se recarga.

### Supuestos

- Se pospone la recarga en lugar de guardar un borrador de cada formulario: sirve igual para todos y no deja montos ni contraseñas a medias en un celular compartido. Si Android cierra la app con un movimiento de caja chica a medias, lo escrito sí se pierde, igual que antes.
- Con señal lenta y la sesión vencida, una cuenta recién desactivada puede ver lo guardado en el celular hasta que la base contesta, como ya pasaba sin señal. No recibe datos nuevos ni puede enviar.

### Pendiente

- Hacer la prueba completa con una cuenta inventada (APLICAR §11.4) antes de dar de alta al personal.
- Etapas 2 a 5 del diseño de acceso (docs/08, sección 9).
- Un movimiento de caja chica rechazado se puede reintentar, pero no corregir ni descartar en el celular.
- Copiar al Brain los cambios de docs/00, 01, 02, 04 y 07, y la versión completa de docs/08 (la del repositorio es un resumen).

---

## Acceso · Etapa 2: código por correo, base y función (23 de diciembre de 2026)

Prepara la base y el envío de correos para entrar con un código (`docs/08-Diseno-acceso-y-recorrido.md`, sección 4). Cubre la parte del servidor de RF-ACC-01 y RF-ACC-08. No cambia ninguna pantalla.

### Qué quedó

- **Migración `0014_entrar_con_codigo.sql`:**
  - Quien entra con un código enviado a su correo crea su contraseña aunque la temporal ya haya vencido. La base lo sabe por el token de la sesión (`sesion_con_codigo()`); `mi_estado_de_acceso()` y `marcar_contrasena_cambiada()` conservan su firma y sus campos, así que la app publicada sigue funcionando igual.
  - Tope de 10 correos al día por dirección, por día de México (`apartar_correo()`, tabla `correos_por_dia`). La tabla guarda una huella de la dirección, nunca la dirección, y nadie la lee desde la app.
  - Al aplicarse completa la huella de las cuentas marcadas que no la tienen y el correo de las personas que no lo tienen escrito.
- **Función `correos`** (`supabase/functions/correos` y `_shared/correos.ts`): la llama Supabase Auth con el «Send Email Hook» y es la única que manda correos. Revisa la firma de cada pedido, aparta un lugar del tope y envía con Resend. Solo manda el código para entrar: 8 números, en español, sin enlaces ni imágenes. A las cuentas `@equipo.grupomurlota.com` y a las desactivadas no les manda nada. Los registros no llevan el código, la dirección ni llaves.
- **`npm run funcion:unir -- NOMBRE --salida …`** une cualquier función en un solo archivo para desplegarla desde el panel; ahora el nombre es obligatorio (APLICAR §9 y §12).
- **Documentos:** `supabase/APLICAR.md` (sección 1 y sección 12 nueva), `docs/04-Modelo-de-datos.md` (1 y 1.1) y `docs/TECNICO-PILOTO.md` (10 y 14).

### Cómo probarlo

- En local: `npx vitest run supabase/tests tests/correos.reglas.test.ts tests/correos.funcion.test.ts tests/unirFuncion.test.ts`, `npm run lint` y `npm run typecheck`. La base corre en PGlite; Supabase Auth y Resend son de mentira.
- En un proyecto de Supabase: `supabase/APLICAR.md`, sección 12, con una cuenta inventada y un buzón de prueba.

### Decisiones y supuestos

- **El código lleva 8 dígitos** (decisión de Murlota, 23 de diciembre de 2026). `docs/08`, sección 4, dice 6: hay que actualizarlo, también en el Brain. `correos` no manda códigos de otro largo.
- `correos` solo manda códigos para entrar. Rechaza la recuperación y la invitación propias de Supabase y el cambio de correo, que la app no usa, y no manda avisos de seguridad (decisiones de Murlota del mismo día).
- El tope cuenta lugares apartados: un pedido repetido por Supabase o un envío que falla también gasta uno de los 10.
- El tope va por dirección y no por cuenta, y la tabla no se liga a `auth.users`: Auth llama a la función dentro de su propia transacción.
- Cuando `correos` no puede enviar, responde 200 con el error adentro. Así su clave llega a la app; con otro estado, Supabase la cambia por un error general.

### Pendiente

- Actualizar `docs/08`, sección 4, con los 8 dígitos.
- Copiar al Brain los cambios de `docs/04`.

---

## Aspecto Costal (23 de diciembre de 2026)

Toda la app cambia de aspecto y de textos, según `docs/05-Diseno-UX-UI.md`, sección 3. No cambian permisos, base de datos, rutinas ni lo que se guarda o se envía. Se publica al unir el pull request 9.

### Qué quedó

- **Un solo botón amarillo por pantalla**, con lo que toca hacer. Los estados llevan ícono y palabra, y se dicen igual en todas las pantallas.
- **Centros:** Hoy abre con la charola y la rutina que sigue; la captura pregunta por pasos; parvadas, inventario y vacunas van en renglones, con las cifras explicadas.
- **Mando:** Red resume la situación en una frase; Alertas junta los días de una misma parvada; Indicadores, Red y Alertas dicen a qué hora se leyeron los datos.
- **Administración y acceso:** pestañas en una sola fila, confirmaciones con el nombre de la persona y un aviso cuando la contraseña ya cambió.
- **Barras fijas:** lo que recibe el foco ya no queda tapado por la barra de arriba ni por la de abajo.
- **Parvadas** le dice a quien no puede verlas que su rol no las incluye; antes decía que no había.
- **Limpieza:** se quitaron los colores anteriores (`boton`, `granate`, `verde-*`) y las piezas sin uso.
- **Pruebas:** 1240 en verde. Pantallas revisadas en fotos a 360 y 1280 px con datos inventados, y sin desbordes a 320 px.

### Correcciones tras la revisión

- **Doble toque:** el segundo toque de un doble toque no envía la captura sin pasar por «Revisa y envía», ni responde «Sí, desactivar» en una confirmación. Durante medio segundo, el botón que aparece donde estaba otro no hace caso.
- **Hoy** distingue lo que no se pudo enviar de lo que está por enviar: tiene su propio huevo, va primero y dice qué hacer.
- **Letra grande (hasta el doble):** el número capturado se ve entero, el pie de la captura se apila, la barra de abajo y el botón «Menú» siempre caben, y las pantallas ya no se deslizan de lado. Medido en un navegador con letra de 100 a 200 % y pantallas de 240, 320 y 360 px.
- **Alertas:** si se abre otra alerta mientras una se guarda, no se cierra lo que se escribe; si el guardado falla, el renglón dice «No se guardó» y el texto sigue ahí. Lo cancelado y vuelto a abrir cuenta otra vez como sin guardar.
- **Textos:** la confirmación de envío y el aviso de conexión ya no hablan del «servidor», y Vehículos ya no pide algo que nadie puede hacer en la app.
- Un renglón en rojo responde al toque con fondo blanco y subrayado; sobre el tinte pulpa no alcanzaba el contraste.

### Cómo probarlo

`npm run dev` sin variables de Supabase y «Entrar como…» con Graciela (Centros), Rocío (logística), Lucía (Mando) y Ernesto (Administración).

### Supuestos

- Al volver a la ventana, el Mando lee otra vez si los datos tienen 5 minutos o más.
- En los textos, los datos seguidos se separan con comas, no con puntos medios.
- Administración conserva «Volver a cargar», para no confundirlo con «Reintentar el bloqueo» de Usuarios.

### Pendiente

- Probar en un celular de gama de entrada, con la app instalada y sin señal, y con lector de pantalla.
- Probar con el Supabase real antes de publicar.
- Copiar al Brain los cambios de docs/05.
- Indicadores todavía no tiene tendencias ni compara centros.
- Los motivos de envío que guarda la cola (`src/lib/offline/errores.ts`) todavía dicen «servidor»; se ven en Por enviar y al abrir una captura con error. No se tocaron porque están en la parte sin conexión.
- Con pantalla de 320 px y letra al doble, Inventario todavía se desliza 7 px de lado por el ancho de sus botones; la tabla de Indicadores, 53 px a 1280 px con letra al doble.

---

## Acceso · Etapa 5: recorrido, ayuda e instalación (23 de diciembre de 2026)

Una persona nueva aprende la app sobre su propia pantalla. Cubre RF-ACC-12 y RF-ACC-13. No cambia permisos, base de datos ni rutinas.

### Qué quedó

- **Recorrido de primer uso** en Hoy y en Red: siete recorridos de 2 a 5 pasos, según el rol. Se salta con un toque, sigue en el mismo paso si la app se cierra y en Centros funciona sin señal. No crea capturas ni aparece durante una.
- **Lo visto es de cada persona** y se guarda en el celular.
- **Ayuda** en Más y en el menú del Mando: repetir el recorrido, dudas por pantalla según el rol e instalar la app.
- **Instalar la app**, también desde Entrar: botón donde el navegador lo permite, y pasos en los demás. En iPhone, los pasos no salen con algo por enviar, porque lo guardado en Safari no pasa a la app instalada.
- **Primera foto:** una indicación breve la primera vez que una rutina pide foto.
- **Pruebas:** 178 en verde en los siete archivos del recorrido, la ayuda y la instalación.

### Cómo probarlo

- `npm run dev` sin variables de Supabase y «Entrar como…» con Graciela (responsable), Efraín (campo), Rocío (logística), Lucía (Dirección), Ramiro (MVZ) o Héctor (Administración). El recorrido empieza solo; para verlo otra vez, Ayuda y «Repetir recorrido».
- Automáticas: `npx vitest run tests/recorrido tests/ayuda tests/instalar`.

### Supuestos

- Con varios roles en Centros, el orden es responsable, campo, logística y formación.
- Si la persona toca la pantalla antes de que empiece el recorrido, no se le interrumpe: sale la siguiente vez que abra Hoy o Red.
- Los pasos se quedan en Hoy y en Red: la captura se explica sobre el botón de Hoy, sin abrir una.

### Pendiente

- Probar en un Android sencillo y en un iPhone: recorrido, instalación y lector de pantalla.
- Copiar al Brain los cambios de docs/05 y docs/08.

---

## Centros · Mejoras de captura (23 de diciembre de 2026)

**Publicado el 24 de diciembre de 2026 (PR 13).** Cubre RF-CEN-02, 04, 09 y 11, RF-MAN-04 y RF-ADM-04. No cambia permisos, base de datos ni plantillas de rutina.

### Qué quedó

- **Limpieza:** se registran varias áreas el mismo día con «Registrar otra área», y está todos los días en Capturar. Lo que se retoma se queda en su día; si la pantalla se quedó abierta y ya es otro día, la otra área cuenta para el día nuevo. Un área con error no se abre como «otra área»: se revisa desde Hoy o Por enviar.
- **Hoy:** los avisos van juntos debajo de la trentera, uno por tema y máximo tres a la vista. Si un área ya se envió y otra sigue en el celular, dice «Por enviar»; al abrir la rutina se ve lo mismo. Si otra área quedó a medias, Hoy lo dice y lleva a ella, porque no se envía sola.
- **Incubación:** cada lote dice su línea y cuándo pasa a nacedora o nace, y Hoy lo avisa. Lo que ya se capturó en ese celular no se vuelve a pedir, ni cuando falta enviarlo ni cuando ya se envió y falta descargarlo de vuelta.
- **Pasar a nacedora y registrar eclosión:** el botón abre ese paso y pide lo principal (cuál nacedora y su fecha; nacidos vivos y su fecha) antes de seguir o enviar. Al retomarlo desde Incubación, Por enviar o al recargar se vuelve al paso que falta. En la rutina esos campos siguen siendo opcionales. «Nueva carga» ya no abre un lote existente que quedó a medias. Si en la misma visita se empieza también la eclosión de un lote atrasado, se piden sus dos datos principales. Un lote que el servidor rechazó se abre con el motivo y, al enviar, dice qué falta del paso.
- **Corrección de un lote por enviar:** aunque no haya señal, se puede abrir el lote y agregarle su paso. Al cambiar algo deja de esperar en la cola: si se deja a medias, hay que terminarlo desde Incubación o Por enviar.
- **Incubadora de un lote ya enviado:** se ve, pero no se cambia, y la pantalla dice por qué: el servidor no acepta que una captura cambie de lugar. Un lote que ya había sido rechazado por eso vuelve a su incubadora al abrirlo.
- **Demostración:** los lotes inventados se guardan con su incubadora como lugar; antes, completar uno siempre daba error. La base de demostración se reconstruye sola.
- **Letra grande:** a 320 px y 200 % ya no se salen de la pantalla los números calculados, la confirmación, los avisos, las fechas ni los lotes eclosionados.
- **Vacunas:** las que pasaron su fecha sin captura salen en «Sin registro», aparte de las vencidas. Solo las ve quien registra vacunas.
- **Versiones de rutinas:** el celular guarda todas; un borrador, una captura con error o un lote se termina con la versión con la que empezó.
- **Preparación:** una rutina puede decir desde qué día se espera, y Mando y Administración dejan fuera un indicador que la app no conoce.
- **Pruebas:** 1734 en verde.

### Cómo probarlo

- `npm run dev` sin variables de Supabase y «Entrar como…» con Graciela (responsable) o Efraín (campo): Hoy, Capturar → Limpieza, y Más → Incubación.
- Automáticas: `npx vitest run tests/captura tests/centros src/lib/dominio`.

### Supuestos

- **Incubación, por confirmar con Veranda y el MVZ:** el lote pasa a nacedora el día 19 (se carga en jueves y se pasa en martes), nace el día 21 y después del día 30 ya no avisa.
- **Corregir la carga de un lote:** antes del día de la nacedora (o del nacimiento) se puede enviar solo la corrección; desde ese día también hay que registrar el paso. Si se empezó el paso, o el que va después, hay que terminarlo. Si se tocó por error antes de su día, «Quitar lo de este paso» lo deshace. Una carga nueva que ya trae la eclosión tampoco se envía sin su fecha.
- **Limpieza:** siempre se ofrece en Capturar. En los días sin tarea se guarda, pero no cuenta en el cumplimiento.
- Las vacunas «Sin registro» solo se leen: registrarlas hoy guardaría la fecha de hoy, no la de la aplicación.
- Un lote que no dice con qué versión se creó es de la primera.

### Pendiente

- Probar en un celular de gama de entrada, sin señal.
- Falta decidir cómo se corrige un lote que se envió con la incubadora equivocada: hoy la app no lo permite.
- Con el paso a nacedora todavía por enviar, la eclosión de ese lote no se puede capturar hasta que se envíe.
- La salida de vehículo tiene un caso parecido: si se guarda a medias al salir, al volver se abre en el resumen y no en el regreso, que es opcional. No se cambió.
- Lo que queda a medias solo se avisa en Hoy el mismo día; después está en Por enviar.
- Copiar al Brain los cambios de docs/05.

---

## Parvadas · Que las aves cuadren (24 de diciembre de 2026)

Publicada el 24 de diciembre de 2026 (PR 14), con sus migraciones aplicadas. Falta probarla en un celular real. Cubre RF-CEN-08 y 09, y RF-MAN-02. Cambia la base (0020 a 0022) y dos rutinas (R-05 y R-07, versión 2). Las reglas están en docs/04, sección 3.1.

### Qué quedó

- **Las aves de hoy** se calculan con las capturas, por sexo, igual para todos los roles. Una captura que llega tarde, se corrige o se anula no deja nada por reparar.
- **Movimientos nuevos:** separar aves en otra parvada, juntar con otra, entrada, salida a otro centro, conteo y cierre. Hembras y machos se anotan por separado.
- **Conteo:** fija el número y guarda la diferencia con lo calculado. Si salieron más aves que las que había, la parvada queda «sin cuadrar» hasta el siguiente conteo; antes la base rechazaba el movimiento y se quedaba en el celular.
- **Anular** un movimiento, con motivo. No se borra: deja de contar.
- **Sin señal:** se puede separar una parvada y capturar en la nueva antes de enviar. El celular manda primero la separación.
- **Vacunas:** la parvada separada conserva las que ya traía.
- **Cumplimiento:** una parvada cuenta solo entre su alta y su cierre; cerrarla o separarla no cambia los días anteriores.
- **Demostración:** en Veranda, 60 aves separadas de CRE-2026-42 (CRE-2026-42-B), un conteo con dos aves más que las calculadas y CRE-2026-36, que salió completa a CDMX y se cerró. La base de demostración se reconstruye sola.
- **Pruebas:** 1978 en verde.

### Cómo probarlo

- `npm run dev` sin variables de Supabase y «Entrar como…» con Graciela (responsable de Veranda): Parvadas → CRE-2026-42. Con la red apagada, separar aves, hacer la bitácora de la parvada nueva, contar, cerrar y anular; al volver la señal todo sale en orden y los números no cambian.
- Automáticas: `npx vitest run supabase/tests/permisos.aves.test.ts tests/aves.libro.test.ts tests/demo.operacion.test.ts`.

### Supuestos

- Se cuentan las vivas después de sacar las muertas del día: la bitácora de ese día no se resta otra vez, se capture antes o después del conteo.
- La mortalidad acumulada se mide sobre las aves que entraron (iniciales más entradas). La parvada nueva de una separación empieza de cero.
- Al juntar rige el calendario de vacunas de la parvada que recibe.
- «Sexado» fija cuántas hembras y machos hay, y no cambia de corral.
- El día del cierre ya no se espera bitácora; el día de la separación sí, para la nueva.
- Al anular un cierre, los días en que la parvada estuvo cerrada vuelven a esperar sus rutinas y cuentan como faltantes en Mando.
- Un conteo, sexado o cierre que se dejó a medias otro día cuenta desde el día en que se termina; los demás movimientos se quedan en el día en que se empezaron.
- Comercial ve las aves de hoy, sin mortalidad ni movimientos.

### Preguntas para Murlota

1. Al separar, ¿quién pone el código de la parvada nueva y con qué regla? Hoy lo escribe quien separa; vacío, es el de origen más «-B».
2. ¿Qué motivos de cierre usan? ¿El día que sale la parvada todavía se hace bitácora?
3. ¿Quién puede anular un movimiento y hasta cuándo? Hoy, el responsable y el MVZ, sin límite.
4. Para el MVZ: ¿son correctos la base de la mortalidad acumulada, las vacunas al juntar y lo que significa «sexado»?
5. Para Dirección: ¿puede Comercial ver la mortalidad por parvada?
6. Si se anula un cierre, ¿los días en que estuvo cerrada deben contar como faltantes? Hoy cuentan, aunque en esos días la app no ofrecía la bitácora.

### Pendiente

- Aplicar las migraciones y publicar, en el orden de `supabase/APLICAR.md`, sección 13.
- Probar en un celular de gama de entrada, sin señal.
- Avisar a los responsables que el primer conteo de cada parvada pone su número al día.
- Copiar al Brain los cambios de docs/02, docs/04 y docs/05.

---

## Centros y Mando · Captura y alertas (24 de diciembre de 2026)

**Publicado el 24 de diciembre de 2026 (PR 15).** Las migraciones 0023 a 0026 están aplicadas y se compararon con una base nueva hecha con los mismos archivos: iguales. Cubre RF-CEN-02, 09, 11 y 15, RF-MAN-02, 03 y 04, y RF-ADM-04. Cambia la base (0023 a 0026) y las rutinas: R-04, R-10 y R-19 pasan a la versión 2, y R-26 y R-27 son nuevas. Las reglas están en docs/04, secciones 3.2 y 5.1.

### Qué quedó

- **Apertura y cierre** son dos rutinas. La apertura se espera desde el día siguiente a que se aplique la base, y no crea faltantes de días pasados en Hoy, en días anteriores ni en Mando.
- **Limpieza:** más tipos (paja de nidos, encalado, control de plagas y otro), con producto opcional y observaciones.
- **Días anteriores:** se captura lo que faltó en los últimos 7 días, también sin señal. Cuenta para su día y queda como capturado después. Si la parvada cambió de módulo, un día con su bitácora anterior no pide la otra, ni aquí ni en Hoy ni en Mando.
- **Mando** distingue lo capturado después: no falta ni abre alerta, pero no sube el porcentaje, y dice cuántas fueron.
- **Vacunas:** una aplicada tarde cuenta para su dosis y nunca para dos. Se puede aplazar o decir que ya se aplicó. Campo las ve, sin registrarlas.
- **Incubación:** el porcentaje de nacimiento es sobre los huevos que pasaron a nacedora; cada lote dice su base. Los lotes de la versión anterior conservan la suya.
- **Alertas:** caída de postura contra los 7 días anteriores de la misma parvada, mínimo de aves muertas y límites que se apagan en toda la red o en un centro. Al publicar no se calló nada: los límites que había quedaron iguales, y el mínimo de aves queda en 0.
- **Postura del centro:** cada parvada cuenta según sus gallinas.
- **Regreso de las rutinas:** `supabase/emergencia/regresar_plantillas_captura.sql`.
- **Pruebas:** 2117 en verde, y las 402 de la base también sin los permisos automáticos de Supabase.
- **Ensayo del orden:** la app publicada, con la base nueva y datos inventados, abrió sin errores Hoy, Vacunas, Incubación, Parvadas, Capturar, Red, Indicadores, Alertas y Umbrales. Fue en la base local, no en Supabase.

### Cómo probarlo

- `npm run dev` sin variables de Supabase y «Entrar como…» con Graciela (responsable de Veranda): Hoy → «Faltan … rutinas de días anteriores»; Más → Vacunas → «Aplazar»; Más → Incubación. Con Lucía (Dirección): Red, Indicadores y Alertas. Con Ramiro (MVZ): Administración → Umbrales.
- Automáticas: `npx vitest run tests/captura tests/mando supabase/tests`.

### Supuestos

- Algo queda como capturado después desde las 4:00 del día siguiente.
- La apertura la registra solo el responsable del centro.
- En limpieza, las dos fotos siguen siendo obligatorias en todos los tipos.
- Una dosis empieza a contar aplicaciones 21 días antes de su fecha, y se aplaza a lo más 180 días.
- La caída de postura avisa a más de 10 puntos, con 7 días de promedio y al menos 3 de bitácora. No hay límite crítico hasta que el MVZ lo fije.
- El nacimiento usa los mismos límites provisionales, aunque cambió su base.

### Preguntas para Murlota

1. Para Veranda: ¿la apertura la registra solo el responsable, o también campo?
2. Para Veranda: ¿el encalado y el control de plagas también llevan las dos fotos?
3. Para Veranda: ¿hasta qué hora cuenta como del mismo día? ¿El reporte del sábado puede entregarse el lunes sin marcarse?
4. Para el MVZ: ¿qué caída de postura amerita aviso y cuál crítica? ¿Desde cuántas aves muertas avisar en parvadas chicas?
5. Para el MVZ: ¿el nacimiento se mide sobre los huevos que pasan a nacedora, y con qué límites?
6. Para el MVZ: ¿puede el responsable aplazar una vacuna o decir «ya se aplicó» sin foto?
7. Para Dirección: ¿lo capturado después debe bajar el porcentaje de la semana? Hoy lo baja.

### Pendiente

- Aplicar las migraciones y publicar, en el orden de `supabase/APLICAR.md`, sección 14.
- Probar en un celular de gama de entrada, sin señal.
- Una captura hecha a tiempo que el servidor rechaza y se corrige otro día cuenta como capturada después.
- Copiar al Brain los cambios de docs/02, docs/04 y docs/05, y las rutinas R-04, R-10, R-19, R-26 y R-27.

---

## Centros · Bodega y alimento (25 de diciembre de 2026)

**Publicado el 24 de diciembre de 2026.** Cubre RF-CEN-10 y parte de RF-ADM-01. Cambia la base (0027 y 0028) y las rutinas: R-01, R-02 y R-08 pasan a la versión 2 (0029). Las reglas están en docs/04, sección 3.3.

### Qué quedó

- **El producto se elige de una lista** y se reconoce aunque se haya escrito con otro nombre, con o sin acentos. Lo ya capturado no cambia: al ligar un nombre, su historial se junta.
- **Unidades:** bultos y costales de 40 y 50 kg, litros y frascos. Lo que se lleva en unidades distintas ya no se suma.
- **Conteo de la bodega en una pantalla,** también sin señal: se guarda solo, se puede dejar a medias y se envía completo o no se envía. Dice cuánto esperaba la app y cuánto falta o sobra; si no lo puede calcular completo, no compara, y en alimento dice qué bitácora falta.
- **Día de conteo** por centro, en Administración → Centros. Ese día sale un aviso en Hoy, que no cuenta como rutina.
- **Inventario** separa alimento, ingredientes y lo demás.
- **Bitácoras:** dicen si el alimento se pesó o se calculó, y el agua es opcional. Sin medir no es 0.
- **Administración → Productos:** catálogo y nombres por ligar. Los cambian Compras y quien administra la app; Dirección los ve. Compras entra a Administración solo a esta sección. Un nombre es de un solo producto: si ya es de otro, no se guarda y dice de cuál.
- **Lo que todavía no está en el catálogo** es una sola existencia aunque se escriba con otro acento o espacio, igual en la base y en el celular.
- **Ayuda:** cuatro dudas nuevas, de Inventario y de Productos.
- **Regreso de las rutinas:** `supabase/emergencia/regresar_plantillas_alimento.sql`.
- **Pruebas:** 2262 en verde, y las 427 de la base también sin los permisos automáticos de Supabase. Una captura la misma bodega en la base de antes y en la nueva, y comprueba que la app publicada lee lo mismo.

### Cómo probarlo

- `npm run dev` sin variables de Supabase y «Entrar como…» con Graciela (responsable de Veranda): Inventario → «Hacer conteo», también con la red apagada. Con Ernesto (administrador de la app): Administración → Productos, y el día de conteo al abrir un centro.
- Para ver un nombre por ligar: con Graciela, registra una entrada, elige «Otro» y escribe un nombre que no exista; luego entra con Ernesto.
- Automáticas: `npx vitest run tests/bodega.integracion.test.ts tests/centros.conteo.test.tsx supabase/tests/permisos.alimento.test.ts`.

### Supuestos

- Se cuenta después de dar de comer: lo servido ese día ya no se descuenta.
- El día de conteo es el lunes mientras el centro no tenga otro.
- Un litro cuenta como un kilo solo en ingredientes, como el aceite.
- Si un centro ha manejado dos productos de la misma etapa, no se compara: no se sabe cuál se sirvió.
- Compras mantiene los productos y liga los nombres.

### Lo que todavía no hace

- El alimento que se prepara en el centro no descuenta sus ingredientes. Se anota como entrada, y los ingredientes se corrigen con el conteo.
- Los días de alimento siguen siendo una sola cuenta por centro, no por etapa.
- En un centro que mezcla su alimento hay que apagar la alerta de días de alimento antes de ligar nombres. Mientras esté apagada, la app no avisa si se le acaba.

### Preguntas para Murlota

1. Para los centros: ¿el alimento servido se pesa, se cuentan costales o se calcula por número de aves? ¿Pueden medir el agua?
2. Para los centros: ¿qué nombres usan en la bodega y de cuántos kilos es cada costal? ¿El aceite se cuenta en litros o en kilos?
3. Para los centros: ¿qué día cuentan la bodega, y antes o después de dar de comer?
4. Para Dirección: ¿Compras mantiene los productos y liga los nombres? ¿Quién vigila el alimento donde se apague la alerta?

### Pendiente

- Antes de ligar nombres, apagar la alerta de días de alimento en los centros que mezclan el suyo.
- Probar en un celular de gama de entrada: el conteo y la lista de productos con el teclado abierto, letra grande y lector de pantalla. No se ha revisado en un celular real; en Chromium a 360 px se comprobó que un solo toque envía el conteo.
- Compras todavía no tiene una pantalla con las existencias de cada centro: ve cuánto alimento queda en Indicadores, las alertas y los productos.
- `SUPUESTO:` la bodega cuenta como contada, y se quita el aviso del día, con al menos la mitad de sus productos.

---

## Centros y Mando · Informe semanal y tableros (25 de diciembre de 2026)

**Publicado el 25 de diciembre de 2026** ([PR 17](https://github.com/grupomurlota/murlotapp/pull/17)). Cubre RF-CEN-15, RF-MAN-03, RF-MAN-09 y RF-MAN-10 en los cinco centros. Cambia la base (0030 y 0032) y la firma del informe: R-21 pasa a la versión 2 (0031). Las tres migraciones están aplicadas. Los pasos están en `supabase/APLICAR.md`, sección 16, y las reglas en docs/04, sección 5.2.

### Qué quedó

- **Informe semanal de cada centro,** de sábado a viernes, armado con lo que el centro capturó: aves, huevo, mortalidad, labores, incubación, bodega, vacunas, movimientos y totales de acopio, entregas y vehículos. Solo salen los apartados que ese centro tiene.
- **Firma del responsable** desde el sábado, también sin señal o después. Dice qué rutinas faltaron y pide el motivo. La base guarda una copia de lo firmado, y lo que cambia después se muestra aparte.
- **Indicadores abre con toda la red:** cifras de la semana contra la anterior, un renglón por centro, tendencia de 4, 12 o 26 semanas, apartados por área y «Todavía no se mide». Se descarga en CSV. El detalle de 14 días por centro sigue ahí.
- **Caja chica del mes** por centro y categoría, solo para Dirección y Administración. No entra en la descarga ni se guarda en el celular.
- **Reportes abre con la red en una hoja:** quién firmó, quién falta y las cifras de cada centro. Desde ahí se abre el informe de un centro. Cada cosa se imprime sola y con su nombre de archivo; la hoja de la red cabe en una carta.
- **Las cifras coinciden:** una prueba compara el tablero con el informe en los cinco centros de la demostración.
- **Permisos:** cada bloque se revisa en cada centro. MVZ y campo no reciben acopio, entregas ni vehículos, tampoco en la copia firmada.
- **Demostración:** 12 semanas de datos inventados en los cinco centros.
- **Ayuda:** de qué semana son las cifras, por qué coinciden con el informe y qué significan «Sin dato» y «Tu rol no incluye».
- **Regreso de la firma:** `supabase/emergencia/regresar_plantilla_informe.sql`.

### Cómo probarlo

- `npm run dev` sin variables de Supabase y «Entrar como…» con Lucía (Dirección): Mando → Reportes, «Ver su informe» en un centro e «Imprimir o guardar PDF» en los dos. Luego Indicadores.
- Con Ramiro (MVZ), Reportes dice que su rol no incluye acopio, entregas ni vehículos. Con Graciela (responsable de Veranda), Más → Informe semanal.
- Automáticas: `npx vitest run tests/mando.reportes.test.tsx tests/mando.tablero.test.tsx tests/demo.tableros.test.ts supabase/tests/permisos.informe.test.ts supabase/tests/permisos.tableros.test.ts`.

### Supuestos

- La semana va de sábado a viernes y el informe se entrega el sábado siguiente. A tiempo es firmado ese sábado.
- Postura: huevo entre hembras presentes, en los días que traen los dos datos.
- Mortalidad de la semana: aves muertas entre el promedio de aves presentes en los días con bitácora.
- Una vacuna se aplicó a tiempo si fue a más tardar 7 días después de su fecha.
- Una entrega tuvo incidencia si se escribió algo distinto de «no» o «ninguna».
- En crecimiento están las parvadas que no son de postura ni reproductoras.
- Quien administra la app también lee los informes.
- La hoja de la red usa las cifras de hoy; el informe de un centro firmado, las que se firmaron.

### Lo que todavía no hace

- No se mide, por falta de datos: aves comprometidas, consumo contra el estándar, entregas completas y a tiempo, costos, y sobrevivencia en granjas de clientes.
- En un centro que solo junta huevo por área no hay postura: esa rutina no pide cuántas aves hay.
- No manda aviso ni correo cuando un informe está listo o falta su firma en Mando.

### Preguntas para Murlota

1. Para Dirección: ¿la semana de sábado a viernes es la que usan todos los centros?
2. Para Dirección: ¿qué cifras faltan o sobran en la hoja de la red?
3. Para el MVZ: ¿una vacuna es a tiempo hasta 7 días después de su fecha? ¿Así se calcula la mortalidad de la semana?
4. Para CDMX: ¿pueden registrar cuántas gallinas hay, para tener su postura?

### Pendiente

- Volver a medir el periodo de 26 semanas (16.2, paso 7) cuando los centros ya capturen. Hoy tarda 70 ms, con la base sin capturas.
- Probar en un celular de gama de entrada y en un iPhone, también la impresión. Se revisó en Chromium, a 360 px y con letra al 200 %.
- El recorrido de Mando todavía describe Indicadores como el detalle de los últimos 14 días.

---

## Arreglos antes de publicar (25 de diciembre de 2026)

**Publicado el 25 de diciembre de 2026** ([PR 17](https://github.com/grupomurlota/murlotapp/pull/17)), junto con el informe semanal y los tableros. Cambia la base con la migración 0033. Se aplicó en este orden: 0030, 0032, 0033, la app y, al final, 0031 (`supabase/APLICAR.md`, secciones 16 y 17).

### Qué quedó

- **Separación anulada y captura tardía.** Si otro celular manda algo de la parvada nueva después de que se anuló su separación, la separación vuelve a valer y el responsable lo ve en «Datos distintos». Da lo mismo en qué orden llegue cada cosa. Antes esas aves contaban dos veces o la parvada quedaba oculta.
- **Mortalidad acumulada:** ya no sale de más cuando a la parvada que regresa le habían entrado aves de fuera.
- **Sin señal:** las bitácoras de varios días ya no se restan dos veces a media descarga, y una vacuna aplazada deja de salir vencida en Hoy y Parvadas. Una vacuna no se aplaza a más de 180 días: el formulario lo dice.
- **Captura:** «Revisa y envía» dice parvada, tipo y destino; el aviso de menos aves dice cuántas hembras o machos calcula la app; una salida de vehículo a medias se abre en el regreso. Al dejar una parvada en 0 siempre se ofrece cerrarla.
- **Informe y tableros:** las vacunas de una parvada cerrada siguen en sus semanas; un lote que nació sin fecha cuenta igual en los dos; un producto o corral con otro nombre no sale como cambio después de la firma. En celular, Indicadores empieza plegado, salvo lo que tiene una alerta crítica.
- **Bodega:** si falla el envío de un conteo no se pierde lo último que se escribió. Se descarta en Por enviar y se abre desde Capturar.
- **Administración:** el límite propio de un centro se puede quitar, y ligar un nombre que otra persona ya ligó pregunta antes.
- **Letra grande:** el detalle de parvada, la barra de arriba y las pestañas de Administración ya no se cortan ni tapan lo que se captura.

### Cómo se comprobó

- 850 historias al azar en la base local, con separaciones anidadas, juntas, cierres, anulaciones y reenvíos en cualquier orden: solo se rechazaron las anulaciones que no procedían, ningún ave de más o de menos, y las mismas aves en la vista y en el informe. La misma prueba sin la migración 0033 sí falla.
- Las pruebas de la app publicada, con 0030, 0032 y 0033 puestas: pasan 577 de 578. La que no pasa espera el cálculo anterior de la mortalidad, con una separación que no tiene su captura.

### Supuestos

- No regresan a una parvada más aves de las que habían salido de ella; las de más son nuevas.
- Un lote que nació sin fecha anotada cuenta en la de nacedora o, si no hay, en la de carga.
- De una parvada cerrada cuentan las vacunas que tocaban antes del día del cierre.

### Preguntas para Murlota

1. Si se anula un cierre hecho por error, ¿los días en que la parvada estuvo cerrada deben contar como faltantes? Hoy cuentan.
2. Una bitácora sin mortalidad anotada cuenta como 0 muertes. ¿Está bien, o debe decir «Sin dato»?
3. ¿La bodega queda contada con la mitad de sus productos?
4. ¿Compras necesita una pantalla con las existencias de cada centro?

### Pendiente

- Si después de anular la separación ya se contó la parvada de origen, hay que juntar la nueva con la fecha de la separación. El aviso lo dice; la app no lo hace sola.
- Al firmar encima de un «No» de otro celular no se puede enseñar el comentario anterior; solo se avisa que existe.
- Probar en un celular de gama de entrada, en Safari y con lector de pantalla.

---

## Centros y Mando · Pendientes del centro (26 de diciembre de 2026)

**Publicado el 26 de diciembre de 2026** (PR 18). Cambia la base con la migración 0034, ya aplicada. Fue primero la base y después la app (`supabase/APLICAR.md`, sección 18). Cubre RF-CEN-16 y RF-CEN-17, menos el aviso fuera de la app.

### Qué quedó

- **En Centros:** una lista de lo que falta, lo que hay que enviar y lo que hay que arreglar, con foto opcional, urgente o no, a quién le toca y cuántos días lleva abierto. Se agrega y se cambia sin señal.
- **En Mando → Pendientes:** la lista de todos los centros, con filtros. Compras entra viendo lo suyo. Dirección, MVZ y Compras los cambian; quien administra la app solo los ve.
- **Historia:** cada cambio y cada nota quedan con quién y cuándo. Nadie edita ni borra. Si dos personas cambian lo mismo sin señal, queda lo último que pasó, llegue en el orden que llegue.
- **Solicitudes de insumos (R-24):** entran solas a la lista y le tocan a Compras.
- **Por enviar:** si el servidor rechaza un pendiente, dice por qué y se puede enviar otra vez, enviar sin la foto o descartar.
- **Demostración y Ayuda:** Veranda trae cinco pendientes abiertos y dos cerrados con historia; CDMX, uno por enviar. Ayuda explica cómo avisar que falta algo y en qué se distingue de «Por enviar».

### Cómo probarlo

1. En modo demostración, entra como Efraín (campo, Veranda). En Más, abre «Pendientes del centro» y agrega uno.
2. Entra como Noemí (Compras). En Mando → Pendientes, ábrelo y toca «Marcar en camino».
3. Entra como Graciela (responsable, Veranda): debe decir en camino y mostrar quién lo cambió.
4. Pruebas de datos y permisos: `npx vitest run supabase/tests/permisos.pendientes.test.ts tests/offline.pendientesCentro.test.ts tests/demo.pendientes.test.ts tests/mando.pendientes.test.tsx`.

### Supuestos

- El personal de campo agrega pendientes y notas, pero no cambia el estado, la prioridad ni a quién le toca.
- Comercial, Administración y Formación no ven la lista.
- Compras dice qué va en camino. Logística, solo en los centros que tiene asignados.
- A quién le toca se propone según el tipo: material a Compras, envíos a Logística, salud de las aves al MVZ y lo demás al centro. Quien lo anota puede cambiarlo.
- Las solicitudes de insumos que ya existían entran abiertas, porque nadie registró si llegaron.
- No hay campo de destino en lo que se envía: se escribe en el texto.
- El exporte nocturno no lleva los pendientes: son texto libre, y el exporte está apagado.

### Preguntas para Murlota

1. **Dirección:** ¿el personal de campo puede agregar pendientes? Hoy sí, sin cambiar el estado.
2. **Dirección:** ¿quién lleva las cosas al centro? Logística solo ve los centros que tiene asignados.
3. **Dirección:** ¿Administración y Comercial deben ver la lista? Hoy no.
4. **Dirección:** ¿basta con verlo en la app? El requisito pide un aviso y todavía no hay correo ni WhatsApp para esto.
5. **Veranda:** ¿lo que se envía va siempre a CDMX?
6. **MVZ:** ¿lo de salud de las aves le toca primero? ¿Cómo se le avisa algo urgente? Hoy la app pide llamarle.

### Pendiente

- Aviso por correo o WhatsApp de lo urgente (H-050).
- Pasar a los originales del Brain los cambios de docs/02, 04, 05 y el backlog.
- Probar en un celular de gama de entrada: modo avión, letra grande, agregar con foto y volver la señal.

---

## Centros y Mando · Avisos dentro de la app (26 de diciembre de 2026)

**Publicado el 26 de diciembre de 2026** (PR 18). Cambia la base con la migración 0035, ya aplicada después de la 0034 (`supabase/APLICAR.md`, sección 19). Cubre RF-AVI-01 para el personal; la bandeja de los clientes llega con el portal. En la misma rama va el mapa de la red (RF-MAN-01), que no cambia la base.

### Qué quedó

- **Campana** en la barra de Centros y en el menú de Mando, con el número de avisos nuevos.
- **Página Avisos** en cada espacio, con Nuevos y Anteriores de los últimos 14 días. Cada renglón lleva a su pantalla, y verla los marca como vistos.
- **Qué avisa:** alertas abiertas; pendientes urgentes, los que le tocan al rol y lo que otra persona cambió o anotó en uno propio; informe listo para firmar, firmado y sin firmar; datos distintos; nombres de productos por ligar. A cada rol, solo lo suyo (tabla en docs/04, sección 5.4).
- **No se guardan avisos:** se calculan de lo que ya existe, con los permisos de quien pregunta. Solo se guarda hasta cuándo vio cada quien.
- **Sin señal,** Centros enseña la última lista y de cuándo es. Lo que se vio sin señal se marca al volver.
- **Ayuda:** un tema corto en cada espacio. El recorrido no cambia.

### Cómo probarlo

1. En modo demostración, entra como Graciela (responsable, Veranda) y toca la campana de Hoy.
2. Entra como Lucía (Dirección): la campana está en el menú de Mando.
3. Automáticas: `npx vitest run supabase/tests/permisos.avisos.test.ts tests/avisos.test.tsx tests/demo.mando.test.ts`.

### Supuestos

- Una alerta y un dato distinto también le avisan a quien capturó: los encuentra la app, no son algo que esa persona hizo.
- Un pendiente que le toca al centro le avisa al responsable, no a campo. Lo urgente le avisa a todos los que ven pendientes.
- Comercial, Administración, Formación y quien solo administra la app no reciben avisos: no se les pone la campana.
- Poco alimento avisa una vez al día mientras siga.
- «Muchos» son más de 3 del mismo tema y centro: van en un renglón.
- La campana no sale en las pantallas con flecha: ahí el lugar es del título.
- La lista se vuelve a pedir al abrirla y, al cambiar de pantalla, si tiene más de 5 minutos.

### Lo que todavía no hace

- No avisa por «rutinas sin capturar»: ese cálculo se hace en Mando y no en la base. Sigue en Alertas y en Red.
- Los datos distintos solo se revisan en Centros, así que un MVZ que solo entra a Mando no los ve en su campana.
- No manda nada fuera de la app: correo y WhatsApp son RF-AVI-02 y RF-AVI-03.

### Preguntas para Murlota

1. **Dirección:** ¿quiere un aviso cada vez que un centro firma su informe, o solo cuando falta una firma?
2. **MVZ:** ¿los datos distintos también le deben llegar en Mando?
3. **Dirección:** ¿campo debe recibir los pendientes que le tocan al centro, o basta con el responsable?

### Pendiente

- Revisarlo en un celular de gama de entrada y con letra al 200 %. En un navegador ya se revisó, a 360 y 1280 px y con datos inventados.
- Pasar a los originales del Brain los cambios de docs/02, 04 y 05.

---

## Portal de clientes · Primera parte (26 de diciembre de 2026)

**Aplicada en la base el 26 de diciembre de 2026:** las migraciones 0036 y 0037 y la función `admin-usuarios` (`supabase/APLICAR.md`, sección 20). La app se publica con esta parte. Cubre RF-POR-02, RF-POR-14 y RF-CEN-18, y de RF-POR-01 y RF-POR-09 lo que toca a productores. **El portal está cerrado** y no hay aviso de privacidad publicado: no entra ningún cliente.

### Qué quedó

- **Mando → Clientes,** para los roles de toda la red: alta y edición de clientes, granjas, visitas y capacitaciones. Avisa si ya hay un cliente con nombre parecido.
- **Cuentas del portal,** en la ficha de cada cliente: alta con contraseña temporal, agregar a quien ya tiene cuenta, contraseña nueva, desactivar y quitar. Solo quien administra la app. En Administración → Usuarios ya no salen quienes solo son clientes.
- **Apertura del portal,** solo Dirección: publicar el aviso de privacidad, y abrir o cerrar el portal y a cada cliente. Sin aviso no se abre ni se dan de alta clientes.
- **Portal,** en «usted»: aviso de privacidad por aceptar, Mi granja para productores, un saludo para los demás y Cuenta. Abre sin señal con lo último que se supo.
- **Permisos:** un cliente no lee tablas del portal; recibe una lista cerrada de datos de su organización. Las pruebas recorren todas las tablas y todas las funciones del portal.
- **Demostración:** Teresa (productora, con su granja) y Beatriz (socia), con un aviso de ejemplo. Solo ahí el portal empieza abierto.

### Cómo probarlo

1. En modo demostración, entra como Teresa: acepta el aviso y mira Mi granja.
2. Entra como Ernesto (administra la app): en Clientes, da de alta un cliente, su granja y su cuenta. Copia la contraseña temporal.
3. Entra como Lucía (Dirección): en Clientes → Apertura del portal, abre a ese cliente. Después entra con su correo y su contraseña temporal.
4. Como Lucía, cierra el portal y vuelve a entrar como Teresa: ya no pasa.
5. Automáticas: `npx vitest run supabase/tests/permisos.portal.test.ts supabase/tests/permisos.portalGranjas.test.ts tests/demo.portal.test.tsx tests/portal.inicio.test.tsx tests/clientes.test.tsx tests/clientes.cuentas.test.tsx`.

### Supuestos

- Quien tiene un rol interno vigente no entra al portal, aunque también sea cliente.
- El cliente ve todas sus granjas, también una inactiva. No ve el número de aves de cada visita ni cómo califica el equipo a su granja.
- En la app, el paquete, las aves entregadas y la fecha de entrega son obligatorios: una granja se registra cuando ya se entregó.
- A la primera cuenta de un cliente se le propone el rol Administrador; a las demás, Usuario. Para cambiarlo hay que quitarla y volver a agregarla.
- Sin fecha de nacimiento de las aves no se muestra edad.
- Mi granja no se guarda en el celular: sin señal, el portal abre y dice que los datos aparecen cuando vuelva.

### Preguntas para Murlota

1. **Dirección:** ¿quién aprueba el texto del aviso de privacidad? Sin él, el portal no se puede abrir.
2. **Dirección:** ¿Comercial debe poder crear cuentas de clientes? La matriz de docs/02 dice que sí; hoy las crea quien administra la app.
3. **MVZ:** ¿qué plan de vacunas pueden ver los clientes? Mientras no lo apruebe, no se muestran.
4. **Dirección:** ¿Formación debe registrar visitas y capacitaciones? Hoy no entra al Mando.
5. **Dirección:** ¿quién atiende a un cliente que pide ver, corregir o borrar sus datos? El aviso debe decirlo (RNF-08).

### Pendiente

- **Revisarlo en un celular de gama de entrada,** a 360 px y con letra muy grande: el aviso largo, Mi granja, Cuenta, la contraseña temporal, la ficha del cliente y la apertura. Hasta ahora solo tiene pruebas automáticas.
- La segunda parte agrega la pantalla con la que el MVZ aprueba las vacunas, el texto neutro de Entrar y dónde ven Responsable y Logística a las granjas de su centro.
- Pasar a los originales del Brain los cambios de docs/02, 04, 05 y 08.

---

## Portal de clientes · Segunda parte (26 de diciembre de 2026)

**Migraciones 0038 a 0041 aplicadas el 26 de diciembre de 2026; la app se publica con ellas** (`supabase/APLICAR.md`, sección 21). La función `admin-usuarios` no cambia. Cubre RF-POR-03 a RF-POR-08, RF-MAN-05 y RF-ADM-03; de RF-POR-01, RF-POR-09, RF-POR-12, RF-AVI-01 y RF-BRA-01, lo que se dice abajo. El portal sigue cerrado.

### Qué quedó

- **Biblioteca:** en Mando → Clientes se agregan manuales, formatos, videos y preguntas frecuentes, para qué clientes y qué paquetes, y se publican o se retiran. El cliente los busca, los abre y guarda los PDF para leerlos sin señal.
- **Incidencias:** el cliente reporta un problema en tres pasos, con fotos sin ubicación, y recibe un folio. El equipo contesta, deja notas internas y cambia el estado. El cliente cierra el caso y puede calificarlo.
- **Solicitudes y cotizaciones:** catálogo sin precios, solicitud con folio, cotización de Administración, aceptación del administrador del cliente, y programar y entregar. Los montos viven solo en `finanzas`.
- **Mi centro:** un socio ve por semana las cifras de su centro que Dirección le enciende, con el informe ya firmado.
- **Centros → Más → Clientes:** logística contesta los casos de entregas de las granjas de su centro y programa sus solicitudes. El responsable los ve.
- **Vacunas para clientes:** el MVZ las muestra o las oculta en Apertura del portal.
- **Avisos:** la campana le dice a cada quien cuántos casos y solicitudes le toca atender. El portal le dice al cliente «Le respondieron».
- **Barra del portal:** Inicio, Biblioteca, Incidencias y Solicitudes. Cuenta se abre desde Inicio.
- **Entrar y las pantallas de error** ya no hablan de «tu centro»: sirven igual para el equipo y para un cliente.
- **Demostración:** Paulina (Comercial) es nueva. Teresa tiene documentos, tres casos y una solicitud cotizada, con importes inventados. Beatriz ve las semanas de CDMX.

### Cómo probarlo

1. En modo demostración, entra como Teresa y acepta el aviso. Abre la Biblioteca y guarda el PDF; reporta un problema desde «Algo pasa con mis aves»; en Solicitudes, acepta la cotización.
2. Entra como Paulina (Comercial): en Clientes, contesta el caso y programa la solicitud. No ve los montos.
3. Entra como Héctor (Administración): en Solicitudes ve la cotización con sus montos.
4. Vuelve a entrar como Teresa: Inicio dice «Le respondieron».
5. Entra como Beatriz: abre una semana de Mi centro. La que no tiene informe firmado lo dice.
6. Automáticas: `npx vitest run supabase/tests/permisos.portalBiblioteca.test.ts supabase/tests/permisos.portalIncidencias.test.ts supabase/tests/permisos.portalSolicitudes.test.ts supabase/tests/permisos.portalMiCentro.test.ts supabase/tests/permisos.avisosClientes.test.ts tests/portal.biblioteca.test.tsx tests/clientes.biblioteca.test.tsx tests/incidencias.clientes.test.tsx tests/solicitudes.test.tsx tests/portal.miCentro.test.tsx tests/demo.clientes.test.ts`.

### Supuestos

- **Biblioteca:** un PDF subido no se cambia ni se borra; para corregirlo se sube otra versión. La versión nueva no baja sola al celular: el cliente la guarda otra vez. Una granja inactiva no cuenta para ver los documentos de su paquete.
- **Incidencias:** Comercial atiende todas, y es la única en equipo, calidad y seguridad. Solo el cliente cierra su caso. Cada organización sube hasta 60 fotos en 24 horas.
- **Contestar en Centros pide señal,** porque no es una captura. Lo escrito se queda en el celular, también al salir de la cuenta, y se envía con un toque cuando vuelve. Los casos y las solicitudes no se guardan en el celular, porque traen datos de clientes.
- **Solicitudes:** cotiza Administración, porque los montos viven en `finanzas`. Cada importe es el del renglón completo, con impuestos. Se entrega solo lo que ya se programó.
- **Proveedor recomendado:** el cliente lo ve solo si Murlota no vende el producto.
- **Mi centro:** 8 semanas. La semana en curso no sale. Las cifras se calculan al momento: si después de la firma llega o se corrige una captura de esa semana, el socio ve la cifra nueva, no la firmada, y nada se lo señala.
- **Avisos:** Formación y quien solo administra la app no reciben ninguno.

### Lo que todavía no hace

- Avisar por WhatsApp o correo, ni avisar al cliente con la app cerrada (RF-AVI-03).
- Recibir videos en un caso: la app no les puede quitar la ubicación.
- Tomar los documentos de Drive: se suben a mano.
- Que Comercial levante un caso o una solicitud a nombre de un cliente.
- Mostrar la evidencia de la entrega.
- En Mi centro, el cumplimiento de todas las rutinas y las solicitudes de abasto.
- Mis pedidos para empresas y Mi programa para gobiernos y fundaciones: están en la tercera parte.

### Preguntas para Murlota

1. **Dirección:** ¿en cuántas horas se debe dar la primera respuesta en cada categoría? (P-022) Se pone en la app; mientras no esté, no se marca ningún caso como tarde.
2. **Dirección:** ¿quién atiende los casos de equipo, calidad y seguridad? Hoy, Comercial.
3. **Dirección:** ¿quién cotiza? Hoy, Administración. Si fuera Comercial, tendría que ver los montos.
4. **Administración:** ¿los importes de una cotización van con impuestos? ¿Hacen falta descuentos o anticipos?
5. **Comercial y Compras:** ¿qué productos entran al catálogo, qué tipo de cliente ve cada uno y a qué proveedor se recomienda en lo que Murlota no vende?
6. **Dirección:** ¿qué datos de su centro ve cada socio, según su acuerdo? ¿Un socio nuevo puede ver las semanas firmadas antes de que llegara? Hoy sí.
   **Antes de encenderle datos a un socio:** si llega una captura después de la firma, ¿ve la cifra nueva (hoy), la del día de la firma, o la nueva con una nota de que cambió?
7. **Dirección, MVZ y Comercial:** ¿qué documentos se publican primero y quién aprueba cada uno?
8. **Dirección:** una respuesta a un cliente que alguien de Centros escribió y no envió se queda en ese celular al salir, para no perderla; otra cuenta no la ve en la app. ¿Se queda así o se borra al salir?

### Pendiente

- **Comprobar en Supabase real** lo que las pruebas no alcanzan: el tamaño y el tipo de archivo que aceptan los dos espacios de archivos, y quién puede bajarlos (`supabase/APLICAR.md`, sección 21.6).
- **Revisarlo en un celular de gama de entrada,** a 320 y 360 px y con letra muy grande: la barra de cuatro botones, las fotos de un caso, los PDF guardados sin señal y la cotización. Hasta ahora solo tiene pruebas automáticas.
- Antes de abrir el portal: aviso de privacidad aprobado, documentos, catálogo, tiempos objetivo y lo que ve cada socio.
- Pasar a los originales del Brain los cambios de docs/02, 03, 04, 05 y 08.

---

## Portal de clientes · Tercera parte (26 de diciembre de 2026)

**Migraciones 0042 y 0043 aplicadas el 26 de diciembre de 2026; la app se publica con ellas** (`supabase/APLICAR.md`, sección 22). La función `admin-usuarios` no cambia. Cubre RF-POR-10, RF-POR-11 y RF-MAN-07, y lo que faltaba de RF-POR-01. El portal sigue cerrado.

### Qué quedó

- **Mis pedidos (empresas):** la próxima entrega, sus pedidos recurrentes y cada entrega con lo que recibió, fotos y de dónde viene el huevo. Desde ahí reporta un problema o pide un cambio.
- **Mi programa (gobiernos y fundaciones):** avance contra metas, municipios, granjas con aves a los 6 y 12 meses, capacitaciones y documentos. Todo en conteos.
- **Mando → Clientes → Pedidos:** entregas atrasadas, de hoy y de los próximos 14 días, y los pedidos. Sin montos.
- **Mando → Clientes → Programas:** los programas con sus beneficiarios, capacitaciones y documentos, y el seguimiento de todas las granjas de clientes.
- **Centros → Más → Clientes → Entregas:** logística registra las entregas de su centro; el responsable las ve.
- **Demostración:** Ofelia (empresa) tiene dos pedidos, con una entrega atrasada, una para hoy y una que cambió de fecha. Damián (gobierno) tiene un programa que ya se mide a los 6 meses y todavía no a los 12.

### Cómo probarlo

1. En modo demostración, entra como Ofelia y acepta el aviso: mira la próxima entrega y abre la que trae la nota del huevo azul.
2. Entra como Rocío (logística de CDMX): en Más → Clientes → Entregas, registra la atrasada con una foto y una recepción de acopio.
3. Vuelve a entrar como Ofelia: la entrega ya sale, con la comunidad y sin el productor.
4. Entra como Damián: mira el avance, los municipios y las granjas con aves, y abre el documento.
5. Entra como Paulina (Comercial): en Clientes → Programas, crea un programa y pega dos beneficiarios.
6. Automáticas: `npx vitest run supabase/tests/permisos.portalPedidos.test.ts supabase/tests/permisos.portalProgramas.test.ts tests/pedidos.test.tsx tests/programas.test.tsx tests/portal.inicio.test.tsx tests/clientes.test.tsx tests/demo.clientes.test.ts`.

### Supuestos

- **Pedidos:** los crean Comercial y quien administra la app. Para cambiar uno, el cliente abre un caso administrativo.
- **Entregas:** las fechas se calculan al leer. Los días en pausa no dejan entregas atrasadas, y al cambiar los días de un pedido la cuenta de lo atrasado empieza de nuevo. Una entrega se cambia a un día de los próximos 14, los que muestra la lista. Una entregada se corrige hasta 7 días después de registrarla; ya no se cancela ni se cambia de fecha.
- **Origen:** la empresa ve comunidad, municipio y estado. El nombre de la productora es solo para el equipo.
- **Registrar una entrega pide señal,** porque no es una captura de rutina.
- **Beneficiarios:** solo clave del padrón, municipio y granja. Uno dado de baja no cuenta en ninguna cifra. Su granja se da de alta en la ficha del gobierno o la fundación, sin nombres de personas. Ese cliente no recibe la lista de granjas: al reportar un problema, la app no le pregunta en cuál.
- **6 y 12 meses:** cuenta la visita con aves contadas más cercana, de 1 mes antes a 2 después, presencial o remota. En el portal, la cifra sale con 5 granjas medidas o más, y los municipios con menos de 3 beneficiarios van juntos.

### Lo que todavía no hace

- Firma de quien recibe.
- Avisar de una entrega atrasada o que cambió de fecha, registrar una entrega sin señal y guardar en PDF el avance de un programa: están en la cuarta parte.

### Preguntas para Murlota

- **P-053 · Dirección:** ¿se le puede decir a una empresa el nombre de la productora? Hoy ve comunidad, municipio y estado.
- **P-054 · Dirección:** ¿qué datos de los beneficiarios permite guardar y mostrar cada convenio?
- **P-055 · Comercial y Compras:** ¿quién entrega los pedidos de empresas que no salen de CDMX? Un pedido sin centro solo lo registran Comercial y Compras.
- **P-056 · MVZ y Comercial:** ¿los 6 y 12 meses se miden solo con visita presencial, o también remota? Hoy cuentan las dos.
- **P-057 · Dirección y Comercial:** si a un beneficiario se le da de baja porque se quedó sin aves, ¿debe seguir contando en la medición? Hoy una baja no cuenta.

### Pendiente

- **Comprobar en Supabase real** el tamaño y el tipo de archivo del bucket `programas`, y quién puede bajar las fotos y los documentos (`supabase/APLICAR.md`, secciones 22.4 y 22.6).
- **Revisarlo en un celular de gama de entrada,** a 320 y 360 px y con letra muy grande: las pestañas de Clientes, el registro de una entrega, Mis pedidos y Mi programa. Hasta ahora se probó en el navegador de la computadora a 360 px y con letra al 200 %, sin subir archivos.
- Antes de abrirlo a una empresa o un gobierno: productos de huevo en el catálogo, sus pedidos o su programa, y la respuesta a P-053 y P-054.
- Pasar a los originales del Brain los cambios de docs/02, 03, 04 y 05.

---

## Portal de clientes · Cuarta parte (26 de diciembre de 2026)

**Aplicada en el piloto el 26 de diciembre de 2026; la app se publica con ella.** Es la migración 0045 (`supabase/APLICAR.md`, sección 23). Ninguna función del servidor cambia. Cubre RF-AVI-01 para clientes, RF-ACC-12 y RF-ACC-13 en el portal, y las entregas sin señal de RF-POR-10. El portal sigue cerrado.

### Qué quedó

- **Campana del cliente:** lo de los últimos 30 días, según su tipo: respuestas a sus casos, cambios en sus solicitudes y entregas, visitas y documentos nuevos. Cada aviso abre su pantalla. Ninguno lleva montos.
- **Campana del equipo:** Comercial, Compras y la logística de cada centro ven las entregas a clientes de hoy y las atrasadas.
- **Entregas sin señal en Centros:** logística las registra con fotos y salen solas al volver la señal. Si otra persona ya registró, movió o canceló la misma, no se encima: dice por qué, y se corrige o se descarta. Si el pedido cambió antes de que llegara una entrega ya hecha, sí entra. Esa revisión también protege las que se registran en el Mando.
- **Recorrido y Ayuda del portal:** 4 o 5 pasos según el tipo de cliente, dudas por pantalla y cómo instalar la app. La Ayuda se abre desde Inicio.
- **Mi programa** se imprime o se guarda en PDF, con todos los municipios y capacitaciones.
- **Arreglos:** la solicitud dice de qué granja es. El MVZ lee el plan de vacunas antes de mostrarlo a los clientes. Las pestañas de Clientes van en un renglón. Si se pierde la respuesta de un mensaje y después cambia el texto, la app revisa si el primero llegó.

### Cómo probarlo

1. En modo demostración, entra como Teresa (productora) y acepta el aviso: empieza el recorrido. Al terminar, abre la campana, y luego Ayuda, al final de Inicio.
2. Entra como Ofelia (empresa): la campana trae una entrega que cambió de fecha.
3. Entra como Rocío (logística de CDMX): la campana dice cuántas entregas faltan por registrar. En Más → Clientes → Entregas, quita la señal, registra la de hoy con una foto y mírala en Por enviar. Al volver la señal sale sola.
4. Entra como Damián (gobierno): en Inicio, toca «Imprimir o guardar PDF».
5. Entra como Ramiro (MVZ): en Clientes → Apertura del portal, lee el plan de vacunas.
6. Automáticas: `npx vitest run supabase/tests/permisos.portalAvisos.test.ts supabase/tests/permisos.avisosClientes.test.ts supabase/tests/permisos.portalPedidos.test.ts tests/portal.cierre.test.tsx tests/avisosPortal.test.tsx tests/ayudaPortal.test.tsx tests/offline.entregas.test.ts tests/offline.integracion.test.ts`.

### Supuestos

- **Avisos del cliente:** se calculan al abrir y piden señal. Salen 50 cuando mucho. Que la cotización está lista solo le llega al administrador de la organización.
- **La campana** sale en las secciones del portal, no en las pantallas con flecha, igual que en Centros.
- **Entregas por registrar:** van en un solo renglón, que cuenta como nuevo cada día que toca una entrega.
- **En el celular de logística** se guardan las entregas por hacer de su centro, con el nombre del lugar y sus indicaciones. Hay que abrir la lista una vez con señal antes de salir.
- **Si dos personas registran la misma entrega,** gana la primera que llega a la base. También si una la canceló y la otra sí la entregó: quien la entregó lo confirma después de ver la nota.
- **Una entrega cancelada o movida que vuelve a su fecha** le avisa al cliente «Sí habrá entrega», una sola vez. Cambiarle otro dato no avisa.
- **Sin señal,** el origen del huevo se escribe a mano: las recepciones de acopio no se guardan en el celular.

### Lo que todavía no hace

- Avisar al cliente por correo o WhatsApp.
- Registrar entregas sin señal desde el Mando, ni imprimir desde ahí el avance de un programa.
- Que Comercial abra un caso o una solicitud a nombre de un cliente, y quitar el aviso de una cotización al vencer: están en «Clientes · Atención a quien llama o escribe».
- Recordar el recorrido en otro celular: ahí vuelve a salir, igual que al equipo.

### Preguntas para Murlota

- **P-058 · Dirección:** ¿está bien que el celular de logística guarde el lugar y las indicaciones de las entregas por hacer? Sin eso no se pueden registrar sin señal.
- **P-059 · Comercial:** si un cliente llama por teléfono, ¿Comercial debe poder abrir el caso o la solicitud a su nombre? ¿Qué debe ver el cliente en ese caso?
- **P-060 · Administración:** cuando una cotización está por vencer o ya venció, ¿se le avisa al cliente?

### Pendiente

- **Aplicar 0045 y publicar la app,** en ese orden (`supabase/APLICAR.md`, sección 23).
- **Revisarlo en un celular de gama de entrada,** a 320 y 360 px y con letra muy grande: la campana, el recorrido, la Ayuda y una entrega registrada en modo avión con fotos. Hasta ahora solo tiene pruebas automáticas.
- **Revisar en papel** o en un PDF el avance de un programa.
- Pasar a los originales del Brain los cambios de docs/02, 03, 04, 05 y 08.

---

## Clientes · Atención a quien llama o escribe (26 de diciembre de 2026)

**Aplicada en el piloto el 26 de diciembre de 2026; la app se publica con ella.** La migración 0046 va después de 0045 y antes de la app (`supabase/APLICAR.md`, sección 24): sin ella, la app nueva no puede cargar Incidencias ni Solicitudes. Ninguna función del servidor cambia. Cubre lo que faltaba de RF-POR-04, RF-POR-06, RF-POR-07 y RF-MAN-05, y dos avisos de RF-AVI-01. El portal sigue cerrado.

### Qué quedó

- **Registrar un caso** (Mando → Clientes → Incidencias): qué cliente, su granja, cómo llegó (llamada, WhatsApp, visita o correo), de qué se trata, qué contó y si es urgente. Comercial registra de todo; el MVZ, lo sanitario y de producción; Administración, lo administrativo.
- **Registrar una solicitud** (Mando → Clientes → Solicitudes): Comercial y Compras, con el mismo catálogo y las mismas reglas que el cliente.
- **Mismo camino que lo del cliente:** folio, a quién le toca y reloj de respuesta. Si se pierde la respuesta y se reintenta, no se duplica.
- **Lo que ve el cliente:** que Murlota lo registró a su petición y por qué medio, sin el nombre de quien lo hizo, y un aviso en su campana.
- **Cotización vencida:** sirve hasta el día de su fecha. Después, el portal lo dice y el administrador del cliente puede pedir otra; el equipo ve la marca en la lista. En su campana, el aviso de «está lista» cambia por el de «ya no está vigente».
- **Arreglos en Centros y entregas:** «Se envía sola» solo sale sin señal. Una foto que ya llegó no se manda dos veces. En «Por enviar», lo de otra persona se cuenta aparte: lo que espera, lo que no se aceptó y lo que quedó a medias. «Enviar sin foto» pregunta antes de borrar la foto.
- **Demostración:** Teresa tiene un caso que contó por teléfono y una solicitud ya aceptada. Beatriz tiene una solicitud que pidió por WhatsApp, con la cotización vencida.

### Cómo probarlo

1. En modo demostración, entra como Paulina (Comercial). En Clientes → Incidencias, toca «Registrar un caso», elige «Granja Ejemplo Los Mezquites» y «Llamada», y guárdalo. Se abre el caso, y su primer mensaje se firma «Cliente, por teléfono».
2. En Solicitudes, mira «La cotización venció» y registra otra con «Registrar una solicitud».
3. Entra como Teresa y acepta el aviso: el caso sale como registrado a su petición. Contéstalo.
4. Entra como Beatriz (socia): en Solicitudes, abre la vencida y toca «Pedir una cotización nueva». Vuelve a entrar como Paulina: ahora dice «El cliente pide una cotización nueva».
5. Entra como Ramiro (MVZ): en «Registrar un caso» solo puede elegir lo que él atiende.
6. Automáticas: `npx vitest run supabase/tests/permisos.atencion.test.ts supabase/tests/permisos.portalAvisos.test.ts tests/incidencias.clientes.test.tsx tests/solicitudes.test.tsx tests/pedidos.test.tsx tests/pendientes.test.tsx tests/demo.clientes.test.ts`.

### Supuestos

- **Para quién:** solo clientes dados de alta y activos, y con el aviso de privacidad publicado. Su portal puede estar cerrado.
- **El primer mensaje cuenta como del cliente,** aunque lo escriba el equipo. Por eso el caso sale «sin contestar» hasta que alguien responde, también en la campana de quien lo registró.
- **Gobiernos y fundaciones:** lo suyo se registra sin granja, porque a ellos no se les dice cuál es.
- **Que una cotización venza no cambia el estado de la solicitud.** Administración retira la vencida y manda otra.
- **Aceptar una cotización** sigue siendo solo del administrador del cliente, en su portal.

### Lo que todavía no hace

- Anotar que un cliente aceptó por teléfono. Mientras su portal esté cerrado, una solicitud se puede registrar y cotizar, pero nadie puede aceptarla.
- Poner fotos al registrar un caso: se agregan al contestar.
- Registrar desde Centros o sin señal. La logística de un centro contesta los casos de entregas, pero no los registra.
- Avisar en la campana del equipo cuando una cotización vence o el cliente pide otra: se ve en la lista de Solicitudes.

### Preguntas para Murlota

P-059 y P-060 siguen abiertas: lo de arriba es una propuesta para verla funcionando y decidir.

- **P-061 · Dirección:** si un cliente acepta una cotización por teléfono, ¿el equipo lo puede anotar? ¿Quién, y con qué comprobante? Hoy solo acepta el administrador del cliente en la app.
- **P-062 · Dirección y Comercial:** ¿la logística de un centro debe poder registrar los casos de entregas de sus clientes?
- **P-063 · Comercial y Administración:** ¿quieren un aviso en la campana cuando un cliente pide una cotización nueva?

### Pendiente

- **Aplicar 0045 y 0046, y después publicar la app** (`supabase/APLICAR.md`, secciones 23 y 24).
- **Revisarlo en un celular de gama de entrada,** a 320 y 360 px y con letra muy grande: los dos formularios, la marca de vencida y la solicitud en el portal. Hasta ahora solo tiene pruebas automáticas.
- Pasar a los originales del Brain los cambios de docs/01, 02, 03, 04 y 05.

---

## Mando · Abasto (26 de diciembre de 2026)

**Aplicada en el piloto el 26 de diciembre de 2026; la app se publica con ella.** Primero va la migración 0047 y después la app (`supabase/APLICAR.md`, sección 25); si la app sale antes, la pantalla dice «Todavía no está listo». Ninguna función del servidor cambia. Cubre RF-MAN-06 y casi todo H-042.

### Qué quedó

- **Qué pedir:** por producto y por centro, para cuatro semanas, en kilos y en bultos. Dice cuánto usa al día, para cuántas aves, con cuántos días de datos y de cuándo es el conteo.
- **Sale solo de lo que registró cada centro:** el alimento, de lo que come un ave según sus bitácoras, por las aves que hoy comen esa etapa; lo demás, de la diferencia entre sus conteos.
- **Faltan datos:** donde no alcanza, dice qué falta y no pone ninguna cantidad.
- **Avisa cuando la cuenta puede fallar:** si acaban de corregir las aves de una parvada, no pone cantidad hasta tener 7 días con las aves corregidas; si la última semana comieron distinto, dice a cuánto saldría el día; y si una parvada activa lleva una semana sin alimento anotado, dice que quizá hay que cerrarla.
- **Vacunas:** aves por vacunar en cuatro semanas, según el calendario de las parvadas que ya existen. Los frascos los escriben el MVZ o Compras: la app no sabe cuántas dosis trae cada uno, y lo dice.
- **También se ven,** sin sumarse a la propuesta, lo que piden los centros y lo que aceptaron los clientes; y las existencias de cada centro con la fecha de su conteo.
- **Compras** cambia la cantidad, pone una nota y marca «Ya pedí» o «Ya llegó». Lo que va en camino se descuenta solo cuando el centro registra la entrada. Si el centro contó después de marcarlo, el renglón lo dice y trae «Ya llegó». El formulario avisa que marcar algo en camino quita la cantidad cambiada.
- **Lo que sobra** en un centro se dice una vez por producto, para toda la red.
- **Días de alimento** de cada centro: salen de las mismas cifras que la propuesta, con el alimento que se acaba primero a la vista.
- **Rapidez:** solo lee el periodo que usa. Con cinco centros y dos años de datos inventados (33,430 capturas), en la base local de las pruebas pasó de 23.4 a 1.1 segundos. En el piloto falta medirlo.
- **Papel y archivo:** la lista se imprime, se guarda en PDF o se descarga en CSV. Sin montos.
- **Quién entra:** Dirección, MVZ, Compras, Administración y quien administra la app. Comercial ya no ve esa opción en el menú.
- **Demostración:** Veranda tiene ingredientes por pedir, uno en camino y otro con la cantidad cambiada, y hay una solicitud aceptada de una clienta.

### Cómo probarlo

1. En modo demostración, entra como Noemí (Compras) y abre Abasto. Abre un producto y mira de dónde sale la cantidad.
2. Toca «Cambiar» en la pasta de soya de Veranda y después «Ya pedí»: pasa a «No hace falta pedir», y ahí dice que va en camino.
3. Abre «Faltan datos»: cada renglón dice qué falta.
4. Elige un centro, descarga la lista y toca «Imprimir o guardar PDF».
5. Entra como Ramiro (MVZ): solo cambia los frascos y la nota de las vacunas.
6. Entra como Héctor (Administración): no ve las vacunas ni lo que piden los centros, y el alimento sale sin propuesta porque su rol no ve las bitácoras.
7. Automáticas: `npx vitest run supabase/tests/permisos.abasto.test.ts src/lib/mando/abasto.test.ts tests/mando.abasto.test.tsx tests/demo.mando.test.ts tests/marco.test.tsx`.

### Supuestos

- **Plazos:** el uso del alimento sale de los últimos 28 días; el de lo demás, de los conteos de los últimos 56. Hacen falta al menos 7 días con dato y un conteo de 14 días o menos.
- **Un día sin bitácora no es un día sin comer:** desde el conteo, se estima con las aves y la etapa que tenía ese día, y la pantalla dice en cuántos días.
- **Se cuentan aves, no parvadas:** separar, juntar o cerrar no cambia la cuenta. Las aves de un día son las del libro al empezar ese día, ya sin las muertas.
- **No entran en lo que come un ave** las bitácoras sin aves conocidas, las de dos etapas el mismo día, las del día en que la parvada se separó o se juntó, ni las de antes de un conteo o sexado que cambió sus aves en más de 5%. Lo servido sí se resta de la bodega.
- **Una parvada sin bitácora en cuatro semanas** no entra, y la pantalla lo dice. Una recién separada come lo de su origen hasta que tenga la suya.
- **Lo que no se movió en 120 días** no sale en Abasto.
- **Un alimento que ya no come ninguna parvada activa** no lleva cantidad: dice el motivo.
- **Una salida de la bodega no es consumo:** puede ir a otro centro, y allá ya cuenta.
- **Un centro que cuenta ingredientes quizá prepara su alimento.** Por eso la app dice cuánto alimento usa, sin proponer que lo compre.
- **Una parvada activa con cero aves** es una que nadie ha contado: dice que falta el dato. En alimento, si se vació con una salida o al juntarse, sí es cero.
- **Las próximas cuatro semanas se parecen a las últimas:** no cuenta las aves por nacer, las que van a cambiar de etapa ni lo que comerán de más al crecer. La pantalla, el papel y la ayuda lo dicen. Si la última semana difiere más de 15% por ave, el renglón lo dice; la cantidad no cambia.
- **Una parvada activa sin alimento anotado en una semana** sigue contando con todas sus aves: la app no sabe si se fue o si faltan bitácoras.

### Lo que todavía no hace

- Calcular por edad con una tabla de consumo, ni la dosis de aminoácidos: esas tablas no están en la app y no se inventan. Los aminoácidos salen como cualquier producto que un centro cuente.
- Decir a qué parvada y qué día le faltó la bitácora: la pantalla solo dice en cuántos días se estimó.
- Usar esa misma cuenta en los días de alimento de Centros, Alertas y Red: ahí se juntan todas las etapas y no se estiman los días sin bitácora, así que pueden salir distintos.
- Mostrar centros inactivos: Veracruz, Tetela y Colmena salen cuando se activen.
- Proveedores, precios y órdenes de compra.

### Preguntas para Murlota

- **P-064 · Compras y responsables:** ¿qué centros preparan su propio alimento y cuáles lo compran hecho?
- **P-065 · MVZ:** ¿cuántas dosis trae el frasco de cada vacuna?
- **P-066 · Compras y MVZ:** ¿están bien los plazos de 28, 56, 120, 14 y 7 días, y las diferencias de 5% en las aves y 15% en lo que comen? ¿Hay que pedir algo de más por si se retrasa una entrega?
- **P-067 · Compras y logística:** ¿lo que sale de la bodega de un centro va siempre a otro centro?

### Pendiente

- **Aplicar 0047 y publicar la app** (`supabase/APLICAR.md`, sección 25).
- **Comparar la propuesta con los conteos a mano** de Veranda y CDMX antes de comprar con ella.
- **Revisarlo en un celular de gama de entrada,** a 320 y 360 px y con letra muy grande, y en papel. Hasta ahora solo tiene pruebas automáticas.
- Pasar a los originales del Brain los cambios de docs/01, 02, 03, 04 y 05.

---

## Clientes · Antes de abrir el portal (26 de diciembre de 2026)

**Aplicada en el piloto el 26 de diciembre de 2026; la app se publica con ella.** Primero va la migración 0048 y después la app (`supabase/APLICAR.md`, sección 26); si la app sale antes, no enseña el teléfono ni lo que falta, y lo demás funciona. Ninguna función del servidor cambia. Completa partes de RF-POR-01, RF-POR-02, RF-POR-04 y RF-POR-09. **Nada de esto abre el portal.**

### Qué quedó

- **Qué le falta a cada cliente** (Mando → Clientes → Apertura del portal): cada uno dice «Listo para abrir» o «Le falta: …», y la confirmación lo repite. No impide abrirle. Si no se pudo leer, lo dice.
- **En qué va cada cuenta de cliente:** si falta cambiar la contraseña temporal y cuándo vence, si ya venció, o si falta aceptar el aviso.
- **Teléfono de atención y horario:** los pone Dirección y empiezan vacíos. Se puede escribir con paréntesis, guiones o +52: la app guarda las 10 cifras. El cliente los ve en un reporte urgente, en Ayuda y en la pantalla del aviso de privacidad. Sin teléfono, un reporte urgente le pide llamar a su contacto en Grupo Murlota.
- **Un reporte sin enviar se queda en el celular del cliente,** sin las fotos. Inicio e Incidencias se lo recuerdan. Si se pierde la respuesta y lo manda otra vez, no se abre otro caso.
- **Mi granja sin señal:** enseña lo último que se vio, con su fecha.
- **Al salir se borra todo eso del celular.** Lo de Mi granja, también cuando se cierra el portal; el reporte sin enviar, cuando la organización deja de ser suya (ver «Portal de clientes · Ajustes»).
- **Ayuda del portal:** cómo pedir ver, corregir o borrar sus datos.
- **Demostración:** un teléfono inventado y una fundación recién dada de alta, sin cuenta ni programa.

### Cómo probarlo

1. En modo demostración, entra como Lucía (Dirección) y abre Clientes → Apertura del portal: la fundación dice lo que le falta. Cambia el teléfono de atención y luego quítalo.
2. Abre la ficha de un cliente: junto a su cuenta dice en qué va.
3. Entra como Teresa (productora) y acepta el aviso. En «Algo pasa con mis aves», escribe algo, cierra la pestaña y vuelve a abrir la app: Inicio dice «Tiene un reporte sin enviar».
4. Con Teresa, abre Mi granja, quita la señal y vuelve a abrirla: dice de cuándo es lo que ves.
5. Automáticas: `npx vitest run supabase/tests/permisos.apertura.test.ts tests/clientes.test.tsx tests/clientes.cuentas.test.tsx tests/incidencias.clientes.test.tsx tests/portal.inicio.test.tsx tests/ayudaPortal.test.tsx tests/demo.clientes.test.ts src/lib/dominio/telefono.test.ts`.

### Supuestos

- **Que falte algo no impide abrir a un cliente.** Con un documento y un producto que pueda ver, ya no se le marca como faltante.
- **El reporte sin enviar no se envía solo:** el cliente lo revisa y toca «Enviar». Si su sesión vence sola, se queda; si toca Salir, se borra.
- **El teléfono se ve también en el aviso por aceptar,** por si alguien no lo entiende y quiere preguntar.
- **Comercial y quien administra la app** ven en qué va cada cuenta, pero no la lista de lo que falta ni el teléfono, porque no entran a Apertura.

### Preguntas para Murlota

- **P-068 · Dirección:** ¿qué teléfono y qué horario van? ¿Ese número atiende también una emergencia fuera de horario?
- **P-069 · Dirección:** ¿quién atiende a quien pide ver, corregir o borrar sus datos, y por qué medio? El aviso de privacidad debe decirlo.
- **P-070 · Dirección:** ¿está bien que el celular del cliente guarde lo último de su granja y un reporte sin enviar hasta que toque Salir?
- **P-071 · Dirección:** ¿se le puede abrir a un cliente al que todavía le falta algo? ¿Qué documentos y productos debe tener como mínimo?
- **P-072 · Dirección:** ¿Comercial y quien administra la app deben ver también lo que le falta a cada cliente y el teléfono?

### Pendiente

- **Aplicar 0048 y publicar la app** (`supabase/APLICAR.md`, sección 26).
- **Revisarlo en un celular de gama de entrada,** a 320 y 360 px y con letra muy grande: el enlace del teléfono, el reporte sin enviar y los renglones de Apertura. Hasta ahora solo tiene pruebas automáticas.
- Pasar a los originales del Brain los cambios de docs/01, 02, 03, 04, 05 y 08.

---

## Centros · Datos por revisar y visitas (26 de diciembre de 2026)

**Aplicada en el piloto el 26 de diciembre de 2026; la app se publica con ella.** Primero va la migración 0049 y después la app (`supabase/APLICAR.md`, sección 27); si la app sale antes, los datos por revisar dicen en Centros que no se pudieron leer y no salen en el Mando, y las visitas esperan en el celular. Ninguna función del servidor cambia. Cubre lo que faltaba de RF-CEN-07 y RF-CEN-19.

### Qué quedó

- **Datos por revisar** (Centros → Más, y un renglón neutro en Hoy): tres o más bitácoras seguidas con los mismos números, bitácoras sin aves, sin alimento o incompletas, y kilometraje que no cuadra, de los últimos 14 días. Nunca dice quién capturó.
- **«Está bien así»:** pide por qué, y ese dato no vuelve a salir. Si hay que corregir, «Abrir captura» sale en el celular que la tiene. «Datos distintos» quedó en la misma pantalla, abajo.
- **Visitas al centro** (Centros → Más y Capturar): nombre, de dónde viene, si estuvo en otra granja con aves y cuándo, si se desinfectó, y sus horas de entrada y salida. Sin teléfono, identificación ni foto.
- **Las dos cosas funcionan sin señal,** salen solas al volver y no se duplican.
- **Los nombres de las visitas no se quedan en el celular:** se borran al salir, al dejar de ser responsable del centro y cuando la base ya no los regresa. Lo que falta por enviar no se borra.
- **En Mando:** los datos por revisar van plegados al final de Alertas, con los ya aclarados. Dice qué hacer si un número está mal: lo corrige quien lo capturó, en su celular y hasta 7 días después de enviarlo. Las visitas de los últimos 30 días, y las más antiguas, van en Indicadores de cada centro, para el MVZ y Dirección.
- **«Días desde otra granja»** (Mando → Administración → Umbrales): lo pone el MVZ y empieza sin definir. Mientras tanto la app solo dice hace cuántos días fue.
- **Demostración:** una racha en Veranda, un salto de kilometraje en CDMX y dos visitas en Veranda.

### Cómo probarlo

1. En modo demostración, entra como Graciela (responsable de Veranda). En Hoy, abre el renglón de datos por revisar, toca «Está bien así» y escribe por qué.
2. En Más → Visitas al centro mira las dos de ejemplo. Registra otra, con otra granja hace 2 días, y después su salida. Repítelo sin señal y mira «Por enviar»: dice la hora, no el nombre.
3. Entra como Adriana (responsable de CDMX) o Rocío (logística): ven el kilometraje que salta.
4. Entra como Ramiro (MVZ): en Alertas abre «Datos por revisar», y en Indicadores de Veranda, «Visitas al centro». En Umbrales, pon un número en «Días desde otra granja». Vuelve como Graciela, registra una visita que estuvo antes en otra granja y mira el aviso.
5. Entra como Efraín (campo): no ve ninguna de las dos cosas.
6. Automáticas: `npx vitest run supabase/tests/permisos.revisiones.test.ts supabase/tests/permisos.visitas.test.ts tests/offline.visitas.test.ts tests/centros.revisiones.test.tsx tests/mando.revisiones.test.tsx tests/demo.pendientes.test.ts tests/sesion.test.tsx src/lib/dominio/datosPorRevisar.test.ts src/lib/dominio/visitasCentro.test.ts`.

### Supuestos

- **Cuándo sale un dato:** 3 bitácoras seguidas iguales y más de 1,500 km de un jalón. Que se repitan las aves, el alimento, el agua o la temperatura es normal; la racha sale si se repiten dos o más clases de huevo, o si hubo muertes y las aves siguen iguales.
- **El personal de campo no ve los datos por revisar,** para que no se lean como un regaño.
- **Solo el responsable registra visitas.** Los nombres los ven él, el MVZ y Dirección. No van a la auditoría, al exporte ni a los reportes.
- **Una entrada de otro día sin salida** se queda como «Sin salida anotada»: ponerla después sería inventar la hora.

### Lo que todavía no hace

- Corregir una captura ya enviada desde otro celular: solo se puede en el que la tiene.
- Borrar los nombres de los visitantes después de un tiempo, ni corregir una visita ya guardada.

### Preguntas para Murlota

- **P-073 · MVZ y Dirección:** ¿3 bitácoras iguales seguidas y 1,500 km son los puntos correctos para pedir que alguien revise? ¿Está bien que una crecedora sin muertes no salga aunque repita el alimento y el agua?
- **P-074 · MVZ:** ¿cuántos días deben pasar desde que alguien estuvo en otra granja con aves, y qué se hace si fueron menos?
- **P-075 · Dirección:** ¿está bien que el personal de campo no vea los datos por revisar?
- **P-076 · Dirección:** ¿qué aviso de privacidad se pone en la entrada, cuánto tiempo se guardan los nombres y quién los borra? La propuesta es 12 meses. Hace falta decidirlo antes de registrar la primera visita real.
- **P-077 · Dirección:** ¿solo el responsable registra visitas, o también alguien más del centro?

### Pendiente

- **Aplicar 0049 y publicar la app** (`supabase/APLICAR.md`, sección 27).
- **Resolver P-076** antes de usar las visitas con personas reales.
- **Revisarlo en un celular de gama de entrada,** a 320 y 360 px y con letra muy grande: Datos por revisar, el formulario de visitas y su lista. Hasta ahora solo tiene pruebas automáticas.
- Pasar a los originales del Brain los cambios de docs/01, 02, 03, 04 y 05.

---

## Administración · Cambiar las rutinas (26 de diciembre de 2026)

**Aplicada en el piloto el 26 de diciembre de 2026; la app se publica con ella.** Primero va la migración 0050 y después la app (`supabase/APLICAR.md`, sección 28); si la app sale antes, la pestaña dice «Todavía no está disponible.». Ninguna función del servidor cambia. Cubre RF-ADM-02 y H-044.

### Qué quedó

- **Mando → Administración → Rutinas:** quien administra la app cambia el título, las preguntas y las ayudas de 15 rutinas, y agrega hasta 5 preguntas en cada una (en R-27, ninguna). En algunas, como limpieza, apertura y cierre, también el orden, algunas opciones, qué es obligatorio, los días y los centros.
- **Lo que no se cambia ahí:** lo que usan los indicadores, las alertas, el informe y los permisos. La pantalla dice por qué. Caja chica, plan semanal e informe semanal están cerradas. El texto de una opción no puede pasar a otra de la misma pregunta: lo contado antes y después sería distinto con el mismo nombre. La base detiene las palabras más comunes de dinero («costó», «pagaste», «ventas», «efectivo»), no toda pregunta sobre dinero: al publicar hay que leerlas. «Pesos» tampoco pasa, aunque sean de las aves: ahí va «peso».
- **Borrador que se guarda solo,** y que los centros no ven. «Ver cómo queda» abre la rutina como sale en el celular, sin guardar ni enviar nada.
- **Publicar** dice qué cambia, pide el motivo y entra al día siguiente. **Historial** dice quién, cuándo y por qué, y deja regresar a una versión.
- **Respuestas:** lo que contestaron a las preguntas nuevas, por centro y día, con la pregunta y las opciones como estaban en la versión de esa captura. Si la pregunta cambió de palabras, cada forma va en su propia lista. No entran a los indicadores.
- **Lo ya capturado no se mueve.** Cada captura conserva sus preguntas y cada día se cuenta con la versión que se usaba ese día. Lo que estaba a medias o por enviar termina con la suya.
- **Dos celulares con versiones distintas de la misma tarea** ya no marcan error: la base junta las dos.
- **Al salir** se borran del celular las entregas a clientes descargadas y las ya enviadas, con sus fotos. Lo que falta por enviar no se borra.
- **Demostración:** limpieza ya tiene una pregunta nueva con respuestas, y el cierre del centro tiene un borrador.

### Cómo probarlo

1. En modo demostración, entra como Ernesto (administra la app) y abre Administración → Rutinas. Limpieza dice cuándo cambió y Cierre del centro, «Borrador sin publicar».
2. Abre Cierre del centro, toca «Ver cómo queda» y después «Publicar»: dice qué cambia y cuándo entra. Escribe un motivo y publícalo.
3. Abre Limpieza: mira «Respuestas» y, en «Historial», qué cambió.
4. En otra rutina, agrega una pregunta que diga «precio»: la base no la acepta.
5. Entra como Lucía (Dirección): ve lo mismo, sin poder cambiarlo. Como Graciela (responsable), no sale la pestaña.
6. Automáticas: `npx vitest run supabase/tests/permisos.plantillas.test.ts tests/admin.rutinas.test.tsx tests/plantillas.integracion.test.ts src/lib/routines/versiones.test.ts src/lib/routines/cambiosPlantilla.test.ts tests/offline.entregas.test.ts`.

### Supuestos

- **Solo publica quien administra la app,** sin que otra persona lo apruebe.
- **Entra al día siguiente.** Regresar a una versión entra el mismo día si no cambian los días ni los centros.
- **En R-14 y R-15 los centros no se cambian:** el informe y los tableros los leen de la versión vigente, y se moverían semanas que ya pasaron.
- **Una pregunta nueva no va en un paso que a veces no sale,** porque nadie la vería.

### Lo que todavía no hace

- Crear una rutina desde cero, ni cambiar sus límites, fórmulas o quién la captura: eso va en una migración.
- Una hora distinta por centro: la hora es la misma para todos los de esa rutina.
- Pasar las respuestas nuevas al informe, a los indicadores o al exporte como cifras.

### Preguntas para Murlota

- **P-078 · Dirección:** ¿quién publica los cambios? ¿Hace falta que otra persona los apruebe antes?
- **P-079 · Dirección y MVZ:** ¿está bien que un cambio entre al día siguiente y que regresar a una versión pueda entrar el mismo día?
- **P-080 · MVZ:** ¿quieres revisar los textos de bitácoras, vacunas y movimientos de parvada (R-01, R-02, R-05, R-07 y R-27) antes de que se publiquen?
- **P-081 · Dirección y MVZ:** ¿bastan 5 preguntas nuevas por rutina? ¿Quién más debe ver las respuestas? ¿Cada centro necesita su propia hora de apertura y cierre?

### Para ponerlo en uso

- **Aplicar 0050 y publicar la app** (`supabase/APLICAR.md`, sección 28).
- **Antes del primer cambio,** que todos los celulares tengan la app nueva: la anterior lo usa en cuanto lo baja, sin esperar al día en que entra.
- **Revisarlo en un celular de gama de entrada,** a 320 y 360 px y con letra muy grande: la lista, el editor y la vista previa. Ya se vio en un navegador de computadora, a 320, 360 y 1280 px.
- Pasar a los originales del Brain los cambios de docs/01, 02, 03, 04 y 05.

---

## Portal de clientes · Ajustes (26 de diciembre de 2026)

**Aplicada en el piloto el 26 de diciembre de 2026; la app se publica con ella.** Primero va la migración 0051 y después la app (`supabase/APLICAR.md`, sección 29); si la app sale antes, con el portal cerrado no enseña el teléfono, y lo demás funciona. Ninguna función del servidor cambia. Mejora RF-POR-01, RF-POR-02, RF-POR-04 y RF-CEN-13. **Nada de esto abre el portal.**

### Qué quedó

- **Portal cerrado:** el texto vale para quien nunca ha entrado y para quien ya lo usaba, y dice a dónde llamar si Dirección puso un teléfono.
- **Un reporte sin enviar ya no se pierde al cerrarse el portal.** Se borra al enviarlo, al salir o si la organización deja de ser suya.
- **Salir** avisa si hay un reporte sin enviar, y el botón amarillo es seguir con él.
- **Varias organizaciones:** se cambia desde el nombre, arriba. Inicio y Cuenta dicen cuál de las otras tiene avisos nuevos.
- **Entrar** dice a quién pedirle otra contraseña: el equipo, a quien administra la app; los clientes, a su contacto en Grupo Murlota.
- **Listas completas:** la bandeja de casos, las granjas con sus visitas y el acopio de 45 días se leen enteros, aunque haya muchos registros.
- **Leer capturas:** el permiso se revisa una vez por centro y rutina, no en cada captura. Cada rol ve exactamente lo mismo que antes.
- **Demostración:** Ofelia es de dos organizaciones, para ver cómo se cambia de una a otra.

### Cómo probarlo

1. En modo demostración, entra como Ofelia (empresa) y acepta el aviso: Inicio dice que hay avisos nuevos en la sociedad. Cambia a ella y regresa desde el nombre, arriba.
2. Entra como Teresa (productora), empieza un reporte en «Algo pasa con mis aves» y toca Salir sin enviarlo: la app avisa que se borra. Toca «Seguir con el reporte».
3. Entra como Lucía (Dirección) y cierra el portal en Clientes → Apertura del portal. Vuelve como Teresa: dice que por ahora no está abierto y a dónde llamar.
4. Automáticas: `npx vitest run supabase/tests/permisos.lecturaCapturas.test.ts supabase/tests/permisos.apertura.test.ts tests/portal.inicio.test.tsx tests/portal.cierre.test.tsx tests/avisosPortal.test.tsx tests/lecturasCompletas.test.ts tests/demo.clientes.test.ts`.

### Supuestos

- **Un cliente con el portal cerrado, o que todavía no se le abre, puede ver el teléfono de atención.** Quien ya no es cliente o tiene la cuenta en pausa, no.
- **Antes de entrar no se enseña ningún teléfono,** porque esa pantalla la puede abrir cualquiera.

### Preguntas para Murlota

- **P-082 · Dirección:** ¿está bien que un cliente con el portal cerrado vea el teléfono de atención?
- **P-083 · Dirección:** ¿quieres que el teléfono salga también en la pantalla Entrar, a la vista de cualquiera?

### Para ponerlo en uso

- **Aplicar 0051 y publicar la app** (`supabase/APLICAR.md`, sección 29).
- **Revisarlo en un celular de gama de entrada,** a 320 y 360 px y con letra muy grande: el nombre con «Cambiar», la pantalla de portal cerrado y Salir. Ya se vio en un navegador de computadora, a 320, 360 y 1280 px.
- Pasar a los originales del Brain los cambios de docs/01, 02, 03, 04, 05 y 08.

---

## Ajustes de uso (26 de diciembre de 2026)

**Se publica el 26 de diciembre de 2026, en la misma app que lo anterior.** No hay nada que aplicar en la base: ni migración ni función del servidor. Las secciones 23 a 29 de `supabase/APLICAR.md` ya están aplicadas. Mejora RF-CEN-04, RF-CEN-07, RF-CEN-08, RF-CEN-09, RF-POR-04, RF-MAN-05, RF-AVI-01 y RF-ADM-01.

### Qué quedó

- **Capturar:** una pregunta que puede ir bajo cero, como una temperatura agregada en Rutinas, abre el teclado con el signo menos, y su botón − baja de cero.
- **«Revisa y envía»** dice qué se manda también en vacunas, vacunas aplazadas, inventario y entregas: parvada, vacuna, producto, destino y fecha.
- **Salir** avisa si hay respuestas a clientes escritas en Centros y sin enviar. Se quedan en el celular, pero no se envían solas.
- **Por enviar** enseña esas respuestas con su texto, y se pueden descartar. Ya no dice «¡Todo enviado!» si otra persona dejó ahí un conteo o una respuesta: solo dice cuántos hay a medias.
- **Casos:** si se perdió la señal al enviar y se corrigió el texto, una nota interna ya no queda dos veces. Si llegó el primer mensaje, la app lo dice y conserva lo escrito.
- **Datos por revisar, en el Mando:** si ya se había guardado un primer motivo, dice cuál quedó.
- **Avisos del portal:** si no llegó la marca de «visto», se manda otra vez antes de la siguiente lectura.
- **Mando → Pendientes:** si se pierde la respuesta al guardar y se corrige el texto, ya no quedan dos pendientes ni dos notas. Si lo anterior sí se había guardado, lo dice.
- **Administración:** las pestañas van en un renglón que se desliza, igual que en Clientes. Usuarios se lee con letra al 200 %, y en la barra del Mando el nombre ya no sale cortado a 320 px.

### Cómo probarlo

1. En modo demostración, entra como Graciela (responsable, Veranda) y registra una vacuna: el último paso dice la parvada y la vacuna.
2. Entra como Ernesto (administra la app) en un celular angosto y desliza las pestañas de Administración.
3. Las respuestas sin enviar, en Salir y en Por enviar, solo están en las pruebas automáticas: en la demostración nadie contesta casos desde Centros.
4. Automáticas: `npx vitest run tests/componentes.test.tsx tests/captura.formulario.test.tsx tests/salir.test.tsx tests/pendientes.test.tsx tests/incidencias.clientes.test.tsx tests/mando.revisiones.test.tsx tests/avisosPortal.test.tsx tests/admin.usuarios.test.tsx tests/letraGrande.test.tsx`.

### Lo que todavía no hace

- **En Mando,** una respuesta a un cliente sin enviar no se guarda: si se cierra el caso, se pierde.
- **La marca de «visto» del portal** se reintenta solo con la app abierta. Si se cierra antes, esos avisos vuelven a salir como nuevos.
- **Por enviar** todavía dice la rutina y la parvada de lo que capturó otra persona en ese celular; de sus conteos y respuestas, solo cuántos son.
- **Sin probar** en un celular real, con lector de pantalla ni en impresora. Falta ver en iPhone y en Android que el teclado traiga el signo menos, y revisarlo todo a 320 px con letra muy grande. En un navegador de computadora, a 320 px, ya se vieron Salir, Por enviar, «Revisa y envía», Administración y la barra del Mando.
- Pasar a los originales del Brain los cambios de docs/02 y 05.

---

## Portal de clientes · En inglés (26 de diciembre de 2026)

**Se publica el 26 de diciembre de 2026, con el portal todavía cerrado a clientes.** No hay nada que aplicar en la base. Cubre RF-POR-15.

### Qué quedó

- **Todo el portal se puede leer en inglés:** aviso de privacidad por aceptar, Inicio de cada tipo de cliente, Biblioteca, Incidencias, Solicitudes, Cuenta, Avisos, Ayuda, recorrido y Salir. También lo que oye el lector de pantalla, las fechas y los errores que explica la base.
- **«View in English»** está en Cuenta, al final de Inicio, en el aviso de privacidad y en la pantalla de portal cerrado. Lo elegido se recuerda en ese celular.
- **Lo que se guarda y se envía no cambia:** categorías, urgencia, unidades y borradores son los mismos en los dos idiomas.
- **Lo que escribió una persona se queda como está:** nombres, mensajes, recomendaciones, productos y títulos de documentos.
- **Centros y Mando siguen en español,** también en un celular donde alguien eligió inglés.
- **La traducción va en su propio archivo** (`src/lib/idioma/en/`, por temas) y se guarda con la app para usarse sin señal. Un texto nuevo del portal va con `t('…')` y su traducción: `tests/idioma.test.ts` falla si falta una, si sobra o si un texto quedó suelto.

### Cómo probarlo

1. En modo demostración, entra como Teresa (productora), baja al final de Inicio y toca «View in English». Recorre las cuatro secciones y Cuenta.
2. Toca «Change password»: esa pantalla sale en español. Regresa y el portal sigue en inglés.
3. Sal y entra como Graciela (responsable, Veranda) en el mismo navegador: todo está en español.
4. Automáticas: `npx vitest run tests/idioma.test.ts tests/ingles`.

### Supuestos

- **SUPUESTO: Entrar, Instalar y la contraseña se quedan en español por ahora.** Antes de entrar no se sabe si es un cliente, y esas pantallas también las usa el equipo.
- **SUPUESTO: el aviso de privacidad se muestra en español,** el idioma en que se aprueba. En inglés se dice antes del texto, y «I accept» acepta la misma versión.
- **SUPUESTO: en inglés, los montos de una cotización dicen «MX$»,** para que no se lean como dólares.
- **SUPUESTO: las incidencias se llaman «Cases»,** y la fecha lleva el día antes del mes, con el mes escrito.

### Preguntas para Murlota

- **P-084 · Dirección:** ¿habrá una traducción aprobada del aviso de privacidad? Mientras no la haya, se muestra en español.
- **P-085 · Dirección:** ¿quién revisa el inglés antes de enseñárselo a un socio?

### Lo que todavía no hace

- **Los correos** van en español.
- **Una unidad de producto que la app no conoce** sale como la escribió Comercial.
- **Visto en un navegador de computadora a 320 px** en modo demostración, con los cuatro tipos de cliente: sin textos cortados ni desplazamiento lateral. **Sin probar** en un celular real, con letra muy grande ni con lector de pantalla.

---

## Pulido (26 de diciembre de 2026)

**Lleva una migración, 0052, aplicada en el piloto el 26 de diciembre de 2026; la app no cambia.** Los pasos están en la sección 30 de `supabase/APLICAR.md`. No hay función del servidor que volver a desplegar. Mejora RF-POR-04 y RF-POR-10.

### Qué quedó

- **Fotos de clientes:** el tope de 60 en 24 horas ya no cuenta las de una persona del equipo que también es de la organización, y borrar el acceso de alguien ya no quita de la cuenta las que subió.
- **Pruebas automáticas:** las del conteo de bodega, la salida a otro centro y las revisiones fallaban a veces con la computadora ocupada, porque revisaban la pantalla antes de que terminara de leer el celular. Ahora esperan lo que esperaría una persona, sin alargar ningún tiempo límite. La de salir mientras se renueva el acceso fallaba porque la prueba anterior todavía no terminaba y le quitaba su sesión guardada; cada una espera ya a que se cierre la suya. La app no tenía ese problema. La de volver a la ventana en el Mando avisaba antes de que la pantalla empezara a escuchar; ahora avisa hasta que escuche.

### Cómo probarlo

1. El tope de fotos solo está en las pruebas automáticas.
2. Automáticas: `npx vitest run supabase/tests/permisos.portalPedidos.test.ts tests/centros.conteo.test.tsx tests/centros.revisiones.test.tsx tests/captura.formulario.test.tsx tests/sesion.test.tsx`.

### Lo que todavía no hace

- **Sin probar** en un celular real.
- `SUPUESTO:` quien es del equipo y también de una organización sube fotos como equipo: no gastan el tope del cliente.

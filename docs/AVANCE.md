# MurlotApp · Avance

Este archivo lo mantiene Claude Code al terminar cada bloque: qué quedó, cómo probarlo, supuestos, preguntas para Murlota y siguiente paso.

## Estado

- Rama de trabajo: `piloto/bloques-0-4` (un commit por bloque).
- Bloques 0, 1 y 2 y modo demostración terminados. Siguiente paso: bloque 3 (operación diaria).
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
- El MVZ ve las fotos de vehículos (R-14) porque ve todas las rutinas; separar si no debe.

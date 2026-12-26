# MurlotApp · Arquitectura técnica

**Estado:** borrador v0.1 · **Fecha:** 18 de diciembre de 2026 · **Para:** quien construya MurlotApp (persona o Claude Code) y para la dirección · **Base:** PRD y Requisitos v0.1

## 1. Principios

1. **Una sola app, tres espacios.** Centros, Mando y Portal comparten código, base de datos y diseño; lo que cambia es el rol de quien entra.
2. **Sin conexión primero.** El espacio Centros se diseña para trabajar sin señal; la red es un extra, no un requisito.
3. **El Brain manda en los documentos; MurlotApp, en los registros.** SOPs, manuales y decisiones siguen en Google Drive. La app guarda bitácoras, incidencias y solicitudes, y deja una copia legible en el Brain.
4. **Tecnología estándar y portable (D-008).** Base de datos PostgreSQL, código en un repositorio de la empresa y formatos abiertos. Cambiar de proveedor debe costar semanas, no perder datos.
5. **Seguridad en la base de datos.** Los permisos se aplican fila por fila en PostgreSQL. La pantalla nunca es la única barrera.
6. **La IA colabora, no decide.** Los agentes leen con permisos limitados y preparan borradores; una persona revisa.

## 2. Vista general

```
 Celular del centro (app instalada)        Computadora de la dirección        Celular o PC del cliente
   │ Centros: Hoy, bitácoras, fotos           │ Mando: red, indicadores          │ Portal: biblioteca,
   │ base local (IndexedDB) + cola de envío   │ alertas, abasto                  │ incidencias, solicitudes
   └──────────────┬───────────────────────────┴──────────────┬───────────────────┘
                  │  HTTPS                                    │
          ┌───────▼───────────────────────────────────────────▼──────┐
          │ App web (Next.js) en Vercel: páginas, API del servidor,   │
          │ tareas programadas (exportes, informe semanal, alertas)    │
          └───────┬───────────────────────┬──────────────────┬────────┘
                  │                       │                  │
      ┌───────────▼──────────┐   ┌────────▼────────┐   ┌─────▼──────────────────┐
      │ Supabase             │   │ Avisos          │   │ Google Workspace (Brain)│
      │ PostgreSQL + permisos│   │ WhatsApp Cloud  │   │ Drive: biblioteca       │
      │ por fila, acceso,    │   │ API (Meta)      │   │ Sheets: exportes        │
      │ archivos, funciones  │   │ Correo (Resend) │   │ (cuenta de servicio)    │
      └───────────┬──────────┘   └─────────────────┘   └────────────────────────┘
                  │ solo lectura (vistas sin datos personales ni finanzas)
          ┌───────▼────────────────────────────┐
          │ Agentes de IA (Claude, conector de │
          │ Supabase o tareas programadas)     │
          └────────────────────────────────────┘
```

## 3. Decisiones de arquitectura

Cada decisión tiene su alternativa y la razón, para poder revisarla después. **Actualización 18 dic 2026 (D-021):** para el piloto, ADR-02, ADR-04 y ADR-08 cambian; ver 07 Piloto en Cloudflare y Supabase.

| ID | Decisión | Alternativas consideradas | Por qué |
|---|---|---|---|
| ADR-01 | App web progresiva (PWA) instalable, no app nativa | App nativa Android/iOS; Google AppSheet | Un solo código para celular y computadora, sin tiendas ni revisiones, actualización inmediata y funciona sin conexión con un service worker. AppSheet limita el diseño y el portal externo. |
| ADR-02 | Next.js con TypeScript y React | SvelteKit, Remix | Es el marco más usado para este tipo de app, con mucha documentación, y Claude Code trabaja muy bien con él. Permite páginas del servidor y API en el mismo proyecto. |
| ADR-03 | Supabase: PostgreSQL, acceso, archivos, funciones y tiempo real | Firebase; Neon + Auth.js; servidor propio | PostgreSQL estándar con permisos por fila, acceso por código de correo o teléfono y archivos en un solo servicio. Es de código abierto y se puede instalar en servidor propio si un día hace falta. Además es conector oficial de Claude, lo que ayuda a los agentes. |
| ADR-04 | Hosting en Vercel con plan Pro | Cloudflare, Netlify, servidor propio | Despliegue automático desde GitHub y vistas previas por cada cambio. El plan gratuito de Vercel es solo para uso personal no comercial, así que en producción se usa Pro. Cloudflare es la alternativa más económica si el costo importa más. |
| ADR-05 | Sin conexión: base local en el navegador (IndexedDB), cola de envío con reintentos e identificadores creados en el celular | Solo en línea; sincronización completa tipo base replicada | Las bitácoras casi siempre se agregan y rara vez se editan, así que basta una cola confiable. Los conflictos se resuelven con "gana el último cambio por campo" y quedan registrados. |
| ADR-06 | Rutinas definidas como datos: plantillas versionadas en JSON | Un formulario programado por rutina | Agregar o cambiar una rutina no requiere programar ni publicar una nueva versión. Cada registro guarda la versión de la plantilla con que se capturó. Desde 0050 se cambian en la app (5.13). |
| ADR-07 | Avisos por WhatsApp Cloud API (Meta) y correo transaccional (Resend o equivalente), más bandeja en la app | Proveedor intermediario de WhatsApp; SMS | La API oficial cobra por mensaje entregado, sin intermediario. El correo tiene un nivel gratuito suficiente para empezar. |
| ADR-08 | Acceso sin contraseña: código por correo o por WhatsApp; verificación en dos pasos para Dirección y Administración | Usuario y contraseña | El personal de campo y muchos clientes no usan contraseñas de forma segura; el código es más simple y más seguro. |
| ADR-09 | Integración con el Brain por cuenta de servicio de Google: lectura de la carpeta "Publicado para clientes" y escritura en una carpeta de exportes | Subir documentos a mano en la app | Mantiene al Brain como fuente de los documentos. En la fase 1 basta subir a mano; la sincronización llega en la fase 2. |
| ADR-10 | Finanzas en un esquema separado (`finanzas`) con permisos más estrictos | Mismas tablas con un campo de visibilidad | Hace imposible que una consulta general muestre montos por error y facilita exportarlas solo a la carpeta 08. |
| ADR-11 | Agentes de IA con un rol de base de datos de solo lectura sobre vistas preparadas | Acceso con la llave de servicio | Las vistas excluyen datos personales y finanzas; el agente no puede escribir ni ver lo que no debe. |

## 4. Componentes

| Componente | Responsabilidad | Tecnología |
|---|---|---|
| App web | Pantallas de los tres espacios, instalación en el celular, modo sin conexión | Next.js, React, TypeScript, Tailwind CSS con los colores y fuentes del brandbook |
| Capa sin conexión | Guardar capturas y fotos en el celular, cola de envío, reintentos, aviso de pendientes | Service worker, IndexedDB (por ejemplo con Dexie), Background Sync donde exista |
| API del servidor | Operaciones que necesitan la llave de servicio: exportes, avisos, procesar fotos, generar reportes | Rutas de servidor de Next.js y funciones de Supabase |
| Base de datos | Tablas, permisos por fila, vistas para indicadores y agentes, auditoría | Supabase PostgreSQL, migraciones SQL en el repositorio |
| Archivos | Fotos de bitácoras, comprobantes, documentos de la biblioteca | Supabase Storage con políticas por carpeta |
| Tareas programadas | Informe semanal (sábado), exportes al Brain (cada noche), alertas (cada hora), recordatorios | Cron de Vercel o de Supabase |
| Avisos | Envío y registro de mensajes por WhatsApp y correo | WhatsApp Cloud API, Resend |
| Integración Google | Leer la biblioteca publicada y escribir los exportes | API de Google Drive y Sheets con cuenta de servicio |
| Observabilidad | Errores, rendimiento, registros | Registro de errores de Vercel y Supabase; Sentry opcional |

## 5. Flujos clave

### 5.1 Captura sin señal

1. La persona abre Hoy; la lista se arma con las plantillas guardadas en el celular.
2. Captura la bitácora y toma la foto; la app valida, guarda en IndexedDB con un identificador único creado en el celular y lo marca "por enviar".
3. Cuando hay señal, la cola envía primero los datos y luego las fotos, con reintentos.
4. El servidor acepta el registro una sola vez aunque llegue repetido (el identificador evita duplicados).
5. Si alguien editó el mismo registro en otro celular, gana el último cambio por campo y se guarda el conflicto para el responsable.

### 5.2 Incidencia de un cliente

1. El productor abre "Algo pasa con mis aves": describe, adjunta fotos y marca la urgencia. La app vuelve a dibujar cada foto para quitarle la ubicación; si no puede, no la sube.
2. La app le da un folio y la categoría decide quién la atiende: sanitaria y producción, el MVZ; entregas, la logística del centro que atiende la granja; administrativa, Administración; todas, Comercial.
3. Quien la atiende ve el aviso en su campana y contesta en la app. El portal le dice al cliente "Le respondieron" y se lo avisa en su campana (5.8). WhatsApp y correo van después (RF-AVI-03).
4. Al quedar resuelta, el cliente la cierra y puede calificarla; si contesta, vuelve a estar en atención. Después alimentará los indicadores y, si aplica, una mejora de SOP.
5. Si el cliente llamó, escribió por fuera o recibió una visita, quien atiende esa categoría registra el caso en el Mando con `registrar_incidencia`. Sigue el mismo camino: el primer mensaje cuenta como del cliente, así que corre el reloj y sale en la campana. El cliente ve que se registró a su petición, sin el nombre de quien lo hizo.
6. Mientras el cliente no envía su reporte, lo escrito queda en su celular, sin las fotos y con los identificadores del último intento: si se pierde la respuesta y lo manda otra vez, no se abre otro caso. No se envía solo. Se borra al enviarse, al salir (antes se le dice) y cuando la organización deja de ser suya. Si se cierra el portal, se queda.

### 5.3 Solicitud de insumos o aves

1. El cliente elige productos del catálogo visible para su tipo, cantidades, fecha y lugar.
2. Administración cotiza, porque los montos viven en `finanzas` y Comercial no los ve. El administrador de esa organización ve la cotización y la acepta en la app: con eso la solicitud queda confirmada.
3. Comercial, Compras o la logística del centro programan la entrega y la marcan como entregada; el cliente ve la fecha y el estado. La evidencia se guarda en las entregas de pedidos recurrentes (5.6); en una solicitud queda para después.
4. Si el insumo no lo vende Murlota, la app muestra el proveedor recomendado y ese renglón no se cotiza.
5. Para corregir una cotización se retira y se manda otra. Una aceptada ya no se retira.
6. Comercial y Compras registran una solicitud a petición del cliente. La del cliente y la del equipo se guardan con la misma función, para que las reglas sean las mismas.
7. Una cotización vence al pasar su fecha. No hay tarea programada: la base lo calcula al leer y la solicitud no cambia de estado. El administrador del cliente puede pedir otra, y el equipo lo ve en la lista.

### 5.4 Informe semanal

No hay tarea programada: la base lo calcula cada vez que alguien lo abre.

1. La semana va de sábado a viernes y se entrega el sábado siguiente, el «corte». `contenido_informe(centro, corte)` arma las cifras con las capturas, solo en la base; la app las muestra.
2. `informe_semanal(centro, corte)` es la única puerta para leerlo: revisa el rol, quita el acopio, las entregas y los vehículos a quien no los puede ver y agrega la firma.
3. Las rutinas que faltaron las cuenta la app, porque las esperadas no viven en la base (`faltantesDeLaSemana`, el mismo motor que Hoy y Red).
4. El responsable revisa, comenta y firma con la rutina R-21, que sale por la cola como cualquier captura. También funciona sin señal, con la copia que el celular bajó antes.
5. Al llegar la firma, un disparador guarda en `reportes_semanales` lo que decía el informe. La primera firma manda. Si el cálculo falla, la firma se guarda sin copia: nunca se pierde.
6. Lo que cambie después no toca la copia; el informe lo muestra aparte.
7. Mando lee toda la red con `indicadores_red(corte, semanas)`, que usa la misma semana y las mismas reglas. Una prueba exige que las dos den lo mismo. La base da numeradores y denominadores, y la app suma y divide en un solo lugar (`src/lib/mando/tablero.ts`).

Más adelante (fase 3), un agente puede proponer el comentario en lenguaje sencillo.

### 5.5 Alerta sanitaria

1. Al recibir una bitácora, una función compara mortalidad y postura con los umbrales del MVZ.
2. Si se cruza un umbral, crea la alerta, avisa al MVZ y al responsable por WhatsApp y correo, y la muestra en el mando.
3. La alerta se cierra con la acción tomada y queda en la historia de la parvada.

### 5.6 Pedido recurrente de una empresa

1. Comercial crea el pedido: qué huevo, cuánto, qué días, dónde se entrega y qué centro lo lleva.
2. No hay tarea programada: la base calcula las fechas cada vez que alguien abre la lista. Solo se guarda una entrega cuando alguien la entrega, la cambia de fecha o la cancela.
3. La logística del centro, Comercial o Compras registran la entrega: lo entregado, hasta 3 fotos sin ubicación y el origen, tomado de las recepciones de acopio (R-16) o escrito.
4. La empresa la ve en Mis pedidos con la comunidad, el municipio y el estado de origen, sin el nombre de la productora. Si algo estuvo mal, abre un caso de calidad.
5. En Centros se registra también sin señal, con la misma cola que las capturas: primero las fotos y luego la entrega. En el Mando pide señal.
6. Cada envío dice cómo estaba la entrega cuando la persona la vio. Si alguien más la registró, la movió, la canceló o la corrigió mientras tanto, gana la primera y la base rechaza la segunda, que se puede corregir o descartar. Lo mismo si la segunda dice que sí se entregó: se confirma después de ver lo que anotó la otra persona.
7. Si Comercial cambió los días del pedido o lo puso en pausa antes de que llegara una entrega ya hecha, la base la recibe igual, siempre que esa fecha haya sido del pedido.

### 5.7 Avance de un programa

1. Comercial crea el programa con sus metas, y agrega beneficiarios por clave y municipio. Al entregar una granja, la liga a su beneficiario.
2. Las visitas a esas granjas son las mismas de siempre. A los 6 y 12 meses de cada entrega, la base busca la visita con aves contadas más cercana.
3. El gobierno o la fundación recibe solo conteos y los documentos publicados.

### 5.8 Avisos del cliente

1. Al abrir el portal, al volver a la app y al regresar la señal, la app pide `portal_avisos(organización)`. La base los calcula en ese momento con lo de los últimos 30 días; no se guardan ni hay tarea programada.
2. Al abrir la página de avisos, `portal_marcar_avisos_vistos` guarda hasta cuándo los vio esa persona en esa organización.
3. Ningún aviso lleva montos, cantidades, nombres del equipo ni lo que se escribió en un caso. Que la cotización está lista o que ya no está vigente solo le llega al administrador del cliente.

### 5.9 Propuesta de compra (Abasto)

1. Nadie la guarda: `abasto_de_la_red()` la calcula cada vez que alguien abre la pantalla, con las bitácoras y los conteos que ya registraron los centros. Corre con los permisos de quien pregunta.
2. Por centro y producto: lo que usa en cuatro semanas, menos lo que le queda y lo que va en camino. El alimento se calcula por ave y no por parvada: los kilos servidos en una etapa entre las aves de esas mismas bitácoras, por las aves que hoy comen esa etapa. Así, separar, juntar o cerrar una parvada no duplica ni pierde aves. Las aves de cada día salen del libro de aves (`aves_por_dia()`). Los días en que el libro estaba mal, porque un conteo posterior corrigió las aves, no entran. Los días sin bitácora desde el conteo se estiman con la etapa que se comía ese día. Si no hay datos suficientes, contesta el motivo y ninguna cantidad. Solo lee el periodo que usa: 28 días de bitácoras y 120 de bodega.
3. Lo único que se guarda es lo que cambia una persona, con `guardar_abasto()`: cuánto pedir, una nota y lo que va en camino. Las entradas que registra el centro lo van descontando.
4. Las vacunas van en aves por vacunar. Cuántos frascos son lo escriben Compras o el MVZ.
5. Los días de alimento de «Existencias por centro» salen de las mismas cifras que la propuesta, y se muestra el alimento que se acaba primero.
6. La app suma los centros y arma la hoja para imprimir y el archivo CSV (`src/lib/mando/abasto.ts`). Ninguno lleva montos.

### 5.10 Abrir el portal a un cliente

1. `preparacion_del_portal()` calcula al momento qué tiene ya cada cliente y en qué va cada una de sus cuentas, con las mismas reglas que usa el portal. No lleva nombres, correos ni montos.
2. La app lo dice en palabras: «Listo para abrir» o «Le falta: …». Solo informa: Dirección decide y abre. Si no se pudo leer, lo dice y deja reintentar.
3. El teléfono de atención lo escribe Dirección con `fijar_contacto_portal()`. Llega al cliente en `portal_inicio()`, también con su portal cerrado (0051), para que sepa a quién preguntarle. A quien ya no es cliente, o tiene la cuenta en pausa, no. Sin teléfono, la app no manda llamar a ningún número.

### 5.11 Datos por revisar

1. No hay tarea programada: `v_datos_por_revisar` busca, cada vez que se lee, los números que se repiten o que no cuadran en los últimos 14 días. Al corregir la captura, el renglón se quita solo. Repetir solo aves, alimento, agua o temperatura es normal y no sale.
2. El celular la baja con el resto de la operación del centro, así que se ve sin señal.
3. «Está bien así» guarda el motivo en `datos_revisados` y sale por la cola, como lo demás. Lo aclarado no vuelve a salir mientras los números sean los mismos.
4. No es una alerta: no detiene capturas, no entra a los avisos y no dice quién capturó.

### 5.12 Visita al centro

1. El responsable la anota en la puerta. Se guarda en el celular con su identificador y sale por la cola: primero la entrada y luego la salida, que es otro registro. Si dos celulares anotan la salida, cuenta la primera. Ya enviadas, los nombres quedan solo en la copia de esa persona, que se borra al salir o al dejar de ser responsable del centro (`src/lib/offline/borrarVisitas.ts`).
2. La hora es la del celular. Si va adelantada, la base la baja a la hora en que llegó.
3. La app dice hace cuántos días estuvo en otra granja con aves, sin juzgarlo. Solo avisa si pasaron menos días de los que haya puesto el MVZ en `ajustes_visitas`, que empieza sin definir, y nunca impide registrar.

### 5.13 Cambiar una rutina en la app

1. Quien administra la app abre la rutina en Administración. Lo que escribe se guarda solo como borrador; los centros no lo ven.
2. La base arma la versión nueva: toma la vigente y le encima solo lo que `libertades_de_plantilla()` permite. No confía en lo que manda la pantalla.
3. La vista previa abre esa versión con el mismo formulario de los centros, sin guardar, enviar ni tomar fotos.
4. Publicar agrega una fila en `plantillas_rutina`, con quién, cuándo y por qué, y entra al día siguiente. Cada celular la baja al abrir la app con señal.
5. Cada día se cuenta con la versión que se usaba ese día (`src/lib/routines/versiones.ts`), así que el cumplimiento, el informe y los tableros de antes no cambian.
6. Lo que estaba a medias, con error o por enviar termina con su versión. Si dos celulares mandan la misma tarea con versiones distintas, la base las junta en la versión de la primera que llegó.

## 6. Datos y seguridad

- **Permisos por fila** en todas las tablas: cada consulta solo devuelve lo del centro u organización de la persona y lo que su rol permite (ver matriz en Requisitos).
- **Finanzas** en un esquema aparte; solo Dirección y Administración leen montos.
- **Llaves:** la llave de servicio de Supabase, las de WhatsApp, correo y Google viven en variables de entorno del servidor, nunca en el código ni en el celular.
- **Auditoría:** un registro de cambios (tabla `auditoria`) guarda quién cambió qué y el valor anterior. Las visitas al centro no se copian ahí, para que los nombres se puedan borrar; su registro ya dice quién lo hizo y cuándo.
- **Fotos:** se guardan con su metadato interno; las que ve un cliente, también las que manda el equipo, se suben ya sin ubicación.
- **Respaldo:** copia diaria automática de la base de datos y de los archivos, y una prueba de restauración cada trimestre.
- **Entornos:** desarrollo local, pruebas (con datos inventados) y producción, en proyectos de Supabase separados.

## 7. Integración con el Brain y con los agentes

| Qué | Cómo | Cuándo | Fase |
|---|---|---|---|
| Biblioteca del portal | La app lee la carpeta "Publicado para clientes" del Brain y guarda la versión publicada (PDF o video) con su fecha | Al publicar, o cada noche | 2 (en la 1, carga manual) |
| Exportes operativos | Una hoja por centro y una de la red, en una carpeta de exportes del Brain (02_RED_CIIDENNA) | Cada noche | 1 |
| Exportes de finanzas | Solo a la carpeta 08 | Cada semana | 1 |
| Catálogo de rutinas | Se importa la hoja del Brain como plantillas versionadas | Al cambiar el catálogo. Si una rutina ya se cambió en la app, la migración se detiene | 1 |
| Agentes de IA | Conector oficial de Supabase en Claude o tareas programadas con un rol de solo lectura sobre vistas | Según la automatización | 3 |

## 8. Costos mensuales estimados

Precios consultados el 17 y 18 de diciembre de 2026; confírmelos al contratar.

| Servicio | Plan | Costo aproximado | Notas |
|---|---|---|---|
| Supabase | Pro | 25 USD al mes | Incluye un proyecto de cómputo pequeño; cada proyecto adicional suma alrededor de 10 USD. Hasta 100,000 usuarios activos al mes y 8 GB de base de datos. El proyecto de pruebas puede ir en el plan gratuito. |
| Vercel | Pro | 20 USD al mes por cada persona que despliega, con 20 USD de consumo incluidos | El plan gratuito no permite uso comercial. |
| Correo (Resend) | Gratuito y después Pro | 0 USD hasta 3,000 correos al mes (100 al día); Pro desde 20 USD | Se puede empezar en el plan gratuito. |
| WhatsApp Cloud API | Por mensaje entregado | Mensaje de utilidad en México: alrededor de 0.16 MXN; los mensajes de servicio dentro de una conversación iniciada por el cliente traen 1,000 gratis al mes | Ejemplo: 2,000 avisos de utilidad al mes son unos 315 MXN. |
| Dominio | El de grupomurlota.com | Ya existe | Subdominio app.grupomurlota.com (P-020). |
| Claude | El plan que ya usa el equipo, con Claude Code | Según el plan | Para construir y para los agentes. |
| **Total para empezar** | | **unos 45 a 70 USD al mes, más WhatsApp por uso** | Sin contar el tiempo de construcción. |

## 9. Crecimiento y portabilidad

- La carga esperada (cinco centros, unas 50 personas del equipo, cientos a pocos miles de clientes) cabe holgadamente en los planes de arriba.
- **Salida de proveedor:** la base de datos se exporta completa con las herramientas estándar de PostgreSQL; los archivos se descargan desde el almacenamiento, que usa una interfaz compatible con S3. Supabase se puede instalar en un servidor propio, y el código no depende de Vercel salvo la configuración de despliegue.
- Las plantillas de rutina, el catálogo y los textos viven en datos, no en código, y se pueden exportar.

## 10. Estructura del repositorio propuesta

```
murlotapp/
  CLAUDE.md                instrucciones para Claude Code
  docs/                    copia en Markdown de estos documentos
  app/                     Next.js: (centros), (mando), (portal), (admin)
  components/              componentes de interfaz con el diseño Trentera
  lib/offline/             base local, cola de envío y reintentos
  lib/routines/            motor de plantillas de rutina
  supabase/migrations/     cambios de base de datos en SQL, versionados
  supabase/functions/      funciones del servidor (alertas, avisos)
  supabase/seed/           datos inventados para pruebas
  routines/                plantillas importadas del Catálogo de rutinas
  tests/                   pruebas automáticas
```

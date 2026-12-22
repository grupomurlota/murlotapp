# MurlotApp · Diseño de experiencia e interfaz

**Estado:** borrador v0.1 · **Fecha:** 18 de diciembre de 2026 · **Base:** PRD v0.1, Brandbook Grupo Murlota v1.1 (dirección Trentera)

## 1. Para quién diseñamos

- **En el centro:** una persona con botas, guantes o manos sucias, al sol o en una caseta oscura, con un Android sencillo y señal que va y viene. Tiene poco tiempo y no le gusta escribir.
- **En la dirección:** la fundadora y la coordinación, en computadora o tableta, que necesitan ver la red completa y decidir rápido.
- **En el portal:** productoras y productores rurales, compradores de empresas, funcionarios y socios. Los niveles de experiencia digital son muy distintos; casi todos usan el celular y WhatsApp.

## 2. Principios

1. **Hoy primero.** Al abrir, cada quien ve lo que le toca hoy, no un menú.
2. **Números grandes, palabras pocas.** Se captura con botones de más y menos, teclado numérico y valores sugeridos; el texto libre es opcional.
3. **La foto vale más que el texto.** Donde se pueda, una foto sustituye a la descripción.
4. **Siempre se sabe si se envió.** El estado de conexión y los pendientes por enviar se ven en todas las pantallas del espacio Centros.
5. **Un error no se pierde.** Si algo falla, la captura queda guardada en el celular y la app lo dice en palabras simples.
6. **Mismo idioma que la gente.** Español de México, sin tecnicismos de sistemas; "usted" en el portal y "tú" en el espacio Centros.
7. **Cero promesas.** Los textos para clientes siguen el FAQ: no se promete producción, rentabilidad, sobrevivencia, compra del huevo ni financiamiento.

## 3. La dirección Trentera aplicada a una app

La app usa la misma marca que la web y las presentaciones, pero más contenida: es una herramienta de trabajo.

| Elemento | En la app |
|---|---|
| Fondo | Costal #FBFBF8 en casi todas las pantallas; pulpa #D8D3C9 para agrupar y tarjetas |
| Texto | Tinta #14202A para el texto principal; #4A555E para texto secundario |
| Azul Murlota #0090D8 | Encabezados grandes, mapa, gráficas y la barra superior de cada espacio. No se usa para texto pequeño sobre blanco. |
| Botón principal | Azul profundo #00679E con texto blanco (contraste 6.1:1) |
| Noche #0B3A5B | Barra de navegación del mando y fondos de tablero |
| Yema #F2B32A | Pendiente o atención, siempre con texto #2A1D00 |
| Granate #8A2E24 | Alerta crítica, con texto blanco |
| Verde de texto #5E5E14 y verde huevo #B8CC9E | Completo o al día |
| Títulos y cifras | Bricolage Grotesque |
| Interfaz y texto | Libre Franklin, 16 px como mínimo (18 px en captura) |
| Notas a mano | Permanent Marker solo en estados vacíos y celebraciones ("¡trentera llena!"); nunca en datos |
| Fotos | Reales, de los centros y las granjas; nunca bancos de imágenes |

El color nunca va solo: cada estado lleva también ícono y palabra ("Pendiente", "Enviado", "Alerta").

### Recurso propio: la trentera

- **Trentera del día (Centros):** cada rutina de hoy es un huevo en una charola. Cuando se envía, el huevo se llena; si tiene una alerta, se pinta yema.
- **Trentera del mes (Mando):** cada centro tiene una charola de 30 huevos, uno por día de los últimos 30. Completo, parcial o faltante se ve de un vistazo, sin gráficas.
- **Trentera de la granja (Portal):** para el productor, sus capacitaciones, vacunas y visitas forman una charola que se va llenando durante el primer año.

## 4. Navegación por espacio

### Centros (celular, barra inferior)

**Hoy** · **Capturar** · **Parvadas** · **Inventario** · **Más** (vehículos, acopio, caja chica, incidencias, reporte semanal, ayuda)

### Mando (computadora, menú lateral color noche)

**Red** (mapa y trenteras) · **Indicadores** · **Alertas** · **Clientes** (incidencias, solicitudes, granjas, programas) · **Abasto** · **Reportes** · **Administración**

### Portal (celular primero, barra inferior)

**Inicio** · **Biblioteca** · **Incidencias** · **Solicitudes** · **Cuenta**

El Inicio cambia según el tipo de cliente:

| Tipo | Inicio |
|---|---|
| Productor | Mi granja: edad de la parvada, próxima vacuna, último aviso, botón grande "Algo pasa con mis aves" |
| Empresa | Mis pedidos: próxima entrega, pedidos recurrentes, origen del último lote, botón "Reportar un problema" |
| Gobierno o fundación | Mi programa: beneficiarios, granjas entregadas, capacitaciones, sobrevivencia a 6 y 12 meses, documentos |
| Socio de CIIDENNA | Mi centro: trentera del mes, indicadores clave, solicitudes de abasto |

## 5. Pantallas clave

| Pantalla | Espacio | Qué resuelve | Detalles |
|---|---|---|---|
| Hoy | Centros | Qué me toca y qué falta | Trentera del día arriba; lista de rutinas con hora sugerida; indicador de conexión y "3 por enviar" |
| Bitácora de parvada | Centros | Capturar en menos de 2 minutos | Un paso por bloque (aves, mortalidad, alimento, huevo); botones +/− grandes; costales convertidos a kg; total y postura calculados; aviso si repite los números de ayer |
| Foto obligatoria | Centros | Evidencia sin fricción | Cámara a pantalla completa, guía de encuadre (por ejemplo, el frasco con su lote), compresión automática |
| Pendientes por enviar | Centros | Confianza sin señal | Lista de lo guardado en el celular, último intento y botón "Reintentar" |
| Reporte semanal | Centros | Revisar y firmar | Indicadores de la semana, alertas, rutinas faltantes, comentario del responsable y botón "Firmar" |
| Red | Mando | Ver todo de un vistazo | Mapa de México con los cinco centros, semáforo y trentera del mes de cada uno; alertas abiertas a la derecha |
| Centro | Mando | Entender un centro | Parvadas, indicadores con su tendencia, capturas recientes con fotos, reporte semanal |
| Alertas | Mando | Actuar | Lista por severidad, con la acción tomada y quién la atendió |
| Bandeja de clientes | Mando | Que nada se quede sin respuesta | Incidencias y solicitudes con folio, tiempo transcurrido y responsable; filtros por categoría |
| Mi granja | Portal | Saber cómo va mi granja | Trentera de la granja, próximas vacunas, últimas visitas, materiales de mi paquete |
| Abrir incidencia | Portal | Pedir ayuda | Tres pasos: qué pasa (opciones con dibujo), fotos o video corto, urgencia; folio y tiempo esperado de respuesta |
| Solicitud | Portal | Pedir aves o insumos | Catálogo de mi tipo de cliente, cantidad, fecha y lugar; seguimiento por estados; cotización para aceptar |
| Biblioteca | Portal | Encontrar el manual correcto | Búsqueda, filtros por tema, descarga para leer sin señal, fecha de la versión |

## 6. Flujos

**Primera vez del personal de campo:** recibe un WhatsApp con el enlace → entra con su número y un código → instala la app en su pantalla de inicio → ve su centro y la trentera de hoy → una guía de 3 pantallas le explica capturar, foto y "por enviar".

**Productor nuevo:** al entregar su granja, comercial lo da de alta → recibe la invitación → acepta el aviso de privacidad → ve Mi granja con su Carpeta Murlota digital y el calendario de vacunas de su parvada.

**Algo pasa con mis aves:** botón en Inicio → elige "Aves enfermas o muertas" → toma 2 fotos → marca "urgente" → recibe el folio y "Le respondemos en horario de oficina" → el MVZ responde en la app → aviso por WhatsApp → cierra y califica.

## 7. Textos de la app

- Botones con verbo: "Enviar bitácora", "Abrir incidencia", "Firmar reporte".
- Mensajes de error con qué pasó y qué hacer: "No hay señal. Tu bitácora quedó guardada y se enviará sola."
- Estados vacíos con una nota a mano y una acción: "Aún no hay parvadas aquí. Registra la primera."
- Para clientes, siempre el horario y el canal de atención real, sin prometer tiempos que dependan del FAQ pendiente (P-022).

## 8. Accesibilidad

- Pautas WCAG 2.2 nivel AA en todo el portal y el mando.
- Contraste mínimo de 4.5:1 en texto normal; el blanco sobre azul Murlota #0090D8 solo en textos de 24 px en negrita o más.
- Zonas táctiles de 48 px como mínimo (56 px en captura).
- Etiquetas para lector de pantalla en todos los controles; el estado de conexión se anuncia.
- Respeta la preferencia de reducir movimiento.

## 9. Componentes

Barra de conexión · Trentera (día, mes, granja) · Paso de captura con +/− · Campo numérico con unidad · Captura de foto · Tarjeta de rutina · Tarjeta de parvada · Indicador con tendencia · Semáforo de centro · Fila de incidencia o solicitud con folio · Línea de estados (recibida → entregada) · Aviso · Estado vacío con nota a mano.

## 10. Siguiente paso de diseño

Un prototipo clicable de las pantallas clave (Hoy, Bitácora de parvada, Red, Mi granja, Abrir incidencia) para validarlo con el equipo de Veranda y CDMX y con tres clientes antes de construir. Se puede hacer en Claude como diseño interactivo y después pasar a código.

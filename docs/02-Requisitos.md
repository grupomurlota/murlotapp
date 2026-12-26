# MurlotApp · Requisitos funcionales y no funcionales

**Estado:** borrador v0.2 · **Fecha:** 23 de diciembre de 2026 · **Base:** PRD de MurlotApp v0.2

**Prioridad:** **Debe** (sin esto no sale la fase), **Debería** (importante, puede esperar a la siguiente entrega), **Podría** (si sobra tiempo). **Fase:** la del PRD (1 Centros y Mando, 2 Portal, 3 Inteligencia, 4 Campo conectado).

## 1. Acceso y permisos

| ID | Requisito | Prioridad | Fase |
|---|---|---|---|
| RF-ACC-01 | Las personas entran con su correo y un código de un solo uso o, si lo prefieren, con su contraseña. Quien no tiene correo entra con usuario y contraseña. El código al celular queda para después. | Debe | 1 |
| RF-ACC-02 | Cada persona tiene uno o más roles (ver matriz de permisos) y pertenece a uno o más centros u organizaciones cliente. | Debe | 1 |
| RF-ACC-03 | Lo que cada persona ve y edita se decide en la base de datos (permisos por fila), no solo en la pantalla. | Debe | 1 |
| RF-ACC-04 | Los roles de Dirección y Administración, y quien administra las cuentas, usan verificación en dos pasos. | Debe | 1 |
| RF-ACC-05 | Un administrador invita, desactiva y cambia roles; nunca se borran personas con registros, se desactivan y se cierran sus sesiones. | Debe | 1 |
| RF-ACC-06 | La sesión en el celular del campo dura 30 días para no pedir código cada día; se puede cerrar a distancia si se pierde el teléfono. | Debe | 1 |
| RF-ACC-07 | Cada cambio a un registro guarda quién, cuándo, desde qué dispositivo y el valor anterior. | Debe | 1 |
| RF-ACC-08 | Quien olvida su contraseña la cambia sin ayuda, con un código enviado a su correo. A quien no tiene correo, un administrador le da una temporal. | Debe | 1 |
| RF-ACC-09 | No hay registro público. Cada cuenta se crea por invitación, con sus roles y centros; la invitación vence si no se usa. | Debe | 1 |
| RF-ACC-10 | Los roles de Dirección, Administración y administrador de la app (`admin_app`) son reservados: solo los da o los quita alguien de Dirección de toda la red que también administre las cuentas. Nadie cambia sus propios permisos. Antes de guardar, se ve en palabras sencillas qué podrá ver y hacer la persona. | Debe | 1 |
| RF-ACC-11 | Quien administra ve el historial de cada cuenta: quién la creó, quién cambió sus roles o su centro, quién la desactivó y cuándo. | Debe | 1 |
| RF-ACC-12 | En la primera entrada, un recorrido guiado según el rol (en el portal, según el tipo de cliente) enseña a usar la pantalla real; se puede saltar y repetir desde Ayuda, también sin señal. | Debe | 1 |
| RF-ACC-13 | Hay ayuda por pantalla, también en el portal, e instrucciones para instalar la app en Android y en iPhone, disponibles sin señal. | Debería | 1 |

## 2. Centros

| ID | Requisito | Prioridad | Fase |
|---|---|---|---|
| RF-CEN-01 | Cada centro tiene sus módulos (planta de alimentos, reproductora, incubación, crecedora, ponedora, empaque, capacitación, acopio) y sus áreas (casetas y corrales). | Debe | 1 |
| RF-CEN-02 | La pantalla Hoy muestra las rutinas del día según el plan semanal del centro y la frecuencia de cada rutina, con su estado: pendiente, en borrador, enviada, revisada. La apertura y el cierre del centro son dos rutinas. Lo que faltó en los últimos 7 días se puede capturar: cuenta para su día y queda marcado como capturado después. Una rutina nueva no se espera antes de su primer día. | Debe | 1 |
| RF-CEN-03 | Las rutinas se definen como plantillas versionadas (campos, unidades, validaciones, foto obligatoria, SOP), sin programar, a partir del Catálogo de rutinas. | Debe | 1 |
| RF-CEN-04 | Cada captura funciona sin conexión y se envía sola al volver la señal; la persona ve cuántos registros faltan por enviar. | Debe | 1 |
| RF-CEN-05 | Si un registro se editó en dos celulares sin señal, gana el último cambio por campo y queda constancia del conflicto para el responsable. | Debe | 1 |
| RF-CEN-06 | Las fotos se toman desde la app, se comprimen en el celular y guardan fecha, hora y quién la tomó. | Debe | 1 |
| RF-CEN-07 | Validaciones de captura: totales calculados, rangos razonables por rutina, kilometraje que no baja, aviso cuando los números son idénticos al día anterior. **Datos por revisar:** la app busca, en los últimos 14 días, tres o más bitácoras seguidas con los mismos números, bitácoras sin aves, sin alimento o incompletas, y kilometraje que no cuadra. No son alertas ni regaños: no detienen la captura, no entran a los avisos y no dicen quién capturó. Quien los revisa toca «Está bien así», dice por qué y no vuelven a salir; también sin señal. | Debe | 1 |
| RF-CEN-08 | Parvadas: alta, edad calculada, corral, línea genética, hembras y machos, movimientos y su historia. Los movimientos son: mover toda la parvada, separar aves en otra parvada, juntar con otra, entrada o reposición, salida a cliente, salida a otro centro, descarte, sexado, conteo y cierre. Las aves de hoy se calculan por sexo; el conteo físico fija el número y la diferencia queda a la vista. Un movimiento con más aves que las calculadas se guarda y se avisa. Un movimiento equivocado se anula con motivo y sigue en la historia. Cerrar una parvada no borra nada ni cambia el cumplimiento de los días anteriores. Comercial ve solo las aves de hoy. | Debe | 1 |
| RF-CEN-09 | Calendario de vacunación por parvada según el plan del MVZ, con avisos de vacunas próximas y registro de aplicación con foto del frasco y lote. Una parvada separada conserva las vacunas que ya traía. Una vacuna aplicada tarde cuenta para su dosis. El responsable o el MVZ puede aplazar una dosis, con nueva fecha y motivo, o decir que ya se aplicó; lo declarado se distingue de lo registrado con foto. El personal de campo ve las vacunas, sin registrarlas. | Debe | 1 |
| RF-CEN-10 | Inventario de alimento e insumos: entradas, salidas, conteo físico semanal y días de alimento restantes según la tabla de consumo por etapa. El producto se elige de una lista y se reconoce también por otros nombres; se captura en kilos, bultos de 20, 25, 40 o 50 kg, litros, frascos o piezas, y lo que se lleva en unidades distintas no se suma. El conteo es de toda la bodega en una pantalla, el día que tiene cada centro, y guarda la diferencia contra lo esperado solo cuando se puede calcular completa. Compras y quien administra la app mantienen los productos y ligan los nombres que no se reconocen; Dirección los ve. En el piloto los días de alimento salen del consumo de las bitácoras, no de una tabla. | Debe | 1 |
| RF-CEN-11 | Lotes de incubación: carga, paso a nacedora, eclosión y porcentaje de nacimiento por lote, sobre los huevos que pasaron a nacedora. Si el lote no tiene ese dato, se calcula sobre los que entraron, y siempre se dice cuál se usó. | Debe | 1 |
| RF-CEN-12 | Salidas de vehículos y entregas con evidencia (foto y firma). | Debe | 1 |
| RF-CEN-13 | Recepción de acopio por productor, con clases de huevo y merma. | Debería | 1 |
| RF-CEN-14 | Caja chica con categoría y foto del comprobante; los montos solo los ven Administración, Dirección y quien capturó. | Debería | 1 |
| RF-CEN-15 | La app arma el informe semanal del centro, de sábado a viernes, con lo que capturó; el responsable lo revisa, comenta y firma desde el sábado. Si faltaron rutinas, dice cuáles y pide el motivo. Lo firmado se guarda como estaba; lo que cambia después se muestra aparte. Se puede revisar sin señal, firmar después del sábado (queda dicho) e imprimir o guardar en PDF. No lleva montos ni nombres de clientes. | Debe | 1 |
| RF-CEN-16 | Pendientes del centro: lo que falta, lo que hay que enviar y lo que hay que arreglar (material, envíos, equipo, reparaciones, salud de las aves, seguridad y otros), con foto opcional, prioridad, a quién le toca y días abiertos. Se agregan y se cambian sin señal. Cada cambio de estado o nota queda en su historia, con quién y cuándo; para cancelar hay que decir por qué. El personal de campo agrega pendientes y notas, sin cambiar el estado. El Mando ve los de todos los centros. El aviso al responsable y al MVZ, por ahora, es solo dentro de la app. | Debe | 1 |
| RF-CEN-17 | Pedido interno de insumos de un centro a CDMX (vacunas, alimento, etiquetas, cajas) con seguimiento. Cada solicitud de insumos (R-24) entra sola a los pendientes del centro, le toca a Compras y se sigue ahí: por pedir, en camino y recibido. | Debería | 1 |
| RF-CEN-18 | Registro de capacitaciones impartidas y visitas de seguimiento a granjas de clientes. Las registran Comercial, el MVZ y quien administra la app, en Mando → Clientes; el cliente lee el tema y las recomendaciones, y el número de aves es solo para el equipo. | Debería | 2 |
| RF-CEN-19 | Registro de visitantes y medidas de bioseguridad al entrar al centro: nombre, de dónde viene, si estuvo en otra granja con aves y cuándo, si se desinfectó, y sus horas de entrada y salida. Sin teléfono, identificación, placas ni foto. Funciona sin señal. La app dice el dato sin juzgarlo; solo avisa si pasaron menos días de los que pide el MVZ, que empiezan sin definir. | Podría | 3 |

## 3. Mando

| ID | Requisito | Prioridad | Fase |
|---|---|---|---|
| RF-MAN-01 | Mapa de la red con los cinco centros y un semáforo por centro (captura y alertas). Cada punto lleva a los indicadores del centro, y la lista de abajo dice lo mismo en texto. Los pendientes de los centros no cambian el semáforo: están en su propia pantalla y en los avisos. | Debe | 1 |
| RF-MAN-02 | Trentera del mes por centro: 30 días, uno por huevo, coloreados según la captura completa, parcial o faltante. Un día es completo si todo se capturó a tiempo; lo capturado después no falta, pero no sube el porcentaje, y se dice cuántas fueron. | Debe | 1 |
| RF-MAN-03 | Indicadores por centro y de la red (sección 7.2 del Análisis comercial 2027), con filtro por semana y la fuente de cada número. La semana es la del informe (RF-CEN-15), así que las cifras coinciden. Un porcentaje de la red suma los datos de los centros y luego divide; no promedia porcentajes. Un dato que nadie capturó dice «Sin dato», nunca 0, y lo que todavía no se mide se dice. Reportes abre con la red en una hoja: quién firmó, quién falta y las cifras de la semana. La postura de un centro cuenta cada parvada según sus gallinas. | Debe | 1 |
| RF-MAN-04 | Alertas configurables por umbral (mortalidad, postura, caída de postura contra los 7 días anteriores de la misma parvada, nacimiento, días de alimento, falta de captura) con aviso al rol que corresponde. | Debe | 1 |
| RF-MAN-05 | Bandeja de incidencias y solicitudes de clientes con folio, responsable, estado y tiempo transcurrido. Son dos pestañas de Mando → Clientes. En Incidencias va primero lo que nadie ha contestado, se asigna a quien puede atender el caso, y las notas internas van aparte de la conversación. En Solicitudes se agrupa por lo que falta: cotizar, que el cliente acepte, programar y entregar. En Centros, el responsable y logística ven lo de las granjas de su centro. | Debe | 2 |
| RF-MAN-06 | Vista de abasto: existencias por centro con la fecha de su conteo, lo que piden los centros, lo que aceptaron los clientes y propuesta de compra para cuatro semanas, por centro y consolidada. La propuesta sale de lo que cada centro registró, dice con cuántos días de datos se calculó y, si no alcanza, dice qué falta en lugar de una cantidad. Las vacunas van en aves por vacunar, solo de las parvadas que ya existen. Compras ajusta la cantidad, anota y marca lo que va en camino. Se imprime o se descarga, sin montos. | Debería | 3 |
| RF-MAN-07 | Clientes y programas: granjas entregadas, seguimiento, sobrevivencia a 6 y 12 meses, capacitaciones. Está en Mando → Clientes → Programas: arriba cada programa con su avance; abajo, el seguimiento de todas las granjas de clientes, con programa o sin él. La sobrevivencia cuenta las granjas que seguían con aves en su visita, sobre las medidas, y siempre dice cuántas se midieron. | Debería | 2 |
| RF-MAN-08 | Resumen semanal para la dirección preparado por un agente y revisado por una persona antes de enviarse. | Debería | 3 |
| RF-MAN-09 | Exportar cualquier tabla a hoja de cálculo; las de finanzas solo a la carpeta 08. En el piloto, Indicadores descarga su tabla en CSV, sin caja chica. | Debe | 1 |
| RF-MAN-10 | Los indicadores financieros (caja chica, costos) solo aparecen a Dirección y Administración. Se leen en línea del esquema `finanzas`, con sus permisos, y no se guardan en el celular. | Debe | 1 |

## 4. Portal de clientes

| ID | Requisito | Prioridad | Fase |
|---|---|---|---|
| RF-POR-01 | Inicio según el tipo de cliente: productor (Mi granja), empresa (Mis pedidos), gobierno o fundación (Mi programa), socio (Mi centro). El portal nace cerrado: Dirección lo abre en general y cliente por cliente, y solo con un aviso de privacidad publicado. Antes de abrir, la app dice qué le falta a cada cliente (cuenta, granja, pedido, programa o centro, documentos, productos), sin impedirlo. | Debe | 2 |
| RF-POR-02 | Una persona puede pertenecer a varias organizaciones cliente y cambiar entre ellas desde el nombre, arriba. Inicio dice si otra tiene avisos nuevos. Quien administra la app da de alta la cuenta con correo completo y contraseña temporal, agrega a otra organización a quien ya tiene cuenta, y la quita sin borrarla. Junto a cada cuenta se ve si falta cambiar la contraseña temporal, si ya venció o si falta aceptar el aviso. Quien tiene un rol interno vigente no entra al portal. | Debería | 2 |
| RF-POR-03 | Biblioteca filtrada por tipo de cliente y paquete: Carpeta Murlota, manuales, formatos, SOPs para clientes, videos y preguntas frecuentes, con su versión y fecha, búsqueda y PDF que se guardan para leer sin señal. La publican Dirección, el MVZ, Comercial y quien administra la app. Lo que se retira deja de verse, también lo guardado, cuando el celular tiene señal. | Debe | 2 |
| RF-POR-04 | Abrir una incidencia en tres pasos (qué pasa, fotos, urgencia) y seguirla con folio, estado y conversación. Hasta 3 fotos por mensaje, siempre sin su ubicación. El video queda para después: la app no le puede quitar la ubicación. Cuando el caso está resuelto, el cliente lo cierra y, si quiere, lo califica del 1 al 5. Si el cliente llama, escribe o recibe una visita, quien atiende esa categoría en toda la red registra el caso a su petición, con cómo llegó y sin fotos. Lleva el mismo folio, la misma asignación y el mismo reloj de respuesta, y el cliente lo ve como suyo, sin el nombre de quien lo registró. Lo que el cliente escribe en un reporte nuevo, sin las fotos, se queda en su celular hasta que lo envía o sale de su cuenta, aunque se cierre el portal. Antes de salir, la app le dice que se borra. La respuesta que el equipo escribe en Centros y no envía se queda en ese celular aunque salga, y la app se lo dice. Si es urgente, se le pide llamar: al teléfono de atención que ponga Dirección o, si no hay, a su contacto. | Debe | 2 |
| RF-POR-05 | Las incidencias sanitarias y de producción llegan al MVZ; las de entregas, a la logística del centro que atiende la granja; las administrativas, a Administración. Comercial atiende todas, y es la única en equipo, calidad y seguridad. Cada categoría tiene un tiempo objetivo de primera respuesta, que define Dirección en la app; empieza sin definir y el cliente no lo ve. | Debe | 2 |
| RF-POR-06 | Solicitudes desde un catálogo visible según el tipo de cliente (aves de 12 semanas, insumos y aminoácidos, cajas y empaque, equipo, capacitación, huevo), con cantidades, fecha deseada y lugar de entrega. El catálogo no lleva precios. Lo que se pidió no cambia aunque después cambie el catálogo. Comercial y Compras también registran una a petición del cliente, con el mismo catálogo y las mismas reglas. | Debe | 2 |
| RF-POR-07 | Estados de solicitud: recibida, cotizada, confirmada, programada, entregada, cancelada. Cotiza Administración. El administrador del cliente ve los montos y acepta la cotización en la app; los demás usuarios del cliente solo ven el estado. Comercial, Compras o logística del centro programan y marcan la entrega. El cliente puede cancelar mientras no se haya aceptado la cotización. Una cotización sirve hasta el día de su fecha. Después no se puede aceptar y la solicitud no cambia de estado: el administrador del cliente puede pedir una nueva, y el equipo lo ve en la lista. | Debe | 2 |
| RF-POR-08 | Para los insumos que Murlota no vende, la solicitud muestra el proveedor recomendado en lugar de un precio. Una solicitud lleva al menos un producto que Murlota sí venda. | Debería | 2 |
| RF-POR-09 | Mi granja: paquete, número de aves, fecha de entrega, edad de la parvada, próximas vacunas, capacitaciones tomadas, visitas de seguimiento con sus recomendaciones. Las vacunas no se muestran hasta que el MVZ las apruebe para clientes, en Mando → Clientes → Apertura del portal. Con varias granjas, se elige una. Sin señal se ve lo último que se guardó, con su fecha. | Debe | 2 |
| RF-POR-10 | Mis pedidos (empresas): próxima entrega, pedidos recurrentes, entregas con fotos sin ubicación, reporte de calidad y origen del huevo por comunidad, municipio y estado. El nombre de la productora es solo para el equipo. Los pedidos los crean Comercial y quien administra la app; para cambiar uno, el cliente abre un caso. Sin montos. La entrega la registran Comercial, Compras o la logística del centro que la hace. En Centros se puede registrar sin señal: se guarda en el celular y se envía sola al volver; si otra persona ya la registró, la movió o la canceló, no se encima. | Debería | 2 |
| RF-POR-11 | Mi programa (gobiernos y fundaciones): beneficiarios, entregas, capacitaciones, seguimiento, sobrevivencia y documentos del programa, sin datos personales que el convenio no permita. El cliente recibe conteos, nunca la lista. De cada beneficiario se guarda solo su clave del padrón, su municipio y su granja. Los municipios con menos de 3 beneficiarios van juntos, y la sobrevivencia a 6 y 12 meses sale con 5 granjas medidas o más. | Debería | 2 |
| RF-POR-12 | Mi centro (socios de CIIDENNA): por semana, las cifras de su centro que Dirección le encienda (aves, postura, incubación, vacunas y bitácoras hechas), solo cuando el informe de esa semana ya está firmado. Nunca montos, nombres del equipo, fotos, acopio, entregas ni vehículos. Todavía no lleva el cumplimiento de todas las rutinas ni solicitudes de abasto propias del centro. Lo demás, según su acuerdo. | Debería | 2 |
| RF-POR-13 | Todos los textos del portal respetan el FAQ: sin promesas de producción, rentabilidad, sobrevivencia, compra del huevo ni financiamiento. | Debe | 2 |
| RF-POR-14 | Aviso de privacidad y aceptación al primer acceso. Lo publica Dirección; cada versión nueva se vuelve a aceptar, y el cliente puede leerlo después en Cuenta. El aviso dice cómo pedir ver, corregir o borrar sus datos, y la ayuda del portal lleva a él. Sin aviso publicado no se dan de alta granjas ni cuentas de clientes. | Debe | 2 |
| RF-POR-15 | Portal en inglés para socios y aliados internacionales. Se elige en el portal y se recuerda en ese celular. Traduce lo que escribe la app; lo que escribió una persona, los documentos y el aviso de privacidad se quedan como están. Centros, Mando, la entrada y el cambio de contraseña van en español. | Podría | 3 |

## 5. Avisos

| ID | Requisito | Prioridad | Fase |
|---|---|---|---|
| RF-AVI-01 | Bandeja de avisos dentro de la app. Para el personal: una campana con el número de avisos nuevos y una página con lo nuevo y lo anterior de los últimos 14 días, en Centros y en Mando. Cada aviso lleva a su pantalla. Llegan alertas abiertas, pendientes (urgentes, los que le tocan al rol y los cambios en los que uno anotó), informes por firmar, firmados y sin firmar, datos distintos y nombres de productos por ligar. A cada quien, solo lo que su rol puede ver en sus centros; lo que uno mismo hizo no le avisa. En Centros se ve sin señal la última lista. Los casos de clientes sin contestar y las solicitudes por atender le avisan a quien los atiende; las entregas a clientes atrasadas y de hoy, a Comercial, a Compras y a la logística del centro que entrega. El cliente también tiene campana, con lo de los últimos 30 días: respuestas a sus casos, cambios en sus solicitudes y entregas, lo que el equipo registró a su petición, visitas y capacitaciones de su granja, y documentos nuevos, según su tipo. Que la cotización está lista o que ya no está vigente solo le avisa al administrador de su organización, y ningún aviso trae montos. Sus avisos piden señal. | Debe | 1 |
| RF-AVI-02 | Avisos por correo: alertas al equipo, informe semanal listo, invitaciones. | Debe | 1 |
| RF-AVI-03 | Avisos por WhatsApp con plantillas de utilidad aprobadas por Meta: incidencia respondida, solicitud cotizada, entrega programada, vacuna próxima, alerta sanitaria. | Debe | 2 |
| RF-AVI-04 | Cada persona elige por qué canal recibe cada tipo de aviso; las alertas sanitarias críticas siempre llegan por los dos. | Debería | 2 |
| RF-AVI-05 | Los avisos no repetitivos se agrupan (por ejemplo, un resumen diario) para controlar el costo de WhatsApp. | Debería | 2 |

## 6. Biblioteca y conexión con el Brain

| ID | Requisito | Prioridad | Fase |
|---|---|---|---|
| RF-BRA-01 | Los documentos para clientes se publican desde una carpeta del Brain ("Publicado para clientes"); la app muestra la versión publicada y su fecha. Por ahora se suben a mano en Mando → Clientes → Biblioteca; la conexión con Drive va después. | Debe | 2 |
| RF-BRA-02 | Cada noche la app exporta los registros operativos a hojas de Google Drive por centro y una hoja de red; las de finanzas van solo a la carpeta 08. | Debe | 1 |
| RF-BRA-03 | Las plantillas de rutinas se importan desde la hoja Catálogo de rutinas del Brain. | Debería | 1 |
| RF-BRA-04 | Los agentes de IA leen la base de datos con un usuario de solo lectura y vistas sin datos personales ni finanzas. | Debe | 3 |

## 7. Administración

| ID | Requisito | Prioridad | Fase |
|---|---|---|---|
| RF-ADM-01 | Alta y edición de centros (también su día de conteo de la bodega), módulos, áreas y líneas genéticas. El socio de un centro solo lo cambia Dirección. | Debe | 1 |
| RF-ADM-02 | Editor de plantillas de rutina con vista previa y versión. Se cambian los textos y se agregan hasta 5 preguntas por rutina; en algunas también el orden, las opciones, los días y los centros. Lo que usan los indicadores, las alertas, el informe y el dinero no se cambia ahí. Publica quien administra la app, con su motivo, y entra al día siguiente; Dirección lo ve. Lo ya capturado conserva sus preguntas, y se puede regresar a una versión anterior. | Debería | 3 |
| RF-ADM-03 | Catálogo de productos y servicios con visibilidad por tipo de cliente. Lo mantienen Comercial y quien administra la app, sin precios. Un producto nace apagado y no se borra: se apaga. | Debe | 2 |
| RF-ADM-04 | Umbrales de alerta por indicador, etapa y centro. Un límite se puede apagar, en toda la red o en un centro, y la mortalidad puede pedir un mínimo de aves muertas en 3 días. Lo apagado se ve en la pantalla y nunca se apaga solo. | Debe | 1 |
| RF-ADM-05 | Plantillas de mensajes (WhatsApp y correo) en un solo lugar. | Debería | 2 |

## 8. Requisitos no funcionales

| ID | Requisito | Prioridad |
|---|---|---|
| RNF-01 Sin conexión | Todas las rutinas del espacio Centros se capturan sin señal; la app guarda al menos 7 días de capturas y 200 fotos pendientes en el celular. | Debe |
| RNF-02 Celulares sencillos | Funciona en un Android de gama de entrada con 2 GB de RAM y en iPhone; la pantalla Hoy abre en menos de 3 segundos con 3G. | Debe |
| RNF-03 Instalable | Se instala desde el navegador como app web progresiva, con ícono y pantalla completa. | Debe |
| RNF-04 Uso en campo | Botones de al menos 48 px (56 px en captura), texto de 16 px o más, contraste alto para leer al sol, teclado numérico en números, salvo en los que pueden ir bajo cero, como una temperatura: ahí sale el teclado con el signo menos. | Debe |
| RNF-05 Accesibilidad | Pautas WCAG 2.2 nivel AA en el portal y el mando. | Debe |
| RNF-06 Idioma | Español de México; el portal usa "usted" y el espacio Centros "tú". Inglés opcional en el portal. | Debe |
| RNF-07 Seguridad | Permisos por fila en todas las tablas, llaves de servicio solo en el servidor, conexión cifrada, verificación en dos pasos para roles sensibles, límite de intentos de acceso. | Debe |
| RNF-08 Privacidad | Datos personales mínimos, aviso de privacidad, ubicación de las fotos borrada en lo que ve un cliente, derecho a acceso y eliminación de datos. | Debe |
| RNF-09 Respaldo | Respaldo diario automático de la base de datos y de los archivos, con prueba de restauración cada trimestre. | Debe |
| RNF-10 Disponibilidad | 99.5 % al mes para el portal y el mando; los centros siguen capturando aunque el servidor no responda. | Debería |
| RNF-11 Portabilidad | Base de datos estándar (PostgreSQL) y archivos exportables; se puede mover de proveedor sin perder datos (D-008). | Debe |
| RNF-12 Trazabilidad | Auditoría de cambios en todas las tablas de operación y finanzas, conservada 5 años. | Debe |
| RNF-13 Costos | Gasto mensual de servicios visible y con tope de gasto configurado en cada proveedor. | Debe |
| RNF-14 Calidad | Pruebas automáticas en cada cambio, revisión antes de publicar y un entorno de pruebas separado del real. | Debe |

## 9. Matriz de permisos

V = ver, C = crear, E = editar, A = aprobar o firmar, — = sin acceso. "Propio" = solo lo de su centro u organización.

| Área | Dirección | MVZ | Resp. de centro | Personal de campo | Acopio y logística | Compras | Comercial | Administración | Productor | Empresa | Gobierno o fundación | Socio CIIDENNA | Agente IA |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Bitácoras de producción | V | V E | V C E A (propio) | V C (propio) | — | V | — | — | — | — | — | V (propio) | V |
| Parvadas y vacunación | V | V C E A | V C E (propio) | V C (propio) | — | V | V | — | V (su granja) | — | V (su programa) | V (propio) | V |
| Inventario y abasto | V | V | V C E (propio) | V C (propio) | V C | V C E A | — | V | — | — | — | V (propio) | V |
| Pendientes del centro | V C E | V C E | V C E (propio) | V C (propio; agrega notas) | V C E (propio) | V C E | — | — | — | — | — | — | — |
| Datos por revisar | V A | V A (menos kilometraje) | V A (propio) | — | V A (solo kilometraje, propio) | — | — | — | — | — | — | — | — |
| Visitantes del centro | V | V | V C (propio) | — | — | — | — | — | — | — | — | — | — |
| Vehículos y entregas | V | — | V (propio) | — | V C E | — | V | V | — | V (sus entregas) | — | — | V |
| Acopio | V | — | V (propio) | — | V C E | V | V | V | V (sus entregas) | — | — | — | V |
| Caja chica y montos | V A | — | V C (propio) | C (sin ver totales) | C | — | — | V C E A | — | — | — | Según acuerdo | — |
| Informe semanal | V | V | V A (propio) | V (propio) | — | V | — | — | — | — | — | V (propio) | V (borrador) |
| Clientes y granjas | V | V | V (granjas de su centro) | — | V (granjas de su centro) | V | V C E | V | V (su granja) | — | — | — | — |
| Visitas y capacitaciones | V | V C E | V (su centro) | — | V (su centro) | V | V C E | V | V (las suyas, sin aves) | — | — | — | — |
| Apertura del portal y aviso de privacidad | V C A | V A (solo las próximas vacunas) | — | — | — | V | V | V | V (el aviso) | V (el aviso) | V (el aviso) | V (el aviso) | — |
| Incidencias de clientes | V | V C E (sanitarias y de producción) | V (su centro) | — | V E (entregas de su centro) | — | V C E | V C E (administrativas) | V C (propias) | V C (propias) | V C (propias) | V C (propias) | V |
| Solicitudes de clientes, sin montos | V | — | V (su centro) | — | V E (su centro) | V C E | V C E | V | V C (propias) | V C (propias) | V C (propias) | V C (propias) | V |
| Cotizaciones y sus montos | V | — | — | — | — | — | — | V C E | V A (la suya) | V A (la suya) | V A (la suya) | V A (la suya) | — |
| Catálogo de productos, sin precios | V | V | — | — | — | V | V C E | V | V (su tipo) | V (su tipo) | V (su tipo) | V (su tipo) | — |
| Pedidos de empresas y sus entregas, sin montos | V | — | V (su centro) | — | V E (su centro) | V E | V C E | V | — | V (los suyos, sin el productor) | — | — | — |
| Programas y su avance | V; C E (documentos) | V; C E (capacitaciones) | — | — | — | V | V C E | V | — | — | V (los suyos, en conteos) | — | — |
| Biblioteca | V C E | V C E | V | V | V | V | V C E | V | V (su tipo) | V (su tipo) | V (su tipo) | V (su tipo) | V |
| Plantillas de rutina: borradores, historial y publicar | V | — | — | — | — | — | — | — | — | — | — | — | — |
| Usuarios y permisos | V A | — | V (propio) | — | — | — | V C (clientes) | — | — | — | — | — | — |
| Exportes al Brain | V | V | — | — | — | V | — | V (finanzas a 08) | — | — | — | — | V |

En Pendientes del centro, E es cambiar el estado, la prioridad o a quién le toca; el texto no se edita. Quien administra la app (`admin_app`) los ve, sin cambiarlos.

En Datos por revisar, A es decir por qué el dato está bien; el número se corrige en su captura. En Visitantes del centro, C es anotar la entrada y la salida, y nadie las edita. Los días que deben pasar desde otra granja los cambian el MVZ y `admin_app`; Dirección los ve.

En Inventario y abasto, la pantalla Abasto del Mando la ven Dirección, MVZ, Compras, Administración y `admin_app`. C, E y A de Compras son ajustar cuánto pedir, anotar y marcar lo que va en camino; el MVZ cambia ahí solo los frascos y la nota de las vacunas. Administración ve la propuesta sin el alimento, porque no ve las bitácoras, y tampoco las vacunas ni lo que piden los centros. El MVZ no ve lo que aceptaron los clientes.

En Clientes y granjas, y en Visitas y capacitaciones, `admin_app` puede lo mismo que Comercial. Responsable y logística tienen el permiso en la base; en Centros ven el nombre de la granja en sus casos y solicitudes, no su ficha ni la organización. Las cuentas de clientes las crea `admin_app`; que también las cree Comercial está por decidirse. Un cliente no lee ninguna tabla: recibe lo suyo de funciones que revisan su organización.

En Plantillas de rutina, quien cambia y publica es `admin_app`. Los demás del equipo leen las rutinas publicadas, que es con lo que capturan, no los borradores ni el historial.

En Incidencias de clientes, E es contestar, poner notas internas, asignar y cambiar el estado. Los demás que ven el caso leen las notas, menos el responsable del centro. `admin_app` ve todas las incidencias, sin contestarlas. En las dos filas, la C del equipo es registrar a petición de un cliente activo, con el aviso de privacidad publicado, aunque su portal siga cerrado. La logística del centro no registra. Lo de un gobierno o una fundación va sin granja. Aceptar una cotización sigue siendo solo del administrador del cliente.

En Solicitudes, E es programar, marcar la entrega y cancelar. `admin_app` las ve. En Cotizaciones, solo el administrador de la organización ve y acepta la suya. En Biblioteca y Catálogo, `admin_app` puede lo mismo que Comercial. La biblioteca y el catálogo solo tienen pantalla en el Mando, y la app no le muestra el catálogo al MVZ.

En Pedidos, crear y cambiar un pedido es de Comercial y `admin_app`; E, para Compras y logística, es registrar la entrega, cambiarla de fecha o cancelarla. `admin_app` ve las entregas sin registrarlas. Un pedido sin centro solo lo ven los roles de red. En Programas, `admin_app` puede lo mismo que Comercial. Las dos cosas piden un rol de toda la red, menos lo que dice "su centro".

Un socio ve su centro solo en el portal: las cifras por semana que Dirección le encienda, con el informe ya firmado. Eso son sus "V (propio)" de esta tabla; no lee capturas, parvadas ni inventario.

Las celdas "Según acuerdo" dependen de la respuesta a la pregunta abierta sobre lo que ve un socio de CIIDENNA.

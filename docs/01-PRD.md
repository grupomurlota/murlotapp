# MurlotApp · Documento de requisitos de producto (PRD)

**Estado:** borrador v0.2 · **Fecha:** 23 de diciembre de 2026 · **Responsable de producto:** Jorge (equipo de producto) · **Confidencialidad:** interna

**Documentos relacionados:** Requisitos funcionales y no funcionales · Arquitectura técnica · Modelo de datos · Diseño UX/UI · Catálogo de rutinas por centro · Backlog · Guía de ejecución con Claude Code. Todos están en la carpeta 11_ESTRATEGIA_Y_PROYECTOS / MurlotApp del Brain.

## 1. En una frase

MurlotApp es la aplicación de Grupo Murlota para operar la red: una sola app web que se instala en el celular y tiene tres espacios. **Centros**, donde cada CIIDENNA registra sus rutinas aunque no tenga señal. **Mando**, donde la dirección ve toda la red en un solo lugar. **Portal**, donde productores, empresas, gobiernos, fundaciones y socios encuentran manuales, abren incidencias y hacen solicitudes.

## 2. El problema

Hoy la operación de la red vive en hojas de cálculo distintas, en mensajes de WhatsApp y en la memoria de pocas personas:

- **Cada centro registra a su manera.** El informe semanal de Veranda tiene 16 hojas. El reporte de CDMX tiene otras 9, con columnas distintas: caja chica por persona, registro de huevo, alimento, salidas de unidades, agua, vacunas, granja PIIT y etiquetas. Los otros tres centros no tienen un formato común.
- **Los datos se copian a mano.** En las bitácoras de Veranda hay días con filas idénticas a otros días, señal de que se copiaron en lugar de medirse. Un indicador calculado sobre esos datos no es confiable.
- **El informe semanal depende de que alguien lo arme.** No hay forma de saber el sábado qué centros reportaron ni con qué calidad.
- **La dirección consolida a mano y depende de la fundadora** (riesgo R4 del Análisis comercial 2027).
- **Los clientes piden ayuda por correo o WhatsApp sin folio.** No se puede medir cuánto tarda una respuesta, qué problemas se repiten ni cuántas granjas siguen activas a los 6 y 12 meses, que es justo lo que gobiernos y fundaciones piden demostrar.
- **Los programas públicos exigen expedientes auditables** (carpetas de beneficiarios, seguimiento, evidencia), y hoy se arman al final y a mano.

## 3. Objetivos y cómo sabremos que funcionó

| Objetivo | Indicador | Meta a 6 meses de lanzar | Meta a 12 meses |
|---|---|---|---|
| Todos los centros registran igual | Centros que capturan sus bitácoras en MurlotApp | 5 de 5 | 5 de 5 y nuevos centros desde el día 1 |
| Registros completos y confiables | Días con captura completa por centro | 85 % | 95 % |
| Informe semanal sin armado manual | Informes semanales generados y firmados el sábado | 4 de 5 centros | 5 de 5 |
| La dirección ve la red sin consolidar | Tiempo semanal de la dirección en consolidar reportes | menos de 1 hora | menos de 30 minutos |
| Clientes atendidos con folio | Incidencias con primera respuesta en 1 día hábil | 80 % | 90 % |
| Clientes con todo en un lugar | Clientes nuevos con acceso al portal y Carpeta Murlota digital | 100 % | 100 % |
| Impacto medible | Granjas de clientes con seguimiento a 6 y 12 meses registrado | 50 % | 80 % |
| Información sensible protegida | Cifras de facturación visibles fuera de roles autorizados | 0 | 0 |

Las metas se revisan con la dirección al cerrar la fase 0.

## 4. Quién usa MurlotApp

### Equipo de Murlota

| Rol | Qué necesita | Espacio |
|---|---|---|
| Dirección (fundadora) | Ver la red, decidir, aprobar, recibir alertas importantes | Mando |
| Coordinación técnica (MVZ) | Alertas sanitarias, calendario de vacunas, seguimiento de parvadas, atender incidencias sanitarias de clientes | Mando y Centros |
| Responsable de centro (uno por CIIDENNA) | Ver qué falta hoy, revisar capturas, firmar el informe semanal, pedir insumos | Centros |
| Personal de campo | Capturar rápido desde el celular, aunque no haya señal | Centros |
| Acopio y logística (CDMX) | Registrar recepción de huevo, salidas de vehículos y entregas | Centros |
| Compras y abasto | Ver existencias y pedidos de los centros y armar la compra consolidada | Mando |
| Comercial | Atender solicitudes de clientes, dar de alta clientes y granjas | Mando y Portal (vista interna) |
| Administración | Caja chica y comprobantes, con acceso restringido a montos | Centros y Mando |
| Formación | Registrar capacitaciones y publicar materiales en la biblioteca | Mando |

### Clientes y aliados (portal)

| Tipo de cliente | Qué necesita | Qué ve |
|---|---|---|
| Productor con granja Murlota (Autoconsumo, Microempresarial, Miniempresarial, Empresarial) | Manuales y Carpeta Murlota, ayuda cuando algo pasa con sus aves, pedir una nueva parvada o insumos | Su granja, su biblioteca, sus incidencias y solicitudes |
| Empresa que compra huevo (CEDIS, corporativos, comedores) | Hacer y seguir pedidos, reportar problemas de calidad, demostrar el origen del huevo | Sus pedidos, entregas, trazabilidad e incidencias |
| Gobierno o fundación con un programa | Ver el avance del programa, la evidencia y el impacto | Su programa: beneficiarios, entregas, capacitaciones, seguimiento y sobrevivencia |
| Socio de CIIDENNA | Ver la operación de su centro y pedir abasto | Indicadores y rutinas de su centro, sus solicitudes |

### Agentes de IA

Asistentes que leen datos con permisos limitados para preparar el borrador del informe semanal, el plan de abasto, las alertas sanitarias y el resumen para la dirección (sección 7.3 del Análisis comercial 2027). Nunca escriben sin revisión humana.

## 5. Qué hace MurlotApp

### 5.1 Centros (equipo de cada CIIDENNA)

- **Hoy:** la lista de rutinas del día para ese centro, generada por el plan semanal (por ejemplo, miércoles de vacunas y jueves de incubadora), con lo hecho y lo pendiente.
- **Bitácoras:** formularios cortos para cada rutina del Catálogo de rutinas. Incluyen reproductoras, crecimiento, huevo, incubación, vacunación, alimento e insumos, limpieza, vehículos, acopio y caja chica.
- **Funciona sin señal:** guarda en el celular y envía cuando vuelve la conexión, con un aviso claro de qué falta por enviar.
- **Fotos obligatorias** donde el SOP lo pide: limpieza, comprobantes, entregas, frasco de vacuna, odómetro.
- **Validaciones al capturar:** el kilometraje no puede bajar; los totales se suman solos; si un día repite exactamente los números del anterior, la app pide confirmarlo.
- **Datos por revisar:** la app junta los números que se repiten varios días o que no cuadran, sin regañar ni decir quién los capturó. Quien los revisa dice por qué están bien, o se corrigen.
- **Visitas al centro:** quién entra, de dónde viene, si estuvo en otra granja con aves y si se desinfectó. Solo lo mínimo, sin identificación ni teléfono.
- **Parvadas:** cada parvada con su corral, línea genética, edad, vacunas aplicadas y por aplicar, y movimientos.
- **Inventario:** entradas, salidas y conteo de alimento e insumos, con aviso de días de alimento restantes.
- **Informe semanal:** la app lo arma el sábado con los datos de la semana; el responsable lo revisa, comenta y firma.
- **Incidencias internas:** sanitarias, de equipo o de seguridad, con foto y aviso a quien corresponde.

### 5.2 Mando (dirección y coordinación)

- **La red en una pantalla:** mapa de los cinco centros con semáforo y la "trentera del mes" de cada uno: 30 huevos, uno por día, que se llenan según lo capturado.
- **Indicadores** de la sección 7.2 del Análisis comercial 2027: postura, huevo incubable, nacimientos, mortalidad a 12 semanas, aves disponibles contra comprometidas, consumo real contra estándar, vacunación al día, reporte a tiempo, merma de acopio, entregas completas.
- **Alertas** cuando la mortalidad o la postura cruzan el umbral que fije el MVZ, o cuando un centro no captura.
- **Incidencias y solicitudes de clientes** con folio, responsable y tiempo de respuesta. Si un cliente llama, escribe o recibe una visita, el equipo registra lo que pide y el cliente lo ve en su portal.
- **Abasto:** existencias por centro, pedidos internos y propuesta de compra consolidada, calculada con lo que cada centro registró. Donde faltan datos lo dice, sin inventar una cantidad.
- **Clientes y programas:** granjas entregadas, seguimiento, sobrevivencia a 6 y 12 meses, capacitaciones. Antes de abrirle el portal a un cliente, la app dice qué le falta.
- **Resumen semanal para la dirección** preparado por un agente y revisado por una persona.
- **Copia al Brain:** los registros se exportan a hojas de Google Drive para que el Brain y los agentes los lean.

### 5.3 Portal (clientes y aliados)

- **Inicio según el tipo de cliente:** Mi granja, Mis pedidos, Mi programa o Mi centro. Quien es de varias organizaciones cambia de una a otra y ve cuál tiene avisos nuevos.
- **Biblioteca:** Carpeta Murlota, Introducción a la avicultura, formatos, SOPs para clientes, videos y preguntas frecuentes. Se puede descargar para leer sin señal.
- **Incidencias:** "Algo pasa con mis aves", "Mi pedido llegó mal", etc. Se abren en tres pasos con fotos; el cliente ve el estado y conversa con quien lo atiende. Si es urgente, la app le pide llamar también. Lo que escribe no se pierde si no hay señal ni si se cierra el portal; antes de salir, la app le dice que se borra.
- **Solicitudes:** nueva parvada de aves de 12 semanas, insumos y aminoácidos, cajas y empaque, equipo, capacitación o, para empresas, huevo. Flujo: recibida → cotizada → confirmada → programada → entregada. Sin pago en línea en la primera versión.
- **Avisos** por WhatsApp y correo: incidencia respondida, solicitud cotizada, entrega programada, vacuna próxima.
- **Documentos:** convenios, expedientes de beneficiarios, informes de impacto y constancias, según el tipo de cliente.

### 5.4 Administración

Usuarios y permisos, centros y sus módulos, catálogo de productos, plantillas de rutinas, biblioteca (publicar desde el Brain), plantillas de mensajes de WhatsApp y umbrales de alertas.

**Cambiar una rutina sin programar:** quien administra la app cambia los textos y agrega preguntas, ve cómo queda y lo publica con su motivo. Entra al día siguiente. Lo ya capturado conserva sus preguntas y las cifras de los días que ya pasaron no se mueven. Lo que usan los indicadores, las alertas, el informe y el dinero no se cambia ahí.

### 5.5 Acceso y seguridad de las cuentas

Se construye en la fase 1, antes de abrir la app al personal del piloto.

- **Entrar con correo y código:** la persona escribe su correo, recibe un código de un solo uso y entra. Quien lo prefiera puede entrar con su contraseña.
- **Contraseña olvidada:** se recupera desde la pantalla Entrar. La persona confirma que es ella con un código enviado a su correo y escribe una contraseña nueva.
- **Personas sin correo:** entran con usuario y contraseña. Si la olvidan, un administrador les da una temporal, que la app obliga a cambiar.
- **Sesión en el celular:** dura 30 días para no pedir un código cada día, y la captura sin señal sigue funcionando. Si el celular se pierde, un administrador cierra la sesión a distancia.
- **Verificación en dos pasos** para Dirección, Administración y quien administra las cuentas, con una app de autenticación.
- **Solo por invitación:** no hay registro público. Un administrador crea la cuenta con nombre, correo o usuario, uno o más roles y el centro o los centros asignados. La invitación vence si no se usa.
- **Control de roles:** los roles de Dirección, Administración y administrador de la app (`admin_app`) son reservados. Solo los da o los quita alguien de Dirección de toda la red que también administre las cuentas, y solo esa persona puede desactivar o dar una contraseña temporal a quien tenga alguno. Nadie cambia sus propios permisos.
- **Permisos a la vista:** antes de guardar, el administrador ve en palabras sencillas qué podrá ver y hacer esa persona con el rol y el centro elegidos.
- **Historial de cuentas:** quién creó cada cuenta, quién cambió sus roles o su centro, quién la desactivó y cuándo.
- **Baja inmediata:** al desactivar una cuenta se cierran sus sesiones. Las personas con registros nunca se borran.

### 5.6 Primer uso y ayuda

Se entrega junto con el acceso nuevo, para que cada persona aprenda a usar la app desde su primer día.

- **Recorrido guiado:** en la primera entrada, la app señala paso a paso las partes de la pantalla real y explica para qué sirve cada una.
- **Según el rol:** el personal de campo aprende a ver las rutinas de hoy, capturar, tomar la foto y revisar qué falta por enviar. La dirección aprende a leer la red, los indicadores y las alertas. Quien administra aprende a dar de alta personas y asignarles rol y centro.
- **Corto y opcional:** menos de 2 minutos, se puede saltar y se repite cuando haga falta desde Ayuda.
- **Instalar la app:** instrucciones con dibujos para agregarla a la pantalla de inicio en Android y en iPhone.
- **Ayuda siempre a la mano:** una guía por pantalla con respuestas cortas, disponible también sin señal.

## 6. Lo que no hace la primera versión

- Cobros o pagos en línea, facturación electrónica (CFDI), contabilidad o nómina.
- Tienda en línea abierta al público.
- Sensores, cámaras e integración con incubadoras (fase 4).
- App nativa en tiendas: se instala desde el navegador (app web progresiva).
- Respuestas automáticas a clientes sin revisión humana.
- Reemplazar al Brain: los documentos, SOPs y decisiones siguen viviendo en Google Drive; MurlotApp guarda los registros de la operación.

## 7. Fases

| Fase | Cuándo | Qué se entrega | Quién lo valida |
|---|---|---|---|
| 0. Definición | diciembre 2026 a enero 2027 | Estos documentos, prototipo clicable, validación con Veranda, CDMX y 3 clientes, cuentas y repositorio listos | Jorge y dirección |
| 1. Centros y Mando básico | T1 2027 (6 a 8 semanas de construcción) | Acceso, centros, parvadas, rutinas diarias, vacunación, inventario, vehículos, fotos, modo sin señal, informe semanal, tablero de cumplimiento, copia al Brain, avisos por correo. Piloto en Veranda y CDMX; luego los cinco centros | Responsables de centro y MVZ |
| 2. Portal | T2 2027 | Productores y socios primero: biblioteca, incidencias, solicitudes y avisos por WhatsApp. Después empresas (pedidos y trazabilidad) y gobiernos y fundaciones (programa y seguimiento) | Comercial y 3 clientes piloto por tipo |
| 3. Inteligencia | T3 2027 | Agentes de IA (borrador del informe semanal, plan de abasto, alertas, calidad de datos), indicadores completos, caja chica conciliada | Dirección |
| 4. Campo conectado | T4 2027 | Sensores de incubación, cámaras, revisión de portabilidad | Dirección |

Este calendario coincide con la hoja de ruta 2027 del Análisis comercial: formularios en T1, tablero y agentes en T2 y T3, sensores después.

## 8. Reglas que la app debe respetar

- **Facturación:** ninguna cifra de facturación, crédito o utilidad aparece fuera de los roles de Dirección y Administración, y no se exporta fuera de la carpeta 08 del Brain (regla de la fundadora).
- **Mensajes a clientes:** siguen el FAQ oficial. La app nunca promete producción, rentabilidad, sobrevivencia de las aves, compra de todo el huevo ni financiamiento.
- **Asistencia técnica:** se describe como dice el FAQ (remota, en horario de oficina); su duración por tipo de cliente está pendiente (P-022).
- **"Orgánico":** no se usa sin certificado vigente (P-009).
- **Precios al productor:** son información restringida; no se muestran a otros clientes ni en el mando general.
- **Fotos de personas:** solo con consentimiento; las ya públicas se pueden usar (D-015).
- **Datos personales:** se pide lo mínimo y se publica un aviso de privacidad conforme a la ley mexicana de protección de datos antes de abrir el portal.

## 9. Riesgos del proyecto

| Riesgo | Mitigación |
|---|---|
| El personal de campo no adopta la app | Formularios de menos de 2 minutos, números grandes, fotos en lugar de texto, capacitación en el centro, el responsable revisa cada día |
| Mala señal en los centros | Diseño sin conexión desde el inicio; envío automático al recuperar señal |
| Se pide demasiado en la primera versión | Fases cortas; el backlog marca qué es imprescindible |
| Fuga de datos sensibles | Permisos por fila en la base de datos, finanzas en un espacio separado, auditoría de cambios |
| Dependencia de una sola persona técnica | Código en un repositorio de la empresa, documentación en el Brain, Claude Code con instrucciones del proyecto |
| Costos de WhatsApp | Solo plantillas de utilidad, avisos agrupados, correo como respaldo |
| Datos copiados en lugar de medidos | Validaciones, fotos y revisión diaria del responsable |

## 10. Preguntas abiertas de este proyecto

Se registran también en la hoja Preguntas abiertas (P-027 en adelante):

1. ¿Quién es el responsable de producto y quién aprueba cada fase?
2. ¿Qué presupuesto mensual se aprueba para servicios (base de datos, hosting, WhatsApp, correo)?
3. ¿Qué cuentas de empresa se usan para GitHub, Supabase, Vercel y Meta (WhatsApp), y quién las administra?
4. ¿Qué número de teléfono será el WhatsApp Business oficial de MurlotApp?
5. ¿Qué insumos vende Murlota directamente y cuáles se refieren a un proveedor recomendado? (Hoy el alimento se refiere a proveedores sin intermediación.)
6. ¿Quién captura en cada centro, con qué celular (Android o iPhone) y con qué plan de datos?
7. ¿Qué información de su centro puede ver un socio de CIIDENNA, en especial costos y resultados?
8. ¿Qué datos personales de beneficiarios pueden ver gobiernos y fundaciones?
9. ¿Qué umbrales de mortalidad y postura disparan una alerta? (MVZ, P-015)
10. Pendientes que ya existían y bloquean el portal: P-018 (correo comercial), P-020 (dominio y hosting), P-022 (asistencia veterinaria), P-021 (fotos nuevas).
11. ¿Desde qué correo y con qué servicio se envían los códigos y las invitaciones? (Relacionada con P-018 y P-020.)
12. ¿Quién puede crear cuentas además de Dirección, y puede un responsable de centro pedir el alta de su propio personal?
13. Las personas sin correo, ¿recuperan su acceso solo con un administrador o también con un código por WhatsApp?

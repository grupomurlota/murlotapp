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

La app usa la misma marca que la web y las presentaciones, pero más contenida: es una herramienta de trabajo. El 23 de diciembre de 2026 se eligió el aspecto **Costal** (maqueta "Hoy A"): fondo claro, esquinas rectas, el sello arriba y un solo botón amarillo con lo que sigue. Esta sección manda sobre las versiones anteriores de los colores.

| Elemento | En la app |
|---|---|
| Fondo | Costal #FBFBF8 en todas las pantallas. Pulpa #D8D3C9 solo para la charola y su sección (también la franja de avance de la captura), los botones − y + del número, el fondo detrás de una foto y, como tinte suave, el renglón, la opción o el botón secundario que se toca o se señala. Nunca debajo de texto rojo, verde o azul de enlace. Los campos llevan fondo blanco. |
| Texto | Tinta #14202A para el texto principal; #4A555E para el secundario |
| Títulos y cifras | Bricolage Grotesque 800 en noche #0B3A5B |
| Interfaz y texto | Libre Franklin, 16 px como mínimo (18 px en captura) |
| Botón principal | Yema #F2B32A con texto y borde de 2 px #2A1D00 (contraste 8.8:1). **Uno por pantalla**: lo que toca hacer ahora. |
| Botón secundario | Fondo costal, texto y borde de 2 px noche |
| Enlaces | #00679E subrayado sobre costal; noche subrayado sobre pulpa (el azul no llega a 4.5:1 ahí) |
| Noche #0B3A5B | Menú del mando, franja de "Sin señal", líneas que separan secciones (4 px) y barras (2 px) |
| Azul Murlota #0090D8 | Sello, mapa, gráficas y fondos grandes; encima solo texto blanco de 24 px en negrita o más |
| Error y crítico | #C8382A sobre costal o blanco, nunca sobre pulpa; siempre con ícono y palabra |
| Éxito | #22783F sobre costal o blanco, nunca sobre pulpa; siempre con ícono y palabra |
| Pendiente, borrador, por enviar | Neutro: texto secundario con ícono. El amarillo ya no significa "pendiente". |
| Granate #8A2E24 | Reservado para la Asociación Civil; no se usa en la app |
| Colores de huevo | #B8CC9E, #9CCFD3, #EDE6DA y #7A4B32 solo pintan huevos, nunca fondos ni textos |
| Notas a mano | Permanent Marker solo en listas de verdad vacías y celebraciones ("¡Trentera llena!"), una por pantalla, girada 3 grados; nunca en datos |
| Fotos | Reales, de los centros y las granjas; nunca bancos de imágenes. En el repositorio, solo sin personas. |
| Forma | Esquinas rectas en secciones, botones y fotos; 6 px en campos; 12 px en charolas. Sin sombras ni degradados. |
| Listas | Renglones separados por líneas, no tarjetas iguales una tras otra |
| Recorrido de primer uso | Velo noche a 82 % arriba y a los lados de lo señalado, y a 90 % abajo; si el paso no señala nada, todo a 90 %. Lo señalado queda en un hueco con marco costal de 3 px por fuera. La tarjeta va en costal, sin sombra, pegada abajo o arriba de la pantalla. Si lo señalado es el botón amarillo de la pantalla, el botón de la tarjeta es secundario: sigue habiendo uno solo. Sin animaciones. |
| Marca | Sello de 36 px en la barra de Centros y dentro de un círculo blanco sobre noche en el Mando. Los centros se escriben "CIIDENNA Veranda". |

El color nunca va solo: cada estado lleva también ícono y palabra ("Pendiente", "Enviada", "Crítica").

### Recurso propio: la trentera

- **Trentera del día (Centros):** cada rutina de hoy es un huevo en una charola. Cuando se envía, el huevo queda verde con palomita; a medias, se llena hasta la mitad; con aviso, se pinta café con un signo de admiración; lo que falta es un hueco vacío. Solo se dibujan los huecos que hacen falta.
- **Trentera del mes (Mando):** cada centro tiene una charola de 30 huevos, uno por día de los últimos 30. Completo, parcial o faltante se ve de un vistazo, sin gráficas.
- **La semana en Red** cuenta de lunes a ayer; los lunes muestra la semana pasada completa. El día de hoy va aparte, para que una mañana sin capturas no parezca atraso. Solo suma lo hecho a tiempo; si algo se capturó otro día, lo dice debajo ("1 capturada después").
- **En el portal no hay trentera por ahora:** el productor no captura todos los días, así que no hay dato que pintar.

## 4. Navegación por espacio

### Centros (celular, barra inferior)

**Hoy** · **Capturar** · **Parvadas** · **Inventario** · **Más** (pendientes del centro, vehículos, acopio, caja chica, informe semanal, clientes, por enviar, **Ayuda**)

Arriba hay una sola barra de 56 px: sello, centro, campana de avisos y estado de conexión. En las pantallas interiores, el sello cambia por una flecha para volver y el título, y la campana no sale. Durante una captura no se muestra la barra inferior: los botones Atrás y Siguiente quedan fijos abajo.

### Mando (computadora, menú lateral color noche)

**Avisos** (Dirección, MVZ, Compras, Comercial y Administración; en celular, también una campana junto a «Menú») · **Red** (mapa y trenteras) · **Indicadores** · **Alertas** · **Pendientes** (Dirección, MVZ, Compras y quien administra la app) · **Clientes** (clientes y granjas, biblioteca, incidencias, solicitudes, pedidos, programas, catálogo y apertura del portal; cada rol ve sus pestañas, en un renglón que se desliza de lado cuando no cabe, con la abierta a la vista) · **Abasto** (Dirección, MVZ, Compras, Administración y quien administra la app) · **Reportes** · **Administración** · **Ayuda** (al pie del menú, con cualquier rol)

### Portal (celular primero, barra inferior)

**Inicio** · **Biblioteca** · **Incidencias** · **Solicitudes**

Son cuatro para que los nombres quepan enteros en un celular angosto. **Cuenta** y **Ayuda** se abren desde el final de Inicio. Incidencias lleva un punto cuando hay una respuesta sin abrir, y el lector de pantalla oye "Le respondieron"; Inicio lo dice arriba, con cuántos casos son. Arriba van el sello, el nombre de la organización y la campana de avisos; en Cuenta se cambia de organización, si tiene varias, y se cambia la contraseña, se lee el aviso aceptado y se sale. Ayuda trae "Repetir recorrido" (el botón amarillo), dudas según el tipo de cliente y cómo instalar la app. El recorrido inicial es de 4 o 5 pasos según el tipo de cliente y señala las secciones y la Ayuda.

El Inicio cambia según el tipo de cliente:

| Tipo | Inicio |
|---|---|
| Productor | Mi granja: edad de las aves, paquete, entrega, centro que le atiende, visitas y capacitaciones con lo recomendado, y próximas vacunas cuando el MVZ las apruebe. El botón amarillo es "Algo pasa con mis aves" |
| Empresa | Mis pedidos: próxima entrega, pedidos recurrentes y últimas entregas con lo que recibió, fotos y de dónde viene el huevo. El botón amarillo es "Reportar un problema" |
| Gobierno o fundación | Mi programa: avance contra sus metas, municipios, granjas con aves a los 6 y 12 meses, capacitaciones y documentos. No lleva botón amarillo |
| Socio de CIIDENNA | Mi centro: sus semanas con el informe firmado y, en cada una, los datos que Dirección le encendió. Todavía sin trentera ni solicitudes de abasto |

## 5. Pantallas clave

| Pantalla | Espacio | Qué resuelve | Detalles |
|---|---|---|---|
| Hoy | Centros | Qué me toca y qué falta | Trentera del día arriba; lista de rutinas con hora sugerida; indicador de conexión y "3 por enviar" |
| Avisos de Hoy | Centros | Qué más necesita atención | Debajo de la trentera, un renglón por tema (vacunas, incubación… y, al final, los pendientes del centro), nunca uno por parvada o por lote. Se ven 3 como máximo, lo grave primero; el resto sale al pedirlo ("Ver 2 avisos más"). Ninguno es amarillo |
| Avisos | Centros, Mando y Portal | Enterarse de lo nuevo sin buscarlo | La campana lleva el número de avisos nuevos; el lector de pantalla oye "Avisos: 3 nuevos". La página tiene Nuevos y Anteriores, de los últimos 14 días: un renglón con qué pasó, dónde y cuándo, que lleva a su pantalla. Lo crítico va en rojo, con ícono y palabra. Verla los marca como vistos, pero siguen en Nuevos hasta salir. Más de 3 del mismo tema y centro van en un renglón. Sin señal, en Centros, dice "Esta lista es de ayer a las 9:30". No lleva botón amarillo ni repite los avisos de Hoy, que son tareas del día; el único en los dos lugares es el informe por firmar. En el portal son 30 días, los renglones son grandes y pide señal: "Necesita señal para ver sus avisos" |
| Días anteriores | Centros | Capturar lo que faltó en los últimos 7 días | Se llega desde el aviso de Hoy "Faltan 2 rutinas de días anteriores", que es neutro y no cambia la charola ni el botón amarillo. Un bloque por día, del más reciente al más antiguo, solo con lo que le toca a la persona y desde que el centro arrancó. Antes de empezar dice "Esta captura es del martes 10 de marzo. Quedará como capturada después." Sin señal dice de cuándo es la lista, porque otro celular pudo haber capturado |
| Bitácora de parvada | Centros | Capturar en menos de 2 minutos | Un paso por bloque (aves, mortalidad, alimento, huevo); botones +/− grandes; costales convertidos a kg; total y postura calculados; aviso si repite los números de ayer. "¿Cómo sacaste la cantidad?" distingue lo pesado de lo calculado y propone lo de la vez anterior. El agua es opcional: vacía, el resumen dice "Agua: sin medir", nunca 0 |
| Foto obligatoria | Centros | Evidencia sin fricción | Cámara a pantalla completa, guía de encuadre (por ejemplo, el frasco con su lote), compresión automática |
| Por enviar | Centros | Confianza sin señal | Lista de lo guardado en el celular, último intento y botón "Reintentar" |
| Limpieza | Centros | Registrar varias áreas el mismo día | Al terminar, "Registrar otra área" es el botón secundario. En Capturar está todos los días, toque o no toque. Si un área quedó a medias, Hoy lo dice debajo del avance ("1 a medias en tu celular") y lleva a ella |
| Vacunas | Centros | Saber qué toca y qué falta | Las que pasaron su fecha sin que nadie las capturara van en "Sin registro": no son vencidas, no van en rojo ni suman en los avisos. "Registrar" es todo el renglón; "Aplazar" (o "Ya se aplicó" en las que no tienen registro) va debajo, aparte, para no tocar una por otra. Una aplazada dice "Aplazada al 20 mar, no llegó el biológico"; una declarada, "según el centro, sin foto"; lo que falta enviar, "Por enviar". Campo las ve sin botones |
| Parvada (detalle) | Centros | Saber cuántas aves hay y corregir el número | En este orden: aviso y botón amarillo si toca; aves de hoy por sexo, mortalidad acumulada y último conteo con su diferencia ("Conteo del 12 may: 3 más que lo calculado"); vacunas que tocan; los 5 últimos movimientos y "Ver N más"; vacunas sin registro, plegadas. "Registrar movimiento" y "Contar aves" son secundarios. Si faltan aves lo dice con ícono y palabra: "Faltan 5 aves por cuadrar. Haz un conteo." Con 0 aves, el botón amarillo es "Cerrar parvada"; si además faltan por cuadrar, el aviso dice que se cierre si ya no queda ninguna y que se cuente si quedan. No se ofrece cerrar con un número aproximado. Una junta también sale en la parvada que recibió las aves ("Llegaron de CRE-01"), y se anula desde la otra |
| Movimiento de parvada | Centros | Anotar lo que pasó sin que la app estorbe | Primero el tipo, luego solo lo que ese tipo necesita. Hembras y machos por separado, con 0 si no hay. Si salen más aves que las calculadas, avisa y deja seguir. En el conteo: "Primero saca las muertas del día. Luego cuenta solo las vivas." Sin señal, el cambio se ve al momento; si el celular no puede saber el número exacto, dice "Se recalcula al enviar" |
| Anular un movimiento | Centros | Corregir sin borrar | En cada movimiento ya enviado, con motivo y confirmación. Queda en la lista con la palabra "Anulado". Si no se puede, dice por qué y qué hacer |
| Parvadas (lista) | Centros | Encontrar la parvada | Primero las activas; al final, "Cerradas", plegada |
| Incubación | Centros | Saber qué sigue para cada lote | Línea, día y cuándo pasa a nacedora o nace. Lo atrasado lleva ícono y palabra, sin rojo; lo capturado que falta enviar dice "Por enviar". Cada lote que ya nació dice sobre qué huevos va su porcentaje: "720 vivos de 900 huevos en nacedora" u "820 vivos de 1,000 huevos que entraron" |
| Informe semanal | Centros | Revisar y firmar | De sábado a viernes, por área y con la semana anterior en palabras. Solo salen los apartados que el centro tiene; lo que el rol no ve no se menciona. Las fotos se bajan al pedirlas. Las rutinas que faltaron van con su día; las de hoy no se cuentan. "Revisar y firmar" es el botón amarillo desde el sábado y lleva a "Comentario y firma". Ya firmado, muestra lo que se firmó y aparte "Cambió después de la firma". "Imprimir o guardar PDF" es secundario |
| Red | Mando | Ver todo de un vistazo | Arriba, la frase con el estado de la red. Luego el mapa: la silueta de México y un recuadro ampliado con un punto por centro, unido a su nombre y su semáforo; tocar el punto o el nombre lleva a sus indicadores (los centros sin usar la app salen sin enlace). Debajo, un renglón por centro con semáforo y trentera del mes, que es la alternativa en texto. En celular el mapa empieza plegado y dice "1 crítico, 1 al día, 3 por arrancar"; si la letra es tan grande que los nombres no caben al lado, cada punto lleva un número. Lo que no se puede ubicar se dice debajo |
| Indicadores, toda la red | Mando | Saber cómo va la semana y qué centro se sale | Una frase con lo más importante. Abre en la última semana completa; la que va dice "en curso, día 3 de 7" y no se compara. Seis cifras con la semana anterior en palabras, un renglón por centro, tendencia de 4, 12 o 26 semanas y un apartado por área. Solo lleva marca, con ícono y palabra, lo que tiene una alerta abierta. En la tendencia, todos los centros usan la misma escala y la línea se corta donde falta el dato. "Sin dato", "No aplica", "No se mide" y "Tu rol no incluye" son cosas distintas y se dicen. Al final, caja chica (solo Dirección y Administración), "Todavía no se mide" y "Descargar tabla". No tiene botón amarillo |
| Indicadores de un centro | Mando | Entender un centro | Sus últimos 14 días, por parvada. Se llega desde Red o desde su renglón, y arriba está el regreso a toda la red. El MVZ y Dirección ven también, plegadas, las visitas al centro de los últimos 30 días |
| Reportes, la red en una hoja | Mando | Saber quién firmó y cómo cerró la semana | Es lo primero de Reportes: "Firmaron 4 de 5 centros. Falta CDMX.", las cifras de la red y un renglón por centro con su firma, la semana anterior y "Ver su informe". Se imprime en una hoja carta, con la letra a tres cuartos (9 puntos) |
| Reportes, informe de un centro | Mando | Leer un informe | El mismo informe que ve el centro, con sus fotos. Va solo en la pantalla, con regreso a la hoja de la red: así cada uno se imprime sin el otro y con su propio nombre de archivo |
| Alertas | Mando | Actuar | Lista por severidad: un renglón por parvada e indicador, con sus días adentro, la acción tomada y quién la atendió. La caída de postura dice los dos números: "Bajó 15 puntos: 60 % contra 75 % de promedio". Al final, "Datos por revisar" plegado, con su cuenta en neutro: no suma en las alertas y ahí "Guardar" es secundario. "Ver los aclarados" dice por qué, quién y cuándo |
| Límites de alerta | Mando | Que avise solo lo que sirve | Cada límite tiene una casilla "Avisar"; sin marcar dice "Sin alerta" y sigue a la vista. En los de la red, "Poner un límite propio para un centro"; en el propio, "Quitar límite propio", con confirmación, regresa al de la red. La mortalidad agrega "Desde cuántas aves muertas en 3 días". Un solo botón amarillo para guardar todo. Abajo, "Visitas al centro": los días desde otra granja, con su "Guardar" secundario; vacío es sin definir |
| Inventario | Centros | Saber qué hay y contar | Existencias en tres grupos (Alimento, Ingredientes y Otros) con la fecha del último conteo; no restan el alimento servido, por eso se cuenta cada semana. Si un producto se lleva en litros y en kilos, son dos renglones. El día de conteo del centro, "Hacer conteo" es el botón principal, hasta que se haya contado al menos la mitad de sus productos. Con ingredientes y sin alimento hecho: "Anota como entrada el alimento que prepares." |
| Pendientes del centro | Centros | Que lo que falta no se olvide | Está en Más y se llega también desde Hoy. No es «Por enviar», que es lo que espera señal. Primero lo urgente, luego lo que ya pasó su fecha y luego lo que lleva más días. Cada renglón dice qué es, en qué va, a quién le toca y cuántos días lleva abierto, contados desde que se anotó. El estado se lee según lo que se pidió: material, "Por pedir", "En camino" y "Recibido"; envíos, "Por enviar al destino", "En camino" y "Entregado"; lo demás, "Abierto", "En atención" y "Resuelto". Lo que falta enviar lo dice. Se puede agregar y cambiar sin señal |
| Agregar pendiente | Centros | Anotarlo en un momento | Basta con escribir qué falta o qué pasó. El tipo, si es urgente y la foto son opcionales; a quién le toca lo propone la app según el tipo, y va plegado con cantidad, fecha y área. Si es urgente o de salud de las aves, dice "Si es urgente, llama también." No se escriben precios. Capturar tiene su entrada para pedir insumos |
| Datos por revisar | Centros | Revisar un número sin sentirse regañado | Está en Más, y Hoy lleva a ella con un renglón neutro: "3 datos por revisar. Pueden estar bien. Solo échales un ojo." Cada renglón dice el hecho: "REP-01: los mismos números 4 días", "Camioneta 1: 12,000 km de un jalón". "Está bien así" es secundario; al tocarlo pregunta por qué y "Guardar" es el único amarillo. "Abrir captura" sale solo si está en ese celular. Nunca dice quién capturó. Abajo, "Datos distintos": lo que dos celulares anotaron diferente, para el responsable y el MVZ |
| Visitas al centro | Centros | Saber quién está adentro | Está en Más, solo para el responsable. Primero "Adentro ahora", con "Registrar salida" en cada una; luego los últimos 30 días. Una entrada de otro día sin salida dice "Sin salida anotada" y ya no se puede anotar. "Se desinfectó" y "No se desinfectó" llevan ícono y palabra, sin rojo. Abajo dice quién ve los nombres |
| Registrar una visita | Centros | Anotarla en la puerta, sin señal | Se llega desde Capturar o desde la lista. Cuatro preguntas; la hora de entrada es la de abrir la pantalla. Recuerda no pedir identificación ni teléfono. Si estuvo en otra granja con aves, pide el día y dice "Fue hace 2 días." Solo si el MVZ definió los días y pasaron menos, lo avisa en neutro y deja guardar |
| Pendientes | Mando | Ver qué esperan los centros | Por centro, con filtros de centro, tipo y a quién le toca; Compras entra viendo lo suyo. Se abre un renglón a la vez, con su historia. El botón amarillo es el paso que sigue: "Marcar en camino", "Marcar recibido". Cancelar pide decir por qué. Los cerrados de los últimos 14 días van al final, plegados. Quien administra la app los ve sin cambiarlos. Se guarda solo con conexión |
| Abasto | Mando | Saber qué pedir y de dónde sale | Una frase dice cuántos productos hay que pedir para cuatro semanas y a cuántos les faltan datos. Luego, por producto y por centro: cuánto pedir, en kilos y bultos, cuánto usa al día, para cuántas aves, con cuántos días de datos y de cuándo es el conteo. Si la última semana comieron distinto, dice a cuánto saldría el día. La pantalla y el papel dicen que la cuenta supone cuatro semanas como las últimas. Arriba se avisa qué centro tiene parvadas activas sin alimento anotado en la última semana. Lo que le sobra a un centro se dice una vez por producto, para toda la red. Si un centro contó después de marcar algo en camino, el renglón lo dice y trae «Ya llegó». "Faltan datos" dice qué falta y nunca pone un número. Siguen las vacunas por aplicar, en aves; lo que piden los centros y lo que aceptaron los clientes, que no se suman; y las existencias con la fecha de su conteo y para cuántos días alcanza cada alimento, con las mismas cifras de la propuesta; plegado, el que se acaba primero. Compras cambia un renglón a la vez, y solo entonces hay botón amarillo; el MVZ, los frascos. Se imprime o se descarga completa aunque esté plegada, sin montos. Se guarda solo con conexión |
| Conteo de la bodega | Centros | Contar todo de una vez | Un renglón por producto, con su cantidad y "Cambiar unidad". Arriba: "Cuenta después de dar de comer." Vacío es sin contar; 0 sí cuenta. Se guarda solo en el celular y se puede seguir después; uno de otro día pregunta, una vez al día, si se sigue o se empieza de nuevo. También se abre desde Capturar, y a medias se descarta en Por enviar. Lo esperado sale al dejar el cuadro, nunca antes, y es neutro: "La app esperaba 155 kg, contaste 150 kg: faltan 5 kg." En ingredientes dice "se usaron o faltan". Si no se puede calcular completo, no se compara; en alimento dice qué bitácora falta: "Falta la bitácora de hoy; compara cuando se capture." Un solo botón amarillo: "Enviar conteo de 9 productos". En Hoy, el aviso "Hoy toca contar la bodega" es neutro y no cambia la charola |
| Elegir un producto | Centros | Que todos usen el mismo nombre | Buscador y lista, primero lo que ya se mueve en el centro. "Otro" deja escribir y avisa que no contará para los días de alimento hasta que Compras lo ligue. Si lo escrito es otro nombre de un producto de la lista, se guarda el de la lista. Sin la lista en el celular, es un cuadro de texto |
| Productos | Mando | Que lo capturado se reconozca | Arriba, "Nombres por ligar (2)": cuántas capturas, en cuántos centros y la última fecha. "Ligar a…" dice qué va a cambiar antes de hacerlo, y se puede desligar. Si otra persona ya lo ligó a otro producto, avisa a cuál y vuelve a preguntar. Abajo, el catálogo con su unidad, la etapa del alimento y sus otros nombres. En Administración cada quien ve solo sus secciones; Compras, solo esta |
| Incidencias de clientes | Mando | Que nada se quede sin respuesta | Un renglón por caso, con folio, estado, cuánto lleva y quién lo atiende; primero lo que nadie ha contestado. Se filtra por abiertos, por contestar, los que atiendo, resueltos y cerrados (los últimos 50). Lo urgente y lo que pasó su tiempo objetivo llevan ícono y palabra. El caso junta la conversación, la respuesta, las notas internas y en qué va. "Notas internas" dice que el cliente no las ve, y su botón no es amarillo. Dirección y quien administra la app leen, sin contestar. Dirección pone los tiempos objetivo, plegados al final. Quien atiende tiene arriba "Registrar un caso", el botón amarillo de la lista: cliente, granja, cómo llegó, de qué se trata, qué contó y si es urgente. Mientras se llena, la lista se esconde; al terminar se abre el caso. Su primer mensaje se firma "Cliente, por teléfono" |
| Solicitudes de clientes | Mando | Saber qué falta para entregar | Agrupadas por lo que sigue: "Por cotizar", "Esperan al cliente", "Por programar" y "Por entregar"; las terminadas, plegadas. Solo Administración cotiza: la app propone los renglones que vende Murlota y suma el total, que se ve antes de mandarla. Los montos solo los ven Dirección y Administración; a los demás no se les menciona la cifra. Comercial y Compras tienen "Registrar una solicitud", igual que en los casos. Una cotización que venció se queda en "Esperan al cliente", con ícono y palabra: "La cotización venció" o "El cliente pide una cotización nueva" |
| Catálogo de productos | Mando | Decidir qué puede pedir cada cliente | Por categoría, sin precios: en qué se pide, quién lo vende, el proveedor recomendado y qué clientes lo ven. "Los clientes ya lo pueden pedir" empieza sin marcar. Lo cambian Comercial y quien administra la app |
| Biblioteca de clientes | Mando | Publicar el documento correcto | Se agrega como borrador y se publica aparte, con confirmación. Cada documento lleva un PDF, un texto o un enlace, y dice para quién es, su versión y su fecha. Cambiar el PDF, el texto o el enlace crea otra versión. Retirar lo quita del portal, y se puede volver a mostrar |
| Pedidos de empresas | Mando | Que ninguna entrega se pase | Primero las entregas: atrasadas, de hoy y de los próximos 14 días; las entregadas y canceladas, plegadas. Se abre una a la vez y su botón amarillo registra la entrega: lo entregado, fotos ("sin personas") y de dónde viene el huevo, con las recepciones de acopio para elegir. Dice que el cliente nunca ve al productor. También se cambia de fecha o se cancela. Abajo, los pedidos, sin montos |
| Entregas a clientes | Centros | Registrar lo que entrega el centro | Está en Más → Clientes → Entregas. La misma lista, solo con los pedidos de ese centro y el nombre del lugar que recibe. Logística registra; el responsable solo mira. Sin señal enseña la última lista guardada y dice de cuándo es; lo registrado se envía solo al volver la señal. Si no se aceptó, dice por qué y se puede corregir |
| Programas | Mando | Saber si un programa cumple | Un renglón por programa con su avance, y el seguimiento de todas las granjas. La ficha junta el avance, los beneficiarios (uno por uno o pegando clave y municipio, uno por renglón), las capacitaciones y los documentos, que se publican aparte. Recuerda no poner montos ni datos personales. Sin aviso de privacidad publicado no se crean, y lo dice |
| Clientes, en Centros | Centros | Atender a las granjas del centro | Está en Más. "Casos" y "Solicitudes", con el nombre de la granja y no el de la organización. Logística contesta los casos de entregas y programa; el responsable solo mira. Pide señal, y lo dice; la respuesta escrita se queda en el celular y se envía con un toque |
| Clientes | Mando | Tener a cada cliente con su granja | Lista con el estado del portal de cada uno. La ficha junta datos, granjas, visitas y capacitaciones, y cuentas; un formulario abierto a la vez, con el único botón amarillo. Antes de crear un cliente avisa si hay uno con nombre parecido. Cada campo dice si lo lee el cliente o solo el equipo. Sin aviso de privacidad publicado no hay altas, y lo dice |
| Apertura del portal | Mando | Abrir solo cuando todo está listo | Dirección pega el aviso, lo lee como lo verá el cliente y lo publica; abre o cierra el portal y a cada cliente, con confirmación. En cada socio, "Qué ve" tiene cinco casillas, sin marcar al principio. El MVZ entra solo a "Próximas vacunas": lee las vacunas del plan y a qué edad van, y las muestra o deja de mostrarlas a los clientes. Si el plan no se pudo leer, no se puede aprobar |
| Aviso de privacidad | Portal | Leer antes de aceptar | El texto completo y, al final, "Acepto". Si cambió mientras lo leía, muestra el nuevo y lo dice |
| Portal cerrado | Portal | Saber que no es un error | "El portal todavía no está abierto para usted", con "Revisar otra vez" y "Salir" |
| Mi granja | Portal | Saber cómo va mi granja | Datos de la entrega, edad de las aves, próximas vacunas (si están aprobadas) y visitas con sus recomendaciones. Lo que no se sabe no se muestra. Con varias granjas se elige una |
| Reportar un problema | Portal | Pedir ayuda | Tres pasos: "¿Qué pasa?" (de qué se trata, la granja si tiene varias y sus palabras), fotos opcionales (hasta 3) y "¿Es urgente?". Desde "Algo pasa con mis aves" llega con "Salud de las aves" elegida. Si es urgente, pide llamar también. Al enviar dice el folio y "Le respondemos en horario de oficina", sin prometer un tiempo. Sin señal no se envía: lo escrito se queda en la pantalla |
| Caso | Portal | Seguir la conversación | Mensajes y fotos, y quién escribe: "Su mensaje" o "Equipo Murlota", sin el nombre de la persona. El que registró el equipo lo dice en la lista, "Registrado por Murlota a su petición", y su primer mensaje se firma "Lo que nos contó". Cuando está resuelto pregunta "¿Quedó resuelto?": lo cierra, con calificación opcional del 1 al 5, o contesta y el caso sigue. Si se perdió la respuesta de un envío y después cambió lo escrito, primero revisa si lo anterior llegó: "Su mensaje anterior sí llegó. Revise la conversación y envíe este solo si hace falta." |
| Solicitudes | Portal | Pedir aves o insumos y seguir la entrega | Se marca lo que se necesita y cuánto; el buscador sale desde 10 productos. Lo que Murlota no vende muestra el proveedor recomendado, sin cotización. Después, granja, fecha, lugar y notas. La solicitud dice con palabras en qué va y de qué granja es. El administrador de la organización ve la cotización y su botón amarillo es "Aceptar la cotización", con confirmación: "No se paga aquí." Los demás usuarios no ven los montos. Si la cotización ya no está vigente, lo dice sin alarma y el botón amarillo es "Pedir una cotización nueva" |
| Mis pedidos | Portal | Saber cuándo llega el huevo | La próxima entrega es el dato grande, con "Cambió de fecha" si se movió. Los días van en palabras: "Cada lunes y jueves". Cada entrega se abre con lo que recibió, sus fotos y "De dónde viene este huevo": comunidad, municipio y estado. "Pedir un cambio" abre un caso administrativo |
| Mi programa | Portal | Saber cómo va mi programa | Todo en conteos, nunca una lista de personas. Cada meta dice el número y lleva su barra. Las granjas con aves dicen cuántas de cuántas medidas; si faltan, "Todavía no hay suficientes granjas medidas". Con varios programas se elige uno. "Imprimir o guardar PDF" saca el avance completo, sin los documentos |
| Biblioteca | Portal | Encontrar el manual correcto | Un renglón por documento, con tipo, versión y fecha. El buscador sale desde 8 documentos y también encuentra por tipo ("video"); no hay filtros por tema. "Guardar para leer sin señal" y "Quitar de este celular". Si cambió, dice "Hay una versión nueva. Guárdela otra vez para leerla sin señal." Sin señal solo se ve lo que se puede leer. No lleva botón amarillo |
| Mi centro | Portal | Saber cómo va el centro del socio | Las últimas 8 semanas, de sábado a viernes, 5 a la vista. Se abre la más reciente con el informe firmado; las demás dicen "Todavía no está el informe de esta semana". Un dato que nadie capturó dice "Sin dato". Si no hay centro, datos encendidos o semanas, dice cuál falta. No lleva botón amarillo |

## 6. Flujos

**Primera vez:** entra → ve su pantalla (Hoy, Red o, en el portal, Inicio) → un recorrido de 2 a 5 pasos, según su rol o su tipo de cliente, señala las partes de esa misma pantalla → lo termina o lo salta con un toque, y lo repite cuando quiera desde Ayuda. No aparece durante una captura ni crea registros; en Centros también sale sin señal. La app se puede instalar antes, desde Entrar, o después, desde Ayuda.

**Productor nuevo:** al entregar su granja, comercial lo da de alta → recibe la invitación → acepta el aviso de privacidad → ve Mi granja con su Carpeta Murlota digital y el calendario de vacunas de su parvada.

**Algo pasa con mis aves:** botón en Inicio, que llega con "Salud de las aves" elegida → escribe qué pasa → toma 2 fotos → marca "Es urgente" → recibe el folio y "Le respondemos en horario de oficina" → el MVZ ve el aviso en su campana y responde → el portal dice "Le respondieron" → cierra y califica. El aviso por WhatsApp llega después.

**Pedir insumos:** Solicitudes → "Hacer una solicitud" → elige productos y cantidades → recibe el folio → Administración cotiza → el administrador de la organización acepta → Comercial, Compras o logística programan → el cliente ve la fecha → entregada.

## 7. Textos de la app

- Botones con verbo: "Enviar bitácora", "Abrir incidencia", "Revisar y firmar".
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

# MurlotApp · Modelo de datos

**Estado:** borrador v0.2 · **Fecha:** 23 de diciembre de 2026 · **Base:** Arquitectura técnica v0.1 y bitácoras actuales de Veranda y CDMX

Este documento describe las tablas principales en lenguaje sencillo. Quien construya la app lo traduce a migraciones SQL; los nombres técnicos van en `formato_código`. Todas las tablas llevan `id` (UUID creado en el celular cuando se captura sin señal), `creado_en`, `creado_por`, `actualizado_en`, `actualizado_por` y, donde se puede borrar, `archivado_en` en lugar de borrar.

## 1. Identidad y acceso

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `organizaciones` | Murlota y cada cliente o aliado | nombre, `tipo` (murlota, productor, empresa, gobierno, fundación, socio_ciidenna), RFC opcional, municipio, estado, contacto principal, activa |
| `personas` | Perfil de cada usuario, ligado a su acceso | nombre, celular, correo, idioma, preferencias de aviso. La aceptación del aviso de privacidad no va aquí: está en `aceptaciones_aviso` (sección 6.1) |
| `membresias` | En qué organización o centro está cada persona y con qué rol | persona, organización o centro, `rol` (direccion, mvz, responsable_centro, campo, logistica, compras, comercial, administracion, formacion, admin_app, cliente_admin, cliente_usuario, agente), desde, hasta |
| `dispositivos` | Celulares con sesión abierta | persona, nombre, última conexión, cerrar a distancia |
| `contrasenas_temporales` | Quién tiene una contraseña temporal por cambiar | persona, huella (para comprobar que de verdad se cambió; nunca la contraseña), desde cuándo. Nadie la lee desde la app |
| `correos_por_dia` | Cuántos correos se han apartado en el día para cada dirección | huella de la dirección (nunca la dirección), día de México, cuántos (de 1 a 10). No lleva persona ni cuenta. Lo de hace más de 7 días se borra solo. Nadie la lee: solo la usa `apartar_correo()` |

### 1.1 Reglas de cuentas y envíos

Están en las migraciones 0011 a 0013. El proyecto real tiene 0011 desde el 22 de diciembre de 2026, y 0012 y 0013 aplicadas el 22 de diciembre de 2026. Los pasos están en [supabase/APLICAR.md, sección 11](../supabase/APLICAR.md#11-acceso-y-cuentas-0011-a-0013). La migración 0014 agrega las reglas para entrar con un código enviado al correo; sus pasos están en la [sección 12](../supabase/APLICAR.md#12-entrar-con-código-0014-y-correos).

- **Roles reservados:** `direccion`, `administracion` y `admin_app`. Solo los da o los quita quien tiene `direccion` y `admin_app` de toda la red, sin fecha de fin. Solo esa persona cambia, desactiva o da una contraseña temporal a una cuenta que tenga alguno.
- **`admin_app` siempre es de toda la red:** restricción `membresias_admin_app_red` en `membresias` (0012).
- **Nadie cambia su propia cuenta**, y el correo de una persona no se cambia desde la app.
- **Contraseña temporal:** vence a los 7 días. Mientras no se cambie, la cuenta queda en pausa: la base no reconoce ninguno de sus roles y sus envíos esperan en el celular (0013).
- **Entrar con un código (0014):** con un código la persona crea su contraseña aunque la temporal haya vencido. Vale para la sesión que se abrió con un código después de ponerse esa temporal; con cualquier otra sesión, una temporal vencida pide otra. La cuenta sigue en pausa hasta que crea su contraseña. Si hay marca sin huella, hace falta otra temporal, también con código.
- **Tope de correos (0014):** 10 al día por dirección, contados por día de México, sin importar mayúsculas ni espacios. El servidor aparta un lugar antes de cada envío; cuenta lo apartado, se haya enviado o no.
- **Autor de cada envío:** en captura, foto y caja chica, la base compara a quien capturó con la persona que tiene la sesión. Si no coincide o no se entiende, el envío espera en el celular.

| Función | Qué hace | Quién la llama | Migración |
|---|---|---|---|
| `mi_estado_de_acceso()` | Dice si la cuenta está activa, desactivada, con contraseña temporal o sin persona, y cuándo vence la temporal | Cualquier persona con sesión | 0011; desde 0014, para una sesión abierta con un código la temporal no vence |
| `puedo_administrar_cuenta(persona)` | Dice si quien llama puede cambiar esa cuenta | La función `admin-usuarios`, con la sesión de quien administra | 0011; desde 0012 la usan también las reglas de `personas` y `membresias` |
| `guardar_membresias(persona, membresias, mostradas)` | Guarda la lista completa de roles, todo o nada. Si los roles ya no son los que mostraba la pantalla, no cambia nada | Igual que la anterior | 0011 |
| `cuenta_reservada(persona)`, `estado_de_cuenta(persona)` | Tiene un rol reservado; en qué estado está | Uso interno | 0011 |
| `proteger_persona()`, `tomar_turno_de_cuentas()`, `revisar_cuenta_reservada()` | Disparadores de `personas` y `membresias`: aplican las mismas reglas cuando se escribe directo en las tablas | Uso interno | 0012 |
| `exigir_cambio_de_contrasena(usuario)`, `marcar_contrasena_cambiada()` | Marcan una contraseña como temporal y quitan la marca cuando ya se cambió | La primera, solo el servidor y el SQL Editor; la segunda, cada persona para su propia cuenta | 0003; 0013 agrega el turno y el vencimiento; 0014, que con un código se pueda cambiar una temporal vencida |
| `sesion_con_codigo(desde)` | Dice si la sesión de quien llama se abrió con un código a partir de ese momento. Lo lee del token (`amr`: cada forma de entrar con su hora) | Uso interno: no se da a nadie | 0014 |
| `apartar_correo(correo)` | Aparta uno de los 10 lugares del día para esa dirección y dice si se puede enviar | Solo el servidor: la función `correos`, antes de cada envío | 0014 |
| `enviar_captura(p)` | Revisa la cuenta y al autor, y pasa la captura a `enviar_captura_interna(p)`, que la guarda como antes. Si dos celulares mandan la misma tarea con versiones distintas de la rutina, las junta en la versión de la primera | La app | 0006; 0013 agrega la revisión; 0050, las versiones |
| `exigir_envio_de(datos, codigo)` | Revisa la cuenta y al autor de una captura o de una foto | `enviar_captura()` y la regla para subir fotos | 0013 |
| `exigir_envio(autor, codigo)`, `cuenta_habilitada()`, `finanzas.revisar_autor_de_caja()` | La misma revisión por dentro; la última es el disparador de caja chica | Uso interno | 0013 |

Respuestas propias de la base:

| Código | Qué significa |
|---|---|
| `MU001` | La contraseña sigue siendo la temporal |
| `MU002` | La temporal venció y la sesión no se abrió con un código, o no hay con qué compararla: hace falta otra |
| `MU010` | La app es una versión anterior: hay que actualizarla para cambiar roles |
| `MU011` | Los roles de esa persona cambiaron mientras se editaban |
| `MU012` | Antes de recibir un rol reservado, la persona debe cambiar su contraseña temporal |
| `PT401` (captura y caja chica), `55P03` (fotos) | El envío espera en el celular y se reintenta solo |

## 2. Red de centros

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `centros` | Los CIIDENNA | código (CDMX, VER, VCZ, TET, COL), nombre, estado, municipio, socio (organización), responsable, zona horaria, fecha de arranque (desde cuándo se esperan sus rutinas), `dia_conteo` (día en que cuenta su bodega: 0 domingo a 6 sábado; lunes si nadie lo cambia) |
| `modulos_centro` | Qué hace cada centro | centro, `tipo` (planta_alimentos, reproductora, incubacion, crecedora, ponedora, empaque, capacitacion, acopio), activo |
| `areas` | Casetas, corrales, cuartos de incubación, bodegas | centro, módulo, nombre (Caseta 1, Corral 5A, Incubadora INC3), capacidad |
| `lineas_geneticas` | Estirpes | nombre (por ejemplo Domi, Tetra, Coral), color de huevo, origen, notas |
| `plan_semanal` | Actividad principal de cada día por centro | centro, día de la semana, actividad (limpieza, vacunación, incubadora, nacedora, informes, recolección) |

Módulos actuales según CIIDENNAS.xlsx (15 de diciembre de 2026): CDMX con planta de alimentos, crecedora, ponedora y empaque y embalaje; Veranda con planta, reproductora y crecedora; Veracruz con planta, reproductora y crecedora; Tetela con planta, reproductora, crecedora y ponedora; Colmena con planta y crecedora. A esto se suman incubación (Veranda, Veracruz), acopio (CDMX) y capacitación (Colmena), según el Mapa de la red.

## 3. Producción

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `parvadas` | Cada grupo de aves | centro, área actual, línea genética, lote de origen, fecha de nacimiento, hembras iniciales, machos iniciales, `etapa` (iniciacion, crecimiento, desarrollo, prepostura, postura, reproductora), destino (propia, cliente), `fecha_alta` (desde qué día está en la app; vacía en las anteriores a esta columna), `cerrada_en` y `motivo_cierre`, `origen_parvada_id` (de cuál se separó, siempre del mismo centro) |
| `movimientos_parvada` | Todo lo que cambia una parvada, además de sus muertes. En el piloto es la vista `v_movimientos_parvada` sobre las capturas de R-07 (sección 3.1) | parvada, `tipo` (traslado, separar, juntar, entrada, salida_cliente, salida_centro, descarte, sexado, conteo, cierre), fecha en que ocurrió, de área, a área, hembras, machos, aves, parvada o centro de destino, granja de cliente, motivo, anulado, diferencia (solo conteo, sexado y cierre) |
| `registros_parvada_diarios` | Bitácora diaria por parvada o caseta | parvada, fecha, hembras presentes, machos presentes, mortalidad hembras, mortalidad machos, alimento (tipo, cantidad, unidad), agua (litros), observaciones, versión de plantilla |
| `registros_huevo_diarios` | Huevo por clase | parvada o área, fecha, primera incubable, primera no incubable, jumbo, segunda o canica, frágil, deforme, roto, picado, total (calculado), porcentaje de postura (calculado) |
| `lotes_incubacion` | Cada carga de incubadora | centro, incubadora, fecha y hora de ingreso, huevos ingresados, línea, nacedora, fecha de ingreso a nacedora, descartados al pasar, huevos que pasaron a nacedora, fecha de eclosión, nacidos vivos, nacidos muertos, no nacidos, hembras, machos, porcentaje de nacimiento (calculado, sección 3.2) |
| `planes_vacunacion` | Calendario por etapa definido por el MVZ | línea o etapa, vacuna, semana de edad, vía, dosis |
| `vacunaciones` | Aplicación real | parvada, vacuna, fecha programada, fecha aplicada, lote del biológico, frascos usados, responsable, foto |
| `insumos` | Catálogo interno | nombre (alimento iniciador, crecimiento, desarrollo, postura, maíz, pasta de soya, salvado, aceite, calcio fino y grueso, Hi-Shell, Caremix, vacunas, nitrógeno, gas, agua, paja, etiquetas, cajas), unidad base, `unidad_habitual` (la que se propone al elegirlo), `etapa_alimento` (solo en alimento: qué alimento de las bitácoras es), activo |
| `insumos_nombres` | Otros nombres con que se captura un producto | nombre, `clave` (el nombre sin mayúsculas, acentos ni espacios de más; única), insumo, activo (falso = desligado) |
| `movimientos_inventario` | Entradas, salidas y conteos. En el piloto es la vista `v_movimientos_inventario` sobre las capturas de R-08 (sección 3.3) | centro, insumo, `tipo` (entrada, salida, consumo, conteo, ajuste), cantidad, unidad, origen o destino, comprobante (foto), fecha |
| `lotes_alimento` | Producción de la planta | centro, fecha, etapa, ingredientes y kg, total producido, responsable |
| `limpiezas` | Limpieza y desinfección | centro, área, `tipo` (gallinaza, equipo, nidos, incubadora, nacedora, planta), fotos antes y después |

### 3.1 Las aves de hoy

Están en las migraciones 0020, 0021 y 0033 (esta última, aplicada el 25 de diciembre de 2026: [sección 17](../supabase/APLICAR.md#17-separaciones-anuladas-0033)); los pasos para aplicarlas están en [supabase/APLICAR.md, sección 13](../supabase/APLICAR.md#13-parvadas-que-cuadran-0020-a-0022). No hay una tabla de saldos: las aves se calculan cada vez con las capturas de la parvada, así que una que llega tarde, se corrige o se anula no deja nada por reparar.

- **Orden:** por la fecha en que ocurrió cada cosa y, dentro del día, por la hora de su primera captura (`capturas.capturado_inicial_en`, que no cambia al corregir). La bitácora va siempre antes que los movimientos de su día: quien cuenta, cuenta las vivas.
- **Restan:** las muertas de las bitácoras, las salidas, el descarte, y las aves que se van al separar o juntar. **Suman:** la entrada y las que se reciben al juntar. **Fijan el número:** el conteo, el sexado con hembras y machos, y el cierre (en 0). Mover toda la parvada no cambia el número.
- **Por sexo.** Lo anotado sin sexo se cuenta como hembras.
- **Sin cuadrar:** si salieron más aves que las calculadas, se muestra 0 y `sin_cuadrar` dice cuántas faltaron, hasta el siguiente conteo.
- **Diferencia de un conteo:** lo contado menos lo que se calculaba justo antes.
- **Mortalidad acumulada:** muertas entre las aves que entraron (iniciales más entradas). Las que regresan de una parvada que se separó no se cuentan otra vez, hasta el número de las que habían salido; las de más son nuevas (0033). Las salidas y separaciones no cambian esa base. Por confirmar con el MVZ.
- **Separar** crea la parvada nueva con el mismo id de la captura. Conserva línea, nacimiento, etapa, destino y lote, y las vacunas aplicadas hasta ese día. Si no se escribe un código, toma el de origen más «-B»; si ya existe, se numera.
- **Anular** es enviar la misma captura con `datos.anulado = true` y su motivo. No se borra: deja de contar. Una separación no se anula si la parvada nueva ya tiene capturas; se junta con la de origen. Si una captura de la parvada nueva llega después de anularla, la separación vuelve a valer y queda en «Datos distintos» (0033). Si en realidad no se separó, se junta con la fecha de la separación: con otra fecha, y un conteo de la de origen en medio, las aves contarían dos veces.
- **Parvada cerrada:** acepta las capturas que lleguen tarde y no se reabre sola. Se reabre al anular su cierre.

| Vista o función | Qué da | Quién la usa |
|---|---|---|
| `v_aves_parvada` | Aves de hoy por sexo, muertas, salidas, entradas, traspasos, aves que entraron, % de mortalidad acumulada, último conteo con su diferencia y aves sin cuadrar | Quien puede ver la parvada. Todos ven las mismas aves; Comercial recibe vacíos la mortalidad y los movimientos |
| `v_movimientos_parvada` | La historia de movimientos, también los anulados | Quien puede ver las capturas de R-07 |
| `resumen_aves(parvada)` | Lo mismo que `v_aves_parvada`, para una parvada | La vista |
| `libro_aves(parvada)`, `aves_de_parvada(parvada)` | Cada cambio en orden con su saldo; las aves de hoy | Uso interno: no se dan a nadie |
| `centros_de_la_red()` | Id, código y nombre de los centros, para elegir a cuál van las aves | Personal interno |

### 3.2 Vacunas y lotes

Están en la migración 0025, aplicada el 24 de diciembre de 2026.

- **Dosis:** una vacuna del plan en una semana de edad de una parvada. `v_calendario_vacunas` da una fila por dosis, con la fecha del plan (`fecha_programada`) y la que vale hoy (`fecha_efectiva`: la nueva si se aplazó).
- **Qué aplicación cuenta para cada dosis.** Las dosis de una misma vacuna se reparten el tiempo en periodos seguidos que no se enciman, así que una aplicación nunca cubre dos. El de la primera empieza 21 días antes de su fecha y el de la última no termina. Entre dos dosis, el corte es 21 días antes de la siguiente, o a la mitad si están a menos de 42 días. Si en un periodo caen varias, vale la más cercana. Los 21 días están por confirmar con el MVZ.
- **Aplazar o aclarar (R-27)** es una captura más, con parvada, vacuna, semana del plan y decisión. Vale la más reciente por hora de captura. Si el plan cambia de semana, la decisión deja de aplicar. Una fecha imposible no vale y la dosis sigue en su fecha: la nueva va del día de la captura a 180 días después (por confirmar), y la de aplicación, del nacimiento al día de la captura. Solo cuenta lo capturado en el centro de la parvada.
- **Declarada:** «ya se aplicó» deja la dosis aplicada con `declarada = true`, sin registro ni foto. Una vacunación registrada (R-05) le gana. Una fecha posterior al día en que se capturó no la da por aplicada.
- **Parvada separada:** hereda las aplicaciones y las decisiones hasta el día de la separación.
- **Nacimiento:** `v_lotes_incubacion` lo calcula sobre los huevos que pasaron a nacedora o, si faltan, sobre los que entraron; `base_nacimiento` dice cuál (`nacedora` o `ingresados`). `porcentaje_sobre_ingresados` va siempre aparte. Los lotes de la versión 1 de la rutina conservan su cálculo.

### 3.3 La bodega

Está en las migraciones 0027 y 0028, aplicadas el 24 de diciembre de 2026. Los pasos están en [supabase/APLICAR.md, sección 15](../supabase/APLICAR.md#15-bodega-y-alimento-0027-a-0029). No hay una tabla de existencias: salen cada vez de las capturas.

- **Reconocer un producto:** por su nombre y luego por otro nombre activo, sin importar mayúsculas, acentos ni espacios (la ñ sí es otra letra). Si dos dan lo mismo, gana el activo y luego el más antiguo. Uno inactivo sigue reconociendo su historial. Ligar un nombre no cambia las capturas: junta lo que ya había, y desligarlo lo separa. Al cambiar el nombre de un producto, el anterior queda como otro nombre.
- **Un nombre es de un solo producto.** La base rechaza un producto nuevo o con otro nombre si ese nombre ya es de otro producto (también inactivo) o está ligado a otro, y no deja ligar a un producto el nombre propio de otro. El mensaje dice de cuál es. Un producto sí puede volver a llamarse como antes. Los cambios de nombre van de uno en uno, para que dos altas a la vez no se repitan. Los repetidos que ya estuvieran en el catálogo se quedan como están: solo se rechaza uno nuevo.
- **Lo que no está en el catálogo** se junta con la misma regla: «Melaza» y «Meláza» son una sola existencia, con el nombre que se escribió la última vez.
- **Unidades:** kilos, bultos y costales van a kilos; litros, frascos y piezas se llevan aparte. Un litro cuenta como un kilo solo en ingredientes (por confirmar), y las piezas de una vacuna son frascos. Hay una existencia por centro, producto y unidad: lo que no es de la misma unidad no se suma.
- **Existencia:** el último conteo, más lo que entró, menos lo que salió o se consumió. No descuenta el alimento servido. El orden es la hora de la primera captura: corregir un conteo viejo no borra lo que entró después. Un conteo sin cantidad no fija nada; un 0 contado sí.
- **Lo esperado** (`esperado_hoy` y, en cada conteo, `esperado`): la existencia menos el alimento de esa etapa que dicen las bitácoras de los días posteriores al conteo anterior. Se cuenta después de dar de comer, así que lo del día del conteo ya está descontado.
- **Va completo o va vacío.** Es nulo si no hay un conteo anterior; si el producto no se reconoce; y, en alimento, si no tiene etapa, si no se lleva en kilos, si el centro ha manejado más de un producto de esa etapa o si quien pregunta no puede ver las bitácoras. La base no sabe si falta capturar una bitácora: eso lo revisa el celular, que no compara el alimento mientras falte la de hoy o la de otro día posterior al último conteo. La diferencia guardada se corrige sola cuando llega.
- **Alimento servido:** si la captura no trae los kilos, los calcula la base. Una app anterior no conoce los costales de 40 y 50 kg.
- **`v_dias_alimento` no cambia:** una sola cuenta por centro, con todo el alimento en kilos y el consumo de las bitácoras.

| Vista o función | Qué da | Quién la usa |
|---|---|---|
| `v_existencias` | Existencia por producto y unidad, último conteo y lo esperado hoy | Quien puede ver las capturas de R-08 |
| `v_conteos_inventario` | Cada conteo con lo contado, lo esperado y la diferencia | Igual; también el exporte |
| `v_movimientos_inventario` | Entradas, salidas y conteos, con el producto reconocido | Igual |
| `v_nombres_por_ligar` | Lo escrito que no es ningún producto: cuántas capturas, en cuántos centros y la última fecha | Administración → Productos |
| `v_alimento_servido` | Los kilos servidos en cada bitácora, por etapa, y si se pesaron o calcularon | Las vistas de existencias |
| `v_tramos_inventario` | Lo que pasó de un conteo al siguiente. De aquí salen las existencias y las diferencias, para que cuenten igual | Las vistas de existencias |
| `clave_insumo`, `claves_insumo`, `insumo_de_nombre` | Las reglas para reconocer un producto | Las vistas; `src/lib/dominio/insumos.ts` las repite en el celular |
| `kg_por_unidad`, `base_de_unidad`, `a_unidad_base` | Las conversiones de unidades | Igual |
| `veo_rutina(centro, codigo)` | Si la persona ve todas las capturas de esa rutina en ese centro | Las vistas, para no dar una resta a medias |

## 4. Logística y acopio

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `vehiculos` | Flota | nombre (F150, F350, F550), placas, centro |
| `salidas_vehiculo` | Bitácora de salidas | vehículo, chofer, fecha, km inicial, km final, combustible (cuartos), destino, carga, foto del odómetro |
| `entregas` | Entregas a clientes y centros (por construir; las de pedidos recurrentes están en la sección 6.6) | organización destino, solicitud o pedido, fecha, productos, evidencia (foto y firma), incidencias |
| `recepciones_acopio` | Huevo que llega de productores | productor (organización), fecha, piezas por clase, merma (rota, picada, frágil), centro que recibe |

## 5. Rutinas y reportes

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `plantillas_rutina` | Definición de cada rutina del Catálogo | código (R-01…), nombre, módulo, frecuencia, campos (JSON con tipo, unidad, rango y obligatoriedad), validaciones, foto obligatoria, SOP, versión, vigente, `esperada_desde` (primer día en que se espera; vacía = siempre), `vigente_desde` y `anterior_id` (sección 5.8) |
| `ediciones_plantilla` | Borradores e historial de los cambios a las rutinas (sección 5.8) | código, `base_id` (la versión que se cambia), `contenido` (lo que mandó la pantalla), `plantilla` (cómo queda), `estado` (borrador, publicada, descartada), motivo, `regresa_a`, `plantilla_id` (la que se publicó), quién y cuándo |
| `tareas_rutina` | La rutina que toca hoy en un centro | centro, plantilla, fecha, área o parvada, asignada a, `estado` (pendiente, borrador, enviada, revisada, omitida con motivo) |
| `capturas` | Envío de una rutina cuando no hay tabla específica | tarea, datos (JSON), fotos, capturado en (hora del celular), capturado por primera vez en (no cambia al corregir), recibido en (hora del servidor), dispositivo, versión de plantilla |
| `reportes_semanales` | Copia del informe semanal al firmarse. Nadie la lee directo (sección 5.2) | `centro_id`, `corte` (sábado de entrega; uno por centro), `captura_id` (la R-21 con que se firmó; ahí está el comentario), `contenido` (JSON; nulo si no se pudo calcular), `llegaron_despues` (capturas que entraron o cambiaron después de lo que vio quien firmó), `firmado_por`, `firmado_en`, `calculado_en` |
| `umbrales_alerta` | Límites que fija el MVZ | indicador, etapa, centro (o toda la red), valor, severidad, por definir, activo, `apagado` (no avisa y no usa el de la red), `minimo_aves` (mortalidad: aves muertas en 3 días desde las que avisa; 0 = desde la primera) |
| `alertas` | Alertas generadas | centro, parvada, indicador, valor, umbral, `estado` (abierta, atendida, cerrada), acción tomada |
| `capturas_hora_temprana` | Hora más temprana de una captura cuyo primer envío traía una posterior. La escribe la base; la ve quien ve la captura | captura, capturado en |
| `conflictos_sincronizacion` | Choques entre capturas sin señal | registro, campo, valor A, valor B, valor que quedó, revisado por |

**Quién lee una captura** lo dice `puedo_ver_captura(centro, plantilla)`. Desde 0051 la política `capturas_ver` lo pregunta una vez por centro y rutina, con `rutinas_que_veo()`, y no en cada captura: la espera ya no crece con el historial. Cada rol ve lo mismo que antes.

### 5.1 Lo capturado después y las alertas

Están en las migraciones 0024 y 0026, aplicadas el 24 de diciembre de 2026.

- **Capturado después:** desde las 4:00 del día siguiente, hora de México (por confirmar). Se mide con la hora más temprana en que se capturó, así que corregirla no la vuelve tardía, y lo hecho a tiempo sin señal es a tiempo aunque llegue días después, también si otro celular la capturó tarde y envió primero. Esa hora es `capturado_inicial_en` o, si después llegó un envío con una anterior, la de `capturas_hora_temprana`. Lo anterior a `capturado_inicial_en` cuenta como a tiempo. Si una tarea tiene varias capturas, basta una a tiempo.
- **Caída de postura:** promedio de los 7 días de calendario anteriores menos la postura del día, en puntos, con al menos 3 días de bitácora. El promedio vuelve a empezar si las hembras suben más de 5 % y al menos 10 aves. Avisa si baja **más** que el límite.
- **Qué límite manda,** por severidad: el activo más específico (centro y etapa, centro, etapa, red). Si está apagado, no hay alerta y no se baja al siguiente. Con `activo = false` el renglón no cuenta y manda el que sigue.
- **Valores iniciales, por definir con el MVZ:** aviso de caída a 10 puntos; la crítica existe, apagada; el mínimo de aves es 0 en todos.

| Vista o función | Qué da | Quién la usa |
|---|---|---|
| `v_tareas_tardias` | Las tareas cuyas capturas son todas posteriores a su día | Quien puede ver esas capturas |
| `es_captura_tardia(fecha, hora)` | La regla de las 4:00 | La vista; `src/lib/dominio/capturaTardia.ts` la repite en el celular |
| `v_tendencia_parvada` | Muertes de 3 días, promedio de postura de 7 y caída, de los últimos 22 días | `v_alertas` |
| `v_alertas` | Las alertas de los últimos 14 días. `referencia` es el promedio contra el que se compara una caída | Mando |

### 5.2 El informe semanal y los tableros

Están en las migraciones 0030 a 0032, aplicadas el 25 de diciembre de 2026. Los pasos están en [supabase/APLICAR.md, sección 16](../supabase/APLICAR.md#16-informe-semanal-y-tableros-0030-a-0032).

- **La semana** va de sábado a viernes. Se nombra por su corte, el sábado siguiente (`corte_informe(fecha)`).
- **`contenido_informe`** calcula el informe de un centro. Es interna: no revisa permisos y la app no la puede llamar.
- **Dentro del informe,** cada producto de bodega trae su `clave` (el id del producto o, si no está en el catálogo, su nombre normalizado) y cada movimiento, `de_area_id` y `a_area_id`: así un nombre nuevo no parece un cambio después de la firma.
- **Un lote que nació sin fecha anotada** cuenta en la fecha en que pasó a la nacedora o, si tampoco está, en la de carga.
- **`informe_semanal`** es lo que lee la app: `actual` (el cálculo de hoy), `firma` (quién, cuándo y la copia), `sin_firmar` (si se envió con «No» en la firma: quién, su comentario y el motivo de las faltantes; desde 0052), `tareas`, `arranque` y `oculto` (lo que el rol no ve, quitado también de la copia). Lo leen Dirección, MVZ, Compras y quien administra la app, y en su centro el responsable y campo.
- **`reportes_semanales`** tiene RLS sin ninguna política: con sesión no se lee ni se escribe. Guarda acopio, entregas y vehículos, que no todos los roles ven.
- **`indicadores_red`** da, por centro y corte, `produccion`, `incubacion`, `crecimiento`, `sanidad`, `logistica` (acopio, entregas y vehículos) e `informe` (si se firmó, cuándo y si fue el sábado). `al_dia` trae los días de alimento y las aves que cumplen 12 semanas: son de hoy, no de la semana elegida.
- **Permisos por bloque:** cada uno se revisa en cada centro. Sin permiso va nulo y se nombra en `sin_permiso`, nunca una cifra a medias.
- **Sin dato es nulo, no 0.** Un centro no tiene semanas antes de empezar a usar la app.
- **Los porcentajes van en dos partes** (`_num` y `_den`): el de la red es la suma de unas entre la suma de las otras.
- **Las reglas de las cifras están dos veces:** en `contenido_informe` y en `cifras_de_la_red`, que lee todas las semanas de una vez. Si cambia una, cambia la otra; una prueba compara los cinco centros de la demostración. `hubo_incidencia` (0030) decide en un solo lugar si una entrega tuvo incidencia.
- **Vacunas de una parvada cerrada:** `vacunas_de_parvadas_cerradas` (0032) trae las que tocaban antes del día del cierre, porque `v_calendario_vacunas` solo tiene las activas. Repite sus reglas; una prueba compara las dos. Las dos funciones son internas.
- **Sin montos.** La caja chica del tablero se lee aparte, del esquema `finanzas`.

### 5.3 Pendientes del centro

Están en la migración 0034, aplicada el 26 de diciembre de 2026. Los pasos están en [supabase/APLICAR.md, sección 18](../supabase/APLICAR.md#18-pendientes-del-centro-0034).

| Tabla, vista o función | Qué guarda o da | Campos clave |
|---|---|---|
| `incidencias` | Lo que falta, lo que hay que enviar o lo que hay que arreglar en un centro | centro, área, `categoria` (abasto, envio, equipo, mantenimiento, sanitaria, seguridad, otra), texto, cantidad (texto, nunca un monto), `para_el`, `prioridad` (normal, urgente), `le_toca_a` (centro, compras, logistica, direccion, mvz), `estado` (abierta, en_atencion, resuelta, cancelada), `foto_ruta`, `abierta_el`, `cerrada_el` |
| `incidencias_cambios` | La historia de cada uno | incidencia, centro, estado, prioridad, a quién le toca, nota, `hecho_en` (hora del celular). Lo que no cambió va nulo |
| `v_incidencias` | Los pendientes con `dias_abierta` | Los mismos |

- **Nadie edita un pendiente.** Cada cambio es una fila nueva y la base recalcula cómo queda: en cada campo manda el último valor por `hecho_en`. Así da lo mismo en qué orden lleguen los cambios. Con sesión solo se lee y se agrega.
- **Sin duplicados:** el id lo crea el celular en las dos tablas.
- **Días abiertos:** desde `abierta_el`, el día en que se anotó y no en que se envió, hasta el cierre o hasta hoy, con la fecha de México. La regla está dos veces, en `dias_abierta` y en `src/lib/dominio/incidencias.ts`; si cambia una, cambia la otra.
- **Una hora adelantada** se recorta a la del servidor, para que ese celular no gane siempre.
- **Cancelar** lleva nota.
- **Fotos:** solo se acepta una que subió la misma persona, en la carpeta de ese centro y fuera de `finanzas`. La ve quien ve el pendiente (`puedo_ver_evidencia`).
- **Solicitudes de insumos (R-24):** cada una crea un pendiente con **el mismo id que su captura**, de categoría `abasto` y que le toca a Compras. Corregir la solicitud corrige el pendiente mientras siga abierto. Si el pendiente fallara, la captura se guarda igual. Las que ya existían entran abiertas al aplicar la migración.
- **Quién:** la matriz está en docs/02, sección 9.

### 5.4 Avisos dentro de la app

Están en la migración 0035, aplicada el 26 de diciembre de 2026. Los pasos están en [supabase/APLICAR.md, sección 19](../supabase/APLICAR.md#19-avisos-dentro-de-la-app-0035).

| Tabla o función | Qué guarda o da | Campos clave |
|---|---|---|
| `mis_avisos(centro)` | Los avisos de quien tiene la sesión, de los últimos 14 días. Con centro, los de Centros; sin centro, los de Mando | `calculado_en`, `visto_hasta`, `faltaron` y `avisos` (id, tipo, si es crítico, título, detalle, centro, fecha y ruta) |
| `avisos_vistos` | Hasta cuándo vio cada persona cada bandeja | persona, centro (nulo en la de Mando), `visto_hasta` |
| `marcar_avisos_vistos(hasta, centro)` | Mueve esa marca, solo la propia. Nunca la regresa ni pasa de la hora de la base | |

Los avisos de los clientes en el portal van aparte: están en la [sección 6.8](#68-avisos-del-cliente).

- **Los avisos no se guardan.** Se calculan de las alertas, los pendientes, las firmas del informe (R-21), los datos distintos y los nombres por ligar. Al resolverse el asunto, el aviso deja de salir.
- **Permisos:** la función corre con los de quien pregunta, así que no puede traer nada que esa persona no vea. Encima, cada aviso va solo a los roles a los que les toca:

| Aviso | En Centros | En Mando |
|---|---|---|
| Alerta abierta | Los roles que recibe cada indicador | Los mismos |
| Pendiente urgente | Responsable, campo y logística | Dirección, MVZ y Compras |
| Pendiente que le toca a mi rol | Responsable (los del centro) y logística | Dirección, MVZ y Compras, cada uno los suyos |
| Cambio o nota de otra persona en uno que anoté | Quien lo anotó | Quien lo anotó |
| Informe listo para firmar, desde el sábado | Responsable | |
| Informe firmado | | Dirección y MVZ |
| Informe sin firmar, desde el martes | | Dirección |
| Datos distintos por revisar | Responsable y MVZ | |
| Nombres de productos por ligar | | Compras |
| Casos de clientes sin contestar (0040) | Logística, los de entregas de su centro | Comercial, MVZ y Administración, los que cada uno atiende |
| Solicitudes de clientes por atender (0040) | Logística, las confirmadas de su centro | Administración, las recibidas; Comercial y Compras, las confirmadas |
| Entregas de clientes por registrar, las de hoy y las atrasadas (0045) | Logística, las de su centro | Comercial y Compras |

- **La fecha** de un aviso es cuándo lo supo la base, no el día del dato: una captura que llega tarde sí sale como nueva.
- **Casos y solicitudes de clientes** van en un solo renglón por tema, con cuántos son. Un caso cuenta si no está resuelto y lo último lo escribió el cliente. No llevan lo que escribió ni montos.
- **Entregas de clientes por registrar** también va en un solo renglón. Es nuevo cada día que toca una entrega, y sale mientras la más reciente sea de los últimos 14 días. Cuenta las de los últimos 60.
- **Se juntan** más de 3 del mismo tema y centro en un renglón, sin mezclar lo nuevo con lo ya visto.
- **Si un tema falla,** los demás salen y `faltaron` dice cuál. La app avisa y no marca nada como visto.
- **Sin montos.**

### 5.5 Abasto

Está en la migración 0047, **aplicada el 26 de diciembre de 2026**. Los pasos están en [supabase/APLICAR.md, sección 25](../supabase/APLICAR.md#25-abasto-0047).

| Tabla o función | Qué guarda o da | Quién |
|---|---|---|
| `abasto_ajustes` | Lo que se cambió a mano, una fila por centro y producto o vacuna: `cantidad` (nula usa la propuesta), `nota` (hasta 200 letras, sin `$`), `en_camino` y `en_camino_en` | La leen Dirección, MVZ, Compras, Administración y `admin_app`, de toda la red. Nadie con sesión la escribe directo |
| `abasto_de_la_red()` | Existencias, propuesta por centro y producto, vacunas por aplicar, pendientes de abasto y lo que aceptaron los clientes | Los mismos. Corre con los permisos de quien pregunta: lo que no ve llega nulo |
| `aves_por_dia(parvadas, desde)` | Las aves con que cada parvada empezó cada día, según el libro de aves; nulo si no se sabe. `corregida` dice si un conteo o sexado posterior cambió las de ese día | La usa la anterior. Solo da renglones a Dirección, MVZ, Compras y `admin_app` |
| `guardar_abasto(cambio)` | Cambia solo los datos que vienen; nulo borra | Compras, todo; el MVZ, cantidad y nota de las vacunas |

- **Propuesta:** lo que el centro usa al día por 28, menos lo que le queda y lo que va en camino, hacia arriba y nunca menor que cero.
- **Uso del alimento,** por centro y etapa: lo que come un ave al día por las aves que hoy comen esa etapa en parvadas activas. Lo que come un ave son los kilos servidos en las últimas cuatro semanas entre las aves de esas mismas bitácoras, sumadas día por día, sin importar en qué parvada estaban ni si ya se cerró. Pide 7 días con dato y alguno en los últimos 7.
- **Qué bitácoras no entran en esa división:** las que no tienen aves conocidas, las de una parvada con dos etapas el mismo día, las del día en que se separó o se juntó y las de los días en que las aves estaban mal: un conteo o sexado posterior las cambió en más de 5%. Sus kilos sí se restan de la bodega. Si por esa corrección no quedan 7 días recientes, no hay cifra (`aves_corregidas`).
- **Última semana:** `diario_7` es el mismo cálculo con los últimos 7 días. Solo sale si hay 4 días con dato y difiere más de 15%; la propuesta no cambia.
- **Etapa de una parvada:** la de su última bitácora hasta ese día; si no tiene, la de la parvada de la que se separó. Sin bitácora en cuatro semanas no entra, y `parvadas_sin_bitacora` dice cuántas son. `parvadas_sin_alimento_reciente` cuenta las que sí entran, con todas sus aves, pero no tienen alimento anotado en los últimos 7 días.
- **Aves sin contar:** si a una parvada que come esa etapa le faltan sus aves, no hay cifra (`sin_aves`).
- **Uso de lo demás:** lo que bajó entre conteos seguidos de los últimos 56 días, más lo que entró y menos lo que salió. Un tramo donde subió sin una entrada no cuenta, y uno entre dos conteos en cero tampoco: no había qué usar. Pide 7 días útiles.
- **Lo que le queda:** el último conteo, con lo que entró y salió después y menos lo usado desde entonces. En alimento, un día completo sin bitácora se estima con las aves y la etapa de ese día. Un conteo de más de 14 días ya no sirve para proponer.
- **Sin propuesta:** `motivo` dice qué falta y la cantidad va nula, nunca en cero. Un centro que prepara su alimento no recibe propuesta de alimento preparado.
- **En camino:** al marcarlo se quita la cantidad ajustada. Las entradas que registra el centro lo van descontando. `contado_despues` dice si el centro contó después de marcarlo: quizá ya está en ese conteo.
- **Días de alimento:** la pantalla divide lo que queda entre el uso, de esas mismas cifras. No usa `v_dias_alimento`, que junta todas las etapas y no estima los días sin bitácora; esa vista sigue en Centros, Alertas y Red.
- **Lo que se lee:** 28 días de bitácoras y 120 de movimientos de bodega. Un producto sin movimientos en 120 días no sale.
- **Vacunas:** las del calendario de parvadas activas, de vencidas a 28 días, en aves por vacunar. Los frascos los escriben Compras o el MVZ.
- **No se suman** los pendientes de los centros ni las solicitudes de clientes: no están ligados a un producto de la bodega.
- **SUPUESTO:** los plazos de 28, 56, 120, 14 y 7 días están por confirmar.
- **Sin montos.**

### 5.6 Datos por revisar

Está en la migración 0049, **aplicada el 26 de diciembre de 2026** (`supabase/APLICAR.md`, sección 27).

| Tabla o vista | Qué guarda o da | Campos clave |
|---|---|---|
| `v_datos_por_revisar` | Los números de los últimos 14 días que se repiten o que no cuadran, y si alguien ya los aclaró | `clave`, `regla`, `tipo`, centro, `lugar` (parvada, área o vehículo), captura, `desde`, `hasta`, `cuantas`, `km_antes`, `km_despues`, `motivo`, `revisado_por`, `revisado_en` |
| `datos_revisados` | «Está bien así», con su motivo. Solo se agrega | centro, `regla`, `claves`, `motivo` (hasta 300 letras), `hecho_en` (hora del celular) |

| Regla | Cuándo sale | Quién la ve y la aclara |
|---|---|---|
| `repite` | 3 o más bitácoras seguidas (R-01, R-02, R-03) del mismo lugar con los mismos números, si además se repiten dos o más clases de huevo o hubo muertes y las aves siguen iguales. Repetir solo aves, alimento, agua o temperatura es normal y no sale | Responsable, MVZ y Dirección |
| `vacia` | Una bitácora de parvada con 0 aves o sin alimento. Con 0 aves, solo mientras la parvada sigue activa: al cerrarla se quita | Los mismos |
| `incompleta` | Falta un campo obligatorio de la versión con que se capturó | Los mismos |
| `km` | En R-14: va para atrás, salta más de 1,500 km, no tiene regreso aunque ya hubo otro viaje, o fue de 0 km | Responsable, logística y Dirección |

- **No son alertas.** No están en `v_alertas` ni en los avisos, no detienen ninguna captura y no dicen quién capturó.
- **SUPUESTO:** las 3 bitácoras, qué números hacen rara una racha y los 1,500 km, por confirmar con el MVZ y Dirección.
- **La clave** no cambia mientras los números sean los mismos: por eso lo aclarado no vuelve a salir. Si se corrige la captura, el renglón se quita solo o sale con otra clave.
- **Los permisos** son los de cada captura (`puedo_ver_captura`), y encima `puedo_revisar_datos(centro, regla)`. La copia del celular la comparten varias personas, así que la pantalla repite el filtro (`src/lib/dominio/datosPorRevisar.ts`).

### 5.7 Visitas al centro

Está en la migración 0049, **aplicada el 26 de diciembre de 2026** (`supabase/APLICAR.md`, sección 27). Es la rutina R-13 del catálogo, con tablas propias: no se captura como las demás rutinas.

| Tabla o vista | Qué guarda o da | Campos clave |
|---|---|---|
| `visitas_centro` | Quién entró | centro, `nombre`, `viene_de`, `otra_granja` (si, no, no_sabe), `ultima_granja`, `ultima_granja_el`, `desinfeccion`, `entro_en` |
| `visitas_centro_salidas` | La salida. Si dos celulares la anotan, cuenta la primera | visita, centro, `salio_en` |
| `v_visitas_centro` | La visita con su salida y `dias_desde_otra_granja` | Los mismos |
| `ajustes_visitas` | Cuántos días deben pasar desde otra granja con aves | Un solo renglón, `dias_otra_granja` (1 a 365). Empieza sin renglón: sin definir |

- **Quién:** el responsable registra las de su centro. Las leen él, el MVZ y Dirección. Nadie las edita ni las borra. Los días los cambian el MVZ y `admin_app` de toda la red.
- **Los nombres son de personas.** No van al exporte del Brain, a las hojas de cálculo, a los reportes, al Abasto, a los avisos, a la auditoría, al portal ni a las vistas `v_agente_*`. En «Por enviar» se lee la hora, nunca el nombre. Por eso estas tablas no llevan el disparador de auditoría.
- **Lo que no se pide:** teléfono, identificación, placas ni foto.
- **Sin juzgar:** mientras los días estén sin definir, la app solo dice hace cuántos días fue. Definidos, avisa si pasaron menos y deja registrar.
- **En el celular** los nombres se borran al salir, al dejar de ser responsable de ese centro y cuando la base ya no los regresa. Una visita que falta por enviar nunca se borra sola.
- **Falta decidir** cuánto tiempo se guardan los nombres y qué aviso de privacidad se pone en la entrada. Hoy nada los borra de la base.

### 5.8 Cambiar las rutinas en la app

Está en la migración 0050, **aplicada el 26 de diciembre de 2026** (RF-ADM-02).

- **Publicar agrega una fila** en `plantillas_rutina`. Una versión publicada no se cambia ni se borra, y nadie escribe directo en la tabla. Las versiones 1 a 100 son de migraciones; las de la app empiezan en 101. Una migración de plantillas que encuentre una versión de la app se detiene, para no pisar ese cambio.
- **Qué versión se usa cada día:** la vigente desde su `vigente_desde`; antes de ese día, la de `anterior_id`. Los indicadores, el informe y Hoy usan esa regla (`src/lib/routines/versiones.ts`), así que un cambio no mueve los días que ya pasaron.
- **Entra al día siguiente.** Regresar a una versión entra el mismo día si no cambian los días ni los centros.
- **La base arma la versión nueva** con la vigente y le encima solo lo permitido. Llaves, tipos, unidades, límites, fórmulas, condiciones, roles y validaciones salen siempre de la vigente. Las preguntas nuevas se llaman `extra_1`, `extra_2`… y su número no se reutiliza.
- **R-17, R-20 y R-21 están cerradas:** caja chica, plan semanal e informe. En R-14 y R-15 los centros no se cambian, porque el informe y los tableros los leen de la versión vigente.
- **Un borrador por rutina.** Si otra persona lo cambió o ya publicó, la base contesta un error y no encima nada.

| Función | Qué hace | Quién |
|---|---|---|
| `libertades_de_plantilla(código)` | Qué se puede cambiar de una rutina; vacío si está cerrada | Quien tiene sesión |
| `guardar_borrador_plantilla` | Guarda el borrador y regresa cómo queda | Quien administra la app |
| `publicar_plantilla(borrador, visto, motivo)` | Lo publica como versión nueva | Quien administra la app |
| `descartar_borrador_plantilla` | Lo descarta, sin borrarlo | Quien administra la app |
| `historial_de_plantilla(código)` | Versiones, con quién, cuándo y por qué | Dirección y quien administra la app |

Las respuestas a las preguntas nuevas se guardan en `capturas.datos`, con los permisos de esa captura. No entran en indicadores ni alertas.

## 6. Clientes, programas y portal

### 6.1 El portal: quién entra y Mi granja

Están en las migraciones 0036 y 0037, aplicadas el 26 de diciembre de 2026, con el portal cerrado y sin aviso de privacidad publicado. Los pasos están en [supabase/APLICAR.md, sección 20](../supabase/APLICAR.md#20-portal-de-clientes-0036-y-0037).

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `portal_config` | Los interruptores generales y a dónde llaman los clientes. Una sola fila | `abierto`, `vacunas_aprobadas`, `telefono_atencion` (10 números o vacío), `horario_atencion` (hasta 80 letras), quién lo cambió y cuándo |
| `clientes_portal` | El interruptor de cada organización. Sin fila, está cerrada | organización, `abierto`, `bloques_centro` (aves, postura, incubacion, sanidad, bitacoras: qué partes de su centro ve un socio) |
| `avisos_privacidad` | Las versiones del aviso. Vale la última; no se editan ni se borran | versión, texto (200 letras o más), publicado en y por |
| `aceptaciones_aviso` | Qué versión aceptó cada persona | persona, versión, cuándo |
| `granjas_cliente` | Cada granja de un cliente | organización (no cambia), nombre, `paquete` (autoconsumo, microempresarial, miniempresarial, empresarial), aves entregadas, fecha de entrega, `fecha_nacimiento_aves`, centro que atiende, municipio, estado, `estado_granja` (activa, en_riesgo, inactiva; solo para el equipo) |
| `seguimientos_granja` | Visitas y capacitaciones, juntas | granja, `tipo` (visita, capacitacion), fecha, `modalidad` (remota, presencial; solo en visitas), tema, aves vivas y en postura (solo para el equipo), recomendaciones (las lee el cliente) |

| Función | Qué hace | Quién |
|---|---|---|
| `portal_inicio()` | `estado` (cerrado, aviso, abierto), sus organizaciones abiertas, el aviso vigente y `contacto` (0048: teléfono y horario; vacío si no hay). Desde 0051, `contacto` llega también con el portal cerrado, y `suyas` trae los ids de todas sus organizaciones, abiertas o no (nulo con la cuenta en pausa) | Cualquier cuenta con sesión |
| `portal_aceptar_aviso(version)` | Guarda que aceptó la última versión | Un cliente con el portal abierto |
| `portal_mi_granja(organización)` | Sus granjas con edad en semanas, centro, visitas, capacitaciones y próximas vacunas. Desde 0043, a un gobierno o una fundación le contesta una lista vacía | Un cliente de esa organización |
| `soy_cuenta_de_cliente()` | Sí o no, para elegir entre «tú» y «usted». No da permisos | Cualquier cuenta con sesión |
| `publicar_aviso_privacidad(texto)`, `cambiar_portal(abrir)`, `abrir_cliente(organización, abierto, bloques)` | Publicar el aviso, y abrir o cerrar | Dirección de toda la red |
| `fijar_contacto_portal(teléfono, horario)` (0048) | Poner, cambiar o quitar el teléfono de atención. No abre ni cierra el portal | Dirección de toda la red |
| `preparacion_del_portal()` (0048) | Por cliente activo: si ya hay algo en su inicio, cuántos documentos y productos ve, y el estado de cada cuenta (`desactivada`, `equipo`, `vencida`, `temporal`, `por_aceptar`, `lista`) con el vencimiento de la contraseña temporal. Sin nombres ni correos | Dirección, Comercial y quien administra la app, de toda la red |
| `aprobar_vacunas_portal(sí o no)` | Deja que los clientes vean sus próximas vacunas | MVZ de toda la red |
| `puedo_crear_cliente(organización)` | Si quien pregunta puede dar una cuenta de cliente ahí | Quien administra la app |

- **Un cliente no lee ninguna tabla del portal.** Recibe una lista cerrada de datos por las funciones `portal_*`.
- **La puerta es `es_cliente_de(organización)`:** cuenta activa y sin contraseña temporal, rol de cliente vigente en esa organización, ningún rol interno vigente, portal y organización abiertos, y último aviso aceptado. Las funciones `portal_*` que dan datos empiezan con `exigir_cliente`, y las pruebas lo revisan una por una.
- **Una membresía de cliente** lleva organización y nunca centro. Darla o alargarla pide un aviso publicado; terminarla siempre se puede.
- **Granjas, visitas y capacitaciones** piden un aviso publicado y no se borran.
- **La edad** son semanas cumplidas desde el nacimiento. Sin esa fecha no hay edad ni vacunas.

### 6.2 Biblioteca

Está en la migración 0038, **aplicada el 26 de diciembre de 2026**. Los pasos de 0038 a 0041 están en [supabase/APLICAR.md, sección 21](../supabase/APLICAR.md#21-portal-biblioteca-incidencias-solicitudes-y-mi-centro-0038-a-0041).

| Tabla o función | Qué guarda o da | Campos clave |
|---|---|---|
| `documentos_biblioteca` | Los documentos para clientes | título, resumen, `tipo` (manual, carpeta, formato, sop_cliente, video, faq), `audiencia` (tipos de cliente, al menos uno), `paquetes` (solo filtra a productores; vacío = todos), `version`, una sola fuente (`archivo`, `texto` o `enlace`), `publicado_en`, `retirado_en` |
| `portal_biblioteca(organización)` | Lo publicado para esa organización, según su tipo y los paquetes de sus granjas que no estén inactivas | Los mismos, sin a quién va dirigido |
| `portal_puede_leer_documento(ruta)` | Si el cliente puede bajar ese PDF. La usa Storage | |

- **Publicado** es con `publicado_en` y sin `retirado_en`. Las dos fechas las pone la base. Todo el personal lee lo publicado; borradores y retirados, solo quien escribe: Dirección, MVZ, Comercial y quien administra la app, de toda la red.
- **Archivos:** bucket privado `biblioteca`, solo PDF de hasta 10 MB, en `<documento>/<versión>.pdf`. No se cambian ni se borran: corregir es subir otra versión, y la versión nunca baja. El cliente solo baja la vigente.
- **No hay conexión con Drive.** Los documentos se suben a mano, así que no se guarda el id del archivo del Brain.

### 6.3 Incidencias de clientes

Están en la migración 0039, **aplicada el 26 de diciembre de 2026**. Lo que registra el equipo a petición del cliente está en la 0046, **aplicada el 26 de diciembre de 2026** ([supabase/APLICAR.md, sección 24](../supabase/APLICAR.md#24-atención-a-clientes-0046)). Van aparte de `incidencias` (sección 5.3), que es solo de los centros. En las pantallas se llaman «casos».

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `incidencias_cliente` | Cada caso | `folio` (`I-` y los primeros 8 caracteres del id), organización, granja (opcional, de la misma organización), `categoria` (sanitaria, produccion, equipo, entrega, calidad, administrativa, seguridad), `urgencia` (normal, urgente), `estado` (abierta, en_atencion, esperando_cliente, resuelta, cerrada), `asignada_a`, `primera_respuesta_en`, `resuelta_en`, `cerrada_en`, `calificacion` (1 a 5, opcional), `medio` (llamada, whatsapp, visita, correo; nulo = lo abrió el cliente) |
| `mensajes_incidencia` | La conversación con el cliente | caso, `del_cliente`, texto (hasta 2,000 letras), `fotos` (hasta 3). El autor es `creado_por`. No se editan ni se borran |
| `notas_incidencia` | Notas del equipo. El cliente nunca las recibe | caso, texto |
| `objetivos_respuesta` | Horas para la primera respuesta de cada categoría. Nace vacía | categoría, horas (nulo = sin definir) |

| Función | Qué hace | Quién |
|---|---|---|
| `portal_abrir_incidencia`, `portal_responder_incidencia` | Abrir un caso y contestar. Reenviar no duplica | Un cliente de esa organización |
| `registrar_incidencia` | Registrar un caso a petición del cliente. Su primer mensaje cuenta como del cliente. Reenviar no duplica | Quien atiende esa categoría en toda la red |
| `portal_incidencias(organización)`, `portal_incidencia(id)` | La lista, y un caso con sus mensajes. No dicen quién lo atiende, quién lo registró ni si hay notas. Desde 0046, dicen por qué medio llegó | Un cliente de esa organización |
| `portal_cerrar_incidencia(id, calificación)` | Cierra un caso ya resuelto | Un cliente de esa organización |
| `atender_incidencia`, `responder_incidencia` | Cambiar el estado o a quién está asignado, y contestar | Quien puede atender ese caso |
| `puedo_ver_incidencia(id)`, `puedo_atender_incidencia(id)` | Sí o no. Las usan los permisos por fila y las pantallas | Cualquier cuenta con sesión |

- **Quién atiende:** sanitaria y producción, el MVZ; administrativa, Administración; entrega, logística del centro que atiende la granja; todas, Comercial. La regla está solo en `atiende_incidencia` y también limita a quién se le puede asignar.
- **Quién solo ve:** Dirección y quien administra la app, todas; el responsable, las de granjas de su centro y sin notas. Compras, campo y formación, ninguna.
- **Estados:** si el cliente contesta un caso resuelto o que lo esperaba, vuelve a `en_atencion`. Solo el cliente cierra. Un caso cerrado ya no cambia.
- **Fotos:** bucket privado `portal`, solo JPEG de hasta 5 MB, en `<organización>/<caso>/<foto>.jpg`. No se cambian ni se borran. El cliente sube a la carpeta de su organización, con un tope de 60 fotos en 24 horas; el equipo, solo a un caso que puede atender. El equipo ve las de los casos que ve; el cliente, las que van en un mensaje de su caso y las que él subió.
- **Los tiempos** se calculan al leer, con `creado_en` y `primera_respuesta_en`. No hay una vista de tiempos.

### 6.4 Catálogo, solicitudes y cotizaciones

Están en la migración 0040, **aplicada el 26 de diciembre de 2026**. Necesita la 0039. Registrar a petición del cliente y pedir otra cotización están en la 0046, **aplicada el 26 de diciembre de 2026**.

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `productos_catalogo` | Lo que se puede pedir, **sin precio**. Nace apagado; no se borra | nombre, `categoria` (aves, insumo, aminoacido, empaque, equipo, capacitacion, huevo), unidad, `visible_para` (tipos de cliente; vacío = ninguno), `vende_murlota`, `proveedor_recomendado`, `activo` |
| `solicitudes` | Lo que pidió cada cliente, **sin montos** | `folio` (`S-` y 8 caracteres del id), organización, granja (opcional), `estado` (recibida, cotizada, confirmada, programada, entregada, cancelada), fecha deseada, fecha programada, lugar de entrega, notas del cliente, `medio` (como en los casos), `cotizacion_pedida_en` (cuándo pidió el cliente otra cotización) |
| `lineas_solicitud` | Los productos de cada solicitud, uno por renglón | solicitud, producto, cantidad y **copias** del catálogo al pedir: nombre, unidad, `vende_murlota` y `proveedor_recomendado` |
| `finanzas.cotizaciones` | Los montos | `numero` (`C-` y 8 caracteres del id), solicitud, `conceptos` (solo descripción, cantidad, unidad e importe), total, `vigente_hasta`, `nota_interna`, `enviada_en`, `retirada_en`, aceptada por y cuándo. Una sola sin retirar por solicitud |

| Función | Qué hace | Quién |
|---|---|---|
| `portal_catalogo(organización)` | Los productos encendidos para su tipo. El proveedor solo viene si Murlota no vende el producto | Un cliente de esa organización |
| `portal_crear_solicitud`, `portal_solicitudes`, `portal_solicitud`, `portal_cancelar_solicitud` | Pedir, ver y cancelar (recibida o cotizada). Sin montos. Desde 0045, `portal_solicitud` dice de qué granja es. Desde 0046, las dos que leen dicen por qué medio llegó y si la cotización está `vigente`, `vencida` o `nueva_pedida` | Un cliente de esa organización |
| `registrar_solicitud` | Registrar una a petición del cliente, con las mismas reglas que `portal_crear_solicitud`. Reenviar no duplica | Comercial y Compras de toda la red |
| `portal_cotizacion(solicitud)`, `portal_aceptar_cotizacion(cotización)` | Ver y aceptar la suya, sin la nota interna. Retirada o vencida, no se acepta | Solo el administrador de esa organización |
| `portal_pedir_cotizacion_nueva(solicitud)` | Pedir otra cuando la suya ya no está vigente. No cambia el estado | Solo el administrador de esa organización |
| `cotizaciones_por_renovar()` | Las solicitudes con la cotización vencida y si el cliente ya pidió otra. Sin montos ni fechas | Dirección, Compras, Comercial, Administración y quien administra la app |
| `enviar_cotizacion`, `retirar_cotizacion` | Mandar (pasa a cotizada) y retirar (regresa a recibida). Una aceptada ya no se retira | Administración de toda la red |
| `avanzar_solicitud(id, estado, fecha)` | Programar, marcar la entrega o cancelar. Solo se programa lo que el cliente aceptó | Comercial y Compras de toda la red; logística, las de granjas de su centro |

- **Leen las solicitudes:** Dirección, Compras, Comercial, Administración y quien administra la app; responsable y logística, las de granjas de su centro. MVZ, campo y formación, no.
- **Vigencia:** se calcula al leer con `vigente_hasta`; el último día todavía sirve. Mandar otra cotización borra la marca de vencida.
- **Leen los montos:** Dirección y Administración de toda la red. Nadie escribe directo en `finanzas.cotizaciones`, y la llave de servicio no tiene permiso.
- **La base no revisa** que el total sea la suma de los importes ni que un concepto sea de un producto que Murlota vende: de eso se encarga la pantalla de cotizar.

### 6.5 Mi centro, para un socio

Está en la migración 0041, **aplicada el 26 de diciembre de 2026**. No agrega tablas.

- **`portal_mi_centro(organización, semanas)`** da de 1 a 12 semanas completas de los centros cuyo `socio_id` es esa organización. Copia una por una las cifras de `cifras_de_la_red` (sección 5.2), así que coinciden con las de Dirección.
- **Solo semanas con el informe firmado.** Las demás vienen sin cifras. Si después de la firma llega o se corrige una captura de esa semana, el socio ve la cifra nueva, no la copia firmada, y la pantalla no lo señala (por confirmar con Dirección).
- **Solo los bloques encendidos** en `clientes_portal.bloques_centro`: `aves` (hembras, machos, mortalidad), `postura`, `incubacion`, `sanidad` (vacunas que tocaban, a tiempo y atrasadas) y `bitacoras` (días hechos de los posibles). Valen para todos los centros de ese socio.
- **Nunca** montos, nombres del equipo, comentarios, fotos, alimento, acopio, entregas ni vehículos.
- **El socio de un centro** (`centros.socio_id`) solo lo cambia Dirección de toda la red. Al cambiarlo, el anterior deja de ver el centro en ese momento y el nuevo ve también las semanas ya firmadas.

### 6.6 Pedidos de empresas

Están en la migración 0042, aplicada en el piloto el 26 de diciembre de 2026. Los pasos de 0042 y 0043 están en [supabase/APLICAR.md, sección 22](../supabase/APLICAR.md#22-portal-pedidos-de-empresas-y-programas-0042-y-0043).

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `pedidos_huevo` | Cada pedido recurrente, **sin montos** | `folio` (`P-` y los primeros 8 caracteres del id), organización, nombre del lugar que recibe, centro que entrega (opcional), `frecuencia` (semanal, quincenal, mensual), `dias` (1 lunes a 7 domingo; vacío si es mensual), inicio, fin, `estado` (activo, pausado, terminado), lugar de entrega, indicaciones, `sin_entregas` (días sin entregas por hacer: pausas, y lo anterior a un cambio de días o a alargar el fin) |
| `lineas_pedido` | Qué huevo y cuánto en cada entrega | pedido, producto del catálogo con categoría huevo, cantidad y **copias** del nombre y la unidad |
| `entregas_pedido` | Solo las entregas que alguien tocó. Una por pedido y fecha | pedido, `fecha` (la que tocaba), `fecha_efectiva`, `estado` (programada, entregada, cancelada), `entregada_en`, `lineas` (lo entregado), nota para el cliente, nota interna, `fotos` (hasta 3) |
| `origenes_entrega` | De dónde viene el huevo de cada entrega | entrega, captura R-16 (opcional), productor, comunidad, municipio, estado |

| Función | Qué hace | Quién |
|---|---|---|
| `portal_mis_pedidos(organización)` | Pedidos, próximas entregas y las entregadas o canceladas, con fotos y origen. Sin el productor, la nota interna ni quién la registró | Un cliente de esa organización |
| `guardar_pedido` | Crea o cambia un pedido con sus productos | Comercial de toda la red y quien administra la app |
| `entregas_del_equipo(centro, desde, hasta)` | Las entregas guardadas y las calculadas | Los roles de red que ven pedidos; responsable y logística, las de su centro |
| `registrar_entrega` | Entregar, cambiar de fecha o cancelar. Se cambia a un día de los próximos 14. Una entregada se corrige hasta 7 días después de registrarla; ya no se cancela ni se cambia de fecha. Desde 0045, si otra persona la cambió después de que la vio quien la manda, no la encima: contesta un error. Lo ya entregado se recibe aunque el pedido haya cambiado, si la fecha fue suya, y aunque alguien la haya movido, si por ese cambio ya no sale en la lista | Comercial y Compras de toda la red; logística del centro que entrega |
| `recepciones_para_origen(pedido)` | Las recepciones de acopio de las que puede venir el huevo | Quien puede registrar esa entrega |

- **Leen los pedidos:** Dirección, Compras, Comercial, Administración y quien administra la app, de toda la red; responsable y logística, los de su centro. El centro ve el nombre del lugar, no el de la organización.
- **Se escribe solo con funciones.** Ninguna de las cuatro tablas admite escritura directa.
- **En el celular** la lista de entregas descargada se borra al salir. Una entrega que falta por enviar nunca se borra sola.
- **Fotos:** bucket `portal`, en `<organización>/<pedido>/<foto>.jpg`. El cliente solo baja las de una entrega ya entregada. El tope de 60 fotos en 24 horas de cada organización cuenta todas las de su carpeta, menos las que subió alguien que ese día era del equipo (0052): borrar el acceso de una persona no borra sus fotos de la cuenta.

### 6.7 Programas de gobiernos y fundaciones

Están en la migración 0043, aplicada en el piloto el 26 de diciembre de 2026.

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `programas` | Cada programa | organización, nombre, convenio, inicio, fin, `estado` (activo, cerrado), metas de granjas, aves y capacitaciones (opcionales) |
| `beneficiarios` | Participantes, sin nombre ni contacto. El cliente nunca recibe la lista | programa, `clave` del padrón (sin espacios ni @), municipio, granja (opcional), `baja_en` |
| `capacitaciones_programa` | Las capacitaciones dadas | programa, fecha, tema, municipio, asistentes |
| `documentos_programa` | Los PDF para el cliente | programa, título, `tipo` (convenio, informe, constancia, otro), `version`, `archivo`, `publicado_en`, `retirado_en` |

| Función | Qué da | Quién |
|---|---|---|
| `portal_mi_programa(organización)` | Metas, avance, municipios, granjas a 6 y 12 meses, capacitaciones y documentos publicados | Un cliente de esa organización |
| `avance_programas(programa)` | Lo mismo para el equipo, sin juntar ni ocultar. Sin programa, todos | Los roles de red |
| `seguimiento_de_la_red()` | Todas las granjas de clientes: entregadas, visitadas y las que siguen con aves a 6 y 12 meses | Los roles de red |

- **Escriben:** Comercial y quien administra la app, todo; el MVZ, además, capacitaciones; Dirección, además, documentos. Todos de toda la red, y solo con un aviso de privacidad publicado.
- **Granjas con aves a los 6 y 12 meses:** de las granjas que ya cumplieron, se mide la visita con aves contadas más cercana, de 1 mes antes a 2 después. Si no hay, cuenta una visita posterior con aves; si tampoco y la granja está inactiva, cuenta sin aves; si no, queda sin medir.
- **En el portal,** esa cifra sale con 5 granjas medidas o más, sus aves solo si las suman 5 granjas o más, y los municipios con menos de 3 beneficiarios van juntos. Su lista de granjas (`portal_mi_granja`) llega vacía.
- **Un beneficiario dado de baja no cuenta** en ninguna cifra.
- **Archivos:** bucket privado `programas`, solo PDF de hasta 10 MB, en `<programa>/<documento>/<versión>.pdf`. No se cambian ni se borran. El cliente solo baja la versión vigente de un documento publicado.

### 6.8 Avisos del cliente

Están en la migración 0045, **aplicada el 26 de diciembre de 2026**. Los pasos están en [supabase/APLICAR.md, sección 23](../supabase/APLICAR.md#23-avisos-de-los-clientes-0045).

| Tabla o función | Qué guarda o da | Quién |
|---|---|---|
| `portal_avisos(organización)` | Los de los últimos 30 días, 50 cuando mucho, con la misma forma que `mis_avisos` | Un cliente de esa organización |
| `avisos_portal_vistos` | Hasta cuándo vio cada persona los de cada organización: persona, organización y `visto_hasta` | Nadie con sesión la lee ni la escribe |
| `portal_marcar_avisos_vistos(organización, hasta)` | Mueve esa marca, solo la propia. Nunca la regresa ni pasa de la hora de la base | Un cliente de esa organización |

| Aviso | A quién le llega |
|---|---|
| Le respondieron en un caso o se resolvió | Todos |
| El equipo registró un caso o una solicitud a su petición (0046) | Todos |
| Su cotización está lista | Solo el administrador de la organización, y mientras no se retire |
| Su cotización ya no está vigente (0046) | Solo el administrador de la organización, en lugar del anterior y mientras no pida otra |
| Su solicitud se programó, se entregó o la canceló el equipo | Todos |
| Una entrega de su pedido se hizo, se canceló o cambió de fecha | Empresas |
| Un documento nuevo o una versión nueva | Todos, los de Biblioteca; gobiernos y fundaciones, además, los de sus programas |
| Una visita o una capacitación de su granja | Productores |

- **No se guardan ni se mandan.** Se calculan al abrir el portal, con señal. No van por correo ni por WhatsApp.
- **Nunca llevan** lo que se escribió en un caso, notas, el productor, nombres del equipo, cantidades ni montos.

## 7. Avisos y auditoría

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `avisos` | Mensajes enviados por correo o WhatsApp (por construir; los de dentro de la app no se guardan, sección 5.4) | persona, `canal` (whatsapp, correo), plantilla, datos, estado de envío, costo estimado |
| `plantillas_aviso` | Textos aprobados | código, canal, texto, nombre de la plantilla aprobada por Meta |
| `auditoria` | Registro de cambios | tabla, registro, acción, persona, dispositivo, antes, después, fecha |

## 8. Esquema de finanzas (acceso restringido)

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `finanzas.movimientos_caja` | Caja chica | centro, fecha, concepto, categoría, `tipo` (ingreso, gasto), monto, comprobante, responsable |
| `finanzas.cotizaciones` | Montos de cotizaciones a clientes (0040) | ver sección 6.4 |
| `finanzas.costos_centro` | Costos por centro y mes | centro, mes, concepto, monto |

Solo Dirección y Administración leen este esquema; quien captura caja chica ve sus propios movimientos, y el administrador de una organización cliente recibe su cotización por una función. Ningún exporte de este esquema sale de la carpeta 08 del Brain. Las cifras de facturación de la empresa no se guardan en MurlotApp.

## 9. Vistas para indicadores y agentes

| Vista | Qué calcula | Quién la lee |
|---|---|---|
| `v_postura_diaria` | Porcentaje de postura por parvada y día | Mando, agentes |
| `v_mortalidad_12_semanas` | Mortalidad acumulada por parvada en crecimiento | Mando, agentes |
| `v_aves_disponibles` | Aves que llegan a 12 semanas por fecha contra lo comprometido | Mando, comercial |
| `v_cumplimiento_rutinas` | Tareas hechas contra esperadas por centro y día (base de la trentera del mes) | Mando |
| `v_dias_alimento` | Días de alimento restantes por centro (por etapa, más adelante) | Mando, compras, agentes |
| `v_incidencias` | Los pendientes de los centros con sus días abiertos (sección 5.3) | Mando |
| `v_incidencias_tiempos` | Primera respuesta y cierre por categoría, de los casos de clientes (por construir) | Mando |
| `seguimiento_de_la_red()` | Función. Granjas de clientes entregadas, visitadas y con aves a 6 y 12 meses (sección 6.7) | Mando: Clientes |
| `indicadores_red(corte, semanas)` | Función. Las cifras de cada centro por semana, de 1 a 26 semanas (sección 5.2) | Mando: Indicadores y Reportes |
| `v_agente_*` | Versiones sin datos personales ni finanzas para los agentes | Rol de solo lectura de los agentes |

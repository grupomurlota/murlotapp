# MurlotApp · Modelo de datos

**Estado:** borrador v0.1 · **Fecha:** 18 de diciembre de 2026 · **Base:** Arquitectura técnica v0.1 y bitácoras actuales de Veranda y CDMX

Este documento describe las tablas principales en lenguaje sencillo. Quien construya la app lo traduce a migraciones SQL; los nombres técnicos van en `formato_código`. Todas las tablas llevan `id` (UUID creado en el celular cuando se captura sin señal), `creado_en`, `creado_por`, `actualizado_en`, `actualizado_por` y, donde se puede borrar, `archivado_en` en lugar de borrar.

## 1. Identidad y acceso

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `organizaciones` | Murlota y cada cliente o aliado | nombre, `tipo` (murlota, productor, empresa, gobierno, fundación, socio_ciidenna), RFC opcional, municipio, estado, contacto principal, activa |
| `personas` | Perfil de cada usuario, ligado a su acceso | nombre, celular, correo, idioma, preferencias de aviso, aceptó aviso de privacidad (fecha) |
| `membresias` | En qué organización o centro está cada persona y con qué rol | persona, organización o centro, `rol` (direccion, mvz, responsable_centro, campo, logistica, compras, comercial, administracion, formacion, cliente_admin, cliente_usuario, agente), desde, hasta |
| `dispositivos` | Celulares con sesión abierta | persona, nombre, última conexión, cerrar a distancia |

## 2. Red de centros

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `centros` | Los CIIDENNA | código (CDMX, VER, VCZ, TET, COL), nombre, estado, municipio, socio (organización), responsable, zona horaria, fecha de arranque (desde cuándo se esperan sus rutinas) |
| `modulos_centro` | Qué hace cada centro | centro, `tipo` (planta_alimentos, reproductora, incubacion, crecedora, ponedora, empaque, capacitacion, acopio), activo |
| `areas` | Casetas, corrales, cuartos de incubación, bodegas | centro, módulo, nombre (Caseta 1, Corral 5A, Incubadora INC3), capacidad |
| `lineas_geneticas` | Estirpes | nombre (por ejemplo Domi, Tetra, Coral), color de huevo, origen, notas |
| `plan_semanal` | Actividad principal de cada día por centro | centro, día de la semana, actividad (limpieza, vacunación, incubadora, nacedora, informes, recolección) |

Módulos actuales según CIIDENNAS.xlsx (15 de diciembre de 2026): CDMX con planta de alimentos, crecedora, ponedora y empaque y embalaje; Veranda con planta, reproductora y crecedora; Veracruz con planta, reproductora y crecedora; Tetela con planta, reproductora, crecedora y ponedora; Colmena con planta y crecedora. A esto se suman incubación (Veranda, Veracruz), acopio (CDMX) y capacitación (Colmena), según el Mapa de la red.

## 3. Producción

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `parvadas` | Cada grupo de aves | centro, área actual, línea genética, lote de origen, fecha de nacimiento, hembras iniciales, machos iniciales, `etapa` (iniciacion, crecimiento, desarrollo, prepostura, postura, reproductora), destino (propia, cliente) |
| `movimientos_parvada` | Traslados y salidas | parvada, `tipo` (traslado, salida_cliente, descarte, sexado, baja_masiva), de área, a área, aves, granja de cliente si aplica, fecha |
| `registros_parvada_diarios` | Bitácora diaria por parvada o caseta | parvada, fecha, hembras presentes, machos presentes, mortalidad hembras, mortalidad machos, alimento (tipo, cantidad, unidad), agua (litros), observaciones, versión de plantilla |
| `registros_huevo_diarios` | Huevo por clase | parvada o área, fecha, primera incubable, primera no incubable, jumbo, segunda o canica, frágil, deforme, roto, picado, total (calculado), porcentaje de postura (calculado) |
| `lotes_incubacion` | Cada carga de incubadora | centro, incubadora, fecha y hora de ingreso, huevos ingresados, línea, descartados, nacedora, fecha de ingreso a nacedora, fecha de eclosión, nacidos vivos, nacidos muertos, no nacidos, hembras, machos, porcentaje de nacimiento (calculado) |
| `planes_vacunacion` | Calendario por etapa definido por el MVZ | línea o etapa, vacuna, semana de edad, vía, dosis |
| `vacunaciones` | Aplicación real | parvada, vacuna, fecha programada, fecha aplicada, lote del biológico, frascos usados, responsable, foto |
| `insumos` | Catálogo interno | nombre (alimento iniciador, crecimiento, desarrollo, postura, maíz, pasta de soya, salvado, aceite, calcio fino y grueso, Hi-Shell, Caremix, vacunas, nitrógeno, gas, agua, paja, etiquetas, cajas), unidad base, equivalencia (por ejemplo, costal = 25 kg) |
| `movimientos_inventario` | Entradas, salidas y conteos | centro, insumo, `tipo` (entrada, salida, consumo, conteo, ajuste), cantidad, unidad, origen o destino, comprobante (foto), fecha |
| `lotes_alimento` | Producción de la planta | centro, fecha, etapa, ingredientes y kg, total producido, responsable |
| `limpiezas` | Limpieza y desinfección | centro, área, `tipo` (gallinaza, equipo, nidos, incubadora, nacedora, planta), fotos antes y después |

## 4. Logística y acopio

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `vehiculos` | Flota | nombre (F150, F350, F550), placas, centro |
| `salidas_vehiculo` | Bitácora de salidas | vehículo, chofer, fecha, km inicial, km final, combustible (cuartos), destino, carga, foto del odómetro |
| `entregas` | Entregas a clientes y centros | organización destino, solicitud o pedido, fecha, productos, evidencia (foto y firma), incidencias |
| `recepciones_acopio` | Huevo que llega de productores | productor (organización), fecha, piezas por clase, merma (rota, picada, frágil), centro que recibe |

## 5. Rutinas y reportes

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `plantillas_rutina` | Definición de cada rutina del Catálogo | código (R-01…), nombre, módulo, frecuencia, campos (JSON con tipo, unidad, rango y obligatoriedad), validaciones, foto obligatoria, SOP, versión, vigente |
| `tareas_rutina` | La rutina que toca hoy en un centro | centro, plantilla, fecha, área o parvada, asignada a, `estado` (pendiente, borrador, enviada, revisada, omitida con motivo) |
| `capturas` | Envío de una rutina cuando no hay tabla específica | tarea, datos (JSON), fotos, capturado en (hora del celular), recibido en (hora del servidor), dispositivo, versión de plantilla |
| `reportes_semanales` | Reporte del sábado | centro, semana, indicadores (JSON), alertas, comentario, firmado por, fecha de firma |
| `umbrales_alerta` | Límites que fija el MVZ | indicador, etapa, centro (o toda la red), valor, severidad |
| `alertas` | Alertas generadas | centro, parvada, indicador, valor, umbral, `estado` (abierta, atendida, cerrada), acción tomada |
| `conflictos_sincronizacion` | Choques entre capturas sin señal | registro, campo, valor A, valor B, valor que quedó, revisado por |

## 6. Clientes, programas y portal

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `granjas_cliente` | Cada granja entregada | organización (productor), `paquete` (autoconsumo, microempresarial, miniempresarial, empresarial), aves entregadas, fecha de entrega, centro que atiende, municipio, estado, `estado_granja` (activa, en riesgo, inactiva) |
| `programas` | Programas de gobierno o fundación | organización, nombre, convenio, municipios, metas, fechas |
| `beneficiarios` | Participantes de un programa | programa, persona (datos mínimos que permita el convenio), granja |
| `capacitaciones` | Cursos impartidos | centro, fecha, tipo (introducción a la avicultura, seguimiento), programa o cliente, asistentes, evaluación |
| `visitas_seguimiento` | Asistencia técnica | granja, fecha, modalidad (remota o presencial), aves vivas, aves en postura, observaciones, fotos, recomendaciones |
| `documentos_biblioteca` | Lo publicado en el portal | título, `tipo` (manual, carpeta, formato, sop_cliente, video, faq), audiencia (tipos de cliente y paquetes), versión, archivo, id del archivo en Drive, publicado en |
| `productos_catalogo` | Lo que se puede solicitar | nombre, categoría (aves, insumo, aminoácido, empaque, equipo, capacitación, huevo), unidad, visible para (tipos de cliente), vende Murlota (sí o no), proveedor recomendado |
| `solicitudes` | Pedidos de clientes | folio, organización, `estado` (recibida, cotizada, confirmada, programada, entregada, cancelada), fecha deseada, lugar de entrega, notas |
| `lineas_solicitud` | Productos de la solicitud | solicitud, producto, cantidad, unidad |
| `cotizaciones` | Cotización de una solicitud (esquema finanzas) | solicitud, montos, vigencia, aceptada por, fecha |
| `incidencias` | Casos de clientes e internos | folio, organización o centro, granja, `categoria` (sanitaria, produccion, equipo, entrega, calidad, administrativa, seguridad), prioridad, `estado` (abierta, en atención, esperando al cliente, resuelta, cerrada), asignada a, primera respuesta en, cerrada en, calificación |
| `mensajes_incidencia` | Conversación | incidencia, autor, texto, adjuntos, interno (sí o no) |
| `pedidos_huevo` | Pedidos recurrentes de empresas | organización, frecuencia, presentación, cantidad, días de entrega, vigencia |
| `trazabilidad_lotes` | Origen del huevo entregado | entrega, recepciones de acopio de origen (productoras y comunidades) |

## 7. Avisos y auditoría

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `avisos` | Mensajes enviados | persona, `canal` (app, whatsapp, correo), plantilla, datos, estado de envío, costo estimado |
| `plantillas_aviso` | Textos aprobados | código, canal, texto, nombre de la plantilla aprobada por Meta |
| `auditoria` | Registro de cambios | tabla, registro, acción, persona, dispositivo, antes, después, fecha |

## 8. Esquema de finanzas (acceso restringido)

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `finanzas.movimientos_caja` | Caja chica | centro, fecha, concepto, categoría, `tipo` (ingreso, gasto), monto, comprobante, responsable |
| `finanzas.cotizaciones` | Montos de cotizaciones | ver sección 6 |
| `finanzas.costos_centro` | Costos por centro y mes | centro, mes, concepto, monto |

Solo Dirección y Administración leen este esquema; quien captura caja chica ve sus propios movimientos. Ningún exporte de este esquema sale de la carpeta 08 del Brain. Las cifras de facturación de la empresa no se guardan en MurlotApp.

## 9. Vistas para indicadores y agentes

| Vista | Qué calcula | Quién la lee |
|---|---|---|
| `v_postura_diaria` | Porcentaje de postura por parvada y día | Mando, agentes |
| `v_mortalidad_12_semanas` | Mortalidad acumulada por parvada en crecimiento | Mando, agentes |
| `v_aves_disponibles` | Aves que llegan a 12 semanas por fecha contra lo comprometido | Mando, comercial |
| `v_cumplimiento_rutinas` | Tareas hechas contra esperadas por centro y día (base de la trentera del mes) | Mando |
| `v_dias_alimento` | Días de alimento restantes por centro y etapa | Mando, compras, agentes |
| `v_incidencias_tiempos` | Primera respuesta y cierre por categoría | Mando |
| `v_sobrevivencia_granjas` | Granjas activas a 6 y 12 meses | Mando, portal de programas |
| `v_agente_*` | Versiones sin datos personales ni finanzas para los agentes | Rol de solo lectura de los agentes |

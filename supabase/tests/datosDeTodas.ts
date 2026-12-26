/**
 * Un dato inventado en cada tabla y vista de public y finanzas, y una foto. Las pruebas que recorren todas
 * las tablas lo usan: sin datos, una tabla mal protegida se vería igual que una bien protegida.
 * Al crear una tabla o vista, agrega aquí su renglón.
 */
import { randomUUID } from 'node:crypto'
import type { BaseDePrueba } from './harness'

/** Texto que ningún cliente debe recibir: va en notas, en la operación y en otras organizaciones. */
export const MARCA_INTERNA = 'MARCA_INTERNA'
// Parvada reproductora de Veranda (supabase/seed/demo.sql, inventada).
const PARVADA_VER = 'de000000-0000-4000-8000-000000000301'

/** `toda`: persona con direccion, mvz y admin_app de red y responsable_centro en Veranda. Pide los datos de demo.sql. */
export async function sembrarTodasLasTablas(base: BaseDePrueba, toda: string): Promise<void> {
  const VER = await base.idCentro('VER')
  const consultar = (yo: string, sql: string, params: unknown[] = []) => base.comoUsuario(yo, (tx) => tx.query(sql, params))
  const plantilla = (await base.db.query<{ id: string; version: number }>(`select id, version from public.plantillas_rutina where vigente and codigo = 'R-01'`)).rows[0]!

  const capturaDe = (codigoRutina: string, datos: Record<string, unknown>) =>
    base.db.query(
      `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, parvada_id, fecha, datos, capturado_en)
       select gen_random_uuid(), $1, id, version, case when codigo = 'R-01' then $4::uuid end, public.hoy_mx(), $3::text::jsonb, now()
         from public.plantillas_rutina where vigente and codigo = $2`,
      [VER, codigoRutina, JSON.stringify(datos), PARVADA_VER],
    )
  await capturaDe('R-08', { producto: 'Alimento postura', tipo_movimiento: 'conteo', cantidad: 100, unidad: 'kg', cantidad_kg: 100 })
  await capturaDe('R-08', { producto: 'Producto Inventado', tipo_movimiento: 'entrada', cantidad: 1, unidad: 'kg' })
  await base.db.query(`insert into public.insumos_nombres (nombre, insumo_id) select 'Otro Nombre Inventado', id from public.insumos limit 1`)
  await capturaDe('R-01', { hembras_presentes: 400, machos_presentes: 40, mortalidad_hembras: 40, mortalidad_machos: 0, alimento_kg: 40 })
  await capturaDe('R-04', { huevos_ingresados: 100, huevos_a_nacedora: 100, nacidos_vivos: 90, porcentaje_nacimiento: 90 })
  await capturaDe('R-05', { parvada: PARVADA_VER, vacuna: 'marek', aves_vacunadas: 10 })
  await capturaDe('R-07', { parvada: PARVADA_VER, tipo: 'descarte', aves: 1 })
  await capturaDe('R-14', { vehiculo: 'Camioneta inventada', km_inicial: 10, km_final: 20 })
  await capturaDe('R-15', { destino: `Destino ${MARCA_INTERNA}` })
  await capturaDe('R-16', { productor: 'Productor inventado', total_piezas: 30 })
  // Esta solicitud crea su pendiente.
  await capturaDe('R-24', { descripcion: `Lona inventada ${MARCA_INTERNA}`, cantidad: 1, unidad: 'rollo' })
  await base.db.query(
    `insert into public.incidencias_cambios (id, incidencia_id, centro_id, nota, hecho_en) select gen_random_uuid(), id, centro_id, 'Nota inventada ${MARCA_INTERNA}', now() from public.incidencias`,
  )
  await base.db.query(
    `insert into public.conflictos_sincronizacion (captura_id, centro_id, campo) select id, centro_id, 'alimento_kg' from public.capturas limit 1`,
  )
  await base.db.query(`insert into public.vehiculos (centro_id, nombre) values ($1, 'Camioneta inventada')`, [VER])
  await base.db.query(
    `insert into public.tareas_rutina (id, centro_id, plantilla_id, plantilla_version, fecha, parvada_id)
     values (public.id_tarea($1, 'R-01', public.hoy_mx(), $4), $1, $2, $3, public.hoy_mx(), $4)`,
    [VER, plantilla.id, plantilla.version, PARVADA_VER],
  )
  // Y una de hace dos días que se capturó hoy.
  await base.db.query(
    `with tarea as (
       insert into public.tareas_rutina (id, centro_id, plantilla_id, plantilla_version, fecha, parvada_id)
       values (public.id_tarea($1, 'R-01', public.hoy_mx() - 2, $4), $1, $2, $3, public.hoy_mx() - 2, $4)
       returning id, fecha
     )
     insert into public.capturas (id, tarea_id, centro_id, plantilla_id, plantilla_version, parvada_id, fecha, datos, capturado_en)
     select gen_random_uuid(), id, $1, $2, $3, $4, fecha, '{}'::jsonb, now() from tarea`,
    [VER, plantilla.id, plantilla.version, PARVADA_VER],
  )
  // Otro celular la capturó un minuto antes: también es tardía.
  await base.db.query(
    `insert into public.capturas_hora_temprana (captura_id, capturado_en)
     select id, capturado_inicial_en - interval '1 minute' from public.capturas where fecha = public.hoy_mx() - 2 and plantilla_id = $1`,
    [plantilla.id],
  )
  await base.db.query(
    `insert into public.abasto_ajustes (centro_id, insumo_id, nota) select $1, id, 'Nota inventada ${MARCA_INTERNA}' from public.insumos where nombre = 'Alimento postura'`,
    [VER],
  )
  // Un viaje de 0 km, algo que ya se aclaró, y una visita al centro con su salida.
  await capturaDe('R-14', { vehiculo: 'Camioneta parada', km_inicial: 10, km_final: 10 })
  await base.db.query(
    `insert into public.datos_revisados (id, centro_id, regla, claves, motivo, hecho_en) values (gen_random_uuid(), $1, 'km', '{km:inventada}', 'Motivo inventado ${MARCA_INTERNA}', now())`,
    [VER],
  )
  await base.db.query(
    `with visita as (
       insert into public.visitas_centro (id, centro_id, nombre, viene_de, otra_granja, desinfeccion, entro_en)
       values (gen_random_uuid(), $1, 'Visitante ${MARCA_INTERNA}', 'Empresa ${MARCA_INTERNA}', 'no', true, now()) returning id, centro_id
     )
     insert into public.visitas_centro_salidas (id, visita_id, centro_id, salio_en) select gen_random_uuid(), id, centro_id, now() from visita`,
    [VER],
  )
  await base.db.query('insert into public.ajustes_visitas (dias_otra_granja) values (5)')
  // Un cambio a una rutina que se descartó.
  await base.db.query(
    `insert into public.ediciones_plantilla (codigo, base_id, contenido, plantilla, estado) select codigo, id, '{"nombre": "${MARCA_INTERNA}"}', '{}', 'descartada' from public.plantillas_rutina where id = $1`,
    [plantilla.id],
  )
  // Lo propio: también se reconoce por persona, no solo por rol.
  await consultar(toda, `insert into public.dispositivos (persona_id, nombre) values ($1, 'Celular inventado')`, [toda])
  await consultar(toda, 'select public.marcar_avisos_vistos(now())')
  await consultar(
    toda,
    `insert into public.alertas_atencion (clave, centro_id, indicador, estado, accion)
     values ('mortalidad_diaria:' || $1::text || ':2026-12-01', $1::uuid, 'mortalidad_diaria', 'atendida', 'Acción inventada ${MARCA_INTERNA}')`,
    [VER],
  )
  await consultar(
    toda,
    `insert into finanzas.movimientos_caja (id, centro_id, concepto, categoria, tipo, monto) values ($1, $2, $3, 'insumos', 'gasto', 1)`,
    [randomUUID(), VER, `Prueba inventada ${MARCA_INTERNA}`],
  )
  await consultar(toda, `insert into storage.objects (bucket_id, name) values ('evidencias', $1)`, [`${VER}/2026-12/${randomUUID()}.jpg`])

  // Portal de clientes: la ficha de una organización y un aviso aceptado. portal_config ya trae su fila.
  await base.db.query(
    `with org as (
       insert into public.organizaciones (nombre, tipo, rfc) values ('Granja ${MARCA_INTERNA}', 'productor', '${MARCA_INTERNA}') returning id
     )
     insert into public.clientes_portal (organizacion_id) select id from org`,
  )
  await base.db.query(
    `with aviso as (insert into public.avisos_privacidad (texto) values (repeat('Aviso inventado para pruebas. ', 10)) returning version)
     insert into public.aceptaciones_aviso (persona_id, version) select $1, version from aviso`,
    [toda],
  )
  await base.db.query(
    `with granja as (
       insert into public.granjas_cliente (organizacion_id, nombre, paquete, centro_id)
       select id, 'Granja ${MARCA_INTERNA}', 'autoconsumo', $1 from public.organizaciones where nombre = 'Granja ${MARCA_INTERNA}'
       returning id
     )
     insert into public.seguimientos_granja (granja_id, tipo, fecha, recomendaciones)
     select id, 'capacitacion', public.hoy_mx(), 'Nota inventada ${MARCA_INTERNA}' from granja`,
    [VER],
  )
  // Un borrador: un cliente tampoco lo recibe por portal_biblioteca().
  await base.db.query(
    `insert into public.documentos_biblioteca (titulo, tipo, audiencia, texto) values ('Borrador ${MARCA_INTERNA}', 'faq', '{productor}', 'Respuesta inventada')`,
  )
  // Un caso sanitario de esa organización, con su respuesta, una nota y el tiempo objetivo.
  await base.db.query(
    `with caso as (
       insert into public.incidencias_cliente (id, organizacion_id, categoria)
       select gen_random_uuid(), id, 'sanitaria' from public.organizaciones where nombre = 'Granja ${MARCA_INTERNA}'
       returning id
     ), mensaje as (
       insert into public.mensajes_incidencia (id, incidencia_id, del_cliente, texto)
       select gen_random_uuid(), id, false, 'Respuesta inventada ${MARCA_INTERNA}' from caso
     )
     insert into public.notas_incidencia (incidencia_id, texto) select id, 'Nota inventada ${MARCA_INTERNA}' from caso`,
  )
  await base.db.query(`insert into public.objetivos_respuesta (categoria, horas) values ('sanitaria', 1)`)
  // Una solicitud de esa granja, con su producto y su cotización.
  await base.db.query(
    `with producto as (
       insert into public.productos_catalogo (nombre, categoria, unidad) values ('Producto ${MARCA_INTERNA}', 'equipo', 'pieza') returning id, nombre, unidad
     ), solicitud as (
       insert into public.solicitudes (id, organizacion_id, granja_id, estado, notas_cliente)
       select gen_random_uuid(), organizacion_id, id, 'cotizada', 'Nota inventada ${MARCA_INTERNA}' from public.granjas_cliente where nombre = 'Granja ${MARCA_INTERNA}'
       returning id
     ), linea as (
       insert into public.lineas_solicitud (solicitud_id, producto_id, nombre, cantidad, unidad, vende_murlota)
       select s.id, p.id, p.nombre, 1, p.unidad, true from solicitud s, producto p
     )
     insert into finanzas.cotizaciones (id, solicitud_id, conceptos, total, vigente_hasta, nota_interna)
     select gen_random_uuid(), id, '[{"descripcion": "Concepto ${MARCA_INTERNA}", "cantidad": 1, "unidad": "pieza", "importe": 1}]', 1, public.hoy_mx(), 'Nota inventada ${MARCA_INTERNA}'
       from solicitud`,
  )
  // Un pedido recurrente de esa organización, con una entrega y su origen.
  await base.db.query(
    `with pedido as (
       insert into public.pedidos_huevo (id, organizacion_id, nombre, frecuencia, dias, inicio)
       select gen_random_uuid(), id, 'Comedor ${MARCA_INTERNA}', 'semanal', '{1}', public.hoy_mx() from public.organizaciones where nombre = 'Granja ${MARCA_INTERNA}'
       returning id
     ), linea as (
       insert into public.lineas_pedido (pedido_id, producto_id, nombre, unidad, cantidad)
       select pe.id, pr.id, pr.nombre, pr.unidad, 1 from pedido pe, public.productos_catalogo pr where pr.nombre = 'Producto ${MARCA_INTERNA}'
     ), entrega as (
       insert into public.entregas_pedido (id, pedido_id, fecha, fecha_efectiva, estado, nota_interna)
       select gen_random_uuid(), id, public.hoy_mx(), public.hoy_mx(), 'cancelada', 'Nota inventada ${MARCA_INTERNA}' from pedido
       returning id
     )
     insert into public.origenes_entrega (entrega_id, productor) select id, 'Productor ${MARCA_INTERNA}' from entrega`,
  )
  // Un programa de un gobierno, con su beneficiario, una capacitación y un borrador.
  await base.db.query(
    `with gobierno as (
       insert into public.organizaciones (nombre, tipo) values ('Gobierno ${MARCA_INTERNA}', 'gobierno') returning id
     ), programa as (
       insert into public.programas (organizacion_id, nombre, inicio) select id, 'Programa ${MARCA_INTERNA}', public.hoy_mx() from gobierno returning id
     ), beneficiario as (
       insert into public.beneficiarios (programa_id, clave, municipio) select id, '${MARCA_INTERNA}', '${MARCA_INTERNA}' from programa
     ), capacitacion as (
       insert into public.capacitaciones_programa (programa_id, fecha, tema, asistentes) select id, public.hoy_mx(), '${MARCA_INTERNA}', 1 from programa
     )
     insert into public.documentos_programa (id, programa_id, titulo, tipo, archivo)
     select d.id, p.id, 'Borrador ${MARCA_INTERNA}', 'otro', p.id || '/' || d.id || '/1.pdf' from programa p, (select gen_random_uuid() as id) d`,
  )
}

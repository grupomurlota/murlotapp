/**
 * Los pedidos recurrentes de la empresa INVENTADA de la demostración, con sus entregas y su origen, y el programa del
 * gobierno INVENTADO, con sus beneficiarios, granjas, visitas, capacitaciones y un documento. Sin montos.
 *
 * Como `datosPortal.ts`, se siembra una sola vez, después de las personas y sin disparadores. Las fechas salen de «hoy»:
 *   - Pedidos: una entrega atrasada, una para hoy, una que cambió de fecha, varias entregadas y una cancelada.
 *   - Programa: a los 6 meses hay granjas medidas para mostrar la cifra en el portal (5 o más); a los 12, todavía no.
 */
import type { EjecutorSql } from './baseLocal'
import { insertarFilas } from './datosInsertar'
import { conFolio, dia, fijo, firmado, guardarPdfDemo, persona, QUIEN_Y_CUANDO } from './datosPortal'
import { ORGANIZACION_EMPRESA_DEMO, ORGANIZACION_GOBIERNO_DEMO } from './personas'

const HUEVO = { rojo: fijo(735), azul: fijo(736) }
const PEDIDO = { comedor: conFolio(771), cocina: conFolio(772) }
export const PROGRAMA_DEMO = fijo(800)
const DOCUMENTO = fijo(890)

/** Los mismos nombres de los acopios de `datosOperacion.ts`: al registrar una entrega, la app propone su lugar. */
const PRODUCTORES = ['Rancho El Mezquite (inventado)', 'Granja Tres Arroyos (inventada)']
const LUGAR = { comunidad: 'San Ejemplo', municipio: 'Municipio Ejemplo', estado: 'Estado Ejemplo' }
const OTRO_LUGAR = { comunidad: 'Ejemplo de Arriba', municipio: 'Municipio Inventado', estado: 'Estado Ejemplo' }

export async function sembrarPedidosYProgramasDemo(db: EjecutorSql, hoy: string): Promise<void> {
  await db.exec('set session_replication_role = replica')
  try {
    await sembrarPedidos(db, hoy)
    await sembrarPrograma(db, hoy)
  } finally {
    await db.exec('set session_replication_role = origin')
  }
}

const reloj = (hoy: string) => (dias: number, hora: string) => `${dia(hoy, dias)}T${hora}:00-06:00`

async function sembrarPedidos(db: EjecutorSql, hoy: string): Promise<void> {
  const cuando = reloj(hoy)
  const comercial = persona('paulina.')
  const logistica = persona('rocio.')
  const cdmx = (await db.query<{ id: string }>(`select id from public.centros where codigo = 'CDMX'`)).rows[0]!.id
  /** 1 lunes a 7 domingo. */
  const diaDeLaSemana = (dias: number) => new Date(`${dia(hoy, dias)}T00:00:00Z`).getUTCDay() || 7

  const rojo = { nombre: 'Huevo rojo de ejemplo', unidad: 'cajas de 360 piezas' }
  const azul = { nombre: 'Huevo azul de ejemplo', unidad: 'cajas de 180 piezas' }
  const producto = { categoria: 'huevo', visible_para: ['empresa'], vende_murlota: true, activo: true, ...firmado(comercial, cuando(-45, '10:00')) }
  await insertarFilas(
    db,
    'public.productos_catalogo',
    [
      ['id', 'uuid'], ['nombre', 'text'], ['categoria', 'text'], ['unidad', 'text'], ['visible_para', 'text[]'], ['vende_murlota', 'boolean'],
      ['activo', 'boolean'], ...QUIEN_Y_CUANDO,
    ],
    [{ ...producto, ...rojo, id: HUEVO.rojo }, { ...producto, ...azul, id: HUEVO.azul }],
  )

  await insertarFilas(
    db,
    'public.pedidos_huevo',
    [
      ['id', 'uuid'], ['organizacion_id', 'uuid'], ['nombre', 'text'], ['centro_id', 'uuid'], ['frecuencia', 'text'], ['dias', 'smallint[]'],
      ['inicio', 'date'], ['estado', 'text'], ['lugar_entrega', 'text'], ['indicaciones', 'text'], ...QUIEN_Y_CUANDO,
    ],
    [
      {
        id: PEDIDO.comedor, organizacion_id: ORGANIZACION_EMPRESA_DEMO, nombre: 'Comedor Ejemplo Norte', centro_id: cdmx, frecuencia: 'semanal',
        dias: [diaDeLaSemana(0), diaDeLaSemana(-3)].sort(), inicio: dia(hoy, -14), estado: 'activo', lugar_entrega: 'Calle de Ejemplo 1, puerta de servicio',
        indicaciones: 'Entregar antes de las 9 de la mañana.', ...firmado(comercial, cuando(-16, '12:00')),
      },
      {
        id: PEDIDO.cocina, organizacion_id: ORGANIZACION_EMPRESA_DEMO, nombre: 'Cocina Ejemplo Sur', centro_id: null, frecuencia: 'mensual', dias: [],
        inicio: dia(hoy, -20), estado: 'activo', lugar_entrega: 'Avenida Inventada 2', indicaciones: null, ...firmado(comercial, cuando(-22, '12:00')),
      },
    ],
  )
  await insertarFilas(
    db,
    'public.lineas_pedido',
    [['pedido_id', 'uuid'], ['producto_id', 'uuid'], ['nombre', 'text'], ['unidad', 'text'], ['cantidad', 'numeric']],
    [
      { ...rojo, pedido_id: PEDIDO.comedor, producto_id: HUEVO.rojo, cantidad: 6 },
      { ...azul, pedido_id: PEDIDO.comedor, producto_id: HUEVO.azul, cantidad: 2 },
      { ...rojo, pedido_id: PEDIDO.cocina, producto_id: HUEVO.rojo, cantidad: 10 },
    ],
  )

  const entregada = (n: number, pedido_id: string, dias: number, quien: string, lineas: object[], nota_cliente: string | null = null) => ({
    id: fijo(n), pedido_id, fecha: dia(hoy, dias), fecha_efectiva: dia(hoy, dias), estado: 'entregada', entregada_en: cuando(dias, '10:30'),
    lineas, nota_cliente, nota_interna: null, ...firmado(quien, cuando(dias, '10:30')),
  })
  const sinEntregar = { entregada_en: null, lineas: [], nota_interna: null }
  await insertarFilas(
    db,
    'public.entregas_pedido',
    [
      ['id', 'uuid'], ['pedido_id', 'uuid'], ['fecha', 'date'], ['fecha_efectiva', 'date'], ['estado', 'text'], ['entregada_en', 'timestamptz'],
      ['lineas', 'jsonb'], ['nota_cliente', 'text'], ['nota_interna', 'text'], ...QUIEN_Y_CUANDO,
    ],
    [
      entregada(781, PEDIDO.cocina, -20, comercial, [{ ...rojo, cantidad: 10 }]),
      entregada(782, PEDIDO.comedor, -14, logistica, [{ ...rojo, cantidad: 6 }, { ...azul, cantidad: 2 }]),
      entregada(783, PEDIDO.comedor, -10, logistica, [{ ...rojo, cantidad: 6 }, { ...azul, cantidad: 1 }], 'Faltó una caja de huevo azul. (Entrega inventada)'),
      {
        ...sinEntregar, id: fijo(784), pedido_id: PEDIDO.comedor, fecha: dia(hoy, -7), fecha_efectiva: dia(hoy, -7), estado: 'cancelada',
        nota_cliente: 'El comedor cerró ese día. (Entrega inventada)', ...firmado(comercial, cuando(-8, '16:00')),
      },
      // La de hace 3 días queda atrasada y la de hoy por entregar: nadie las ha tocado.
      {
        ...sinEntregar, id: fijo(785), pedido_id: PEDIDO.comedor, fecha: dia(hoy, 4), fecha_efectiva: dia(hoy, 5), estado: 'programada',
        nota_cliente: null, ...firmado(comercial, cuando(-1, '12:00')),
      },
    ],
  )
  await insertarFilas(
    db,
    'public.origenes_entrega',
    [['id', 'uuid'], ['entrega_id', 'uuid'], ['productor', 'text'], ['comunidad', 'text'], ['municipio', 'text'], ['estado', 'text']],
    [
      { ...LUGAR, id: fijo(791), entrega_id: fijo(781), productor: PRODUCTORES[0] },
      { ...LUGAR, id: fijo(792), entrega_id: fijo(782), productor: PRODUCTORES[0] },
      { ...LUGAR, id: fijo(793), entrega_id: fijo(783), productor: PRODUCTORES[0] },
      { ...OTRO_LUGAR, id: fijo(794), entrega_id: fijo(783), productor: PRODUCTORES[1] },
    ],
  )
}

/** Los días que pasaron desde la entrega de cada granja, y qué se encontró en cada visita: cuántos días después y cuántas aves. */
const GRANJAS: readonly { hace: number; visitas: readonly (readonly [despues: number, aves: number])[]; inactiva?: boolean }[] = [
  // Ya cumplieron 12 meses.
  { hace: 400, visitas: [[183, 28], [364, 26]] },
  { hace: 398, visitas: [[180, 27], [362, 25]] },
  // Se quedó sin aves.
  { hace: 396, visitas: [[185, 0]], inactiva: true },
  // Ya cumplieron 6 meses. La última todavía no tiene visita.
  { hace: 230, visitas: [[30, 30], [184, 29]] },
  { hace: 228, visitas: [[181, 28]] },
  { hace: 226, visitas: [[186, 27]] },
  { hace: 224, visitas: [[183, 29]] },
  { hace: 222, visitas: [] },
  // Apenas empiezan.
  { hace: 60, visitas: [[21, 30]] },
  { hace: 58, visitas: [[22, 30]] },
  { hace: 56, visitas: [] },
]
/** De los 14 beneficiarios, los últimos 3 esperan su granja y dos municipios tienen menos de 3. */
const MUNICIPIOS = [...Array<string>(6).fill('Villa Ejemplo'), ...Array<string>(5).fill('San Ejemplo'), 'Ejemplo Alto', 'Ejemplo Alto', 'Ejemplo Bajo']

async function sembrarPrograma(db: EjecutorSql, hoy: string): Promise<void> {
  const cuando = reloj(hoy)
  const comercial = persona('paulina.')
  const mvz = persona('ramiro.')
  const direccion = persona('lucia.')
  const tetela = (await db.query<{ id: string }>(`select id from public.centros where codigo = 'TET'`)).rows[0]!.id
  const numero = (i: number) => String(i + 1).padStart(3, '0')

  await insertarFilas(
    db,
    'public.programas',
    [
      ['id', 'uuid'], ['organizacion_id', 'uuid'], ['nombre', 'text'], ['convenio', 'text'], ['inicio', 'date'], ['fin', 'date'], ['estado', 'text'],
      ['meta_granjas', 'integer'], ['meta_aves', 'integer'], ['meta_capacitaciones', 'integer'], ...QUIEN_Y_CUANDO,
    ],
    [
      {
        id: PROGRAMA_DEMO, organizacion_id: ORGANIZACION_GOBIERNO_DEMO, nombre: 'Gallineros de Ejemplo', convenio: 'EJEMPLO-01', inicio: dia(hoy, -420),
        fin: dia(hoy, 310), estado: 'activo', meta_granjas: 20, meta_aves: 600, meta_capacitaciones: 5, ...firmado(comercial, cuando(-425, '11:00')),
      },
    ],
  )
  await insertarFilas(
    db,
    'public.granjas_cliente',
    [
      ['id', 'uuid'], ['organizacion_id', 'uuid'], ['nombre', 'text'], ['paquete', 'text'], ['aves_entregadas', 'integer'], ['fecha_entrega', 'date'],
      ['fecha_nacimiento_aves', 'date'], ['centro_id', 'uuid'], ['municipio', 'text'], ['estado', 'text'], ['estado_granja', 'text'], ...QUIEN_Y_CUANDO,
    ],
    GRANJAS.map((g, i) => ({
      id: fijo(801 + i), organizacion_id: ORGANIZACION_GOBIERNO_DEMO, nombre: `Gallinero de ejemplo ${numero(i)}`, paquete: 'autoconsumo', aves_entregadas: 30,
      fecha_entrega: dia(hoy, -g.hace), fecha_nacimiento_aves: dia(hoy, -g.hace - 84), centro_id: tetela, municipio: MUNICIPIOS[i], estado: 'Estado Ejemplo',
      estado_granja: g.inactiva ? 'inactiva' : 'activa', ...firmado(comercial, cuando(-g.hace, '12:00')),
    })),
  )
  await insertarFilas(
    db,
    'public.seguimientos_granja',
    [
      ['id', 'uuid'], ['granja_id', 'uuid'], ['tipo', 'text'], ['fecha', 'date'], ['modalidad', 'text'], ['tema', 'text'], ['aves_vivas', 'integer'],
      ...QUIEN_Y_CUANDO,
    ],
    GRANJAS.flatMap((g, i) => g.visitas.map(([despues, aves]) => ({ granja: i, dias: despues - g.hace, aves }))).map((v, i) => ({
      id: fijo(821 + i), granja_id: fijo(801 + v.granja), tipo: 'visita', fecha: dia(hoy, v.dias), modalidad: 'presencial', tema: 'Visita de seguimiento inventada',
      aves_vivas: v.aves, ...firmado(mvz, cuando(v.dias, '13:00')),
    })),
  )
  await insertarFilas(
    db,
    'public.beneficiarios',
    [['id', 'uuid'], ['programa_id', 'uuid'], ['clave', 'text'], ['municipio', 'text'], ['granja_id', 'uuid'], ...QUIEN_Y_CUANDO],
    MUNICIPIOS.map((municipio, i) => ({
      id: fijo(851 + i), programa_id: PROGRAMA_DEMO, clave: `EJ-${numero(i)}`, municipio, granja_id: GRANJAS[i] ? fijo(801 + i) : null,
      ...firmado(comercial, cuando(-410, '12:00')),
    })),
  )
  const capacitacion = (n: number, dias: number, tema: string, municipio: string, asistentes: number) => ({
    id: fijo(n), programa_id: PROGRAMA_DEMO, fecha: dia(hoy, dias), tema, municipio, asistentes, ...firmado(mvz, cuando(dias, '14:00')),
  })
  await insertarFilas(
    db,
    'public.capacitaciones_programa',
    [['id', 'uuid'], ['programa_id', 'uuid'], ['fecha', 'date'], ['tema', 'text'], ['municipio', 'text'], ['asistentes', 'integer'], ...QUIEN_Y_CUANDO],
    [
      capacitacion(871, -402, 'Cómo recibir a las aves', 'Villa Ejemplo', 12),
      capacitacion(872, -232, 'Limpieza del gallinero', 'San Ejemplo', 9),
      capacitacion(873, -62, 'Agua y alimento de cada día', 'Villa Ejemplo', 11),
    ],
  )
  const ruta = `${PROGRAMA_DEMO}/${DOCUMENTO}/1.pdf`
  await insertarFilas(
    db,
    'public.documentos_programa',
    [['id', 'uuid'], ['programa_id', 'uuid'], ['titulo', 'text'], ['tipo', 'text'], ['archivo', 'text'], ['publicado_en', 'timestamptz'], ...QUIEN_Y_CUANDO],
    [
      {
        id: DOCUMENTO, programa_id: PROGRAMA_DEMO, titulo: 'Informe de ejemplo del primer año', tipo: 'informe', archivo: ruta,
        publicado_en: cuando(-30, '10:00'), ...firmado(direccion, cuando(-31, '12:00'), cuando(-30, '10:00')),
      },
    ],
  )
  await guardarPdfDemo(db, 'programas', ruta, fijo(891), direccion, cuando(-31, '12:00'), [
    'Informe de ejemplo del primer año',
    'Documento INVENTADO para la demostración. No es de ningún gobierno ni de Grupo Murlota.',
    'Las cifras del programa se ven en la pantalla «Mi programa».',
  ])
}

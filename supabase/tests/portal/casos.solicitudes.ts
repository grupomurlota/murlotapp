import { MARCA_INTERNA } from '../datosDeTodas'
import type { CasosPortal, Llamada } from './escena'

/** Solicitudes y cotizaciones (0040 y 0046). Lo de `ajena`, la nota interna y lo que no se le muestra llevan MARCA_INTERNA. Todo inventado. */
// El principio cambia en cada uno: de ahí salen el folio y el número.
const PROPIA = '40000001-0000-4000-8000-000000000000'
const AJENA = '40000002-0000-4000-8000-000000000000'
const COTIZACION_PROPIA = '40000011-0000-4000-8000-000000000000'
const COTIZACION_AJENA = '40000012-0000-4000-8000-000000000000'
// Con la cotización ya vencida.
const VENCIDA_PROPIA = '40000004-0000-4000-8000-000000000000'
const VENCIDA_AJENA = '40000005-0000-4000-8000-000000000000'
const PRODUCTO = '40000021-0000-4000-8000-000000000000'

const con = (funcion: string, param: string): Llamada => ({ sql: `select public.${funcion}($1) as r`, params: [param] })
const crear = (org: string): Llamada =>
  con('portal_crear_solicitud', JSON.stringify({ id: '40000003-0000-4000-8000-000000000000', organizacion_id: org, lineas: [{ producto_id: PRODUCTO, cantidad: 1 }] }))

const casos: CasosPortal = {
  async sembrar({ base, org, ajena }) {
    await base.db.query(
      `insert into public.productos_catalogo (id, nombre, categoria, unidad, visible_para, proveedor_recomendado, activo) values
         ($1, 'Cajas (inventado)', 'empaque', 'caja', '{productor}', '${MARCA_INTERNA}', true),
         (gen_random_uuid(), 'Apagado ${MARCA_INTERNA}', 'empaque', 'caja', '{productor}', null, false),
         (gen_random_uuid(), 'De otro tipo ${MARCA_INTERNA}', 'empaque', 'caja', '{empresa}', null, true)`,
      [PRODUCTO],
    )
    for (const [id, organizacion, cotizacion, texto, dias] of [
      [PROPIA, org, COTIZACION_PROPIA, 'Inventado', 0],
      [AJENA, ajena, COTIZACION_AJENA, MARCA_INTERNA, 0],
      [VENCIDA_PROPIA, org, '40000013-0000-4000-8000-000000000000', 'Inventado', -1],
      [VENCIDA_AJENA, ajena, '40000014-0000-4000-8000-000000000000', MARCA_INTERNA, -1],
    ]) {
      await base.db.query(`insert into public.solicitudes (id, organizacion_id, estado, notas_cliente) values ($1, $2, 'cotizada', $3)`, [id, organizacion, texto])
      await base.db.query(
        `insert into public.lineas_solicitud (solicitud_id, producto_id, nombre, cantidad, unidad, vende_murlota) values ($1, $2, $3, 1, 'caja', true)`,
        [id, PRODUCTO, texto],
      )
      await base.db.query(
        `insert into finanzas.cotizaciones (id, solicitud_id, conceptos, total, vigente_hasta, nota_interna)
         values ($1, $2, jsonb_build_array(jsonb_build_object('descripcion', $3::text, 'cantidad', 1, 'unidad', 'caja', 'importe', 1)), 1, public.hoy_mx() + $4::int, '${MARCA_INTERNA}')`,
        [cotizacion, id, texto, dias],
      )
    }
  },
  casos: [
    { funcion: 'portal_catalogo', propia: ({ org }) => con('portal_catalogo', org), ajena: ({ ajena }) => con('portal_catalogo', ajena) },
    { funcion: 'portal_crear_solicitud', propia: ({ org }) => crear(org), ajena: ({ ajena }) => crear(ajena) },
    { funcion: 'portal_solicitudes', propia: ({ org }) => con('portal_solicitudes', org), ajena: ({ ajena }) => con('portal_solicitudes', ajena) },
    ...['portal_solicitud', 'portal_cancelar_solicitud', 'portal_cotizacion'].map((f) => ({ funcion: f, propia: () => con(f, PROPIA), ajena: () => con(f, AJENA) })),
    { funcion: 'portal_aceptar_cotizacion', propia: () => con('portal_aceptar_cotizacion', COTIZACION_PROPIA), ajena: () => con('portal_aceptar_cotizacion', COTIZACION_AJENA) },
    { funcion: 'portal_pedir_cotizacion_nueva', propia: () => con('portal_pedir_cotizacion_nueva', VENCIDA_PROPIA), ajena: () => con('portal_pedir_cotizacion_nueva', VENCIDA_AJENA) },
  ],
}

export default casos

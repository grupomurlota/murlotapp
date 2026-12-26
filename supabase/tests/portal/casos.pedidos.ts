import { MARCA_INTERNA } from '../datosDeTodas'
import type { CasosPortal, Llamada } from './escena'

/**
 * Mis pedidos (0042). `org` tiene un pedido con una entrega entregada: su productor y su nota interna llevan
 * MARCA_INTERNA, igual que todo lo de `ajena`. Todo inventado.
 */
const PEDIDO = '42000001-0000-4000-8000-000000000000'
const AJENO = '42000002-0000-4000-8000-000000000000'
const FOTO = '42000003-0000-4000-8000-000000000000.jpg'

const pedidos = (org: string): Llamada => ({ sql: 'select public.portal_mis_pedidos($1) as r', params: [org] })
const verFoto = (org: string, pedido: string): Llamada => ({ sql: 'select public.portal_puede_ver_foto_entrega($1) as r', params: [`${org}/${pedido}/${FOTO}`] })

const casos: CasosPortal = {
  async sembrar({ base, org, ajena }) {
    for (const [id, organizacion, texto] of [[PEDIDO, org, 'Inventado'], [AJENO, ajena, MARCA_INTERNA]] as const) {
      await base.db.query(
        `insert into public.pedidos_huevo (id, organizacion_id, nombre, frecuencia, dias, inicio, indicaciones) values ($1, $2, $3, 'semanal', '{1,4}', public.hoy_mx() - 7, $3)`,
        [id, organizacion, texto],
      )
      await base.db.query(
        `with entrega as (
           insert into public.entregas_pedido (id, pedido_id, fecha, fecha_efectiva, estado, entregada_en, lineas, nota_cliente, nota_interna, fotos)
           values (gen_random_uuid(), $1, public.hoy_mx(), public.hoy_mx(), 'entregada', now(),
                   jsonb_build_array(jsonb_build_object('nombre', $2::text, 'cantidad', 1, 'unidad', 'caja')), $2, 'Nota ${MARCA_INTERNA}', array[$3])
           returning id
         )
         insert into public.origenes_entrega (entrega_id, productor, comunidad) select id, 'Productora ${MARCA_INTERNA}', $2 from entrega`,
        [id, texto, `${organizacion}/${id}/${FOTO}`],
      )
    }
  },
  casos: [
    { funcion: 'portal_mis_pedidos', propia: ({ org }) => pedidos(org), ajena: ({ ajena }) => pedidos(ajena) },
    { funcion: 'portal_puede_ver_foto_entrega', propia: ({ org }) => verFoto(org, PEDIDO), ajena: ({ ajena }) => verFoto(ajena, AJENO), rechaza: 'false' },
  ],
}

export default casos

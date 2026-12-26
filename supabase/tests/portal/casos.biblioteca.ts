import { MARCA_INTERNA } from '../datosDeTodas'
import type { CasosPortal } from './escena'

const PROPIO = 'b1000000-0000-4000-8000-000000000001'
const AJENO = 'b1000000-0000-4000-8000-000000000002'
const BORRADOR = 'b1000000-0000-4000-8000-000000000003'

/** Biblioteca (0038). El de `ajena` es de un paquete que solo ella tiene; ese y el borrador llevan MARCA_INTERNA. Todo inventado. */
const casos: CasosPortal = {
  async sembrar({ base, ajena }) {
    await base.db.query(`insert into public.granjas_cliente (organizacion_id, nombre, paquete) values ($1, $2, 'empresarial')`, [ajena, `Granja ${MARCA_INTERNA}`])
    for (const [id, titulo, paquetes, publicado] of [
      [PROPIO, 'Manual inventado', [], true],
      [AJENO, `Manual ${MARCA_INTERNA}`, ['empresarial'], true],
      [BORRADOR, `Borrador ${MARCA_INTERNA}`, [], false],
    ] as const) {
      await base.db.query(
        `insert into public.documentos_biblioteca (id, titulo, tipo, audiencia, paquetes, archivo, publicado_en)
         values ($1::uuid, $2, 'manual', '{productor}', $3, $1::uuid::text || '/1.pdf', case when $4 then now() end)`,
        [id, titulo, paquetes, publicado],
      )
    }
    // Solo el del borrador lleva archivo: el de uno publicado también lo ve el equipo.
    await base.db.query(`insert into storage.objects (bucket_id, name) values ('biblioteca', $1)`, [`${BORRADOR}/1.pdf`])
  },
  casos: [
    {
      funcion: 'portal_biblioteca',
      propia: ({ org }) => ({ sql: 'select public.portal_biblioteca($1) as r', params: [org] }),
      ajena: ({ ajena }) => ({ sql: 'select public.portal_biblioteca($1) as r', params: [ajena] }),
    },
    {
      funcion: 'portal_puede_leer_documento',
      propia: () => ({ sql: 'select public.portal_puede_leer_documento($1) as r', params: [`${PROPIO}/1.pdf`] }),
      ajena: () => ({ sql: 'select public.portal_puede_leer_documento($1) as r', params: [`${AJENO}/1.pdf`] }),
      rechaza: 'false',
    },
  ],
}

export default casos

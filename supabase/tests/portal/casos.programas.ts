import { MARCA_INTERNA } from '../datosDeTodas'
import type { CasosPortal } from './escena'

const PROPIO = '43000000-0000-4000-8000-000000000001'
const AJENO = '43000000-0000-4000-8000-000000000002'
const DOC_PROPIO = '43000000-0000-4000-8000-000000000011'
const DOC_AJENO = '43000000-0000-4000-8000-000000000012'
const BORRADOR = '43000000-0000-4000-8000-000000000013'

/**
 * Mi programa (0043). Llevan MARCA_INTERNA el programa de `ajena`, el borrador, la clave y la granja de los
 * beneficiarios, y el municipio que solo tiene uno. Todo inventado.
 */
const casos: CasosPortal = {
  async sembrar({ base, org, ajena }) {
    await base.db.query(
      `insert into public.programas (id, organizacion_id, nombre, inicio) values
         ($1, $2, 'Programa Inventado', public.hoy_mx() - 30), ($3, $4, 'Programa ${MARCA_INTERNA}', public.hoy_mx() - 30)`,
      [PROPIO, org, AJENO, ajena],
    )
    await base.db.query(
      `with granja as (
         insert into public.granjas_cliente (organizacion_id, nombre, paquete, fecha_entrega, estado_granja)
         values ($2, 'Granja ${MARCA_INTERNA}', 'autoconsumo', public.hoy_mx(), 'inactiva') returning id
       )
       insert into public.beneficiarios (programa_id, clave, municipio, granja_id)
       select $1::uuid, '${MARCA_INTERNA}-' || n, case when n = 4 then '${MARCA_INTERNA}' else 'Municipio Inventado' end, case when n = 1 then granja.id end
         from granja, generate_series(1, 4) n`,
      [PROPIO, ajena],
    )
    for (const [id, programa, titulo, publicado] of [
      [DOC_PROPIO, PROPIO, 'Informe inventado', true],
      [DOC_AJENO, AJENO, `Informe ${MARCA_INTERNA}`, true],
      [BORRADOR, PROPIO, `Borrador ${MARCA_INTERNA}`, false],
    ] as const) {
      await base.db.query(
        `insert into public.documentos_programa (id, programa_id, titulo, tipo, archivo, publicado_en)
         values ($1::uuid, $2::uuid, $3, 'informe', $2::text || '/' || $1::text || '/1.pdf', case when $4 then now() end)`,
        [id, programa, titulo, publicado],
      )
    }
  },
  casos: [
    {
      funcion: 'portal_mi_programa',
      propia: ({ org }) => ({ sql: 'select public.portal_mi_programa($1) as r', params: [org] }),
      ajena: ({ ajena }) => ({ sql: 'select public.portal_mi_programa($1) as r', params: [ajena] }),
    },
    {
      funcion: 'portal_puede_leer_documento_programa',
      propia: () => ({ sql: 'select public.portal_puede_leer_documento_programa($1) as r', params: [`${PROPIO}/${DOC_PROPIO}/1.pdf`] }),
      ajena: () => ({ sql: 'select public.portal_puede_leer_documento_programa($1) as r', params: [`${AJENO}/${DOC_AJENO}/1.pdf`] }),
      rechaza: 'false',
    },
  ],
}

export default casos

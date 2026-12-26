import { MARCA_INTERNA } from '../datosDeTodas'
import type { CasosPortal } from './escena'

/** Mi granja (0037). La de `ajena` y la visita de esa granja llevan MARCA_INTERNA. Todo inventado. */
const casos: CasosPortal = {
  async sembrar({ base, org, ajena }) {
    const VER = await base.idCentro('VER')
    for (const [organizacion, nombre, texto] of [
      [org, 'Granja Uno (inventada)', 'Revise el agua por la mañana (inventado)'],
      [ajena, `Granja ${MARCA_INTERNA}`, `Nota ${MARCA_INTERNA}`],
    ]) {
      await base.db.query(
        `with granja as (
           insert into public.granjas_cliente (organizacion_id, nombre, paquete, centro_id) values ($1, $2, 'autoconsumo', $3) returning id
         )
         insert into public.seguimientos_granja (granja_id, tipo, fecha, modalidad, recomendaciones) select id, 'visita', public.hoy_mx(), 'presencial', $4 from granja`,
        [organizacion, nombre, VER, texto],
      )
    }
  },
  casos: [
    {
      funcion: 'portal_mi_granja',
      propia: ({ org }) => ({ sql: 'select public.portal_mi_granja($1) as r', params: [org] }),
      ajena: ({ ajena }) => ({ sql: 'select public.portal_mi_granja($1) as r', params: [ajena] }),
    },
  ],
}

export default casos

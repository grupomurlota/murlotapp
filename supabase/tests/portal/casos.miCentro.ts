import { MARCA_INTERNA } from '../datosDeTodas'
import type { CasosPortal } from './escena'

/**
 * Mi centro (0041). Veranda es del socio, con una semana firmada; Colima, de `ajena`. La operación de Veranda
 * que sembró datosDeTodas.ts y el informe firmado llevan MARCA_INTERNA. Todo inventado.
 */
const casos: CasosPortal = {
  async sembrar({ base, ajena }) {
    await base.db.query(`update public.centros set fecha_arranque = public.hoy_mx() - 30 where codigo = 'VER'`)
    await base.db.query(`update public.centros set socio_id = $1, nombre = $2 where codigo = 'COL'`, [ajena, `Centro ${MARCA_INTERNA}`])
    await base.db.query(
      `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, fecha, datos, capturado_en)
       select gen_random_uuid(), $1, id, version, public.corte_informe(public.hoy_mx()), $2::text::jsonb, now()
         from public.plantillas_rutina where vigente and codigo = 'R-21'`,
      [await base.idCentro('VER'), JSON.stringify({ firma: true, faltaron_rutinas: 'no', comentarios: MARCA_INTERNA })],
    )
  },
  casos: [
    {
      funcion: 'portal_mi_centro',
      quien: 'socio',
      propia: ({ orgSocio }) => ({ sql: 'select public.portal_mi_centro($1) as r', params: [orgSocio] }),
      ajena: ({ ajena }) => ({ sql: 'select public.portal_mi_centro($1) as r', params: [ajena] }),
    },
  ],
}

export default casos

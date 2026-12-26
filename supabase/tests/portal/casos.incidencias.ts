import { MARCA_INTERNA } from '../datosDeTodas'
import type { CasosPortal, EscenaPortal, Llamada } from './escena'

/**
 * Incidencias (0039). `org` tiene un caso contestado y otro resuelto, los dos con una nota del equipo que
 * lleva MARCA_INTERNA; el de `ajena` la lleva en su mensaje. Todo inventado.
 * El folio sale del principio del id: cada caso lleva uno distinto.
 */
const CASO = 'ca500001-0000-4000-8000-000000000000'
const RESUELTO = 'ca500002-0000-4000-8000-000000000000'
const AJENO = 'ca500003-0000-4000-8000-000000000000'
const NUEVO = 'ca500004-0000-4000-8000-000000000000'
const MENSAJE = 'ca500005-0000-4000-8000-000000000000'
const FOTO = 'ca500006-0000-4000-8000-000000000000.jpg'

const abrir = (id: string, organizacion: string, texto: string): Llamada => ({
  sql: 'select public.portal_abrir_incidencia($1::text::jsonb) as r',
  params: [JSON.stringify({ id, organizacion_id: organizacion, granja_id: null, categoria: 'sanitaria', urgencia: 'normal', mensaje_id: id, texto, fotos: [] })],
})
const responder = (caso: string): Llamada => ({
  sql: 'select public.portal_responder_incidencia($1::text::jsonb) as r',
  params: [JSON.stringify({ id: MENSAJE, incidencia_id: caso, texto: 'Sigue igual (inventado)', fotos: [] })],
})

const casos: CasosPortal = {
  async sembrar({ base, org, ajena, cliente, clienteAjeno, toda }: EscenaPortal) {
    const correr = (yo: string, { sql, params }: Llamada) => base.comoUsuario(yo, (tx) => tx.query(sql, params))
    await correr(cliente, abrir(CASO, org, 'Comen menos (inventado)'))
    await correr(cliente, abrir(RESUELTO, org, 'Tos en dos aves (inventado)'))
    await correr(clienteAjeno, abrir(AJENO, ajena, `Caso ${MARCA_INTERNA}`))
    await correr(clienteAjeno, { sql: `insert into storage.objects (bucket_id, name) values ('portal', $1)`, params: [`${ajena}/${AJENO}/${FOTO}`] })
    // `toda` atiende como MVZ.
    for (const caso of [CASO, RESUELTO]) {
      await correr(toda, { sql: 'insert into public.notas_incidencia (incidencia_id, texto) values ($1, $2)', params: [caso, `Nota ${MARCA_INTERNA}`] })
      await correr(toda, {
        sql: `select public.responder_incidencia(jsonb_build_object('id', gen_random_uuid(), 'incidencia_id', $1::text, 'texto', 'Vamos a visitarle (inventado)'))`,
        params: [caso],
      })
    }
    await correr(toda, { sql: `select public.atender_incidencia(jsonb_build_object('incidencia_id', $1::text, 'estado', 'resuelta', 'asignada_a', $2::text))`, params: [RESUELTO, toda] })
  },
  casos: [
    { funcion: 'portal_abrir_incidencia', propia: ({ org }) => abrir(NUEVO, org, 'Caso inventado'), ajena: ({ ajena }) => abrir(NUEVO, ajena, 'Caso inventado') },
    {
      funcion: 'portal_incidencias',
      propia: ({ org }) => ({ sql: 'select public.portal_incidencias($1) as r', params: [org] }),
      ajena: ({ ajena }) => ({ sql: 'select public.portal_incidencias($1) as r', params: [ajena] }),
    },
    {
      funcion: 'portal_incidencia',
      propia: () => ({ sql: 'select public.portal_incidencia($1) as r', params: [CASO] }),
      ajena: () => ({ sql: 'select public.portal_incidencia($1) as r', params: [AJENO] }),
    },
    { funcion: 'portal_responder_incidencia', propia: () => responder(CASO), ajena: () => responder(AJENO) },
    {
      funcion: 'portal_cerrar_incidencia',
      propia: () => ({ sql: 'select public.portal_cerrar_incidencia($1, 5) as r', params: [RESUELTO] }),
      ajena: () => ({ sql: 'select public.portal_cerrar_incidencia($1, 5) as r', params: [AJENO] }),
    },
    {
      funcion: 'portal_puede_subir_foto',
      propia: ({ org }) => ({ sql: 'select public.portal_puede_subir_foto($1) as r', params: [`${org}/${CASO}/${FOTO}`] }),
      ajena: ({ ajena }) => ({ sql: 'select public.portal_puede_subir_foto($1) as r', params: [`${ajena}/${AJENO}/${FOTO}`] }),
      rechaza: 'false',
    },
    {
      funcion: 'portal_puede_ver_foto',
      propia: ({ org }) => ({ sql: 'select public.portal_puede_ver_foto($1) as r', params: [`${org}/${CASO}/${FOTO}`] }),
      ajena: ({ ajena }) => ({ sql: 'select public.portal_puede_ver_foto($1) as r', params: [`${ajena}/${AJENO}/${FOTO}`] }),
      rechaza: 'false',
    },
  ],
}

export default casos

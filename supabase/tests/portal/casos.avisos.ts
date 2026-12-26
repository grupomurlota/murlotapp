import type { CasosPortal, Llamada } from './escena'

/** Avisos (0045). Salen de lo que siembran los demás casos: lo interno y lo de `ajena` ya lleva MARCA_INTERNA. */
const avisos = (org: string): Llamada => ({ sql: 'select public.portal_avisos($1) as r', params: [org] })
const marcar = (org: string): Llamada => ({ sql: 'select public.portal_marcar_avisos_vistos($1, now()) as r', params: [org] })

const casos: CasosPortal = {
  casos: [
    { funcion: 'portal_avisos', propia: ({ org }) => avisos(org), ajena: ({ ajena }) => avisos(ajena) },
    { funcion: 'portal_marcar_avisos_vistos', propia: ({ org }) => marcar(org), ajena: ({ ajena }) => marcar(ajena) },
  ],
}

export default casos

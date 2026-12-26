import { describe, expect, it } from 'vitest'
import { avisoDiasOtraGranja, diasDesdeOtraGranja, textoOtraGranja, type VisitaCentro } from './visitasCentro'

/* Cómo se dice una visita al centro (RF-CEN-19). Todo inventado. */
const HOY = '2026-12-22'
const visita = (cambios: Partial<VisitaCentro> = {}): VisitaCentro => ({
  id: 'v1', centro_id: 'c1', nombre: 'Visitante Inventado', viene_de: 'Empresa Inventada', otra_granja: 'si', ultima_granja: null, ultima_granja_el: '2026-12-20',
  desinfeccion: true, entro_en: `${HOY}T16:40:00Z`, salio_en: null, ...cambios,
})

describe('visitas al centro', () => {
  it('dice hace cuántos días estuvo en otra granja', () => {
    expect(textoOtraGranja(visita(), HOY)).toBe('Estuvo en otra granja hace 2 días')
    expect(textoOtraGranja(visita({ ultima_granja_el: '2026-12-21', ultima_granja: 'Granja Inventada' }), HOY)).toBe('Estuvo en otra granja ayer (Granja Inventada)')
    expect(textoOtraGranja(visita({ ultima_granja_el: HOY }), HOY)).toBe('Estuvo en otra granja hoy')
    expect(textoOtraGranja(visita({ otra_granja: 'no', ultima_granja_el: null }), HOY)).toBe('No estuvo en otra granja')
    expect(textoOtraGranja(visita({ otra_granja: 'no_sabe', ultima_granja_el: null }), HOY)).toBe('No sabe si estuvo en otra granja')
  })

  it('de una visita de otro día, cuenta desde que entró', () => {
    expect(textoOtraGranja(visita(), '2026-12-28')).toBe('Estuvo en otra granja 2 días antes')
    expect(textoOtraGranja(visita({ ultima_granja_el: HOY }), '2026-12-28')).toBe('Estuvo en otra granja el mismo día')
  })

  it('el día es el de México, aunque en UTC ya sea otro', () => {
    expect(diasDesdeOtraGranja({ entro_en: '2026-12-23T03:00:00Z', ultima_granja_el: '2026-12-22' })).toBe(0)
  })

  it('sin definir los días no hay aviso; definidos, solo si pasaron menos', () => {
    expect(avisoDiasOtraGranja(0, null)).toBeNull()
    expect(avisoDiasOtraGranja(null, 5)).toBeNull()
    expect(avisoDiasOtraGranja(5, 5)).toBeNull()
    expect(avisoDiasOtraGranja(2, 5)).toBe('El MVZ pide 5 días desde la otra granja y van 2. Háblale antes de que pase con las aves.')
    expect(avisoDiasOtraGranja(1, 2)).toContain('y va 1.')
  })
})

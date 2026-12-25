import { describe, expect, it } from 'vitest'
import { corteDelInforme, rangoDelInforme } from './informe'

describe('la semana del informe (RF-CEN-15)', () => {
  it.each([
    ['2026-12-19', '2026-12-19'],
    ['2026-12-25', '2026-12-19'],
    ['2026-12-18', '2026-12-12'],
    ['2027-01-01', '2026-12-26'],
  ])('el corte es el último sábado, contando hoy: %s → %s', (fecha, corte) => {
    expect(corteDelInforme(fecha)).toBe(corte)
  })

  it('el rango va de sábado a viernes', () => {
    expect(rangoDelInforme('2026-12-19')).toEqual({
      desde: '2026-12-12',
      hasta: '2026-12-18',
      anteriorDesde: '2026-12-05',
      anteriorHasta: '2026-12-11',
    })
  })
})

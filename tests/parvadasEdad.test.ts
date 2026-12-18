import { edadEnSemanasYDias, textoEdad, textoEdadSeguro } from '../src/lib/dominio/parvadas'
import { diaDeLaSemana, fechaLarga } from '../src/lib/dominio/fechas'

describe('Edad de la parvada', () => {
  it('el día de nacimiento es 0 semanas y 0 días', () => {
    expect(edadEnSemanasYDias('2026-12-18', '2026-12-18')).toEqual({ semanas: 0, dias: 0, diasTotales: 0 })
  })

  it('cuenta semanas y días cumplidos', () => {
    expect(edadEnSemanasYDias('2026-09-25', '2026-12-18')).toEqual({ semanas: 12, dias: 0, diasTotales: 84 })
    expect(edadEnSemanasYDias('2026-09-22', '2026-12-18')).toEqual({ semanas: 12, dias: 3, diasTotales: 87 })
  })

  it('cruza el cambio de año', () => {
    expect(edadEnSemanasYDias('2026-12-25', '2027-01-08')).toEqual({ semanas: 2, dias: 0, diasTotales: 14 })
    expect(edadEnSemanasYDias('2025-12-31', '2026-01-01')).toEqual({ semanas: 0, dias: 1, diasTotales: 1 })
  })

  it('cruza el 29 de febrero de un año bisiesto', () => {
    expect(edadEnSemanasYDias('2028-02-27', '2028-03-01')).toEqual({ semanas: 0, dias: 3, diasTotales: 3 })
  })

  it('no la mueve el cambio de horario (cuenta en días de calendario)', () => {
    expect(edadEnSemanasYDias('2026-03-01', '2026-04-12').diasTotales).toBe(42)
  })

  it('una fecha de nacimiento futura da un error claro', () => {
    expect(() => edadEnSemanasYDias('2026-12-19', '2026-12-18')).toThrow(/posterior a hoy/)
  })

  it('una fecha que no existe o mal escrita da un error claro', () => {
    expect(() => edadEnSemanasYDias('2026-02-30', '2026-12-18')).toThrow(/no existe/)
    expect(() => edadEnSemanasYDias('18/12/2026', '2026-12-18')).toThrow(/no es una fecha válida/)
  })

  it('la dice en palabras', () => {
    expect(textoEdad({ semanas: 12, dias: 3 })).toBe('12 semanas y 3 días')
    expect(textoEdad({ semanas: 1, dias: 1 })).toBe('1 semana y 1 día')
    expect(textoEdad({ semanas: 5, dias: 0 })).toBe('5 semanas')
    expect(textoEdad({ semanas: 0, dias: 4 })).toBe('4 días')
    expect(textoEdadSeguro('2027-01-01', '2026-12-18')).toBe('Revisa la fecha de nacimiento')
  })
})

describe('Fechas en palabras', () => {
  it('fecha larga en español de México', () => {
    expect(fechaLarga('2025-12-18')).toBe('jueves 18 de diciembre')
    expect(fechaLarga('2026-12-18')).toBe('viernes 18 de diciembre')
    expect(fechaLarga('2027-01-03')).toBe('domingo 3 de enero')
    expect(diaDeLaSemana('2026-12-18')).toBe(5)
    expect(diaDeLaSemana('2026-12-20')).toBe(0)
  })
})

import { describe, expect, it } from 'vitest'
import { diezCifras, telefonoLegible } from './telefono'

/* Teléfonos inventados. */
describe('teléfono de México', () => {
  it.each(['2290000000', '229 000 0000', '(229) 000-0000', '229.000.0000', '+52 229 000 0000', '52 229 000 0000', '+52 1 229 000 0000', '0052 2290000000', '01 229 000 0000', '044 229 000 0000', '045 2290000000', '229–000–0000', '\u202a+52\u00a0229\u00a0000\u00a00000\u202c'])(
    'acepta «%s»',
    (texto) => expect(diezCifras(texto)).toBe('2290000000'),
  )
  it.each(['', '229 000 000', '229 000 00000', '+1 229 000 0000', '+44 229 000 0000', '2290000000 ext 3', '2290000000 / 01', 'dos dos nueve'])('no acepta «%s»', (texto) => expect(diezCifras(texto)).toBeNull())
  it('no confunde un número que empieza con 52', () => expect(diezCifras('52 1000 0000')).toBe('5210000000'))
  it('se lee según su clave', () => expect([telefonoLegible('2290000000'), telefonoLegible('5500000000')]).toEqual(['229 000 0000', '55 0000 0000']))
})

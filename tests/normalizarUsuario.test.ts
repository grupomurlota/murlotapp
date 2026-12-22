import { DOMINIO_USUARIOS, normalizarUsuario } from '../src/features/acceso/normalizarUsuario'

describe('normalizarUsuario', () => {
  it('quita espacios al inicio, al final y en medio', () => {
    expect(normalizarUsuario('  maria.veranda  ')).toBe(`maria.veranda@${DOMINIO_USUARIOS}`)
    expect(normalizarUsuario(' ana.prueba @ejemplo.test ')).toBe('ana.prueba@ejemplo.test')
  })

  it('pasa todo a minúsculas', () => {
    expect(normalizarUsuario('Maria.Veranda')).toBe('maria.veranda@equipo.grupomurlota.com')
    expect(normalizarUsuario('Ana.Prueba@Ejemplo.TEST')).toBe('ana.prueba@ejemplo.test')
  })

  it('respeta el correo si ya lleva @', () => {
    expect(normalizarUsuario('luis.prueba@ejemplo.test')).toBe('luis.prueba@ejemplo.test')
  })

  it('completa el dominio interno si no lleva @', () => {
    expect(normalizarUsuario('pepe.cdmx')).toBe('pepe.cdmx@equipo.grupomurlota.com')
  })

  it('devuelve vacío si no se escribió nada', () => {
    expect(normalizarUsuario('')).toBe('')
    expect(normalizarUsuario('    ')).toBe('')
  })
})

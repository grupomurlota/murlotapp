import { validarParvada } from '../src/features/centros/operacion/validarParvada'

describe('Alta de una parvada', () => {
  // Datos INVENTADOS.
  const valores = {
    codigo: 'PRUEBA-01', linea_id: '', area_id: 'a1', fecha_nacimiento: '2026-10-01', hembras: '1,000,000', machos: '1000000',
    etapa: 'crecimiento', destino: 'propia', lote_origen: '',
  }

  it('las aves iniciales llegan hasta un millón por sexo, como en la base', () => {
    expect(validarParvada(valores, '2026-12-18', [])).toEqual({})
    expect(validarParvada({ ...valores, hembras: '1000001', machos: '1000001' }, '2026-12-18', [])).toEqual({
      hembras: 'Revisa las hembras: el máximo es 1,000,000.',
      machos: 'Revisa los machos: el máximo es 1,000,000.',
    })
  })
})

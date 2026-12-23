import { describe, expect, it } from 'vitest'
import { textoMedicion } from '../src/features/mando/formatoAlertas'
import { agruparAlertas, antiguedadGrupo, cifraGrupo, conLetra, detalleGrupo, fraseAlertas, fraseRed, motivoAlertas } from '../src/features/mando/gruposAlertas'
import type { Alerta } from '../src/features/mando/useDatosMando'

/* Cómo se juntan las alertas y cómo se dicen. Datos INVENTADOS. */
const HOY = '2026-12-18'
const NOMBRES = new Map([['c1', 'Prueba'], ['c2', 'Demo']])

function alerta(indicador: Alerta['indicador'], de: string, fecha: string, valor: number, cambios: Partial<Alerta> = {}): Alerta {
  return {
    clave: `${indicador}:${de}:${fecha}`, indicador, centro_id: 'c1', parvada_id: de, lugar: `REP-${de.toUpperCase()}-01`, fecha, valor, umbral: 1,
    severidad: 'critica', por_definir: true, roles_aviso: [], estado: 'abierta', accion: null, atendida_por: null, atendida_en: null, ...cambios,
  }
}

const mismaParvada = [alerta('mortalidad_diaria', 'p1', '2026-12-16', 2.1), alerta('mortalidad_diaria', 'p1', '2026-12-04', 3.09)]

/** «2.1 %» con el espacio duro que lleva la cifra en la pantalla. */
const duro = (t: string) => t.replace(/(\d) (?=%|días|rutina)/g, '$1\u00a0')

describe('agrupar alertas', () => {
  it('junta los días de la misma parvada e indicador, con la peor cifra y todas sus claves', () => {
    const grupos = agruparAlertas([...mismaParvada, alerta('mortalidad_diaria', 'p2', '2026-12-18', 2)])
    expect(grupos).toHaveLength(2)
    expect(grupos[0]!.alertas.map((a) => a.clave)).toEqual(mismaParvada.map((a) => a.clave))
    expect(detalleGrupo(grupos[0]!, HOY)).toBe('Mortalidad alta, 2 días')
    expect(antiguedadGrupo(grupos[0]!, 'Prueba', HOY)).toBe('Prueba, desde hace 14 días')
    expect(cifraGrupo(grupos[0]!)).toEqual({ valor: duro('3.09 %'), limite: duro('límite 1 %') })
    expect(detalleGrupo(grupos[1]!, HOY)).toBe('Mortalidad alta, hoy')
  })

  it('no mezcla severidades, indicadores ni centros', () => {
    const falta = (centro: string) => alerta('falta_captura', centro, '2026-12-17', 1, { centro_id: centro, parvada_id: null, severidad: 'aviso' })
    expect(
      agruparAlertas([mismaParvada[0]!, alerta('mortalidad_diaria', 'p1', '2026-12-15', 0.5, { severidad: 'aviso' }), alerta('postura_minima', 'p1', '2026-12-16', 40), falta('c1'), falta('c2')]),
    ).toHaveLength(5)
  })

  it('en postura la peor es la más baja', () => {
    const [g] = agruparAlertas([alerta('postura_minima', 'p1', '2026-12-16', 55, { umbral: 60 }), alerta('postura_minima', 'p1', '2026-12-15', 41, { umbral: 60 })])
    expect(cifraGrupo(g!)).toEqual({ valor: duro('41 %'), limite: duro('mínimo 60 %') })
  })
})

describe('frases', () => {
  const enDos = [...mismaParvada, alerta('mortalidad_diaria', 'p2', '2026-12-18', 2, { centro_id: 'c2' })]
  const aviso = alerta('postura_minima', 'p1', '2026-12-16', 55, { severidad: 'aviso' })

  it('Red dice cuántas alertas críticas hay y dónde; sin críticas, los avisos', () => {
    expect(fraseRed([...enDos, aviso], NOMBRES)).toBe('Tres alertas críticas en dos centros')
    expect(fraseRed([enDos[0]!], NOMBRES)).toBe('Una alerta crítica en CIIDENNA Prueba')
    expect(fraseRed([aviso], NOMBRES)).toBe('Un aviso en CIIDENNA Prueba')
    expect(fraseRed([], NOMBRES)).toBe('No hay alertas abiertas')
    expect(conLetra(13)).toBe('13')
  })

  it('Alertas cuenta parvadas, no días; si una crítica no es de parvada, cuenta alertas', () => {
    expect(fraseAlertas([...enDos, aviso], NOMBRES)).toBe('Dos parvadas en alerta crítica')
    const alimento = alerta('dias_alimento_minimo', 'c1', HOY, 2, { parvada_id: null, umbral: 3 })
    expect(fraseAlertas([...enDos, alimento], NOMBRES)).toBe('Cuatro alertas críticas en dos centros')
  })

  it('el motivo del centro nombra lo más grave', () => {
    expect(motivoAlertas([mismaParvada[0]!, aviso], HOY)).toBe('Mortalidad alta en REP-P1-01: 2.1\u00a0%, hace 2 días')
    expect(motivoAlertas([...enDos, alerta('postura_minima', 'p1', '2026-12-16', 40)], HOY)).toBe('Mortalidad alta en dos parvadas y postura baja en una parvada')
  })

  it('dice lo que faltó, sin confundirlo con lo hecho', () => {
    const falta = (valor: number) => textoMedicion({ indicador: 'falta_captura', valor, umbral: 1, lugar: `${valor} de 3 rutinas` })
    expect(falta(1)).toBe('Faltó 1 de 3 rutinas')
    expect(falta(2)).toBe('Faltaron 2 de 3 rutinas')
    expect(textoMedicion({ indicador: 'mortalidad_diaria', valor: 2.59, umbral: 1, lugar: 'X' })).toBe(duro('2.59 %, el límite es 1 %'))
    expect(textoMedicion({ indicador: 'dias_alimento_minimo', valor: 5, umbral: 7, lugar: null })).toBe(duro('5 días, el mínimo es 7 días'))
  })
})

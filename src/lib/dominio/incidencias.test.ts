import { describe, expect, it } from 'vitest'
import {
  aplicarCambios,
  combinarIncidencias,
  diasAbierta,
  LE_TOCA_POR_CATEGORIA,
  nombreEstado,
  ordenarIncidencias,
  type CambioIncidencia,
  type Incidencia,
} from './incidencias'

/* Datos INVENTADOS. */
const HOY = '2027-03-08'

const incidencia = (datos: Partial<Incidencia> = {}): Incidencia => ({
  id: 'i1',
  centro_id: 'c1',
  area_id: null,
  categoria: 'otra',
  texto: 'Bisagra floja (inventado)',
  cantidad: null,
  para_el: null,
  prioridad: 'normal',
  le_toca_a: 'centro',
  estado: 'abierta',
  foto_ruta: null,
  abierta_el: '2027-03-01',
  cerrada_el: null,
  creado_por: 'p1',
  ...datos,
})

const cambio = (id: string, hecho_en: string, datos: Partial<CambioIncidencia> = {}): CambioIncidencia => ({
  id,
  incidencia_id: 'i1',
  centro_id: 'c1',
  estado: null,
  prioridad: null,
  le_toca_a: null,
  nota: null,
  hecho_en,
  creado_por: 'p1',
  ...datos,
})

describe('Días abierta', () => {
  it('cuenta hasta hoy o hasta el cierre, y nunca menos de cero', () => {
    expect(diasAbierta('2027-03-01', null, HOY)).toBe(7)
    expect(diasAbierta('2027-03-01', '2027-03-04', HOY)).toBe(3)
    expect(diasAbierta('2027-03-09', null, HOY)).toBe(0)
  })
})

describe('A quién le toca y nombre del estado', () => {
  it('se propone según la categoría', () => {
    expect(LE_TOCA_POR_CATEGORIA).toEqual({
      equipo: 'centro',
      mantenimiento: 'centro',
      abasto: 'compras',
      envio: 'logistica',
      sanitaria: 'mvz',
      seguridad: 'centro',
      otra: 'centro',
    })
  })

  it('el estado se nombra según lo que se pidió', () => {
    const nombres = (categoria: Incidencia['categoria']) =>
      (['abierta', 'en_atencion', 'resuelta', 'cancelada'] as const).map((e) => nombreEstado(categoria, e))
    expect(nombres('abasto')).toEqual(['Por pedir', 'En camino', 'Recibido', 'Cancelado'])
    expect(nombres('envio')).toEqual(['Por enviar al destino', 'En camino', 'Entregado', 'Cancelado'])
    expect(nombres('equipo')).toEqual(['Abierto', 'En atención', 'Resuelto', 'Cancelado'])
  })
})

describe('Aplicar cambios', () => {
  it('gana el más reciente de cada campo, en cualquier orden de llegada', () => {
    const cambios = [
      cambio('a', '2027-03-04T15:00:00Z', { estado: 'en_atencion', prioridad: 'urgente' }),
      cambio('b', '2027-03-05T15:00:00Z', { estado: 'resuelta' }),
      cambio('c', '2027-03-06T15:00:00Z', { nota: 'Ya se midió (inventado)' }),
    ]
    const esperado = incidencia({ estado: 'resuelta', prioridad: 'urgente', cerrada_el: '2027-03-05' })
    expect(aplicarCambios(incidencia(), cambios)).toEqual(esperado)
    expect(aplicarCambios(incidencia(), [...cambios].reverse())).toEqual(esperado)
  })

  it('compara la hora, no su texto: con la misma hora en Z y en +00:00 decide el id', () => {
    const cambios = [
      cambio('b', '2027-03-05T15:00:00+00:00', { le_toca_a: 'compras' }),
      cambio('a', '2027-03-05T15:00:00.000Z', { le_toca_a: 'logistica' }),
    ]
    expect(aplicarCambios(incidencia(), cambios).le_toca_a).toBe('compras')
    expect(aplicarCambios(incidencia(), [...cambios].reverse()).le_toca_a).toBe('compras')
  })

  it('el cierre es la fecha de México, y volver a abrir la borra', () => {
    const cierre = cambio('a', '2027-03-05T03:00:00Z', { estado: 'cancelada', nota: 'Ya no hace falta (inventado)' })
    expect(aplicarCambios(incidencia(), [cierre]).cerrada_el).toBe('2027-03-04')
    const abierto = aplicarCambios(incidencia(), [cierre, cambio('b', '2027-03-06T15:00:00Z', { estado: 'abierta' })])
    expect(abierto).toMatchObject({ estado: 'abierta', cerrada_el: null })
  })

  it('sin cambio de estado conserva el cierre, e ignora los cambios de otro pendiente', () => {
    const cerrada = incidencia({ estado: 'resuelta', cerrada_el: '2027-03-04' })
    const nota = cambio('a', '2027-03-06T15:00:00Z', { nota: 'Quedó bien (inventado)' })
    const ajeno = cambio('b', '2027-03-06T15:00:00Z', { incidencia_id: 'i2', estado: 'abierta' })
    expect(aplicarCambios(cerrada, [nota, ajeno])).toEqual(cerrada)
  })
})

describe('Juntar lo del servidor con lo del celular', () => {
  it('no repite: manda la fila del servidor, y encima van los cambios del celular', () => {
    const servidor = [incidencia({ le_toca_a: 'compras' })]
    const locales = [incidencia(), incidencia({ id: 'i2', texto: 'Foco fundido (inventado)' })]
    const lista = combinarIncidencias(servidor, locales, [
      cambio('a', '2027-03-05T15:00:00Z', { estado: 'en_atencion' }),
      cambio('b', '2027-03-05T15:00:00Z', { incidencia_id: 'i2', prioridad: 'urgente' }),
    ])
    expect(lista.map((i) => [i.id, i.le_toca_a, i.estado, i.prioridad])).toEqual([
      ['i1', 'compras', 'en_atencion', 'normal'],
      ['i2', 'centro', 'abierta', 'urgente'],
    ])
  })
})

describe('Orden de la lista', () => {
  it('urgentes, vencidos, más días abiertos y texto; sin los cerrados', () => {
    const lista = [
      incidencia({ id: 'texto-b', texto: 'Bomba (inventado)', abierta_el: '2027-03-05' }),
      incidencia({ id: 'texto-a', texto: 'Árbol caído (inventado)', abierta_el: '2027-03-05' }),
      incidencia({ id: 'cerrado', prioridad: 'urgente', estado: 'resuelta', cerrada_el: HOY }),
      incidencia({ id: 'para-hoy', abierta_el: '2027-03-06', para_el: HOY }),
      incidencia({ id: 'viejo', abierta_el: '2027-02-01' }),
      incidencia({ id: 'vencido', abierta_el: '2027-03-06', para_el: '2027-03-07' }),
      incidencia({ id: 'urgente', abierta_el: HOY, prioridad: 'urgente' }),
    ]
    expect(ordenarIncidencias(lista, HOY).map((i) => i.id)).toEqual(['urgente', 'vencido', 'viejo', 'texto-a', 'texto-b', 'para-hoy'])
    expect(lista[0]?.id).toBe('texto-b')
  })
})

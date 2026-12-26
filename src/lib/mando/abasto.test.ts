import { describe, expect, it } from 'vitest'
import {
  aPedir, avisosDeCentros, consolidar, csvDeAbasto, fraseDeAbasto, haceCuanto, pedirDeCentro, sobrantes, textoMotivo, textoPedir, textoQueda, textoQuizaLlego, textoSobrantes, textoUso, tituloDeLista,
  type AbastoRed, type CentroAbasto, type ProductoAbasto, type VacunaAbasto,
} from './abasto'

/* Centros, productos y cantidades INVENTADOS. */
const HOY = '2026-12-25'
const centro = (id: string, nombre: string, cambios: Partial<CentroAbasto> = {}): CentroAbasto => ({ id, codigo: id.toUpperCase(), nombre, ultimo_conteo: '2026-12-21', etapas_sin_producto: [], parvadas_sin_bitacora: 0, parvadas_sin_alimento_reciente: 0, ...cambios })
const producto = (centro_id: string, insumo_id: string, cambios: Partial<ProductoAbasto> = {}): ProductoAbasto => ({
  centro_id, insumo_id, nombre: insumo_id, categoria: 'otro', unidad: 'kg', unidad_habitual: null, conteo_fecha: '2026-12-21', existencia: 100,
  uso: { por: 'conteos', diario: 5, aves: null, desde: '2026-11-27', hasta: '2026-12-21', dias_con_dato: 18, dias: 24, dias_estimados: 0, diario_7: null },
  necesita: 140, disponible: 80, propuesta: 60, motivo: null, cantidad: null, nota: null, en_camino: null, en_camino_en: null, contado_despues: false, ...cambios,
})
const sinDato = { uso: null, necesita: null, disponible: null, propuesta: null } as const
const datos = (productos: ProductoAbasto[], cambios: Partial<AbastoRed> = {}): AbastoRed => ({
  hoy: HOY, por_ligar: 0, centros: [centro('a', 'Alfa'), centro('b', 'Beta'), centro('g', 'Gama')], productos, vacunas: [], pedidos: [], clientes: [], ...cambios,
})
/** Celdas de un CSV sin comillas de por medio. */
const leer = (csv: string) => {
  const [encabezado, ...filas] = csv.replace(/^\uFEFF/, '').trimEnd().split('\r\n').map((f) => f.split(','))
  return filas.map((f) => Object.fromEntries(encabezado!.map((c, i) => [c, f[i]])))
}

describe('consolidar', () => {
  it('suma los centros donde se sabe y dice cuáles faltan, sin contarlos en cero', () => {
    const r = consolidar(datos([producto('a', 'cal'), producto('b', 'cal', { cantidad: 100.5 }), producto('g', 'cal', { ...sinDato, motivo: 'sin_conteo' })]), null)
    expect(r.pedir).toMatchObject([{ insumo_id: 'cal', pedir: 160.5, sinDato: ['Gama'] }])
    expect(r.faltan.map((p) => p.centro_id)).toEqual(['g'])
    expect(r.noHaceFalta).toEqual([])
  })

  it('la cantidad de Compras manda, también en cero y donde no había propuesta', () => {
    const r = consolidar(datos([producto('a', 'cal', { cantidad: 0 }), producto('b', 'paja', { ...sinDato, motivo: 'un_conteo', cantidad: 30 })]), null)
    expect(r.noHaceFalta.map((g) => g.insumo_id)).toEqual(['cal'])
    expect(r.pedir).toMatchObject([{ insumo_id: 'paja', pedir: 30, sinDato: [] }])
    expect(r.faltan).toEqual([])
    expect(aPedir({ cantidad: null, propuesta: null })).toBeNull()
  })

  it('primero alimento, ingredientes y empaque; con un centro elegido, solo lo suyo', () => {
    const d = datos([producto('a', 'gas'), producto('a', 'cajas', { categoria: 'empaque' }), producto('a', 'maiz', { categoria: 'ingrediente' }), producto('b', 'postura', { categoria: 'alimento' })])
    expect(consolidar(d, null).pedir.map((g) => g.insumo_id)).toEqual(['postura', 'maiz', 'cajas', 'gas'])
    expect(consolidar(d, 'b').pedir.map((g) => g.insumo_id)).toEqual(['postura'])
  })

  it('los bultos se redondean hacia arriba en cada centro y se suman', () => {
    const bulto = { unidad_habitual: 'bulto_40' }
    const [grupo] = consolidar(datos([producto('a', 'maiz', { ...bulto, propuesta: 41 }), producto('b', 'maiz', { ...bulto, propuesta: 41 })]), null).pedir
    expect(textoPedir(grupo!.pedir, grupo!.unidad, grupo!.bultos)).toBe('82 kg (4 bultos de 40)')
    expect(pedirDeCentro(producto('a', 'maiz', { ...bulto, propuesta: 40 }))).toBe('40 kg (1 bulto de 40)')
    expect(pedirDeCentro(producto('a', 'cajas', { unidad: 'piezas', unidad_habitual: 'piezas', propuesta: 1 }))).toBe('1 pieza')
  })
})

describe('sobrantes', () => {
  it('dice a quién le sobra, solo si se sabe, y una vez para toda la red', () => {
    const d = datos([producto('a', 'cal'), producto('b', 'cal', { disponible: 440.9, propuesta: 0 }), producto('g', 'cal', { disponible: 900, propuesta: null, motivo: 'se_prepara' })])
    expect(sobrantes(d, 'cal')).toEqual([{ centro: 'Beta', cantidad: 300 }])
    expect(sobrantes(d, 'paja')).toEqual([])
    expect(textoSobrantes([], 'kg')).toBeNull()
    expect(textoSobrantes([{ centro: 'Beta', cantidad: 300 }, { centro: 'Gama', cantidad: 50 }], 'kg')).toBe(
      'A Beta le sobran unos 300 kg y a Gama le sobran unos 50 kg, para repartir entre toda la red. Revisa si conviene moverlos antes de comprar.',
    )
  })
})

describe('en palabras', () => {
  it('la frase dice cuántos productos, a cuántos les faltan datos y, sin nada que pedir, si hay vacunas', () => {
    const frase = (productos: ProductoAbasto[], vacunas = false) => fraseDeAbasto(consolidar(datos(productos), null), vacunas)
    const falta = { ...sinDato, motivo: 'un_conteo' } as const
    expect(frase([producto('a', 'cal'), producto('b', 'cal')], true)).toBe('Hay que pedir 1 producto para las próximas cuatro semanas.')
    expect(frase([producto('a', 'cal'), producto('b', 'paja'), producto('a', 'gas', falta), producto('b', 'gas', falta), producto('a', 'cajas', falta)])).toBe('Hay que pedir 2 productos para las próximas cuatro semanas. A 2 les faltan datos.')
    expect(frase([producto('a', 'cal', { propuesta: 0 })], true)).toBe('No hace falta pedir nada para las próximas cuatro semanas. Sí hay vacunas por aplicar.')
    expect(frase([producto('a', 'gas', falta)])).toBe('Todavía no hay datos para proponer una compra. A 1 le faltan datos.')
  })

  it('de dónde sale el uso, cuántos días tenían dato y de cuándo es el conteo', () => {
    expect(textoUso(producto('a', 'cal'))).toBe('Usa 5 kg al día, según sus conteos del 27 nov al 21 dic: 18 de 24 días con dato.')
    const deBitacoras = (dias_estimados: number, diario_7: number | null = null) => textoUso(producto('a', 'postura', { uso: { por: 'bitacoras', diario: 42.04, aves: 420, desde: '', hasta: '', dias_con_dato: 26, dias: 28, dias_estimados, diario_7 } }))
    expect(deBitacoras(0)).toBe('Usa 42 kg al día para 420 aves: 26 de 28 días con dato en sus bitácoras.')
    expect(deBitacoras(1)).toBe('Usa 42 kg al día para 420 aves: 26 de 28 días con dato en sus bitácoras. Desde el conteo faltaron bitácoras en 1 día: lo que comieron se estimó.')
    expect(deBitacoras(11)).toMatch(/faltaron bitácoras en 11 días: lo que comieron se estimó\.$/)
    expect(deBitacoras(0, 61.6)).toBe('Usa 42 kg al día para 420 aves: 26 de 28 días con dato en sus bitácoras. Al paso de la última semana serían 61.6 kg al día: revisa si hace falta pedir más.')
    expect(deBitacoras(0, 30)).toMatch(/serían 30 kg al día: revisa si hace falta pedir menos\.$/)
    expect(textoMotivo(producto('a', 'postura', { ...sinDato, motivo: 'aves_corregidas' }), 'Alfa')).toMatch(/^Alfa acaba de corregir las aves de una parvada que lo come\. .*7 días/)
    expect(textoMotivo(producto('a', 'postura', { ...sinDato, motivo: 'nadie_lo_come' }), 'Alfa')).toBe('Según las bitácoras, ninguna parvada activa come este alimento.')
    expect(textoMotivo(producto('a', 'postura', { ...sinDato, motivo: 'sin_aves' }), 'Alfa')).toBe('A una parvada que lo come le faltan sus aves. Alfa tiene que contarla, o cerrarla si ya no está.')
    expect(textoQuizaLlego(producto('a', 'cal', { en_camino: 5, contado_despues: true }))).toBe('El centro lo contó el 21 dic, después de marcarlo: si ya llegó, puede estar en ese conteo.')
    expect(textoQuizaLlego(producto('a', 'cal', { en_camino: 5 }))).toBeNull()
    expect(textoQueda(producto('a', 'cal', { disponible: 80.4 }), HOY)).toBe('Hoy quedan unos 80 kg. Contado el 21 dic, hace 4 días.')
    expect([haceCuanto(HOY, HOY), haceCuanto('2026-12-24', HOY)]).toEqual(['hoy', 'ayer'])
    expect(textoMotivo(producto('a', 'postura', { motivo: 'se_prepara', necesita: 1176, disponible: 536.2 }), 'Alfa')).toMatch(/Cuatro semanas son 1,176 kg y hay unos 536 kg\.$/)
  })

  it('un aviso por tema', () => {
    const sinContar = { ultimo_conteo: null }
    expect(avisosDeCentros([centro('a', 'Alfa', sinContar), centro('b', 'Beta', { etapas_sin_producto: ['postura'] })])).toEqual([
      'Alfa no ha contado su bodega en los últimos cuatro meses: no entra en la propuesta.', 'Beta sirve alimento de postura y no lo tiene en su bodega.',
    ])
    expect(avisosDeCentros([centro('a', 'Alfa', sinContar), centro('b', 'Beta', sinContar)])).toEqual(['Alfa y Beta no han contado su bodega en los últimos cuatro meses: no entran en la propuesta.'])
    expect(avisosDeCentros([centro('a', 'Alfa', { parvadas_sin_bitacora: 2 })])).toEqual(['Alfa tiene 2 parvadas activas sin bitácoras en cuatro semanas: su alimento no entra en la propuesta.'])
    expect(avisosDeCentros([centro('a', 'Alfa', { parvadas_sin_alimento_reciente: 1 }), centro('b', 'Beta', { parvadas_sin_alimento_reciente: 2 })])).toEqual([
      'Alfa tiene 1 parvada activa sin alimento anotado en la última semana. Sus aves siguen en la cuenta: si ya no está, hay que cerrarla.',
      'Beta tiene 2 parvadas activas sin alimento anotado en la última semana. Sus aves siguen en la cuenta: si ya no están, hay que cerrarlas.',
    ])
  })
})

describe('csvDeAbasto', () => {
  const vacuna: VacunaAbasto = { centro_id: 'a', vacuna: 'x', nombre: 'Vacuna X', dosis: 1, aves: null, desde: HOY, vencidas: 0, cantidad: null, nota: null, en_camino: null, en_camino_en: null }

  it('un renglón por centro y uno de la red; lo que falta va vacío, nunca en cero', () => {
    const d = datos([producto('a', 'cal', { en_camino: 10 }), producto('b', 'cal', { ...sinDato, existencia: null, conteo_fecha: null, motivo: 'sin_conteo' }), producto('b', 'gas', { ...sinDato, motivo: 'no_cuadra' })], { vacunas: [vacuna] })
    const csv = csvDeAbasto(d, null)
    const filas = leer(csv)
    expect(filas).toMatchObject([
      { Producto: 'cal', Centro: 'Alfa', 'A pedir': '60', 'Hay hoy': '80', 'Contado el': '2026-12-21', 'Uso por día': '5', 'Días con dato': '18', 'De cuántos días': '24', 'En camino': '10' },
      { Producto: 'cal', Centro: 'Beta', 'A pedir': '', 'Hay hoy': '', 'Contado el': '', 'Qué falta': 'Beta no lo ha contado en los últimos cuatro meses.' },
      { Producto: 'cal', Centro: 'Toda la red', 'A pedir': '60', 'En camino': '10', 'Qué falta': 'Sin contar a Beta' },
      { Producto: 'gas', Centro: 'Beta', 'A pedir': '' },
      { Producto: 'gas', Centro: 'Toda la red', 'A pedir': '' },
      { Tipo: 'Vacuna', Producto: 'Vacuna X', 'A pedir': '', Unidad: 'frascos', 'Aves por vacunar': '', 'Qué falta': 'Frascos: por definir con el MVZ. Falta saber cuántas aves hay' },
    ])
    expect(leer(csvDeAbasto(d, 'b')).map((f) => f.Centro)).toEqual(['Beta', 'Beta'])
    expect(csv).not.toMatch(/precio|monto|costo|importe|\$/i)
  })

  it('una nota no se vuelve fórmula ni rompe la tabla', () => {
    const nota = '=HYPERLINK("http://ejemplo.test", "x")\nsegundo, renglón'
    expect(csvDeAbasto(datos([producto('a', 'cal', { nota })]), 'a')).toContain(`"'=HYPERLINK(""http://ejemplo.test"", ""x"")\nsegundo, renglón"`)
  })

  it('el nombre lleva la fecha y el centro elegido', () => {
    expect(tituloDeLista(datos([]), null)).toBe('Lista de compra, 25 dic')
    expect(tituloDeLista(datos([]), 'a')).toBe('Lista de compra, Alfa, 25 dic')
  })
})

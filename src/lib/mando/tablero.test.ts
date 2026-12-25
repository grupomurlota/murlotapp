import { describe, expect, it } from 'vitest'
import type { CentroResumen } from '../supabase/tipos'
import type { CatalogoRed } from './cumplimiento'
import { idTarea } from '../routines/tareas'
import {
  centrosSinArrancar, cifraDeLaRed, compararCentro, compararRed, csvDelTablero, fraseDeLaRed, medidaDelCentro, rutinasPorCorte, tendencia, textoDe, ultimaCompleta,
  type CentroRed, type IndicadoresRed, type SemanaCentro, type SemanaRed,
} from './tablero'

/* Todo inventado. Hoy es lunes 14 de diciembre de 2026: la semana del 12 va en curso. */
const [ANTES, COMPLETA, EN_CURSO] = ['2026-12-05', '2026-12-12', '2026-12-19'] as const
const semanas: SemanaRed[] = [
  { corte: ANTES, desde: '2026-11-28', hasta: '2026-12-04', semana_iso: 49, en_curso: false, dias: 7 },
  { corte: COMPLETA, desde: '2026-12-05', hasta: '2026-12-11', semana_iso: 50, en_curso: false, dias: 7 },
  { corte: EN_CURSO, desde: '2026-12-12', hasta: '2026-12-18', semana_iso: 51, en_curso: true, dias: 3 },
]

type Produccion = NonNullable<SemanaCentro['produccion']>
const produccion = (p: Partial<Produccion> = {}): Produccion => ({
  hembras: null, machos: null, mortalidad: null, mortalidad_num: null, mortalidad_den: null, huevo_reproductoras: null, postura_num: null, postura_den: null,
  incubable_num: null, incubable_den: null, huevo_ponedoras: null, alimento_kg: null, dias_bitacora: 0, dias_posibles: 7, ...p,
})
const semana = (corte: string, p: Partial<Produccion> | null, resto: Partial<SemanaCentro> = {}): SemanaCentro => ({
  corte, produccion: p && produccion(p), incubacion: null, crecimiento: null, sanidad: null,
  logistica: { acopio: null, entregas: null, vehiculos: null }, informe: { firmado: false, firmado_en: null, a_tiempo: null }, ...resto,
})
const centro = (codigo: string, nombre: string, suyas: SemanaCentro[], resto: Partial<CentroRed> = {}): CentroRed => ({
  id: codigo, codigo, nombre, arrancado: suyas.length > 0, arranque: suyas.length > 0 ? '2026-11-28' : null, sin_permiso: [], semanas: suyas,
  al_dia: { dias_alimento: null, cumplen_12_semanas: null }, ...resto,
})
const red = (...centros: CentroRed[]): IndicadoresRed => ({ version: 1, hoy: '2026-12-14', corte: EN_CURSO, semanas, centros })
const firmado = { informe: { firmado: true, firmado_en: '2026-12-12T16:00:00Z', a_tiempo: true } }

const postura = (num: number, den: number) => ({ postura_num: num, postura_den: den })

describe('la cifra de la red', () => {
  it('suma numeradores y denominadores; no promedia los porcentajes', () => {
    // 90 % con 100 gallinas y 50 % con 900: el promedio simple diría 70 %.
    const r = red(centro('A', 'Alfa', [semana(COMPLETA, postura(90, 100))]), centro('B', 'Beta', [semana(COMPLETA, postura(450, 900))]))
    expect(cifraDeLaRed(r, 'postura', COMPLETA)).toEqual({ medida: { num: 540, den: 1000 }, valor: 54, conDato: ['Alfa', 'Beta'], sinDato: [], sinPermiso: [] })
  })

  it('dice quién no tiene dato, quién no se puede ver y a quién no le toca', () => {
    const r = red(
      centro('A', 'Alfa', [semana(COMPLETA, { hembras: 100, machos: 10 })]),
      centro('B', 'Beta', [semana(COMPLETA, {})]),
      centro('C', 'Gama', [semana(COMPLETA, null)], { sin_permiso: ['produccion'] }),
      centro('D', 'Delta', [semana(COMPLETA, null)]),
      centro('E', 'Épsilon', []),
    )
    expect(cifraDeLaRed(r, 'aves', COMPLETA)).toEqual({ medida: { num: 110, den: null }, valor: 110, conDato: ['Alfa'], sinDato: ['Beta'], sinPermiso: ['Gama'] })
    expect(centrosSinArrancar(r).map((c) => c.nombre)).toEqual(['Épsilon'])
  })

  it('sin dato no es cero', () => {
    const r = red(centro('A', 'Alfa', [semana(COMPLETA, {})]))
    for (const clave of ['aves', 'huevo', 'postura', 'mortalidad', 'merma'] as const) {
      expect(cifraDeLaRed(r, clave, COMPLETA).valor).toBeNull()
      expect(textoDe(clave, cifraDeLaRed(r, clave, COMPLETA).medida)).toBe('Sin dato')
    }
    // Cero muertas con aves presentes sí es un cero.
    const sanas = red(centro('A', 'Alfa', [semana(COMPLETA, { mortalidad_num: 0, mortalidad_den: 500 })]))
    expect(textoDe('mortalidad', cifraDeLaRed(sanas, 'mortalidad', COMPLETA).medida)).toBe('0 %')
  })

  it('los informes se cuentan «1 de 2», y el de la semana en curso todavía no se espera', () => {
    const r = red(
      centro('A', 'Alfa', [semana(COMPLETA, {}, firmado), semana(EN_CURSO, {})]),
      centro('B', 'Beta', [semana(COMPLETA, {}), semana(EN_CURSO, {})]),
    )
    expect(textoDe('informes', cifraDeLaRed(r, 'informes', COMPLETA).medida)).toBe('1 de 2')
    expect(cifraDeLaRed(r, 'informes', EN_CURSO).medida).toBeNull()
  })

  it('una vacuna que todavía no toca no cuenta en contra', () => {
    const sanidad = { tocaban: 5, a_tiempo: 2, tarde: 1, por_aplicar: 2, atrasadas: 0, sin_registro: 0 }
    const r = red(centro('A', 'Alfa', [semana(EN_CURSO, {}, { sanidad })]))
    expect(textoDe('vacunas', cifraDeLaRed(r, 'vacunas', EN_CURSO).medida)).toBe('2 de 3')
  })
})

describe('contra la semana anterior', () => {
  const dos = (antes: Partial<Produccion>, ahora: Partial<Produccion>) => red(centro('A', 'Alfa', [semana(ANTES, antes), semana(COMPLETA, ahora)]))

  it('lo dice en palabras, y la resta cuadra con lo que se lee', () => {
    expect(compararRed(dos(postura(770, 1000), postura(757, 1000)), 'postura', COMPLETA)).toMatchObject({
      diferencia: -1.3, sentido: 'baja', texto: 'Bajó 1.3 puntos; la semana anterior, 77 %',
    })
    expect(compararRed(dos({ huevo_reproductoras: 4000 }, { huevo_reproductoras: 5200 }), 'huevo', COMPLETA).texto).toBe('1,200 más que la semana anterior (4,000)')
    expect(compararRed(dos(postura(77, 100), postura(77, 100)), 'postura', COMPLETA)).toMatchObject({ diferencia: 0, sentido: 'igual' })
  })

  it('la semana en curso no se compara', () => {
    const r = red(centro('A', 'Alfa', [semana(COMPLETA, { huevo_reproductoras: 4000 }), semana(EN_CURSO, { huevo_reproductoras: 900 })]))
    expect(compararRed(r, 'huevo', EN_CURSO)).toMatchObject({ diferencia: null, sentido: null, texto: 'En curso, día 3 de 7' })
    expect(ultimaCompleta(r)?.corte).toBe(COMPLETA)
  })

  it('si un centro dejó de capturar, no dice que la red bajó', () => {
    const r = red(
      centro('A', 'Alfa', [semana(ANTES, { huevo_reproductoras: 1000 }), semana(COMPLETA, { huevo_reproductoras: 1100 })]),
      centro('B', 'Beta', [semana(ANTES, { huevo_ponedoras: 5000 }), semana(COMPLETA, {})]),
    )
    expect(compararRed(r, 'huevo', COMPLETA)).toMatchObject({ diferencia: null, sentido: null, texto: 'Sin comparar: esta semana no tiene datos de Beta' })
    expect(compararCentro(r, r.centros[0]!, 'huevo', COMPLETA)).toMatchObject({ diferencia: 100, sentido: 'sube' })
    expect(compararCentro(r, r.centros[1]!, 'huevo', COMPLETA).texto).toBe('Sin dato esta semana')
  })
})

describe('la tendencia', () => {
  it('un hueco queda nulo, también antes de que el centro empezara', () => {
    const r = red(centro('A', 'Alfa', [semana(COMPLETA, {}), semana(EN_CURSO, postura(50, 100))]))
    expect(tendencia(r, 'postura', r.centros[0]!)).toEqual([
      { corte: ANTES, valor: null, en_curso: false }, { corte: COMPLETA, valor: null, en_curso: false }, { corte: EN_CURSO, valor: 50, en_curso: true },
    ])
    expect(tendencia(r, 'postura', null).map((p) => p.valor)).toEqual([null, null, 50])
  })
})

describe('la frase', () => {
  const r = red(centro('A', 'Alfa', [semana(ANTES, postura(770, 1000)), semana(COMPLETA, postura(757, 1000)), semana(EN_CURSO, postura(30, 40))]), centro('B', 'Beta', [semana(COMPLETA, {})]))

  it('primero, el centro con alertas críticas abiertas de esa semana', () => {
    const alerta = { centro_id: 'B', fecha: '2026-12-08', severidad: 'critica', estado: 'abierta' }
    expect(fraseDeLaRed(r, COMPLETA, [alerta])).toBe('Beta necesita atención: 1 alerta crítica abierta de esa semana.')
    // De otra semana, ya atendida o solo un aviso: no manda.
    const otras = [{ ...alerta, fecha: '2026-12-14' }, { ...alerta, estado: 'cerrada' }, { ...alerta, severidad: 'aviso' }]
    expect(fraseDeLaRed(r, COMPLETA, otras)).toBe('La postura bajó 1.3 puntos contra la semana anterior: 75.7 %.')
  })

  it('en curso dice cuántos días van, y sin datos no inventa', () => {
    expect(fraseDeLaRed(r, EN_CURSO)).toBe('En el día 3 de 7, la postura va en 75 %.')
    expect(fraseDeLaRed(red(centro('A', 'Alfa', [])), COMPLETA)).toBe('No hay datos de esa semana.')
  })
})

describe('la tabla para descargar', () => {
  const leer = (csv: string) => {
    const [encabezado, ...filas] = csv.replace(/^\uFEFF/, '').trimEnd().split('\r\n').map((f) => f.split(','))
    return filas.map((f) => Object.fromEntries(encabezado!.map((c, i) => [c, f[i]])))
  }

  it('un renglón por centro y uno de la red; lo que falta va vacío', () => {
    const r = red(
      centro('A', 'Alfa', [semana(COMPLETA, { ...postura(90, 100), hembras: 100 }, firmado)]),
      centro('B', 'Beta', [semana(COMPLETA, postura(450, 900))]),
      centro('C', 'Gama', []),
    )
    const csv = csvDelTablero(r, undefined, [COMPLETA])
    expect(csv.startsWith('\uFEFF')).toBe(true)
    const [alfa, beta, gama, total, ...mas] = leer(csv)
    expect(mas).toEqual([])
    expect(alfa).toMatchObject({ Centro: 'Alfa', 'Postura (%)': '90', Aves: '100', 'Informes firmados': '1', 'Informes firmados: de cuántos': '1', Notas: '' })
    expect(beta).toMatchObject({ 'Postura (%)': '50', Aves: '' })
    expect(gama).toMatchObject({ 'Postura (%)': '', Aves: '', 'Informes firmados': '', Notas: 'Todavía no usa la app' })
    expect(total).toMatchObject({ Centro: 'Toda la red', 'Postura (%)': '54', 'Informes firmados': '1', 'Informes firmados: de cuántos': '2', Notas: '' })
    expect(csv).not.toMatch(/precio|monto|costo|importe|caja|gasto/i)
  })

  it('dice lo que el rol no ve, y un nombre no se vuelve fórmula', () => {
    const csv = csvDelTablero(red(centro('A', '=Alfa, "uno"', [semana(COMPLETA, null)], { sin_permiso: ['produccion', 'informe'] })), undefined, [COMPLETA])
    expect(csv).toContain(`"'=Alfa, ""uno"""`)
    expect(csv).toContain('Tu rol no incluye: producción, informe')
    expect(csv).toContain('Solo suma lo que tu rol puede ver')
  })
})

describe('las rutinas por semana', () => {
  const alfa: CentroResumen = { id: 'de000000-0000-4000-8000-0000000000a1', codigo: 'VER', nombre: 'Alfa', activo: true }
  const catalogo = {
    centros: [alfa], modulos: [], areas: [], parvadas: [], planSemanal: [],
    plantillas: [{ id: 'p', codigo: 'R-19', version: 1, vigente: true, centros: ['VER'], modulo: 'centro', por: 'centro', frecuencia: { tipo: 'diaria' }, fase: 1, nombre: 'Cierre', campos: [] }],
  } as unknown as CatalogoRed
  const tarea = (fecha: string) => ({ id: idTarea(alfa.id, 'R-19', fecha), centro_id: alfa.id, fecha, estado: 'enviada' })

  it('agrupa de sábado a viernes, sin contar hoy ni antes del arranque; lo tardío no es a tiempo', () => {
    const tareas = ['2026-12-05', '2026-12-06', '2026-12-11', '2026-12-12', '2026-12-14'].map(tarea)
    const tardias = new Set([tareas[1]!.id])
    const suyas = rutinasPorCorte(catalogo, alfa, semanas, '2026-12-14', tareas, '2026-12-02', tardias)
    expect(suyas.get(ANTES)).toEqual({ esperadas: 3, aTiempo: 0, tardias: 0, faltantes: 3 })
    expect(suyas.get(COMPLETA)).toEqual({ esperadas: 7, aTiempo: 2, tardias: 1, faltantes: 4 })
    expect(suyas.get(EN_CURSO)).toEqual({ esperadas: 2, aTiempo: 1, tardias: 0, faltantes: 1 })

    const r = red(centro(alfa.id, 'Alfa', [semana(COMPLETA, {})]), centro('B', 'Beta', [semana(COMPLETA, {})]))
    const rutinas = new Map([[alfa.id, suyas]])
    expect(cifraDeLaRed(r, 'rutinas', COMPLETA, rutinas)).toMatchObject({ valor: 29, conDato: ['Alfa'], sinPermiso: ['Beta'] })
    expect(medidaDelCentro(r, r.centros[1]!, 'rutinas', COMPLETA, rutinas)).toBeNull()
  })
})

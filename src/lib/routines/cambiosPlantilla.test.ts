import { describe, expect, it } from 'vitest'
import { contenidoDe, contenidoParaRegresar, frasesDeCambio, moverPregunta, pasosParaNuevas, siguienteExtra, textoDias, type Libertades, type VersionEditable } from './cambiosPlantilla'
import type { Campo } from './tipos'

/* Todo inventado. */
const campo = (id: string, resto: Partial<Campo> = {}): Campo => ({ id, etiqueta: id, tipo: 'texto', paso: 'Limpieza', ...resto })
const CAMPOS: Campo[] = [
  campo('area', { tipo: 'area', obligatorio: true }),
  campo('tipo', { tipo: 'opcion', opciones: [{ valor: 'equipo', etiqueta: 'Equipo' }, { valor: 'otro', etiqueta: 'Otro' }] }),
  campo('tipo_otro', { visibleSi: { campo: 'tipo', igual: 'otro' } }),
  campo('producto', { ayuda: 'El que usaste' }),
  campo('foto', { tipo: 'foto', paso: 'Fotos', visibleSi: { campo: 'tipo', igual: 'equipo' } }),
]
const version = (cambios: Partial<VersionEditable> = {}): VersionEditable => ({ nombre: 'Limpieza', centros: ['VER'], frecuencia: { tipo: 'semanal', dias: [1, 5], momento: 'Al cierre' }, campos: CAMPOS, ...cambios })
const LIBRE: Libertades = { orden: true, obligatoria: ['producto'], quitar: ['producto'], opciones: ['tipo'], cuando: 'dias', centros: true, nuevas: 'si' }

it('dice los días como se leen en México', () => {
  expect([textoDias({ tipo: 'semanal', dias: [0, 1, 5] }), textoDias({ tipo: 'semanal', dias: [3] }), textoDias({ tipo: 'diaria' })]).toEqual(['lunes, viernes y domingo', 'miércoles', 'todos los días'])
})

it('da el siguiente id sin repetir uno que ya se usó', () => {
  expect([siguienteExtra([]), siguienteExtra(['area', 'extra_2', 'extra_10'])]).toEqual(['extra_1', 'extra_11'])
})

it('una pregunta nueva no va en un paso que a veces no sale', () => {
  expect(pasosParaNuevas(CAMPOS)).toEqual(['Limpieza'])
})

describe('mover una pregunta', () => {
  const { campos } = contenidoDe(version())
  const ids = (r: ReturnType<typeof moverPregunta>) => r?.map((c) => c.id).join(' ') ?? null
  it('dentro de su paso, sin pasar a la primera fija ni antes de la que depende', () => {
    expect(ids(moverPregunta(campos, 'producto', -1, CAMPOS, true))).toBe('area tipo producto tipo_otro foto')
    expect(ids(moverPregunta(campos, 'tipo', -1, CAMPOS, true))).toBeNull()
    expect(ids(moverPregunta(campos, 'area', 1, CAMPOS, true))).toBeNull()
    expect(ids(moverPregunta(campos, 'tipo_otro', -1, CAMPOS, true))).toBeNull()
    expect(ids(moverPregunta(campos, 'producto', 1, CAMPOS, true))).toBeNull()
  })
  it('donde el orden está cerrado, solo las nuevas', () => {
    const con = [...campos, { id: 'extra_1', etiqueta: 'Nueva', ayuda: '', obligatorio: false, tipo: 'texto' as const, paso: 'Limpieza' }]
    expect(ids(moverPregunta(con, 'producto', -1, CAMPOS, false))).toBeNull()
    expect(ids(moverPregunta(con, 'extra_1', -1, CAMPOS, false))).toBe('area tipo tipo_otro extra_1 producto foto')
  })
})

describe('regresar a una versión', () => {
  const conExtra = version({ campos: [CAMPOS[0]!, campo('extra_1'), ...CAMPOS.slice(1, 3), CAMPOS[4]!] })
  it('trae sus preguntas nuevas en su lugar y quita lo que había dejado de mostrar', () => {
    expect(contenidoParaRegresar(version(), { ...conExtra, version: 101 }, version(), LIBRE).campos.map((c) => c.id)).toEqual(['area', 'extra_1', 'tipo', 'tipo_otro', 'foto'])
  })
  it('lo que todavía no existía en ella se queda, con su texto de hoy, y «Otro» también', () => {
    const primera = version({ campos: [CAMPOS[0]!, campo('tipo', { tipo: 'opcion', opciones: [{ valor: 'equipo', etiqueta: 'Equipo viejo' }] })] })
    const r = contenidoParaRegresar(version(), { ...primera, version: 1 }, version(), LIBRE)
    expect(r.campos.map((c) => c.id)).toEqual(['area', 'tipo', 'tipo_otro', 'producto', 'foto'])
    expect(r.campos[1]!.opciones).toEqual([{ valor: 'equipo', etiqueta: 'Equipo viejo' }, { valor: 'otro', etiqueta: 'Otro' }])
  })
})

it('una línea por cambio, en palabras', () => {
  const ahora = version({
    nombre: 'Limpieza y desinfección', centros: ['TET'], frecuencia: { tipo: 'semanal', dias: [1, 3, 5], momento: '17:00' },
    campos: [
      CAMPOS[0]!, { ...CAMPOS[2]!, etiqueta: '¿Cuál fue?' },
      { ...CAMPOS[1]!, obligatorio: true, opciones: [{ valor: 'otro', etiqueta: 'Otra cosa' }, { valor: 'extra_1', etiqueta: 'Bebederos' }] },
      campo('extra_1', { etiqueta: '¿Se revisó la bomba?' }), CAMPOS[4]!,
    ],
  })
  expect(frasesDeCambio(version(), ahora, new Map([['TET', 'Tetela'], ['VER', 'Veranda']]))).toEqual([
    'Título: antes “Limpieza”, ahora “Limpieza y desinfección”',
    'Ahora toca: lunes, miércoles y viernes',
    'Hora o momento: antes “Al cierre”, ahora “17:00”',
    'Se agrega el centro: Tetela',
    'Se quita el centro: Veranda',
    'Pregunta: antes “tipo_otro”, ahora “¿Cuál fue?”',
    '“tipo” ahora es obligatoria',
    '“tipo”: la opción “Otro” ahora dice “Otra cosa”',
    '“tipo”: opción nueva “Bebederos”',
    '“tipo”: ya no se muestra la opción “Equipo”',
    'Pregunta nueva: “¿Se revisó la bomba?”, opcional',
    'Ya no se muestra: “producto”',
    'Cambia el orden de las preguntas de “Limpieza”',
  ])
  expect(frasesDeCambio(version(), version())).toEqual([])
})

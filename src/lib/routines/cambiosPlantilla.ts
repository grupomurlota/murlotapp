import type { Campo, Frecuencia, OpcionCampo } from './tipos.ts'

/**
 * Editor de plantillas (RF-ADM-02): lo que se puede cambiar de una versión, cómo se mueve una pregunta y las frases de
 * «Qué cambia». La base vuelve a revisar todo (`armar_plantilla`, migración 0050).
 */

/** Qué se abre de una rutina: `libertades_de_plantilla()` de la base, la única lista. */
export interface Libertades {
  orden: boolean
  obligatoria: string[]
  quitar: string[]
  opciones: string[]
  cuando: 'hora' | 'dias' | null
  centros: boolean
  nuevas: 'si' | 'opcionales' | 'no'
}

/** Una versión, guardada o por publicar. */
export interface VersionEditable {
  nombre: string
  centros: readonly string[]
  frecuencia: Pick<Frecuencia, 'tipo' | 'dias' | 'momento'>
  campos: readonly Campo[]
}

export interface PreguntaEditable {
  id: string
  etiqueta: string
  ayuda: string
  obligatorio: boolean
  opciones?: OpcionCampo[]
  /** Solo en las preguntas nuevas. */
  tipo?: Campo['tipo']
  unidad?: string
  paso?: string
}

export interface ContenidoPlantilla {
  nombre: string
  momento: string
  dias: number[]
  centros: string[]
  campos: PreguntaEditable[]
}

export const MAXIMO_NUEVAS = 5
/** Lo que se puede contestar en una pregunta nueva. */
export const TIPOS_NUEVOS = [
  { valor: 'decimal', etiqueta: 'Un número' },
  { valor: 'texto', etiqueta: 'Texto' },
  { valor: 'booleano', etiqueta: 'Sí o no' },
  { valor: 'opcion', etiqueta: 'Una opción' },
] as const
export const UNIDADES_NUEVAS = ['aves', 'huevos', 'piezas', 'kg', 'L', '°C', '%'] as const

const TODOS_LOS_DIAS = [0, 1, 2, 3, 4, 5, 6]
/** Como se leen en México: la semana empieza en lunes. */
export const DIAS_EN_ORDEN = [1, 2, 3, 4, 5, 6, 0]
const NOMBRES_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

export const esNueva = (id: string): boolean => id.startsWith('extra_')

const diasDe = (f: VersionEditable['frecuencia']): number[] => (f.tipo === 'diaria' ? TODOS_LOS_DIAS : (f.dias ?? []))

function lista(palabras: readonly string[]): string {
  return palabras.length < 2 ? (palabras[0] ?? '') : `${palabras.slice(0, -1).join(', ')} y ${palabras.at(-1)}`
}

/** «todos los días», «lunes y viernes» o, si no tiene días, nada. */
export function textoDias(frecuencia: VersionEditable['frecuencia']): string {
  const dias = diasDe(frecuencia)
  return dias.length === 7 ? 'todos los días' : lista(DIAS_EN_ORDEN.filter((d) => dias.includes(d)).map((d) => NOMBRES_DIA[d]!))
}

const preguntaDe = (c: Campo): PreguntaEditable => ({
  id: c.id,
  etiqueta: c.etiqueta,
  ayuda: c.ayuda ?? '',
  obligatorio: c.obligatorio === true,
  ...(c.opciones ? { opciones: c.opciones.map((o) => ({ ...o })) } : {}),
  ...(esNueva(c.id) ? { tipo: c.tipo, paso: c.paso, ...(c.unidad ? { unidad: c.unidad } : {}) } : {}),
})

/** Lo que se puede editar de una versión, tal como está. */
export function contenidoDe(v: VersionEditable): ContenidoPlantilla {
  return { nombre: v.nombre, momento: v.frecuencia.momento ?? '', dias: [...diasDe(v.frecuencia)], centros: [...v.centros], campos: v.campos.map(preguntaDe) }
}

/** El siguiente `extra_N`. Se cuentan todas las versiones: un id que ya se usó no se vuelve a dar. */
export function siguienteExtra(usados: Iterable<string>): string {
  let mayor = 0
  for (const id of usados) mayor = Math.max(mayor, Number(/^extra_(\d+)$/.exec(id)?.[1] ?? 0))
  return `extra_${mayor + 1}`
}

/** Pasos donde cabe una pregunta nueva: los que siempre salen, no los que dependen de otra respuesta. */
export function pasosParaNuevas(campos: readonly Campo[]): string[] {
  return [...new Set(campos.filter((c) => !c.visibleSi && !esNueva(c.id)).map((c) => c.paso ?? ''))].filter(Boolean)
}

/** La pregunta de siempre que va primero y no se mueve: de qué parvada o área es la captura. */
const primeraFija = (campos: readonly Campo[]): string | null => (campos[0]?.tipo === 'parvada' || campos[0]?.tipo === 'area' ? campos[0].id : null)

/**
 * Las preguntas con esa un lugar arriba (-1) o abajo (1) dentro de su paso, o nulo si ahí no puede ir. Donde el orden
 * está cerrado, solo se mueven las nuevas. `definiciones` son las preguntas completas, de donde salen paso y condición.
 */
export function moverPregunta(campos: readonly PreguntaEditable[], id: string, hacia: -1 | 1, definiciones: readonly Campo[], orden: boolean): PreguntaEditable[] | null {
  if (!orden && !esNueva(id)) return null
  const definicion = (x: string) => definiciones.find((c) => c.id === x)
  const pasoDe = (p: PreguntaEditable) => p.paso ?? definicion(p.id)?.paso
  const desde = campos.findIndex((c) => c.id === id)
  if (desde < 0) return null
  let a = desde + hacia
  while (campos[a] && pasoDe(campos[a]!) !== pasoDe(campos[desde]!)) a += hacia
  if (!campos[a]) return null
  const nuevos = [...campos]
  nuevos.splice(a, 0, ...nuevos.splice(desde, 1))
  const lugar = (x: string) => nuevos.findIndex((c) => c.id === x)
  const fija = primeraFija(definiciones)
  if (fija && lugar(fija) !== campos.findIndex((c) => c.id === fija)) return null
  const depende = (c: PreguntaEditable) => definicion(c.id)?.visibleSi?.campo
  return nuevos.every((c, i) => !depende(c) || lugar(depende(c)!) < i) ? nuevos : null
}

/**
 * Contenido para volver a una versión anterior sin perder lo que la app necesita: las preguntas de siempre que esa
 * versión no tenía se quedan. `origen` es la última versión hecha por migración.
 */
export function contenidoParaRegresar(base: VersionEditable, elegida: VersionEditable & { version: number }, origen: VersionEditable, libertades: Libertades): ContenidoPlantilla {
  const deElegida = contenidoDe(elegida)
  const deBase = contenidoDe(base)
  const conocidas = [...base.campos, ...origen.campos.filter((c) => libertades.quitar.includes(c.id) && !base.campos.some((b) => b.id === c.id))]
  const suya = (id: string) => deElegida.campos.find((c) => c.id === id)
  // Lo que esa versión dejó de mostrar se quita; lo que todavía no existía en ella, no.
  const quedan = conocidas.filter((c) => !esNueva(c.id) && (suya(c.id) || !libertades.quitar.includes(c.id) || elegida.version <= 100))
  const posicion = new Map((libertades.orden ? [...elegida.campos, ...origen.campos] : origen.campos).map((c, i) => [c.id, i] as const).reverse())
  const campos = [...quedan]
    .sort((a, b) => posicion.get(a.id)! - posicion.get(b.id)!)
    .map((c): PreguntaEditable => {
      const pregunta = suya(c.id) ?? deBase.campos.find((b) => b.id === c.id) ?? preguntaDe(c)
      const otro = c.opciones?.filter((o) => (o.valor === 'otro' || o.valor === 'otra') && !pregunta.opciones?.some((x) => x.valor === o.valor)) ?? []
      return otro.length > 0 ? { ...pregunta, opciones: [...(pregunta.opciones ?? []), ...otro] } : pregunta
    })
  deElegida.campos.forEach((c, i) => {
    if (!esNueva(c.id)) return
    const previa = campos.findIndex((x) => x.id === deElegida.campos[i - 1]?.id)
    campos.splice(previa < 0 ? campos.length : previa + 1, 0, c)
  })
  return { ...deElegida, campos }
}

/** Regresar entra hoy si no cambian los días ni los centros contra la versión que se usa hoy (`publicar_plantilla`). */
export function entraHoy(enUso: VersionEditable, nueva: VersionEditable): boolean {
  return enUso.frecuencia.tipo === nueva.frecuencia.tipo && textoDias(enUso.frecuencia) === textoDias(nueva.frecuencia) && [...enUso.centros].sort().join() === [...nueva.centros].sort().join()
}

/** Una línea por cambio entre dos versiones, en palabras. `centros` da el nombre de cada código. */
export function frasesDeCambio(antes: VersionEditable, ahora: VersionEditable, centros: ReadonlyMap<string, string> = new Map()): string[] {
  const frases: string[] = []
  const nombre = (codigo: string) => centros.get(codigo) ?? codigo
  if (antes.nombre !== ahora.nombre) frases.push(`Título: antes “${antes.nombre}”, ahora “${ahora.nombre}”`)
  if (textoDias(antes.frecuencia) !== textoDias(ahora.frecuencia)) frases.push(`Ahora toca: ${textoDias(ahora.frecuencia)}`)
  if ((antes.frecuencia.momento ?? '') !== (ahora.frecuencia.momento ?? '')) frases.push(`Hora o momento: antes “${antes.frecuencia.momento ?? ''}”, ahora “${ahora.frecuencia.momento ?? ''}”`)
  for (const c of ahora.centros) if (!antes.centros.includes(c)) frases.push(`Se agrega el centro: ${nombre(c)}`)
  for (const c of antes.centros) if (!ahora.centros.includes(c)) frases.push(`Se quita el centro: ${nombre(c)}`)

  const previas = new Map(antes.campos.map((c) => [c.id, c]))
  for (const c of ahora.campos) {
    const a = previas.get(c.id)
    if (!a) {
      frases.push(esNueva(c.id) ? `Pregunta nueva: “${c.etiqueta}”, ${c.obligatorio ? 'obligatoria' : 'opcional'}` : `Se vuelve a mostrar: “${c.etiqueta}”`)
      continue
    }
    if (a.etiqueta !== c.etiqueta) frases.push(`Pregunta: antes “${a.etiqueta}”, ahora “${c.etiqueta}”`)
    if ((a.ayuda ?? '') !== (c.ayuda ?? '')) frases.push(c.ayuda ? `Ayuda de “${c.etiqueta}”: “${c.ayuda}”` : `“${c.etiqueta}” ya no lleva ayuda`)
    if (Boolean(a.obligatorio) !== Boolean(c.obligatorio)) frases.push(`“${c.etiqueta}” ahora es ${c.obligatorio ? 'obligatoria' : 'opcional'}`)
    if (a.paso !== c.paso) frases.push(`“${c.etiqueta}” pasa a “${c.paso ?? ''}”`)
    for (const o of c.opciones ?? []) {
      const previa = a.opciones?.find((x) => x.valor === o.valor)
      if (!previa) frases.push(`“${c.etiqueta}”: opción nueva “${o.etiqueta}”`)
      else if (previa.etiqueta !== o.etiqueta) frases.push(`“${c.etiqueta}”: la opción “${previa.etiqueta}” ahora dice “${o.etiqueta}”`)
    }
    for (const o of a.opciones ?? []) if (!c.opciones?.some((x) => x.valor === o.valor)) frases.push(`“${c.etiqueta}”: ya no se muestra la opción “${o.etiqueta}”`)
  }
  for (const c of antes.campos) if (!ahora.campos.some((x) => x.id === c.id)) frases.push(`Ya no se muestra: “${c.etiqueta}”`)

  // El orden, solo entre las que siguen en el mismo paso.
  for (const paso of new Set(ahora.campos.map((c) => c.paso))) {
    const orden = (de: VersionEditable, otra: VersionEditable) =>
      de.campos.filter((c) => c.paso === paso && otra.campos.some((x) => x.id === c.id && x.paso === paso)).map((c) => c.id).join()
    if (orden(antes, ahora) !== orden(ahora, antes)) frases.push(`Cambia el orden de las preguntas de “${paso ?? ''}”`)
  }
  return frases
}

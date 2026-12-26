import type { Centro } from '../../lib/supabase/tipos'

/**
 * Geografía del mapa de la red (RF-MAN-01), dibujada aquí mismo: sin mosaicos, librerías ni internet.
 * Contorno y posiciones son APROXIMADOS, escritos a mano para reconocer el país; no sirven para medir.
 */

/** Longitud y latitud en grados. */
type LonLat = readonly [lon: number, lat: number]
export type Punto = { x: number; y: number }

// prettier-ignore
const CONTORNO: readonly LonLat[] = [
  // Frontera norte, de Tijuana a Matamoros
  [-117.12, 32.53], [-114.72, 32.72], [-114.81, 32.5], [-111.07, 31.33], [-108.21, 31.33], [-108.21, 31.78], [-106.53, 31.78],
  [-106.2, 31.46], [-105, 30.65], [-104.5, 29.65], [-103.3, 29], [-102.7, 29.7], [-101.4, 29.77], [-100.65, 29.1], [-100.3, 28.3],
  [-99.5, 27.5], [-99.1, 26.4], [-98.2, 26.05], [-97.14, 25.95],
  // Golfo de México y Caribe
  [-97.4, 25.2], [-97.7, 24.3], [-97.75, 22.9], [-97.85, 22.25], [-97.35, 21.55], [-97.4, 20.95], [-96.7, 20.2], [-96.4, 19.6],
  [-96.1, 19.2], [-95.75, 18.75], [-95, 18.55], [-94.5, 18.17], [-93.6, 18.4], [-92.65, 18.6], [-91.85, 18.65], [-91.3, 18.9],
  [-90.75, 19.3], [-90.55, 19.85], [-90.45, 20.7], [-90.35, 21.1], [-89.65, 21.3], [-88.2, 21.6], [-87.1, 21.55], [-86.8, 21.15],
  [-87.45, 20.2], [-87.5, 19.5], [-87.7, 18.7], [-87.85, 18.2], [-88.3, 18.5],
  // Frontera sur
  [-88.9, 17.95], [-89.15, 17.82], [-90.98, 17.82], [-91, 17.25], [-91.45, 17.2], [-90.45, 16.1], [-91.75, 16.07], [-92.2, 15.25], [-92.2, 14.55],
  // Pacífico, de Chiapas a Sonora
  [-93.2, 15.45], [-93.9, 15.95], [-94.7, 16.2], [-95.2, 16.17], [-96.1, 15.75], [-96.5, 15.66], [-97.07, 15.86], [-98.6, 16.35],
  [-99.9, 16.83], [-101.55, 17.63], [-102.2, 17.93], [-103.5, 18.3], [-104.35, 19.05], [-105.05, 19.45], [-105.7, 20.4], [-105.25, 20.65],
  [-105.5, 20.8], [-105.3, 21.5], [-105.65, 22.4], [-106.45, 23.2], [-107.5, 24.3], [-108.2, 25.1], [-109.1, 25.6], [-109.45, 26.4],
  [-109.8, 26.75], [-110.9, 27.9], [-112.2, 28.95], [-112.6, 29.9], [-113.2, 31.1], [-114, 31.5], [-114.8, 31.8],
  // Baja California: baja por el golfo y sube por el Pacífico
  [-114.83, 31.02], [-114.65, 30.2], [-113.5, 28.95], [-112.8, 28.3], [-112.25, 27.35], [-111.9, 26.75], [-111.33, 26], [-110.7, 24.9],
  [-110.3, 24.2], [-109.8, 24.1], [-109.42, 23.3], [-109.9, 22.88], [-110.25, 23.45], [-111.6, 24.5], [-112.1, 24.9], [-112.15, 25.8],
  [-112.5, 26.2], [-113.6, 26.75], [-114.3, 27.15], [-115.05, 27.85], [-114.1, 28.1], [-114.6, 28.85], [-115.7, 29.75], [-116, 30.4],
  [-116.35, 31.1], [-116.65, 31.75],
]

/**
 * Municipios conocidos, como «estado|municipio».
 * SUPUESTO: son los de la semilla (supabase/seed/seed.sql), que también son supuestos: ningún documento
 * dice en qué municipio está cada centro. Al corregirlos en Administración → Centros, el punto se mueve
 * solo; si el municipio nuevo no está aquí, queda al centro de su estado hasta que se agregue.
 */
const MUNICIPIOS: Record<string, LonLat> = {
  'ciudad de mexico|tlalpan': [-99.17, 19.29],
  'veracruz|xalapa': [-96.92, 19.53],
  'veracruz|veracruz': [-96.13, 19.17],
  'puebla|tetela de ocampo': [-97.81, 19.81],
  'puebla|zacatlan': [-97.96, 19.93],
}

/** Un punto al centro de cada estado, para cuando el municipio no se conoce. */
// prettier-ignore
const ESTADOS: Record<string, LonLat> = {
  aguascalientes: [-102.3, 21.9], 'baja california': [-115.2, 30.6], 'baja california sur': [-111.7, 25.8], campeche: [-90.3, 18.9],
  chiapas: [-92.6, 16.5], chihuahua: [-106.3, 28.7], 'ciudad de mexico': [-99.13, 19.35], coahuila: [-102, 27.3], colima: [-103.9, 19.1],
  durango: [-104.8, 24.7], guanajuato: [-101, 20.9], guerrero: [-99.9, 17.6], hidalgo: [-98.9, 20.4], jalisco: [-103.6, 20.5],
  mexico: [-99.6, 19.4], michoacan: [-101.8, 19.2], morelos: [-99.05, 18.75], nayarit: [-104.8, 21.8], 'nuevo leon': [-100, 25.6],
  oaxaca: [-96.5, 17], puebla: [-98, 19], queretaro: [-99.9, 20.8], 'quintana roo': [-88.2, 19.6], 'san luis potosi': [-100.4, 22.5],
  sinaloa: [-107.4, 24.9], sonora: [-110.7, 29.6], tabasco: [-92.6, 18], tamaulipas: [-98.6, 24.2], tlaxcala: [-98.2, 19.4],
  veracruz: [-96.6, 19.3], yucatan: [-89, 20.8], zacatecas: [-102.7, 23.3],
}

/** Otras formas de escribir el mismo estado. */
const ALIAS: Record<string, string> = {
  cdmx: 'ciudad de mexico',
  'distrito federal': 'ciudad de mexico',
  'estado de mexico': 'mexico',
  'coahuila de zaragoza': 'coahuila',
  'michoacan de ocampo': 'michoacan',
  'veracruz de ignacio de la llave': 'veracruz',
}

/** Sin acentos, mayúsculas ni espacios de más: se escriben a mano en Administración. */
const llano = (texto: string | null | undefined) =>
  (texto ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

export interface Posicion {
  lonLat: LonLat
  /** Solo se conoce el estado: el punto va al centro del estado. */
  soloEstado: boolean
}

/** Dónde va un centro según su estado y municipio; nulo si no se reconoce el estado. */
export function posicionCentro({ estado, municipio }: Partial<Pick<Centro, 'estado' | 'municipio'>>): Posicion | null {
  const escrito = llano(estado)
  const clave = ALIAS[escrito] ?? escrito
  const exacta = MUNICIPIOS[`${clave}|${llano(municipio)}`]
  if (exacta) return { lonLat: exacta, soloEstado: false }
  // `hasOwn`: el estado es texto libre y «constructor» no es un estado.
  return Object.hasOwn(ESTADOS, clave) ? { lonLat: ESTADOS[clave]!, soloEstado: true } : null
}

/** Proyección cilíndrica: a la latitud media del país, un grado de longitud mide menos que uno de latitud. */
const ENCOGE = Math.cos((24 * Math.PI) / 180)
const proyectar = ([lon, lat]: LonLat): Punto => ({ x: lon * ENCOGE, y: -lat })

interface Ventana {
  /** Unidades del dibujo por grado. */
  escala: number
  /** Punto proyectado que queda en la esquina de arriba a la izquierda. */
  origen: Punto
}

const enVentana = (p: Punto, { escala, origen }: Ventana): Punto => ({ x: (p.x - origen.x) * escala, y: (p.y - origen.y) * escala })

const redondo = (n: number) => Math.round(n * 10) / 10
const silueta = (v: Ventana) =>
  `M${CONTORNO.map((c) => enVentana(proyectar(c), v))
    .map((p) => `${redondo(p.x)} ${redondo(p.y)}`)
    .join('L')}Z`

function limites(puntos: readonly Punto[]) {
  const xs = puntos.map((p) => p.x)
  const ys = puntos.map((p) => p.y)
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }
}

const ANCHO_PAIS = 480
const MARGEN_PAIS = 4
const caja = limites(CONTORNO.map(proyectar))
const escalaPais = (ANCHO_PAIS - 2 * MARGEN_PAIS) / (caja.x1 - caja.x0)
const ventanaPais: Ventana = { escala: escalaPais, origen: { x: caja.x0 - MARGEN_PAIS / escalaPais, y: caja.y0 - MARGEN_PAIS / escalaPais } }

/** La silueta de todo el país. */
export const PAIS = {
  ancho: ANCHO_PAIS,
  alto: Math.ceil((caja.y1 - caja.y0) * escalaPais + 2 * MARGEN_PAIS),
  trazo: silueta(ventanaPais),
}

/** Medidas del recuadro ampliado: 16 unidades son 1 rem, para que cada línea llegue a su renglón. */
export const ANCHO_ZONA = 168
export const ALTO_RENGLON = 64
export const RADIO = 13
const RENGLONES_MINIMOS = 5
const SEPARACION = RADIO * 2 + 4
const MARGEN_ZONA = RADIO + 9
/** Sin este tope, un solo centro ampliaría tanto que no se vería ninguna costa. */
const ESCALA_MAXIMA = 48

/** Separa lo que se encimaría, lo menos posible y siempre igual con los mismos datos. */
function separar(puntos: readonly Punto[], alto: number): Punto[] {
  const p = puntos.map((q) => ({ ...q }))
  for (let vuelta = 0; vuelta < 200; vuelta++) {
    let movio = false
    for (let i = 0; i < p.length; i++) {
      for (let j = i + 1; j < p.length; j++) {
        const a = p[i]!
        const b = p[j]!
        const d = Math.hypot(b.x - a.x, b.y - a.y)
        if (d >= SEPARACION - 0.01) continue
        // Dos en el mismo lugar no tienen dirección: se abren en ángulos distintos.
        const angulo = d > 0.01 ? Math.atan2(b.y - a.y, b.x - a.x) : i + j
        const paso = (SEPARACION - d) / 2
        a.x -= Math.cos(angulo) * paso
        a.y -= Math.sin(angulo) * paso
        b.x += Math.cos(angulo) * paso
        b.y += Math.sin(angulo) * paso
        movio = true
      }
    }
    for (const q of p) {
      q.x = Math.min(ANCHO_ZONA - MARGEN_ZONA, Math.max(MARGEN_ZONA, q.x))
      q.y = Math.min(alto - MARGEN_ZONA, Math.max(MARGEN_ZONA, q.y))
    }
    if (!movio) break
  }
  return p
}

const lado = (a: Punto, b: Punto, c: Punto) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))

function distanciaALinea(p: Punto, a: Punto, b: Punto): number {
  const largo2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
  const t = largo2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / largo2))
  return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y))
}

/** Qué punto va en cada renglón para que las líneas no se crucen ni pasen por encima de otro punto. */
function ordenar(puntos: readonly Punto[], alto: number): number[] {
  const fin = (renglon: number): Punto => ({ x: ANCHO_ZONA, y: ((renglon + 0.5) * alto) / puntos.length })
  const costo = (orden: readonly number[]) => {
    let total = 0
    orden.forEach((i, r) => {
      const a = puntos[i]!
      const b = fin(r)
      total += Math.hypot(b.x - a.x, b.y - a.y)
      puntos.forEach((q, j) => {
        if (j !== i && distanciaALinea(q, a, b) < RADIO + 2) total += 1000
      })
      orden.slice(r + 1).forEach((j, k) => {
        const c = puntos[j]!
        const d = fin(r + 1 + k)
        if (lado(a, b, c) !== lado(a, b, d) && lado(c, d, a) !== lado(c, d, b)) total += 1000
      })
    })
    return total
  }
  let orden = puntos.map((_, i) => i).sort((a, b) => puntos[a]!.y - puntos[b]!.y || a - b)
  let mejor = costo(orden)
  // Con pocos centros basta intercambiar renglones mientras mejore.
  for (let mejoro = true; mejoro; ) {
    mejoro = false
    for (let i = 0; i < orden.length; i++) {
      for (let j = i + 1; j < orden.length; j++) {
        const otro = [...orden]
        ;[otro[i], otro[j]] = [otro[j]!, otro[i]!]
        const c = costo(otro)
        if (c < mejor - 0.01) {
          orden = otro
          mejor = c
          mejoro = true
        }
      }
    }
  }
  return orden
}

export interface Zona {
  alto: number
  trazo: string
  /** El recuadro, sobre la silueta del país. */
  recuadro: { x: number; y: number; ancho: number; alto: number }
  /** Uno por renglón, de arriba abajo: a qué centro (por su lugar en la lista), su punto y dónde acaba su línea. */
  renglones: { indice: number; punto: Punto; fin: Punto }[]
}

/** El recuadro ampliado que contiene a todos los puntos. Nulo si no hay ninguno. */
export function ampliarZona(posiciones: readonly LonLat[]): Zona | null {
  if (posiciones.length === 0) return null
  const alto = Math.max(RENGLONES_MINIMOS, posiciones.length) * ALTO_RENGLON
  const proyectados = posiciones.map(proyectar)
  const l = limites(proyectados)
  const escala = Math.min(ESCALA_MAXIMA, (ANCHO_ZONA - 2 * MARGEN_ZONA) / (l.x1 - l.x0 || 1e-6), (alto - 2 * MARGEN_ZONA) / (l.y1 - l.y0 || 1e-6))
  const origen = { x: (l.x0 + l.x1 - ANCHO_ZONA / escala) / 2, y: (l.y0 + l.y1 - alto / escala) / 2 }
  const ventana = { escala, origen }
  const puntos = separar(
    proyectados.map((p) => enVentana(p, ventana)),
    alto,
  )
  // Si la zona es más grande que el dibujo del país, el recuadro se queda en su orilla.
  const esquina = enVentana(origen, ventanaPais)
  const x = Math.max(2, esquina.x)
  const y = Math.max(2, esquina.y)
  return {
    alto,
    trazo: silueta(ventana),
    recuadro: {
      x,
      y,
      ancho: Math.min(PAIS.ancho - 2, esquina.x + (ANCHO_ZONA / escala) * escalaPais) - x,
      alto: Math.min(PAIS.alto - 2, esquina.y + (alto / escala) * escalaPais) - y,
    },
    renglones: ordenar(puntos, alto).map((indice, r) => ({ indice, punto: puntos[indice]!, fin: { x: ANCHO_ZONA, y: ((r + 0.5) * alto) / puntos.length } })),
  }
}

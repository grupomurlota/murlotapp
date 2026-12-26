/**
 * Idioma del portal de clientes (RF-POR-15). El español es el texto que está en el código; el inglés, su traducción en
 * `en/`. Centros y Mando siempre van en español, aunque compartan piezas con el portal.
 * SUPUESTO: Entrar, Instalar y la contraseña también, porque antes de entrar no se sabe si es un cliente.
 */
export type Idioma = 'es' | 'en'
export type Diccionario = Readonly<Record<string, string>>

/** Lo que eligió la persona en este celular. No dice nada de ella: se queda al salir. */
export const CLAVE_IDIOMA = 'murlotapp.idiomaPortal'

let elegido: Idioma | null = null
/** Cuántas veces se ha elegido: volver a elegir el mismo también cuenta, para intentar otra vez la descarga. */
let veces = 0
/** Ya descargado. Va aparte del paquete principal; el service worker lo guarda con la app, así también se abre sin señal. */
let ingles: Diccionario | null = null
/** Hay una pantalla del portal puesta (`EspacioIdioma`). */
let dentro = false
const oyentes = new Set<() => void>()
/** Textos que se pidieron en inglés y no tienen traducción. Solo para las pruebas: la persona ve el español. */
export const faltantes = new Set<string>()

export function idiomaElegido(): Idioma {
  if (!elegido) {
    try {
      elegido = localStorage.getItem(CLAVE_IDIOMA) === 'en' ? 'en' : 'es'
    } catch {
      elegido = 'es'
    }
  }
  return elegido
}

export function elegirIdioma(nuevo: Idioma) {
  elegido = nuevo
  veces++
  try {
    localStorage.setItem(CLAVE_IDIOMA, nuevo)
  } catch {
    // Sin lugar para guardarlo, vale mientras la app esté abierta.
  }
  oyentes.forEach((avisar) => avisar())
}

export const vecesElegido = () => veces

export function oirIdioma(avisar: () => void) {
  oyentes.add(avisar)
  return () => void oyentes.delete(avisar)
}

/** Falla sin señal si nunca se había descargado. */
export async function cargarIngles(): Promise<void> {
  ingles ??= (await import('./en/index.ts')).default
}

export const inglesListo = () => ingles !== null

/** Lo llama `EspacioIdioma`, y `Raiz` al pasar a una pantalla que no es del portal. */
export function marcarEspacio(puesto: boolean) {
  dentro = puesto
}

/** El idioma de lo que se está pintando. Fuera del portal, siempre español. */
export function idiomaActual(): Idioma {
  return dentro && ingles !== null && idiomaElegido() === 'en' ? 'en' : 'es'
}

/**
 * El texto en el idioma de la pantalla. Se llama al pintar, nunca al cargar el módulo: para un texto en una constante,
 * se marca con `m('…')` y se traduce donde se usa con `t(constante)`. Lo variable va como `{nombre}`.
 */
export function t(texto: string, valores?: Readonly<Record<string, string | number>>): string {
  let salida = texto
  if (texto && idiomaActual() === 'en') {
    const traducido = Object.hasOwn(ingles!, texto) ? ingles![texto] : undefined
    if (traducido === undefined) faltantes.add(texto)
    else salida = traducido
  }
  return valores ? salida.replace(/\{(\w+)\}/g, (hueco, nombre: string) => (nombre in valores ? String(valores[nombre]) : hueco)) : salida
}

/** Marca un texto que se traduce después, con `t`. Lo regresa igual; así la prueba sabe que necesita traducción. */
export const m = <T extends string>(texto: T): T => texto

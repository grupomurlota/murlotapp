import { esTipoArea, type DatosArea, type DatosLinea } from './tipos'

/** Validaciones básicas de los formularios de catálogos (la base vuelve a revisar). */

export interface ErroresArea {
  nombre?: string
  tipo?: string
  capacidad?: string
}

/** Valida y convierte lo capturado. Devuelve los errores o los datos listos para guardar. */
export function validarArea(valores: {
  nombre: string
  tipo: string
  moduloId: string
  capacidad: string
  activa: boolean
}): { errores: ErroresArea; datos: DatosArea | null } {
  const errores: ErroresArea = {}
  const nombre = valores.nombre.trim()
  if (nombre === '') errores.nombre = 'Escribe el nombre del área, por ejemplo Caseta 1.'
  if (!esTipoArea(valores.tipo)) errores.tipo = 'Elige el tipo de área.'
  const capacidadTexto = valores.capacidad.trim()
  let capacidad: number | null = null
  if (capacidadTexto !== '') {
    const numero = Number(capacidadTexto)
    if (!Number.isInteger(numero) || numero < 0) errores.capacidad = 'Escribe un número entero, sin puntos ni letras, o déjalo vacío.'
    else capacidad = numero
  }
  if (Object.keys(errores).length > 0 || !esTipoArea(valores.tipo)) return { errores, datos: null }
  return {
    errores,
    datos: { nombre, tipo_area: valores.tipo, modulo_id: valores.moduloId || null, capacidad, activa: valores.activa },
  }
}

export interface ErroresLinea {
  nombre?: string
}

export function validarLinea(valores: { nombre: string; colorHuevo: string; origen: string; notas: string }): {
  errores: ErroresLinea
  datos: DatosLinea | null
} {
  const nombre = valores.nombre.trim()
  if (nombre === '') return { errores: { nombre: 'Escribe el nombre de la línea genética, por ejemplo Domi.' }, datos: null }
  const nulo = (t: string) => (t.trim() === '' ? null : t.trim())
  return {
    errores: {},
    datos: { nombre, color_huevo: nulo(valores.colorHuevo), origen: nulo(valores.origen), notas: nulo(valores.notas) },
  }
}

import { aNumero } from '../../../lib/routines/calcular'

export interface ValoresParvada {
  codigo: string
  linea_id: string
  area_id: string
  fecha_nacimiento: string
  hembras: string
  machos: string
  etapa: string
  destino: string
  lote_origen: string
}

/** `conAves: false` si las aves con que empezó no se capturan aquí (las de una parvada separada). */
export function validarParvada(v: ValoresParvada, hoy: string, codigosOcupados: readonly string[], { conAves = true } = {}): Record<string, string> {
  const e: Record<string, string> = {}
  if (!v.codigo.trim()) e.codigo = 'Escribe el código de la parvada.'
  else if (codigosOcupados.includes(v.codigo.trim().toUpperCase())) e.codigo = 'Ya hay una parvada con ese código en este centro.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.fecha_nacimiento)) e.fecha_nacimiento = 'Elige la fecha de nacimiento.'
  else if (v.fecha_nacimiento > hoy) e.fecha_nacimiento = 'La fecha de nacimiento no puede ser futura.'
  if (conAves) {
    const h = aNumero(v.hembras)
    const m = aNumero(v.machos)
    if (h === null || h < 0 || !Number.isInteger(h)) e.hembras = 'Escribe las hembras iniciales (número entero).'
    if (v.machos.trim() !== '' && (m === null || m < 0 || !Number.isInteger(m))) e.machos = 'Los machos deben ser un número entero.'
    // El mismo tope que la base.
    if (!e.hembras && (h ?? 0) > 1_000_000) e.hembras = 'Revisa las hembras: el máximo es 1,000,000.'
    if (!e.machos && (m ?? 0) > 1_000_000) e.machos = 'Revisa los machos: el máximo es 1,000,000.'
    if ((h ?? 0) + (m ?? 0) <= 0 && !e.hembras) e.hembras = 'La parvada debe tener al menos un ave.'
  }
  if (!v.etapa) e.etapa = 'Elige la etapa.'
  // SUPUESTO: toda parvada activa está en un área; sin ella no aparece en las rutinas de su módulo.
  if (!v.area_id) e.area = 'Elige el área donde está la parvada.'
  return e
}


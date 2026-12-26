/** Archivos CSV para hoja de cálculo. */

export type CeldaCsv = string | number | null

/** Una celda. Un texto que empieza como fórmula se guarda como texto: la hoja no debe calcularlo. */
function celda(valor: CeldaCsv): string {
  if (valor === null) return ''
  if (typeof valor === 'number') return String(valor)
  const texto = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor
  return /[",\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto
}

export function textoCsv(filas: readonly (readonly CeldaCsv[])[]): string {
  // La marca del principio (BOM) hace que Excel lea bien los acentos.
  return `\uFEFF${filas.map((f) => f.map(celda).join(',')).join('\r\n')}\r\n`
}

export function descargarCsv(texto: string, nombre: string): void {
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }))
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombre
  document.body.append(enlace)
  enlace.click()
  enlace.remove()
  // Safari todavía lo está leyendo al terminar el toque.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

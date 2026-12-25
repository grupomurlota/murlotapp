/** SUPUESTO: categorías provisionales de R-17 hasta tener el catálogo de Administración. */
export const CATEGORIAS = [
  { valor: 'alimento_insumos', etiqueta: 'Alimento e insumos' },
  { valor: 'combustible', etiqueta: 'Combustible' },
  { valor: 'mantenimiento', etiqueta: 'Mantenimiento' },
  { valor: 'servicios', etiqueta: 'Servicios' },
  { valor: 'limpieza', etiqueta: 'Limpieza' },
  { valor: 'papeleria', etiqueta: 'Papelería' },
  { valor: 'reposicion', etiqueta: 'Reposición de caja' },
  { valor: 'otro', etiqueta: 'Otro' },
]
export const NOMBRE_CATEGORIA: Record<string, string> = Object.fromEntries(CATEGORIAS.map((c) => [c.valor, c.etiqueta]))

export const pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })

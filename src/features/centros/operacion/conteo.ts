/**
 * Conteo de la bodega en una pantalla (RF-CEN-10): qué productos se cuentan, su diferencia contra lo esperado y las
 * capturas de R-08 que salen de él. Lógica pura: sirve sin señal.
 */
import { diaDeLaSemana, sumarDiasFecha } from '../../../lib/dominio/fechas'
import { buscarInsumo, claveInsumo, enUnidadBase, unidadesDe, type Insumo } from '../../../lib/dominio/insumos'
import { DIAS_ATRAS } from '../../../lib/offline/cache'
import type { CapturaNueva } from '../../../lib/offline/cola'
import type { CapturaLocal, ConteoBorrador, FilaConteo } from '../../../lib/offline/db'
import type { Existencia, MovimientoInventario, Operacion } from '../../../lib/offline/operacion'
import { aNumero } from '../../../lib/routines/calcular'
import type { OpcionCampo } from '../../../lib/routines/tipos'
import { validarCaptura } from '../../../lib/routines/validar'
import { fechaHoyMexico, type CentroResumen, type PlantillaRutinaFila } from '../../../lib/supabase/tipos'
import { aPlantillaMotor, datosParaGuardar, nuevoId } from '../captura/logica'
import { numero1 } from './formato'
import { fechaCorta } from './textos'

type Productos = Pick<Operacion, 'insumos' | 'insumosNombres'>

/** Lunes, si el centro no tiene su día. */
const DIA_CONTEO = 1

/** Primero los alimentos, luego los ingredientes y al final lo demás, como en Inventario. */
const lugarDe = (categoria: string | null | undefined): number => (categoria === 'alimento' ? 0 : categoria === 'ingrediente' ? 1 : 2)

/**
 * La unidad con la que empieza un producto: la habitual si cuenta en la misma base que su existencia; si no, la base.
 * Vacía si la rutina no tiene ninguna que sirva: la persona la elige.
 */
function unidadInicial(base: string, insumo: Insumo | null, opciones: readonly string[]): string {
  const sirve = (u: string | null | undefined): u is string => !!u && opciones.includes(u) && enUnidadBase(1, u, insumo)?.base === base
  return [insumo?.unidad_habitual, base, 'kg', 'piezas'].find(sirve) ?? ''
}

const unidadesDeRutina = (plantilla: PlantillaRutinaFila): OpcionCampo[] => aPlantillaMotor(plantilla).campos.find((c) => c.id === 'unidad')?.opciones ?? []

/** Las unidades en que se puede contar ese renglón: las de su producto y la que ya tenía. */
export function unidadesDeFila(fila: Pick<FilaConteo, 'producto' | 'unidad'>, plantilla: PlantillaRutinaFila, { insumos, insumosNombres }: Productos): OpcionCampo[] {
  const opciones = unidadesDeRutina(plantilla)
  const suyas = unidadesDe(buscarInsumo(fila.producto, insumos, insumosNombres), opciones.map((o) => o.valor))
  return opciones.filter((o) => suyas.includes(o.valor) || o.valor === fila.unidad)
}

/** De qué producto es un nombre: por el catálogo o, si no está en él, por lo escrito. */
const idDeProducto = (texto: string, { insumos, insumosNombres }: Productos): string => buscarInsumo(texto, insumos, insumosNombres)?.id ?? claveInsumo(texto)

const mismoProducto = (a: string, b: string, productos: Productos): boolean => idDeProducto(a, productos) === idDeProducto(b, productos)

/** El renglón que ya tiene ese producto, aunque se escriba de otra forma. */
export function filaDeProducto(filas: readonly FilaConteo[], producto: string, productos: Productos): FilaConteo | undefined {
  return filas.find((f) => mismoProducto(f.producto, producto, productos))
}

/** Un renglón para un producto que se agrega a mano. Si no está en la lista, la unidad la elige la persona. */
export function filaNueva(producto: string, plantilla: PlantillaRutinaFila, { insumos, insumosNombres }: Productos): FilaConteo {
  const insumo = buscarInsumo(producto, insumos, insumosNombres)
  const unidad = insumo ? unidadInicial(insumo.unidad_base, insumo, unidadesDeRutina(plantilla).map((o) => o.valor)) : ''
  return { capturaId: nuevoId(), producto: insumo?.nombre.trim() ?? producto.trim(), cantidad: '', unidad, contadoEn: null }
}

/**
 * Los renglones con los que empieza un conteo: uno por producto y unidad con movimientos en el centro y, mientras nadie
 * haya contado, también los alimentos e ingredientes activos. Las unidades salen de la R-08 vigente.
 */
export function filasDeConteo(operacion: Pick<Operacion, 'existencias'> & Productos, plantilla: PlantillaRutinaFila): FilaConteo[] {
  const { existencias, insumos, insumosNombres } = operacion
  const opciones = unidadesDeRutina(plantilla).map((o) => o.valor)
  const renglones = existencias.map((e) => ({ producto: e.producto, base: e.unidad_base as string, insumo: buscarInsumo(e.producto, insumos, insumosNombres), categoria: e.categoria }))
  if (!existencias.some((e) => e.ultimo_conteo_fecha)) {
    const yaEstan = new Set(renglones.map((r) => r.insumo?.id))
    for (const i of insumos) {
      if ((i.activo ?? true) && lugarDe(i.categoria) < 2 && !yaEstan.has(i.id)) renglones.push({ producto: i.nombre, base: i.unidad_base, insumo: i, categoria: i.categoria })
    }
  }
  return renglones
    .sort((a, b) => lugarDe(a.categoria) - lugarDe(b.categoria) || a.producto.localeCompare(b.producto, 'es-MX'))
    .map((r) => ({ capturaId: nuevoId(), producto: r.producto, cantidad: '', unidad: unidadInicial(r.base, r.insumo, opciones), contadoEn: null }))
}

/** Lo escrito en un renglón contra lo que esperaba la app, en la unidad de su existencia. Nulo si no se puede comparar. */
export function diferencia(
  fila: Pick<FilaConteo, 'cantidad' | 'unidad'>,
  existencia: Existencia | null | undefined,
): { esperado: number; contado: number; diferencia: number } | null {
  const cantidad = aNumero(fila.cantidad)
  const esperado = existencia?.esperado_hoy ?? null
  if (!existencia || cantidad === null || esperado === null) return null
  const contado = enUnidadBase(cantidad, fila.unidad, existencia.categoria ? { unidad_base: existencia.unidad_base, categoria: existencia.categoria } : null)
  if (contado?.base !== existencia.unidad_base) return null
  return { esperado, contado: contado.cantidad, diferencia: Math.round((contado.cantidad - esperado) * 1000) / 1000 }
}

/** Qué se puede decir de un renglón ya contado: su diferencia, o que antes hay que enviar o capturar algo. */
export type Comparacion =
  | { tipo: 'por_enviar'; que: 'movimientos' | 'bitacoras' }
  | { tipo: 'sin_bitacora'; fechas: string[]; hoy: string }
  | { tipo: 'diferencia'; esperado: number; contado: number; diferencia: number; unidad: string; ingrediente: boolean }

/**
 * Compara lo contado con lo que esperaba la app, solo si ese número está completo: se descargó hoy, el producto se contó
 * hoy y no hay en el celular ni en la descarga algo de ese producto que lo cambie. Si no, nulo.
 *
 * El alimento pide además todas las bitácoras desde el último conteo: lo que ya comieron las aves y nadie ha capturado
 * se leería como un faltante. `sinBitacora` son los días que faltan (ver `diasSinBitacora`); nulo si no se sabe.
 */
export function compararFila(
  fila: FilaConteo,
  operacion: Pick<Operacion, 'existencias' | 'inventario' | 'sincronizadoEn'> & Productos,
  locales: readonly Pick<CapturaLocal, 'plantillaCodigo' | 'datos' | 'estado' | 'enviadaEn'>[],
  hoy: string,
  sinBitacora: readonly string[] | null,
): Comparacion | null {
  const { insumos, insumosNombres, sincronizadoEn } = operacion
  const esSuyo = (producto: unknown) => typeof producto === 'string' && mismoProducto(producto, fila.producto, operacion)
  const base = enUnidadBase(1, fila.unidad, buscarInsumo(fila.producto, insumos, insumosNombres))?.base
  const existencia = operacion.existencias.find((e) => e.unidad_base === base && esSuyo(e.producto))
  const resultado = diferencia(fila, existencia)
  if (!existencia || !resultado || !fila.contadoEn || !sincronizadoEn) return null

  const suyas = locales.filter((c) => c.estado !== 'borrador' && (c.plantillaCodigo === 'R-08' ? esSuyo(c.datos.producto) : existencia.categoria === 'alimento'))
  const porEnviar = suyas.filter((c) => c.estado !== 'enviada')
  if (porEnviar.length > 0) return { tipo: 'por_enviar', que: porEnviar.some((c) => c.plantillaCodigo === 'R-08') ? 'movimientos' : 'bitacoras' }

  const { contadoEn } = fila
  const esDeHoy = (iso: string) => fechaHoyMexico(new Date(iso)) === hoy
  if (!esDeHoy(contadoEn) || !esDeHoy(sincronizadoEn)) return null
  // Lo que se terminó de enviar después de descargar no viene en lo esperado.
  if (suyas.some((c) => (c.enviadaEn ?? '') >= sincronizadoEn)) return null
  // Lo que entró o salió después de contar sí viene, y no estaba en lo contado.
  if (operacion.inventario.some((m) => esSuyo(m.producto) && Date.parse(m.capturado_en ?? '') > Date.parse(contadoEn))) return null
  if (existencia.categoria === 'alimento') {
    const desde = existencia.ultimo_conteo_fecha?.slice(0, 10)
    // De los días más viejos el celular no guarda qué se capturó.
    if (!sinBitacora || !desde || desde < sumarDiasFecha(hoy, -DIAS_ATRAS - 1)) return null
    const fechas = sinBitacora.filter((f) => f > desde)
    if (fechas.length > 0) return { tipo: 'sin_bitacora', fechas, hoy }
  }
  return { tipo: 'diferencia', ...resultado, unidad: existencia.unidad_base, ingrediente: existencia.categoria === 'ingrediente' }
}

const UNA: Record<string, string> = { piezas: 'pieza', litros: 'litro', frascos: 'frasco' }

/** «La app esperaba 155 kg, contaste 150 kg: faltan 5 kg.» */
export function textoComparacion(c: Comparacion): string {
  if (c.tipo === 'por_enviar') return c.que === 'movimientos' ? 'Hay movimientos por enviar; compara cuando se envíen.' : 'Hay bitácoras por enviar; compara cuando se envíen.'
  if (c.tipo === 'sin_bitacora') {
    const [fecha] = c.fechas
    if (c.fechas.length > 1) return `Faltan bitácoras de ${c.fechas.length}\u00a0días; compara cuando se capturen.`
    return `Falta la bitácora ${fecha === c.hoy ? 'de hoy' : `del ${fechaCorta(fecha)}`}; compara cuando se capture.`
  }
  // Con el mismo redondeo que se lee, para que la resta cuadre.
  const [esperado, contado] = [c.esperado, c.contado].map((n) => Math.round(n * 10) / 10) as [number, number]
  const con = (n: number) => `${numero1(n).replace('-', '−')}\u00a0${n === 1 ? (UNA[c.unidad] ?? c.unidad) : c.unidad}`
  const resta = Math.round((contado - esperado) * 10) / 10
  const frase = `La app esperaba ${con(esperado)}, contaste ${con(contado)}`
  if (resta === 0) return `${frase}: es lo mismo.`
  const una = Math.abs(resta) === 1
  // Prepararlos no los descuenta: lo que falta puede haberse usado.
  const verbo = resta > 0 ? (una ? 'sobra' : 'sobran') : `${c.ingrediente ? (una ? 'se usó o ' : 'se usaron o ') : ''}${una ? 'falta' : 'faltan'}`
  return `${frase}: ${verbo} ${con(Math.abs(resta))}.`
}

export interface CapturasDeConteo {
  /** Una por producto contado. Lo vacío no se cuenta; un 0 sí. */
  capturas: CapturaNueva[]
  /** Renglones que no se pueden enviar como están. Con uno solo, no se envía el conteo. */
  errores: { capturaId: string; mensaje: string }[]
}

/**
 * Las capturas de R-08 que salen de un conteo, con la plantilla vigente. Cada una lleva la hora y el día en que se contó
 * ese producto, no los del envío: lo que entró o se sirvió después se cuenta aparte.
 */
export function capturasDeConteo(borrador: ConteoBorrador, plantilla: PlantillaRutinaFila, { insumos, insumosNombres }: Productos): CapturasDeConteo {
  const motor = aPlantillaMotor(plantilla)
  const vistos = new Set<string>()
  const capturas: CapturaNueva[] = []
  const errores: CapturasDeConteo['errores'] = []
  for (const fila of borrador.filas) {
    if (fila.cantidad.trim() === '') continue
    const valores = { producto: fila.producto.trim(), tipo_movimiento: 'conteo', cantidad: fila.cantidad, unidad: fila.unidad }
    const [problema] = validarCaptura(motor, valores).errores
    const insumo = buscarInsumo(fila.producto, insumos, insumosNombres)
    // Dos conteos del mismo producto no se suman: el segundo borraría al primero.
    const clave = `${insumo?.id ?? claveInsumo(fila.producto)}|${enUnidadBase(1, fila.unidad, insumo)?.base ?? ''}`
    if (problema || vistos.has(clave)) {
      errores.push({ capturaId: fila.capturaId, mensaje: problema?.mensaje ?? 'Este producto ya está en otro renglón. Anota todo en uno solo.' })
      continue
    }
    vistos.add(clave)
    const contadoEn = fila.contadoEn ?? borrador.creadoEn
    capturas.push({
      id: fila.capturaId,
      tareaId: null,
      centroId: borrador.centroId,
      plantillaId: plantilla.id,
      plantillaVersion: plantilla.version,
      plantillaCodigo: plantilla.codigo,
      fecha: fechaHoyMexico(new Date(contadoEn)),
      areaId: null,
      parvadaId: null,
      datos: datosParaGuardar(motor, valores),
      camposActualizadosEn: Object.fromEntries(Object.keys(valores).map((campo) => [campo, contadoEn])),
      fotoIds: [],
      autorId: borrador.autorId || null,
      capturadoEn: contadoEn,
    })
  }
  return { capturas, errores }
}

/**
 * ¿Hoy es el día de contar la bodega y falta contarla? Lo contado que sigue en este celular ya cuenta.
 * SUPUESTO: queda contada con al menos la mitad de sus productos. Uno suelto no basta, y dejar alguno sin contar se vale.
 */
export function tocaContar(
  centro: Pick<CentroResumen, 'id' | 'dia_conteo'>,
  hoy: string,
  operacion: { inventario: readonly Pick<MovimientoInventario, 'tipo' | 'fecha' | 'producto'>[]; existencias: readonly Pick<Existencia, 'producto'>[] } & Productos,
  locales: readonly CapturaLocal[],
): boolean {
  if (diaDeLaSemana(hoy) !== (centro.dia_conteo ?? DIA_CONTEO)) return false
  const contados = new Set(
    [
      ...operacion.inventario.filter((m) => m.tipo === 'conteo' && m.fecha === hoy).map((m) => m.producto),
      ...locales
        .filter((c) => c.centroId === centro.id && c.plantillaCodigo === 'R-08' && c.estado !== 'borrador' && c.fecha === hoy && c.datos.tipo_movimiento === 'conteo')
        .map((c) => String(c.datos.producto ?? '')),
    ].map((producto) => idDeProducto(producto, operacion)),
  )
  const enBodega = new Set(operacion.existencias.map((e) => idDeProducto(e.producto, operacion)))
  return contados.size === 0 || contados.size * 2 < enBodega.size
}

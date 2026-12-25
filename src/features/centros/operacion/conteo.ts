/**
 * Conteo de la bodega en una pantalla (RF-CEN-10): qué productos se cuentan, su diferencia contra lo esperado y las
 * capturas de R-08 que salen de él. Lógica pura: sirve sin señal.
 */
import { diaDeLaSemana } from '../../../lib/dominio/fechas'
import { buscarInsumo, claveInsumo, enUnidadBase, type Insumo } from '../../../lib/dominio/insumos'
import type { CapturaNueva } from '../../../lib/offline/cola'
import type { CapturaLocal, ConteoBorrador, FilaConteo } from '../../../lib/offline/db'
import type { Existencia, MovimientoInventario, Operacion } from '../../../lib/offline/operacion'
import { aNumero } from '../../../lib/routines/calcular'
import { validarCaptura } from '../../../lib/routines/validar'
import { fechaHoyMexico, type CentroResumen, type PlantillaRutinaFila } from '../../../lib/supabase/tipos'
import { aPlantillaMotor, datosParaGuardar, nuevoId } from '../captura/logica'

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

/**
 * Los renglones con los que empieza un conteo: uno por producto y unidad con movimientos en el centro y, mientras nadie
 * haya contado, también los alimentos e ingredientes activos. Las unidades salen de la R-08 vigente.
 */
export function filasDeConteo(operacion: Pick<Operacion, 'existencias'> & Productos, plantilla: PlantillaRutinaFila): FilaConteo[] {
  const { existencias, insumos, insumosNombres } = operacion
  const opciones = (aPlantillaMotor(plantilla).campos.find((c) => c.id === 'unidad')?.opciones ?? []).map((o) => o.valor)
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

/** ¿Hoy es el día de contar la bodega y nadie la ha contado? Un conteo que sigue en este celular ya cuenta. */
export function tocaContar(
  centro: Pick<CentroResumen, 'id' | 'dia_conteo'>,
  hoy: string,
  inventario: readonly Pick<MovimientoInventario, 'tipo' | 'fecha'>[],
  locales: readonly CapturaLocal[],
): boolean {
  if (diaDeLaSemana(hoy) !== (centro.dia_conteo ?? DIA_CONTEO)) return false
  return (
    !inventario.some((m) => m.tipo === 'conteo' && m.fecha === hoy) &&
    !locales.some((c) => c.centroId === centro.id && c.plantillaCodigo === 'R-08' && c.estado !== 'borrador' && c.fecha === hoy && c.datos.tipo_movimiento === 'conteo')
  )
}

/**
 * Validaciones del motor de plantillas (RF-CEN-03 y RF-CEN-07).
 *
 * - `validarPlantilla(p)`: revisa la estructura de una plantilla (la usa el importador antes de
 *   generar la migración y las pruebas). Mensajes para quien mantiene el catálogo.
 * - `validarCaptura(plantilla, valores, contexto)`: revisa lo que capturó la persona en el celular.
 *   Mensajes en español de México, de «tú». Los errores impiden enviar; los avisos solo piden revisar.
 *
 * Las alertas por umbral del MVZ (`tipo: 'umbral'`) no se evalúan aquí: las evalúa el bloque 4.
 */
import { DIAS_MAXIMOS_PARA_APLAZAR, seAplaza } from '../dominio/vacunas.ts'
import { esRol } from '../supabase/roles.ts'
import { aNumero, analizarFormula, calcularCampos, FUNCIONES_CALCULO } from './calcular.ts'
import {
  CODIGOS_CENTRO,
  CONTEXTO_FECHA,
  PREFIJO_CONTEXTO,
  TIPOS_CAMPO,
  TIPOS_FRECUENCIA,
  TIPOS_VALIDACION,
  type Campo,
  type CondicionVisible,
  type ContextoCaptura,
  type Plantilla,
  type Problema,
  type ResultadoCaptura,
  type ResultadoPlantilla,
  type ValorCampo,
  type ValoresCaptura,
} from './tipos.ts'

const RE_CODIGO = /^R-\d{2,}$/
const RE_ID_CAMPO = /^[a-z][a-z0-9_]*$/
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/
const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/
const TIPOS_NUMERICOS = new Set(['entero', 'decimal', 'calculado'])
const TIPOS_CON_OPCIONES = new Set(['opcion', 'opciones'])

function esObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function esTextoNoVacio(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0
}

function esTextoONulo(v: unknown): boolean {
  return v === null || v === undefined || typeof v === 'string'
}

function esNumero(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/* ------------------------------------------------------------------------------------------
 * Estructura de la plantilla
 * ---------------------------------------------------------------------------------------- */

/**
 * Revisa que una plantilla (venga de un JSON, de la base o del código) tenga la forma correcta:
 * campos con id único y tipo conocido, opciones, fórmulas con funciones registradas y sin ciclos,
 * validaciones que apuntan a campos que existen, frecuencia y foto coherentes.
 */
export function validarPlantilla(p: unknown): ResultadoPlantilla {
  const errores: string[] = []
  const error = (m: string) => errores.push(m)

  if (!esObjeto(p)) return { valida: false, errores: ['La plantilla no es un objeto.'] }
  const pref = typeof p.codigo === 'string' ? `${p.codigo}: ` : ''

  if (typeof p.codigo !== 'string' || !RE_CODIGO.test(p.codigo)) error(`${pref}el código debe ser como R-01.`)
  if (!Number.isInteger(p.version) || (p.version as number) < 1) error(`${pref}la versión debe ser un entero desde 1.`)
  if (typeof p.vigente !== 'boolean') error(`${pref}«vigente» debe ser verdadero o falso.`)
  if (!esTextoNoVacio(p.nombre)) error(`${pref}falta el nombre.`)
  if (!esTextoNoVacio(p.modulo)) error(`${pref}falta el módulo.`)
  if (!Number.isInteger(p.fase) || (p.fase as number) < 1 || (p.fase as number) > 3) error(`${pref}la fase debe ser 1, 2 o 3.`)
  for (const k of ['frecuenciaTexto', 'quienCaptura', 'sop', 'indicador', 'destino'] as const) {
    if (!esTextoONulo(p[k])) error(`${pref}«${k}» debe ser texto.`)
  }

  // Centros
  if (!Array.isArray(p.centros) || p.centros.length === 0) {
    error(`${pref}debe aplicar al menos a un centro.`)
  } else {
    for (const c of p.centros) {
      if (!(CODIGOS_CENTRO as readonly unknown[]).includes(c)) error(`${pref}centro desconocido «${String(c)}».`)
    }
    if (new Set(p.centros).size !== p.centros.length) error(`${pref}hay centros repetidos.`)
  }

  // Frecuencia
  if (!esObjeto(p.frecuencia) || !(TIPOS_FRECUENCIA as readonly unknown[]).includes(p.frecuencia.tipo)) {
    error(`${pref}la frecuencia debe tener un tipo válido (${TIPOS_FRECUENCIA.join(', ')}).`)
  } else {
    const f = p.frecuencia
    if (f.dias !== undefined) {
      if (!Array.isArray(f.dias) || f.dias.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
        error(`${pref}los días de la frecuencia van de 0 (domingo) a 6 (sábado).`)
      }
    }
    if (f.tipo === 'semanal' && !Array.isArray(f.dias)) error(`${pref}una frecuencia semanal necesita «dias».`)
    if (f.tipo === 'semanal' && Array.isArray(f.dias) && f.dias.length === 0 && !esTextoNoVacio(f.nota)) {
      error(`${pref}una frecuencia semanal sin días necesita una «nota» que explique por qué.`)
    }
    if (!esTextoONulo(f.momento) || !esTextoONulo(f.nota)) error(`${pref}«momento» y «nota» deben ser texto.`)
  }

  if (!['centro', 'area', 'parvada'].includes(p.por as string)) error(`${pref}«por» debe ser centro, area o parvada.`)
  if (!['no', 'opcional', 'obligatoria'].includes(p.foto as string)) error(`${pref}«foto» debe ser no, opcional u obligatoria.`)

  // Roles
  if (!Array.isArray(p.rolesCaptura) || p.rolesCaptura.length === 0) {
    error(`${pref}debe tener al menos un rol que capture.`)
  } else {
    for (const r of p.rolesCaptura) if (!esRol(r)) error(`${pref}rol desconocido «${String(r)}».`)
  }

  // Campos
  const campos: Campo[] = []
  if (!Array.isArray(p.campos) || p.campos.length === 0) {
    error(`${pref}debe tener al menos un campo.`)
  } else {
    const ids = new Set<string>()
    for (const c of p.campos) {
      if (!esObjeto(c)) {
        error(`${pref}hay un campo que no es un objeto.`)
        continue
      }
      const id = typeof c.id === 'string' ? c.id : ''
      const pc = `${pref}campo «${id || '?'}»: `
      if (!RE_ID_CAMPO.test(id)) error(`${pc}el id va en minúsculas, sin acentos ni espacios.`)
      if (ids.has(id)) error(`${pc}id repetido.`)
      ids.add(id)
      if (!esTextoNoVacio(c.etiqueta)) error(`${pc}falta la etiqueta.`)
      if (!(TIPOS_CAMPO as readonly unknown[]).includes(c.tipo)) error(`${pc}tipo desconocido «${String(c.tipo)}».`)
      if (c.min !== undefined && !esNumero(c.min)) error(`${pc}«min» debe ser número.`)
      if (c.max !== undefined && !esNumero(c.max)) error(`${pc}«max» debe ser número.`)
      if (esNumero(c.min) && esNumero(c.max) && c.min > c.max) error(`${pc}«min» es mayor que «max».`)
      if ((c.min !== undefined || c.max !== undefined) && !TIPOS_NUMERICOS.has(c.tipo as string)) {
        error(`${pc}«min» y «max» solo aplican a números.`)
      }
      if (c.obligatorio !== undefined && typeof c.obligatorio !== 'boolean') error(`${pc}«obligatorio» debe ser verdadero o falso.`)
      for (const k of ['unidad', 'paso', 'ayuda', 'destino'] as const) {
        if (c[k] !== undefined && typeof c[k] !== 'string') error(`${pc}«${k}» debe ser texto.`)
      }
      if (TIPOS_CON_OPCIONES.has(c.tipo as string)) {
        if (!Array.isArray(c.opciones) || c.opciones.length === 0) {
          error(`${pc}necesita opciones.`)
        } else {
          const valores = new Set<string>()
          for (const o of c.opciones) {
            if (!esObjeto(o) || !esTextoNoVacio(o.valor) || !esTextoNoVacio(o.etiqueta)) {
              error(`${pc}cada opción necesita «valor» y «etiqueta».`)
              continue
            }
            if (valores.has(o.valor)) error(`${pc}opción repetida «${o.valor}».`)
            valores.add(o.valor)
          }
        }
      } else if (c.opciones !== undefined) {
        error(`${pc}solo los campos de opción llevan opciones.`)
      }
      if (c.catalogo !== undefined && (c.tipo !== 'texto' || c.catalogo !== 'insumos')) error(`${pc}«catalogo» solo puede ser «insumos» y en un texto.`)
      if (c.recordar !== undefined && (c.tipo !== 'opcion' || typeof c.recordar !== 'boolean')) error(`${pc}«recordar» es verdadero o falso y solo va en una opción.`)
      if (c.llenaLaApp !== undefined && (c.llenaLaApp !== true || c.tipo === 'calculado')) error(`${pc}«llenaLaApp» solo puede ser verdadero y no va en un calculado.`)
      if (c.debeSerSi !== undefined && (c.debeSerSi !== true || c.tipo !== 'booleano')) error(`${pc}«debeSerSi» solo puede ser verdadero y va en un sí o no.`)
      if (c.tipo === 'calculado') {
        if (c.obligatorio) error(`${pc}un calculado no puede ser obligatorio (no lo escribe la persona).`)
      } else if (c.formula !== undefined) {
        error(`${pc}solo los calculados llevan fórmula.`)
      }
      campos.push(c as unknown as Campo)
    }

    const porId = new Map(campos.map((c) => [c.id, c]))

    // Fórmulas
    for (const c of campos) {
      if (c.tipo !== 'calculado') continue
      const pc = `${pref}campo «${c.id}»: `
      const f = analizarFormula(c.formula ?? '')
      if (!f) {
        error(`${pc}fórmula no válida «${c.formula ?? ''}» (debe ser funcion(arg1, arg2)).`)
        continue
      }
      if (!FUNCIONES_CALCULO[f.funcion]) error(`${pc}función desconocida «${f.funcion}».`)
      for (const a of f.argumentos) {
        if (a.tipo !== 'campo') continue
        if (!porId.has(a.id)) error(`${pc}la fórmula usa «${a.id}», que no existe.`)
        else if (a.id === c.id) error(`${pc}la fórmula se usa a sí misma.`)
      }
    }
    const ciclo = buscarCiclo(campos)
    if (ciclo) error(`${pref}los calculados forman un ciclo: ${ciclo.join(' → ')}.`)

    // Condiciones de los campos
    const revisarCondicion = (donde: string, nombre: string, v: unknown, propio?: string) => {
      if (v === undefined) return
      if (!esObjeto(v) || typeof v.campo !== 'string' || v.igual === undefined) {
        error(`${donde}«${nombre}» necesita «campo» e «igual».`)
      } else if (!porId.has(v.campo) || v.campo === propio) {
        error(`${donde}«${nombre}» apunta a «${v.campo}», que no existe.`)
      }
    }
    for (const c of campos) {
      revisarCondicion(`${pref}campo «${c.id}»: `, 'visibleSi', c.visibleSi, c.id)
      revisarCondicion(`${pref}campo «${c.id}»: `, 'obligatorioSi', c.obligatorioSi, c.id)
    }

    // Foto
    const fotosObligatorias = campos.filter((c) => c.tipo === 'foto' && c.obligatorio)
    if (p.foto === 'obligatoria' && fotosObligatorias.length === 0) {
      error(`${pref}la foto es obligatoria pero no hay un campo de foto obligatorio.`)
    }
    if (p.foto === 'no' && campos.some((c) => c.tipo === 'foto')) {
      error(`${pref}la plantilla no lleva foto pero tiene un campo de foto.`)
    }

    // Validaciones
    if (p.validaciones !== undefined && !Array.isArray(p.validaciones)) {
      error(`${pref}«validaciones» debe ser una lista.`)
    } else if (Array.isArray(p.validaciones)) {
      const existe = (ref: unknown): boolean =>
        typeof ref === 'string' &&
        (porId.has(ref) || (ref.startsWith(PREFIJO_CONTEXTO) && RE_ID_CAMPO.test(ref.slice(PREFIJO_CONTEXTO.length))))
      const esNumerico = (ref: string): boolean => ref.startsWith(PREFIJO_CONTEXTO) || TIPOS_NUMERICOS.has(porId.get(ref)?.tipo ?? '')
      const esFecha = (ref: unknown): boolean => ref === CONTEXTO_FECHA || porId.get(String(ref))?.tipo === 'fecha'
      p.validaciones.forEach((v, i) => {
        const pv = `${pref}validación ${i + 1}: `
        if (!esObjeto(v) || !(TIPOS_VALIDACION as readonly unknown[]).includes(v.tipo)) {
          error(`${pv}tipo desconocido.`)
          return
        }
        if (v.mensaje !== undefined && !esTextoNoVacio(v.mensaje)) error(`${pv}«mensaje» debe ser texto.`)
        if (v.severidad !== undefined && v.severidad !== 'error' && v.severidad !== 'aviso') {
          error(`${pv}«severidad» debe ser error o aviso.`)
        }
        if (v.si !== undefined && v.tipo !== 'no_mayor_que' && v.tipo !== 'rango') error(`${pv}«si» solo aplica a no_mayor_que y rango.`)
        else revisarCondicion(pv, 'si', v.si)
        const revisar = (ref: unknown, numerico: boolean) => {
          if (!existe(ref)) error(`${pv}apunta a «${String(ref)}», que no existe.`)
          else if (numerico && !esNumerico(ref as string)) error(`${pv}«${String(ref)}» no es numérico.`)
        }
        switch (v.tipo) {
          case 'suma_igual':
            if (!Array.isArray(v.campos) || v.campos.length < 2) error(`${pv}«campos» necesita al menos dos campos.`)
            else v.campos.forEach((c) => revisar(c, true))
            revisar(v.total, true)
            break
          case 'no_mayor_que':
            if (esFecha(v.campo) && esFecha(v.otro)) {
              if (v.mensaje === undefined) error(`${pv}una regla de fechas necesita «mensaje».`)
              break
            }
            if (esFecha(v.campo) || esFecha(v.otro)) error(`${pv}una fecha solo se compara con otra fecha.`)
            revisar(v.campo, true)
            revisar(v.otro, true)
            break
          case 'repite_ayer':
            if (!Array.isArray(v.campos) || v.campos.length === 0) error(`${pv}«campos» no puede estar vacío.`)
            else
              v.campos.forEach((c) => {
                if (typeof c !== 'string' || !porId.has(c)) error(`${pv}apunta a «${String(c)}», que no existe.`)
              })
            break
          case 'rango':
            revisar(v.campo, true)
            if (v.severidad !== 'error' && v.severidad !== 'aviso') error(`${pv}un rango necesita «severidad».`)
            if (v.min === undefined && v.max === undefined) error(`${pv}un rango necesita «min» o «max».`)
            if ((v.min !== undefined && !esNumero(v.min)) || (v.max !== undefined && !esNumero(v.max))) {
              error(`${pv}«min» y «max» deben ser números.`)
            }
            break
          case 'umbral':
            if (!esTextoNoVacio(v.indicador)) error(`${pv}un umbral necesita «indicador».`)
            if (v.campo !== undefined) revisar(v.campo, true)
            break
        }
      })
    }
  }

  return { valida: errores.length === 0, errores }
}

/** Devuelve el primer ciclo entre calculados (lista de ids) o nulo. */
function buscarCiclo(campos: Campo[]): string[] | null {
  const deps = new Map<string, string[]>()
  for (const c of campos) {
    if (c.tipo !== 'calculado') continue
    const f = analizarFormula(c.formula ?? '')
    deps.set(c.id, f ? f.argumentos.flatMap((a) => (a.tipo === 'campo' ? [a.id] : [])) : [])
  }
  const estado = new Map<string, 'visitando' | 'listo'>()
  const pila: string[] = []
  const visitar = (id: string): string[] | null => {
    if (estado.get(id) === 'listo' || !deps.has(id)) return null
    if (estado.get(id) === 'visitando') return [...pila.slice(pila.indexOf(id)), id]
    estado.set(id, 'visitando')
    pila.push(id)
    for (const d of deps.get(id) ?? []) {
      const ciclo = visitar(d)
      if (ciclo) return ciclo
    }
    pila.pop()
    estado.set(id, 'listo')
    return null
  }
  for (const id of deps.keys()) {
    const ciclo = visitar(id)
    if (ciclo) return ciclo
  }
  return null
}

/* ------------------------------------------------------------------------------------------
 * Captura
 * ---------------------------------------------------------------------------------------- */

function estaVacio(v: ValorCampo): boolean {
  return v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0)
}

function mismoValor(a: ValorCampo, b: ValorCampo): boolean {
  const na = aNumero(a)
  const nb = aNumero(b)
  if (na !== null && nb !== null) return na === nb
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|')
  return a === b
}

/** ¿El campo se muestra con estos valores? (Si depende de un campo oculto, también se oculta.) */
export function campoVisible(plantilla: Pick<Plantilla, 'campos'>, campo: Campo, valores: ValoresCaptura, vistos = new Set<string>()): boolean {
  if (!campo.visibleSi) return true
  if (vistos.has(campo.id)) return false
  vistos.add(campo.id)
  return cumpleCondicion(plantilla, campo.visibleSi, valores, vistos)
}

/** ¿Se cumple la condición? (Un campo oculto no cumple ninguna.) */
function cumpleCondicion(plantilla: Pick<Plantilla, 'campos'>, condicion: CondicionVisible, valores: ValoresCaptura, vistos = new Set<string>()): boolean {
  const padre = plantilla.campos.find((c) => c.id === condicion.campo)
  if (padre && !campoVisible(plantilla, padre, valores, vistos)) return false
  const actual = valores[condicion.campo]
  const esperado = condicion.igual
  const lista = Array.isArray(esperado) ? esperado : [esperado]
  if (Array.isArray(actual)) return actual.some((a) => lista.some((e) => mismoValor(a, e)))
  return lista.some((e) => mismoValor(actual, e))
}

/** ¿Hay que llenar el campo con estos valores? */
export function campoObligatorio(plantilla: Pick<Plantilla, 'campos'>, campo: Campo, valores: ValoresCaptura): boolean {
  return campo.obligatorio === true || (campo.obligatorioSi !== undefined && cumpleCondicion(plantilla, campo.obligatorioSi, valores))
}

function formatoNumero(n: number): string {
  return new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(n)
}

function conUnidad(n: number, campo?: Campo): string {
  return campo?.unidad ? `${formatoNumero(n)} ${campo.unidad}` : formatoNumero(n)
}

function mensajeFalta(campo: Campo): string {
  switch (campo.tipo) {
    case 'foto':
      return `Toma la foto: «${campo.etiqueta}».`
    case 'opcion':
    case 'opciones':
    case 'parvada':
    case 'area':
    case 'centro':
    case 'fecha':
    case 'hora':
      return `Elige «${campo.etiqueta}».`
    case 'booleano':
      return `Marca «${campo.etiqueta}».`
    default:
      return `Escribe «${campo.etiqueta}».`
  }
}

/** Revisa el tipo y los límites duros de un campo con valor. Devuelve el mensaje de error o nulo. */
function errorDeTipo(campo: Campo, valor: ValorCampo): string | null {
  const opciones = new Set((campo.opciones ?? []).map((o) => o.valor))
  switch (campo.tipo) {
    case 'entero':
    case 'decimal': {
      const n = aNumero(valor)
      if (n === null) return `«${campo.etiqueta}» debe ser un número.`
      if (campo.tipo === 'entero' && !Number.isInteger(n)) return `«${campo.etiqueta}» debe ser un número entero, sin decimales.`
      if (campo.min !== undefined && n < campo.min) return `«${campo.etiqueta}» no puede ser menor que ${conUnidad(campo.min, campo)}.`
      if (campo.max !== undefined && n > campo.max) return `«${campo.etiqueta}» no puede ser mayor que ${conUnidad(campo.max, campo)}.`
      return null
    }
    case 'opcion':
      return typeof valor === 'string' && opciones.has(valor) ? null : `Elige una opción de la lista en «${campo.etiqueta}».`
    case 'opciones':
      return Array.isArray(valor) && valor.every((v) => opciones.has(v)) ? null : `Elige opciones de la lista en «${campo.etiqueta}».`
    case 'fecha':
      return typeof valor === 'string' && RE_FECHA.test(valor) ? null : `«${campo.etiqueta}» debe ser una fecha (AAAA-MM-DD).`
    case 'hora':
      return typeof valor === 'string' && RE_HORA.test(valor) ? null : `«${campo.etiqueta}» debe ser una hora (HH:MM).`
    case 'booleano':
      if (typeof valor !== 'boolean') return `Marca sí o no en «${campo.etiqueta}».`
      return campo.debeSerSi && !valor ? 'Para firmar, elige Sí.' : null
    case 'foto':
      return typeof valor === 'string' || (Array.isArray(valor) && valor.every((v) => typeof v === 'string'))
        ? null
        : `La foto de «${campo.etiqueta}» no se guardó bien. Tómala otra vez.`
    case 'texto':
    case 'parvada':
    case 'area':
    case 'centro':
      return typeof valor === 'string' ? null : `«${campo.etiqueta}» debe ser texto.`
    case 'calculado':
      return null
  }
}

/**
 * Revisa una captura contra su plantilla.
 *
 * @param valores lo que escribió la persona (los calculados se ignoran: se vuelven a calcular).
 * @param contexto `ayer` (captura de ayer de la misma tarea) y `referencias` (datos que da la app,
 *   como `aves_presentes` o `km_anterior`). Lo que falte en el contexto simplemente no se revisa.
 */
export function validarCaptura(plantilla: Plantilla, valores: ValoresCaptura, contexto: ContextoCaptura = {}): ResultadoCaptura {
  const errores: Problema[] = []
  const avisos: Problema[] = []
  const calculados = calcularCampos(plantilla, valores)
  const todos: ValoresCaptura = { ...valores, ...calculados }
  const porId = new Map(plantilla.campos.map((c) => [c.id, c]))
  const visibles = new Set(plantilla.campos.filter((c) => campoVisible(plantilla, c, todos)).map((c) => c.id))

  // 1. Obligatorios, tipos y límites duros (solo campos visibles).
  for (const campo of plantilla.campos) {
    if (campo.tipo === 'calculado' || !visibles.has(campo.id)) continue
    const valor = valores[campo.id]
    if (estaVacio(valor)) {
      if (campoObligatorio(plantilla, campo, todos)) errores.push({ campo: campo.id, mensaje: mensajeFalta(campo) })
      continue
    }
    const e = errorDeTipo(campo, valor)
    if (e) errores.push({ campo: campo.id, mensaje: e })
  }

  // 2. Validaciones de la plantilla.
  const dia = (v: unknown): number | null => (typeof v === 'string' && RE_FECHA.test(v) ? Date.parse(v) || null : null)
  const leer = (ref: string): number | null => {
    if (ref === CONTEXTO_FECHA) return dia(contexto.fecha)
    if (ref.startsWith(PREFIJO_CONTEXTO)) {
      const n = contexto.referencias?.[ref.slice(PREFIJO_CONTEXTO.length)]
      return typeof n === 'number' && Number.isFinite(n) ? n : null
    }
    if (!visibles.has(ref)) return null
    return porId.get(ref)?.tipo === 'fecha' ? dia(todos[ref]) : aNumero(todos[ref])
  }
  const etiqueta = (ref: string): string => {
    if (ref.startsWith(PREFIJO_CONTEXTO)) return ref.slice(PREFIJO_CONTEXTO.length).replaceAll('_', ' ')
    return porId.get(ref)?.etiqueta ?? ref
  }
  const campoDe = (...refs: string[]): string => refs.find((r) => !r.startsWith(PREFIJO_CONTEXTO)) ?? refs[0]
  const agregar = (severidad: 'error' | 'aviso' | undefined, problema: Problema) =>
    (severidad === 'aviso' ? avisos : errores).push(problema)

  for (const v of plantilla.validaciones) {
    if ((v.tipo === 'no_mayor_que' || v.tipo === 'rango') && v.si && !cumpleCondicion(plantilla, v.si, todos)) continue
    switch (v.tipo) {
      case 'no_mayor_que': {
        const a = leer(v.campo)
        const b = leer(v.otro)
        if (a === null || b === null || a <= b) break
        agregar(v.severidad, {
          campo: campoDe(v.campo, v.otro),
          mensaje: v.mensaje ?? `«${etiqueta(v.campo)}» no puede ser mayor que «${etiqueta(v.otro)}» (${formatoNumero(b)}).`,
        })
        break
      }
      case 'suma_igual': {
        const total = leer(v.total)
        const partes = v.campos.map(leer)
        if (total === null || partes.every((n) => n === null)) break
        const suma = Math.round(partes.reduce<number>((acc, n) => acc + (n ?? 0), 0) * 1e6) / 1e6
        if (Math.abs(suma - total) < 1e-6) break
        agregar(v.severidad, {
          campo: campoDe(v.total),
          mensaje:
            v.mensaje ??
            `La suma (${formatoNumero(suma)}) no es igual a «${etiqueta(v.total)}» (${formatoNumero(total)}). Revisa las cantidades.`,
        })
        break
      }
      case 'rango': {
        const n = leer(v.campo)
        if (n === null) break
        const bajo = v.min !== undefined && n < v.min
        const alto = v.max !== undefined && n > v.max
        if (!bajo && !alto) break
        const campo = porId.get(v.campo)
        const limites =
          v.min !== undefined && v.max !== undefined
            ? `entre ${conUnidad(v.min, campo)} y ${conUnidad(v.max, campo)}`
            : v.min !== undefined
              ? `desde ${conUnidad(v.min, campo)}`
              : `hasta ${conUnidad(v.max as number, campo)}`
        agregar(v.severidad, {
          campo: v.campo,
          mensaje:
            v.mensaje ??
            (v.severidad === 'aviso'
              ? `«${etiqueta(v.campo)}» quedó en ${conUnidad(n, campo)}; lo normal es ${limites}. ¿Está bien?`
              : `«${etiqueta(v.campo)}» debe estar ${limites}.`),
        })
        break
      }
      case 'repite_ayer': {
        const ayer = contexto.ayer
        if (!ayer) break
        const comparables = v.campos.filter((id) => visibles.has(id) && !estaVacio(todos[id]))
        if (comparables.length === 0) break
        if (comparables.every((id) => !estaVacio(ayer[id]) && mismoValor(todos[id], ayer[id]))) {
          avisos.push({ campo: comparables[0], mensaje: v.mensaje ?? `Estos números son iguales a los ${contexto.deOtroDia ? 'del día anterior' : 'de ayer'}. ¿Los revisaste?` })
        }
        break
      }
      case 'umbral':
        // La evalúa el bloque 4 con los umbrales del MVZ.
        break
    }
  }

  // 3. Una vacuna aplazada muy lejos: la base no toma esa fecha y la dosis seguiría avisando. Va aquí y no en la
  // plantilla porque sus reglas no suman días.
  const nuevaFecha = plantilla.codigo === 'R-27' && visibles.has('nueva_fecha') ? todos.nueva_fecha : null
  if (dia(contexto.fecha) !== null && dia(nuevaFecha) !== null && String(nuevaFecha) > contexto.fecha! && !seAplaza(String(nuevaFecha), contexto.fecha!)) {
    errores.push({ campo: 'nueva_fecha', mensaje: `Se aplaza a lo más ${DIAS_MAXIMOS_PARA_APLAZAR} días. Elige una fecha más cercana.` })
  }

  return { errores, avisos, calculados }
}

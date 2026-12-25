/**
 * Campos calculados de las plantillas (total de huevo, % de postura, % de nacimiento, merma, ...).
 *
 * Sin `eval` ni `new Function`: una fórmula es el nombre de una función registrada en
 * `FUNCIONES_CALCULO` con sus argumentos, que solo pueden ser ids de campo o números:
 *
 *   suma(primera, jumbo, canica)
 *   porcentaje(total_huevo, hembras_presentes)
 *   convertir_a_kg(alimento_cantidad, alimento_unidad)
 *
 * Un calculado puede usar otros calculados (se resuelven en orden; los ciclos los rechaza
 * `validarPlantilla`).
 */
import type { Campo, Plantilla, ValorCampo, ValoresCaptura } from './tipos.ts'

export type ArgumentoFormula = { tipo: 'campo'; id: string } | { tipo: 'numero'; valor: number }

export interface FormulaAnalizada {
  funcion: string
  argumentos: ArgumentoFormula[]
}

type FuncionCalculo = (valores: ValorCampo[]) => number | null

/** Kilos por unidad. La base hace la misma cuenta en `public.kg_por_unidad`: si cambia una, cambia la otra. */
export const KG_POR_UNIDAD: Record<string, number> = {
  kg: 1,
  bulto_20: 20,
  bulto_25: 25,
  bulto_40: 40,
  bulto_50: 50,
  costal_20: 20,
  costal_25: 25,
  costal_40: 40,
  costal_50: 50,
}

/** Miles con coma y, opcional, decimales con punto: «1,250», «12,500.75», «-1,000». */
const RE_MILES_ES_MX = /^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/
/** Coma decimal (sin punto) que no puede ser de miles: «12,5», «3,25», «0,1234». */
const RE_COMA_DECIMAL = /^[+-]?\d+,(\d{1,2}|\d{4,})$/
/** Número sencillo con punto decimal opcional: «12», «-3.5», «.5». */
const RE_NUMERO = /^[+-]?(\d+(\.\d*)?|\.\d+)$/

/**
 * Convierte lo capturado a número. Vacío → nulo; lo que no se entiende → nulo (validarCaptura lo
 * marca como «debe ser un número»).
 *
 * En español de México la coma separa miles y el punto, decimales: «1,250» es mil doscientos
 * cincuenta y «1,250.5» es mil doscientos cincuenta y medio.
 * SUPUESTO: también se acepta la coma decimal que se escribe a veces («12,5»), pero solo si no hay
 * punto y la coma no va seguida de exactamente tres dígitos (eso sería un separador de miles).
 */
export function aNumero(valor: ValorCampo): number | null {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null
  if (typeof valor !== 'string') return null
  const texto = valor.trim()
  if (texto === '') return null
  let limpio: string
  if (RE_MILES_ES_MX.test(texto)) limpio = texto.replaceAll(',', '')
  else if (RE_COMA_DECIMAL.test(texto)) limpio = texto.replace(',', '.')
  else if (RE_NUMERO.test(texto)) limpio = texto
  else return null
  const n = Number(limpio)
  return Number.isFinite(n) ? n : null
}

function redondear(n: number, decimales: number): number {
  const f = 10 ** decimales
  return Math.round(n * f) / f
}

function numeros(valores: ValorCampo[]): Array<number | null> {
  return valores.map(aNumero)
}

/** Funciones disponibles en las fórmulas. Para agregar una, regístrala aquí y documenta sus argumentos. */
export const FUNCIONES_CALCULO: Record<string, FuncionCalculo> = {
  /** suma(a, b, ...): los vacíos cuentan como 0; si todos están vacíos, nulo. */
  suma: (valores) => {
    const ns = numeros(valores)
    if (ns.every((n) => n === null)) return null
    return redondear(
      ns.reduce<number>((acc, n) => acc + (n ?? 0), 0),
      6,
    )
  },
  /** resta(a, b, ...): a menos los demás (vacíos = 0); si falta a, nulo. */
  resta: (valores) => {
    const [a, ...resto] = numeros(valores)
    if (a === null || a === undefined) return null
    return redondear(
      resto.reduce<number>((acc, n) => acc - (n ?? 0), a),
      6,
    )
  },
  /** multiplicar(a, b, ...): si falta alguno, nulo. */
  multiplicar: (valores) => {
    const ns = numeros(valores)
    if (ns.length === 0 || ns.some((n) => n === null)) return null
    return redondear(
      ns.reduce<number>((acc, n) => acc * (n as number), 1),
      6,
    )
  },
  /** dividir(a, b): nulo si falta alguno o b es 0. Dos decimales. */
  dividir: (valores) => {
    const [a, b] = numeros(valores)
    if (a === null || a === undefined || b === null || b === undefined || b === 0) return null
    return redondear(a / b, 2)
  },
  /** porcentaje(parte, total) = parte / total × 100, con un decimal. Nulo si falta alguno o total es 0. */
  porcentaje: (valores) => {
    const [parte, total] = numeros(valores)
    if (parte === null || parte === undefined || total === null || total === undefined || total === 0) return null
    // «23 de 80» son 28.75 exactos, pero en binario salen 28.749…: se quita ese ruido y la mitad se redondea
    // alejándose de cero, como en la base (28.8).
    const decimas = Number(((parte * 1000) / total).toPrecision(14))
    return (Math.sign(decimas) * Math.round(Math.abs(decimas))) / 10 || 0
  },
  /** promedio(a, b, ...) de los que tienen valor; nulo si ninguno. Dos decimales. */
  promedio: (valores) => {
    const ns = numeros(valores).filter((n): n is number => n !== null)
    if (ns.length === 0) return null
    return redondear(ns.reduce((acc, n) => acc + n, 0) / ns.length, 2)
  },
  /** convertir_a_kg(cantidad, unidad): usa `KG_POR_UNIDAD`; nulo si la unidad no es de peso (piezas). */
  convertir_a_kg: (valores) => {
    const cantidad = aNumero(valores[0])
    const unidad = typeof valores[1] === 'string' ? valores[1] : ''
    const factor = KG_POR_UNIDAD[unidad]
    if (cantidad === null || factor === undefined) return null
    return redondear(cantidad * factor, 3)
  },
}

const RE_FORMULA = /^\s*([a-z][a-z0-9_]*)\s*\(([^()]*)\)\s*$/
const RE_ID = /^[a-z][a-z0-9_]*$/

/** Analiza `funcion(arg1, arg2, ...)`. Devuelve nulo si la forma no es válida (sin anidar funciones). */
export function analizarFormula(formula: string): FormulaAnalizada | null {
  const m = RE_FORMULA.exec(formula ?? '')
  if (!m) return null
  const crudos = m[2].trim() === '' ? [] : m[2].split(',').map((a) => a.trim())
  const argumentos: ArgumentoFormula[] = []
  for (const a of crudos) {
    if (RE_ID.test(a)) argumentos.push({ tipo: 'campo', id: a })
    else if (/^-?\d+(\.\d+)?$/.test(a)) argumentos.push({ tipo: 'numero', valor: Number(a) })
    else return null
  }
  return { funcion: m[1], argumentos }
}

/**
 * Calcula todos los campos `calculado` de la plantilla con los valores capturados.
 * Devuelve solo los calculados (id → número o nulo).
 */
export function calcularCampos(
  plantilla: Pick<Plantilla, 'campos'>,
  valores: ValoresCaptura,
): Record<string, number | null> {
  const porId = new Map<string, Campo>(plantilla.campos.map((c) => [c.id, c]))
  const resultado: Record<string, number | null> = {}
  const enCurso = new Set<string>()

  const valorDe = (id: string): ValorCampo => {
    const campo = porId.get(id)
    if (campo?.tipo === 'calculado') return calcular(campo)
    return valores[id]
  }

  const calcular = (campo: Campo): number | null => {
    if (campo.id in resultado) return resultado[campo.id]
    // Un ciclo no debería llegar aquí (lo rechaza validarPlantilla); si llega, el valor queda nulo.
    if (enCurso.has(campo.id)) return null
    enCurso.add(campo.id)
    const formula = analizarFormula(campo.formula ?? '')
    const funcion = formula ? FUNCIONES_CALCULO[formula.funcion] : undefined
    let valor: number | null = null
    if (formula && funcion) {
      valor = funcion(formula.argumentos.map((a) => (a.tipo === 'numero' ? a.valor : valorDe(a.id))))
    }
    enCurso.delete(campo.id)
    resultado[campo.id] = valor
    return valor
  }

  for (const campo of plantilla.campos) {
    if (campo.tipo === 'calculado') calcular(campo)
  }
  return resultado
}

/** Los valores capturados más los calculados, listos para guardar o validar. */
export function conCalculados(plantilla: Pick<Plantilla, 'campos'>, valores: ValoresCaptura): ValoresCaptura {
  return { ...valores, ...calcularCampos(plantilla, valores) }
}

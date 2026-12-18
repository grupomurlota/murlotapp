/**
 * Constructor de consultas del cliente de demostración, con la forma del de supabase-js
 * (postgrest-js): encadenable y «thenable», responde `{ data, error, count, status, statusText }`.
 *
 * Reglas de seguridad del SQL que genera:
 *   - Los identificadores (esquema, tabla, columna, función, argumento) se validan con
 *     ^[a-z_][a-z0-9_]*$ y van entre comillas dobles.
 *   - TODOS los valores van como parámetros $1..$n, nunca concatenados. Se mandan como texto
 *     y se convierten al tipo de la columna (`$1::text::uuid`, `$2::text::jsonb`,
 *     `$3::text::rol_app[]`), que se lee del catálogo una vez por tabla.
 *   - Cada operación corre en una transacción con el rol y los claims de la sesión: RLS aplica
 *     igual que en Supabase.
 *
 * No soporta relaciones anidadas en select (`tabla(columna)`): responde con un error claro.
 */
import type { Transaction } from '@electric-sql/pglite'
import type { BaseDemo, ContextoSql } from './baseLocal'
import { ErrorDemo, aErrorPostgrest, statusDeError, textoStatus, type ErrorPostgrestDemo } from './errores'

// -------------------------------------------------------------------------------------------
// Tipos públicos
// -------------------------------------------------------------------------------------------

export interface RespuestaDemo<T = unknown> {
  data: T | null
  error: ErrorPostgrestDemo | null
  count: number | null
  status: number
  statusText: string
}

/** Lo que el constructor necesita del cliente: la base, el contexto de la sesión y los cachés de catálogo. */
export interface EntornoConsultas {
  obtenerBase(): Promise<BaseDemo>
  contexto(): ContextoSql
  tablas: Map<string, InfoTabla>
  funciones: Map<string, InfoFuncion[]>
}

export interface InfoColumna {
  /** Tipo tal como lo da format_type (uuid, jsonb, rol_app[], timestamp with time zone, ...). */
  tipo: string
  esJson: boolean
  esArreglo: boolean
}

export interface InfoTabla {
  columnas: Map<string, InfoColumna>
  clavePrimaria: string[]
}

export interface InfoFuncion {
  conjunto: boolean
  tipoRetorno: string
  esVoid: boolean
  nArgsDefault: number
  argumentos: { nombre: string; tipo: string }[]
}

type Conteo = 'exact' | 'planned' | 'estimated'
type Operacion = 'select' | 'insert' | 'upsert' | 'update' | 'delete'
type OperadorFiltro = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'is' | 'like' | 'ilike'

interface Filtro {
  op: OperadorFiltro
  columna: string
  valor: unknown
}

interface Orden {
  columna: string
  ascendente: boolean
  nulosPrimero: boolean | undefined
}

type Fuente = { tipo: 'tabla'; nombre: string } | { tipo: 'rpc'; nombre: string; args: Record<string, unknown> }

interface Resultado {
  /** Filas (o un valor escalar si `escalar`). */
  data: unknown
  count: number | null
  status: number
  /** true si `data` es un valor y no un arreglo de filas (rpc escalar o compuesto sin conjunto). */
  escalar: boolean
}

// -------------------------------------------------------------------------------------------
// Identificadores y valores
// -------------------------------------------------------------------------------------------

const PATRON_IDENTIFICADOR = /^[a-z_][a-z0-9_]*$/
// Lo que puede venir de format_type: letras, números, espacios, puntos, comillas, paréntesis y [].
const PATRON_TIPO = /^[A-Za-z0-9_ ."(),[\]]+$/

/** Valida un identificador y lo regresa entre comillas dobles. Lanza ErrorDemo si no es válido. */
export function identificador(nombre: unknown, que = 'identificador'): string {
  if (typeof nombre !== 'string' || !PATRON_IDENTIFICADOR.test(nombre)) {
    throw new ErrorDemo(
      `Nombre de ${que} no válido en el modo demostración: ${JSON.stringify(nombre)}. Solo se aceptan minúsculas, números y guion bajo.`,
      'PGRST100',
    )
  }
  return `"${nombre}"`
}

/**
 * Esquemas que expone la Data API de Supabase en el piloto (supabase/APLICAR.md §3). Cualquier
 * otro (auth, storage, extensions, pg_catalog, demo_interno, ...) responde PGRST106 como
 * PostgREST, para que lo que funciona en demostración también funcione con el Supabase real.
 * graphql_public también está expuesto, pero la app no lo usa y no tiene tablas.
 */
export const ESQUEMAS_EXPUESTOS: readonly string[] = ['public', 'finanzas']

function esquemaExpuesto(esquema: string): void {
  if (!ESQUEMAS_EXPUESTOS.includes(esquema)) {
    throw new ErrorDemo(
      `The schema must be one of the following: ${ESQUEMAS_EXPUESTOS.join(', ')}`,
      'PGRST106',
      406,
      null,
      `El esquema «${esquema}» no está expuesto en la API de Supabase.`,
    )
  }
}

function tipoSeguro(tipo: string): string {
  if (!PATRON_TIPO.test(tipo)) throw new ErrorDemo(`Tipo de dato inesperado en el catálogo: ${tipo}`, 'XX000', 500)
  return tipo
}

function infoDeTipo(tipo: string, categoria?: string): InfoColumna {
  return {
    tipo: tipoSeguro(tipo),
    esJson: tipo === 'json' || tipo === 'jsonb',
    esArreglo: categoria === 'A' || tipo.endsWith('[]'),
  }
}

function elementoDeArreglo(valor: unknown): string {
  if (valor === null || valor === undefined) return 'NULL'
  if (Array.isArray(valor)) return literalArreglo(valor)
  const texto = typeof valor === 'object' ? JSON.stringify(valor) : String(valor)
  return `"${texto.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

/** Literal de arreglo de PostgreSQL ({"a","b"}) con comillas y diagonales escapadas. Va como parámetro. */
function literalArreglo(valores: readonly unknown[]): string {
  return `{${valores.map(elementoDeArreglo).join(',')}}`
}

/** Representación en texto de un valor para mandarlo como parámetro (luego se convierte al tipo de la columna). */
export function aTexto(valor: unknown, columna?: InfoColumna): string | null {
  if (valor === null || valor === undefined) return null
  if (columna?.esJson) return JSON.stringify(valor)
  if (Array.isArray(valor)) return literalArreglo(valor)
  if (valor instanceof Date) return valor.toISOString()
  if (typeof valor === 'object') return JSON.stringify(valor)
  return String(valor)
}

class Parametros {
  readonly valores: unknown[] = []

  /** Agrega un valor y regresa su marcador, convertido al tipo de la columna si se conoce. */
  valor(valor: unknown, columna?: InfoColumna): string {
    this.valores.push(aTexto(valor, columna))
    const marcador = `$${this.valores.length}`
    return columna ? `${marcador}::text::${columna.tipo}` : marcador
  }

  /** Arreglo de valores para `= any(...)`, convertido al arreglo del tipo de la columna. */
  arreglo(valores: readonly unknown[], columna?: InfoColumna): string {
    if (!columna || columna.esArreglo) {
      this.valores.push(valores.map((v) => aTexto(v, columna)))
      return `$${this.valores.length}`
    }
    this.valores.push(literalArreglo(valores.map((v) => aTexto(v, columna))))
    return `$${this.valores.length}::text::${columna.tipo}[]`
  }

  entero(valor: number): string {
    this.valores.push(String(valor))
    return `$${this.valores.length}::text::bigint`
  }
}

/** Lista de columnas de select ('*' o 'a, b'). Rechaza relaciones anidadas, alias y conversiones. */
export function columnasSelect(texto: string): string {
  const partes = texto
    .replace(/\s+/g, '')
    .split(',')
    .filter((p) => p !== '')
  if (partes.length === 0) return '*'
  return partes
    .map((parte) => {
      if (parte === '*') return '*'
      if (parte.includes('(')) {
        throw new ErrorDemo(
          `El modo demostración no soporta relaciones anidadas en select («${parte}»). Consulta cada tabla por separado.`,
          'PGRST100',
        )
      }
      if (parte.includes(':')) {
        throw new ErrorDemo(`El modo demostración no soporta alias ni conversiones en select («${parte}»).`, 'PGRST100')
      }
      return identificador(parte, 'columna')
    })
    .join(', ')
}

// -------------------------------------------------------------------------------------------
// Catálogo (una vez por tabla o función)
// -------------------------------------------------------------------------------------------

async function infoTabla(tx: Transaction, entorno: EntornoConsultas, esquema: string, tabla: string): Promise<InfoTabla> {
  const clave = `${esquema}.${tabla}`
  const guardada = entorno.tablas.get(clave)
  if (guardada) return guardada
  const columnas = await tx.query<{ columna: string; tipo: string; categoria: string }>(
    `select a.attname as columna, pg_catalog.format_type(a.atttypid, a.atttypmod) as tipo, t.typcategory as categoria
       from pg_catalog.pg_attribute a
       join pg_catalog.pg_class c on c.oid = a.attrelid
       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       join pg_catalog.pg_type t on t.oid = a.atttypid
      where n.nspname = $1 and c.relname = $2 and a.attnum > 0 and not a.attisdropped
      order by a.attnum`,
    [esquema, tabla],
  )
  if (columnas.rows.length === 0) {
    throw new ErrorDemo(`relation "${esquema}.${tabla}" does not exist`, '42P01', 404)
  }
  const clavePrimaria = await tx.query<{ columna: string }>(
    `select a.attname as columna
       from pg_catalog.pg_index i
       join pg_catalog.pg_class c on c.oid = i.indrelid
       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
      where n.nspname = $1 and c.relname = $2 and i.indisprimary`,
    [esquema, tabla],
  )
  const info: InfoTabla = {
    columnas: new Map(columnas.rows.map((f) => [f.columna, infoDeTipo(f.tipo, f.categoria)])),
    clavePrimaria: clavePrimaria.rows.map((f) => f.columna),
  }
  entorno.tablas.set(clave, info)
  return info
}

async function infoFunciones(
  tx: Transaction,
  entorno: EntornoConsultas,
  esquema: string,
  nombre: string,
): Promise<InfoFuncion[]> {
  const clave = `${esquema}.${nombre}`
  const guardada = entorno.funciones.get(clave)
  if (guardada) return guardada
  const res = await tx.query<{
    conjunto: boolean
    tipo_retorno: string
    es_void: boolean
    n_defaults: number
    nombres: string[] | null
    modos: string[] | null
    tipos: string[]
  }>(
    `select p.proretset as conjunto,
            t.typtype::text as tipo_retorno,
            p.prorettype = 'pg_catalog.void'::pg_catalog.regtype as es_void,
            p.pronargdefaults::int as n_defaults,
            p.proargnames as nombres,
            p.proargmodes::text[] as modos,
            array(
              select pg_catalog.format_type(u.x, null)
                from unnest(coalesce(p.proallargtypes, p.proargtypes::oid[])) with ordinality as u(x, i)
               order by u.i
            ) as tipos
       from pg_catalog.pg_proc p
       join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       join pg_catalog.pg_type t on t.oid = p.prorettype
      where n.nspname = $1 and p.proname = $2 and p.prokind = 'f'`,
    [esquema, nombre],
  )
  const funciones = res.rows.map((f): InfoFuncion => {
    const modos = f.modos ?? []
    const nombres = f.nombres ?? []
    const argumentos = f.tipos
      .map((tipo, i) => ({ nombre: nombres[i] ?? '', tipo: tipoSeguro(tipo), modo: modos[i] ?? 'i' }))
      .filter((a) => a.modo === 'i' || a.modo === 'b' || a.modo === 'v')
      .map(({ nombre: n, tipo }) => ({ nombre: n, tipo }))
    return {
      conjunto: f.conjunto,
      tipoRetorno: f.tipo_retorno,
      esVoid: f.es_void,
      nArgsDefault: f.n_defaults,
      argumentos,
    }
  })
  if (funciones.length > 0) entorno.funciones.set(clave, funciones)
  return funciones
}

function elegirFuncion(funciones: InfoFuncion[], args: Record<string, unknown>): InfoFuncion | undefined {
  const dados = Object.keys(args)
  return funciones.find((f) => {
    const nombres = f.argumentos.map((a) => a.nombre)
    const obligatorios = nombres.slice(0, nombres.length - f.nArgsDefault)
    return dados.every((d) => nombres.includes(d)) && obligatorios.every((o) => dados.includes(o))
  })
}

// -------------------------------------------------------------------------------------------
// Constructor
// -------------------------------------------------------------------------------------------

const ERROR_UNO = (n: number) =>
  new ErrorDemo('JSON object requested, multiple (or no) rows returned', 'PGRST116', 406, `The result contains ${n} rows`)

export class ConsultaDemo<T = unknown> implements PromiseLike<RespuestaDemo<T>> {
  readonly #entorno: EntornoConsultas
  readonly #esquema: string
  readonly #fuente: Fuente
  #operacion: Operacion = 'select'
  /** Columnas del select o del RETURNING (null = la escritura no regresa filas). */
  #columnas: string | null = '*'
  #filas: Record<string, unknown>[] = []
  #cambios: Record<string, unknown> = {}
  #defaultToNull = true
  #onConflict: string | undefined
  #ignorarDuplicados = false
  #conteo: Conteo | null = null
  #head = false
  #filtros: Filtro[] = []
  #orden: Orden[] = []
  #limite: number | null = null
  #desde: number | null = null
  #uno: 'single' | 'maybeSingle' | null = null
  #lanzar = false
  /** Error al encadenar (por ejemplo, un nombre no válido): se responde al ejecutar, como supabase-js. */
  #error: unknown = null

  constructor(entorno: EntornoConsultas, esquema: string, fuente: Fuente) {
    this.#entorno = entorno
    this.#esquema = esquema
    this.#fuente = fuente
    this.#intentar(() => {
      identificador(esquema, 'esquema')
      esquemaExpuesto(esquema)
      identificador(fuente.nombre, fuente.tipo === 'rpc' ? 'función' : 'tabla')
    })
  }

  #intentar(fn: () => void): this {
    if (this.#error) return this
    try {
      fn()
    } catch (error) {
      this.#error = error
    }
    return this
  }

  // --- Operaciones ---------------------------------------------------------------------------

  select(columnas = '*', opciones: { count?: Conteo; head?: boolean } = {}): this {
    return this.#intentar(() => {
      this.#columnas = columnasSelect(columnas)
      if (this.#operacion === 'select') {
        this.#conteo = opciones.count ?? null
        this.#head = opciones.head === true
      }
    })
  }

  #escribir(operacion: Operacion, valores: unknown, opciones: { count?: Conteo; defaultToNull?: boolean }): this {
    return this.#intentar(() => {
      if (this.#fuente.tipo !== 'tabla') throw new ErrorDemo('Solo se puede escribir en tablas.', 'PGRST100')
      this.#operacion = operacion
      this.#columnas = null
      this.#conteo = opciones.count ?? null
      this.#defaultToNull = opciones.defaultToNull !== false
      if (operacion === 'insert' || operacion === 'upsert') {
        const lista = Array.isArray(valores) ? valores : [valores]
        if (lista.some((v) => typeof v !== 'object' || v === null || Array.isArray(v))) {
          throw new ErrorDemo('insert y upsert reciben un objeto o un arreglo de objetos.', 'PGRST102')
        }
        this.#filas = lista as Record<string, unknown>[]
        // Un solo objeto: solo sus columnas. Arreglo: la unión de columnas (como supabase-js).
        if (!Array.isArray(valores)) this.#defaultToNull = false
      } else if (operacion === 'update') {
        if (typeof valores !== 'object' || valores === null || Array.isArray(valores)) {
          throw new ErrorDemo('update recibe un objeto.', 'PGRST102')
        }
        this.#cambios = valores as Record<string, unknown>
      }
    })
  }

  insert(valores: unknown, opciones: { count?: Conteo; defaultToNull?: boolean } = {}): this {
    return this.#escribir('insert', valores, opciones)
  }

  upsert(
    valores: unknown,
    opciones: { onConflict?: string; ignoreDuplicates?: boolean; count?: Conteo; defaultToNull?: boolean } = {},
  ): this {
    this.#onConflict = opciones.onConflict
    this.#ignorarDuplicados = opciones.ignoreDuplicates === true
    return this.#escribir('upsert', valores, opciones)
  }

  update(valores: unknown, opciones: { count?: Conteo } = {}): this {
    return this.#escribir('update', valores, opciones)
  }

  delete(opciones: { count?: Conteo } = {}): this {
    return this.#escribir('delete', null, opciones)
  }

  // --- Filtros -------------------------------------------------------------------------------

  #filtro(op: OperadorFiltro, columna: string, valor: unknown): this {
    return this.#intentar(() => {
      identificador(columna, 'columna')
      if (op === 'in' && !Array.isArray(valor)) throw new ErrorDemo('in() recibe un arreglo de valores.', 'PGRST100')
      if (op === 'is' && !(valor === null || valor === true || valor === false || valor === 'null')) {
        throw new ErrorDemo('is() solo acepta null, true o false.', 'PGRST100')
      }
      if ((op === 'like' || op === 'ilike') && typeof valor !== 'string') {
        throw new ErrorDemo(`${op}() recibe un texto.`, 'PGRST100')
      }
      this.#filtros.push({ op, columna, valor })
    })
  }

  eq(columna: string, valor: unknown): this {
    return this.#filtro('eq', columna, valor)
  }
  neq(columna: string, valor: unknown): this {
    return this.#filtro('neq', columna, valor)
  }
  gt(columna: string, valor: unknown): this {
    return this.#filtro('gt', columna, valor)
  }
  gte(columna: string, valor: unknown): this {
    return this.#filtro('gte', columna, valor)
  }
  lt(columna: string, valor: unknown): this {
    return this.#filtro('lt', columna, valor)
  }
  lte(columna: string, valor: unknown): this {
    return this.#filtro('lte', columna, valor)
  }
  in(columna: string, valores: readonly unknown[]): this {
    return this.#filtro('in', columna, valores)
  }
  is(columna: string, valor: null | boolean): this {
    return this.#filtro('is', columna, valor)
  }
  like(columna: string, patron: string): this {
    return this.#filtro('like', columna, patron)
  }
  ilike(columna: string, patron: string): this {
    return this.#filtro('ilike', columna, patron)
  }

  // --- Orden, límites y forma ----------------------------------------------------------------

  order(
    columna: string,
    opciones: { ascending?: boolean; nullsFirst?: boolean; foreignTable?: string; referencedTable?: string } = {},
  ): this {
    return this.#intentar(() => {
      if (opciones.foreignTable || opciones.referencedTable) {
        throw new ErrorDemo('El modo demostración no soporta ordenar por tablas relacionadas.', 'PGRST100')
      }
      identificador(columna, 'columna')
      this.#orden.push({ columna, ascendente: opciones.ascending !== false, nulosPrimero: opciones.nullsFirst })
    })
  }

  limit(cuantos: number, opciones: { foreignTable?: string; referencedTable?: string } = {}): this {
    return this.#intentar(() => {
      if (opciones.foreignTable || opciones.referencedTable) {
        throw new ErrorDemo('El modo demostración no soporta límites en tablas relacionadas.', 'PGRST100')
      }
      if (!Number.isInteger(cuantos) || cuantos < 0) throw new ErrorDemo('limit() recibe un entero positivo.', 'PGRST100')
      this.#limite = cuantos
    })
  }

  range(desde: number, hasta: number): this {
    return this.#intentar(() => {
      if (!Number.isInteger(desde) || !Number.isInteger(hasta) || desde < 0 || hasta < desde) {
        throw new ErrorDemo('range() recibe dos enteros, el segundo mayor o igual al primero.', 'PGRST100')
      }
      this.#desde = desde
      this.#limite = hasta - desde + 1
    })
  }

  single(): this {
    this.#uno = 'single'
    return this
  }

  maybeSingle(): this {
    this.#uno = 'maybeSingle'
    return this
  }

  throwOnError(): this {
    this.#lanzar = true
    return this
  }

  /** Solo para tipos en supabase-js; aquí no hace nada. */
  returns(): this {
    return this
  }

  /** Se acepta por compatibilidad; la base local no se cancela. */
  abortSignal(): this {
    return this
  }

  then<R1 = RespuestaDemo<T>, R2 = never>(
    alResolver?: ((valor: RespuestaDemo<T>) => R1 | PromiseLike<R1>) | null,
    alFallar?: ((motivo: unknown) => R2 | PromiseLike<R2>) | null,
  ): PromiseLike<R1 | R2> {
    return this.#ejecutar().then(alResolver, alFallar)
  }

  // --- Ejecución -----------------------------------------------------------------------------

  async #ejecutar(): Promise<RespuestaDemo<T>> {
    const contexto = this.#entorno.contexto()
    let respuesta: RespuestaDemo<T>
    try {
      if (this.#error) throw this.#error
      const base = await this.#entorno.obtenerBase()
      const resultado = await base.transaccion(contexto, (tx) => this.#correr(tx))
      respuesta = this.#formatear(resultado)
    } catch (error) {
      const status = statusDeError(error, contexto.rol === 'authenticated')
      respuesta = { data: null, error: aErrorPostgrest(error), count: null, status, statusText: textoStatus(status) }
    }
    if (this.#lanzar && respuesta.error) throw respuesta.error
    return respuesta
  }

  #formatear(resultado: Resultado): RespuestaDemo<T> {
    let data = resultado.data
    if (this.#uno && Array.isArray(data)) {
      if (data.length === 1) data = data[0]
      else if (data.length === 0 && this.#uno === 'maybeSingle') data = null
      else throw ERROR_UNO(data.length)
    }
    return {
      data: data as T | null,
      error: null,
      count: resultado.count,
      status: resultado.status,
      statusText: textoStatus(resultado.status),
    }
  }

  async #correr(tx: Transaction): Promise<Resultado> {
    if (this.#fuente.tipo === 'rpc') return this.#correrRpc(tx, this.#fuente.nombre, this.#fuente.args)
    const info = await infoTabla(tx, this.#entorno, this.#esquema, this.#fuente.nombre)
    const tabla = `${identificador(this.#esquema)}.${identificador(this.#fuente.nombre)}`
    switch (this.#operacion) {
      case 'select':
        return this.#correrSelect(tx, tabla, info)
      case 'insert':
      case 'upsert':
        return this.#correrInsert(tx, tabla, info)
      case 'update':
        return this.#correrUpdate(tx, tabla, info)
      case 'delete':
        return this.#correrDelete(tx, tabla, info)
    }
  }

  #columna(info: InfoTabla | null, columna: string): InfoColumna | undefined {
    if (!info) return undefined
    const col = info.columnas.get(columna)
    if (!col) {
      throw new ErrorDemo(
        `Could not find the '${columna}' column of '${this.#fuente.nombre}' in the schema cache`,
        'PGRST204',
      )
    }
    return col
  }

  #where(p: Parametros, info: InfoTabla | null): string {
    if (this.#filtros.length === 0) return ''
    const condiciones = this.#filtros.map(({ op, columna, valor }) => {
      const col = this.#columna(info, columna)
      const c = identificador(columna)
      switch (op) {
        case 'eq':
          return `${c} = ${p.valor(valor, col)}`
        case 'neq':
          return `${c} <> ${p.valor(valor, col)}`
        case 'gt':
          return `${c} > ${p.valor(valor, col)}`
        case 'gte':
          return `${c} >= ${p.valor(valor, col)}`
        case 'lt':
          return `${c} < ${p.valor(valor, col)}`
        case 'lte':
          return `${c} <= ${p.valor(valor, col)}`
        case 'in': {
          const lista = valor as unknown[]
          return lista.length === 0 ? 'false' : `${c} = any (${p.arreglo(lista, col)})`
        }
        case 'is':
          return valor === true ? `${c} is true` : valor === false ? `${c} is false` : `${c} is null`
        case 'like':
          return `${c}::text like ${p.valor(valor)}::text`
        case 'ilike':
          return `${c}::text ilike ${p.valor(valor)}::text`
      }
    })
    return `where ${condiciones.join(' and ')}`
  }

  #ordenYLimite(p: Parametros, info: InfoTabla | null): string {
    const partes: string[] = []
    if (this.#orden.length > 0) {
      partes.push(
        `order by ${this.#orden
          .map(({ columna, ascendente, nulosPrimero }) => {
            this.#columna(info, columna)
            const nulos = nulosPrimero === undefined ? '' : nulosPrimero ? ' nulls first' : ' nulls last'
            return `${identificador(columna)} ${ascendente ? 'asc' : 'desc'}${nulos}`
          })
          .join(', ')}`,
      )
    }
    if (this.#limite !== null) partes.push(`limit ${p.entero(this.#limite)}`)
    if (this.#desde !== null) partes.push(`offset ${p.entero(this.#desde)}`)
    return partes.join(' ')
  }

  async #contar(tx: Transaction, desde: string, info: InfoTabla | null): Promise<number | null> {
    if (!this.#conteo) return null
    const p = new Parametros()
    const res = await tx.query<{ n: number }>(`select count(*)::int as n from ${desde} ${this.#where(p, info)}`, p.valores)
    return res.rows[0]?.n ?? 0
  }

  async #filasJson(tx: Transaction, sql: string, valores: unknown[]): Promise<unknown[]> {
    const res = await tx.query<{ filas: unknown[] }>(sql, valores)
    return res.rows[0]?.filas ?? []
  }

  async #correrSelect(tx: Transaction, desde: string, info: InfoTabla | null): Promise<Resultado> {
    const count = await this.#contar(tx, desde, info)
    if (this.#head) return { data: null, count, status: 200, escalar: false }
    const p = new Parametros()
    const where = this.#where(p, info)
    const resto = this.#ordenYLimite(p, info)
    const sql = `select coalesce(json_agg(_t), '[]'::json) as filas from (select ${this.#columnas ?? '*'} from ${desde} ${where} ${resto}) _t`
    return { data: await this.#filasJson(tx, sql, p.valores), count, status: 200, escalar: false }
  }

  async #conRetorno(tx: Transaction, sqlEscritura: string, p: Parametros, status: number): Promise<Resultado> {
    if (this.#columnas === null) {
      const res = await tx.query(sqlEscritura, p.valores)
      const count = this.#conteo ? (res.affectedRows ?? 0) : null
      return { data: null, count, status: status === 201 ? 201 : 204, escalar: false }
    }
    const sql = `with _r as (${sqlEscritura} returning ${this.#columnas}) select coalesce(json_agg(_r), '[]'::json) as filas from _r`
    const filas = await this.#filasJson(tx, sql, p.valores)
    return { data: filas, count: this.#conteo ? filas.length : null, status, escalar: false }
  }

  async #correrInsert(tx: Transaction, tabla: string, info: InfoTabla): Promise<Resultado> {
    if (this.#filas.length === 0) return { data: this.#columnas === null ? null : [], count: null, status: 201, escalar: false }
    const columnas: string[] = []
    for (const fila of this.#filas) {
      for (const clave of Object.keys(fila)) if (!columnas.includes(clave)) columnas.push(clave)
    }
    if (columnas.length === 0) throw new ErrorDemo('No hay columnas que insertar.', 'PGRST102')
    const p = new Parametros()
    const valores = this.#filas.map((fila) => {
      const lista = columnas.map((columna) => {
        const col = this.#columna(info, columna)
        if (columna in fila) return p.valor(fila[columna], col)
        return this.#defaultToNull ? 'null' : 'default'
      })
      return `(${lista.join(', ')})`
    })
    let sql = `insert into ${tabla} (${columnas.map((c) => identificador(c, 'columna')).join(', ')}) values ${valores.join(', ')}`
    if (this.#operacion === 'upsert') {
      const conflicto = this.#onConflict
        ? this.#onConflict
            .split(',')
            .map((c) => c.trim())
            .filter((c) => c !== '')
        : info.clavePrimaria
      if (conflicto.length === 0) throw new ErrorDemo('upsert necesita onConflict: la tabla no tiene llave primaria.', 'PGRST100')
      conflicto.forEach((c) => this.#columna(info, c))
      const destino = conflicto.map((c) => identificador(c, 'columna')).join(', ')
      const actualizar = columnas.filter((c) => !conflicto.includes(c))
      if (this.#ignorarDuplicados) {
        sql += ` on conflict (${destino}) do nothing`
      } else {
        // Sin otras columnas, se «actualiza» la llave consigo misma para que RETURNING regrese la fila.
        const asignaciones = (actualizar.length > 0 ? actualizar : conflicto)
          .map((c) => `${identificador(c)} = excluded.${identificador(c)}`)
          .join(', ')
        sql += ` on conflict (${destino}) do update set ${asignaciones}`
      }
    }
    return this.#conRetorno(tx, sql, p, 201)
  }

  #exigirFiltro(accion: 'UPDATE' | 'DELETE'): void {
    // Como pg-safeupdate en Supabase: nunca se cambia o borra una tabla completa por descuido.
    if (this.#filtros.length === 0) throw new ErrorDemo(`${accion} requires a WHERE clause`, '21000')
  }

  async #correrUpdate(tx: Transaction, tabla: string, info: InfoTabla): Promise<Resultado> {
    this.#exigirFiltro('UPDATE')
    const columnas = Object.keys(this.#cambios)
    if (columnas.length === 0) return { data: this.#columnas === null ? null : [], count: null, status: 204, escalar: false }
    const p = new Parametros()
    const asignaciones = columnas
      .map((c) => `${identificador(c, 'columna')} = ${p.valor(this.#cambios[c], this.#columna(info, c))}`)
      .join(', ')
    const sql = `update ${tabla} set ${asignaciones} ${this.#where(p, info)}`
    return this.#conRetorno(tx, sql, p, 200)
  }

  async #correrDelete(tx: Transaction, tabla: string, info: InfoTabla): Promise<Resultado> {
    this.#exigirFiltro('DELETE')
    const p = new Parametros()
    return this.#conRetorno(tx, `delete from ${tabla} ${this.#where(p, info)}`, p, 200)
  }

  async #correrRpc(tx: Transaction, nombre: string, args: Record<string, unknown>): Promise<Resultado> {
    Object.keys(args).forEach((a) => identificador(a, 'argumento'))
    const funcion = elegirFuncion(await infoFunciones(tx, this.#entorno, this.#esquema, nombre), args)
    if (!funcion) {
      throw new ErrorDemo(
        `Could not find the function ${this.#esquema}.${nombre}(${Object.keys(args).join(', ')}) in the schema cache`,
        'PGRST202',
        404,
      )
    }
    const p = new Parametros()
    const lista = funcion.argumentos
      .filter((a) => a.nombre in args)
      .map((a) => `${identificador(a.nombre)} := ${p.valor(args[a.nombre], infoDeTipo(a.tipo))}`)
    const llamada = `${identificador(this.#esquema)}.${identificador(nombre)}(${lista.join(', ')})`

    if (funcion.esVoid) {
      await tx.query(`select ${llamada}`, p.valores)
      return { data: null, count: null, status: 204, escalar: true }
    }
    const devuelveFilas = funcion.tipoRetorno === 'c' || funcion.tipoRetorno === 'p'
    if (!devuelveFilas && !funcion.conjunto) {
      const res = await tx.query<{ valor: unknown }>(`select to_json(${llamada}) as valor`, p.valores)
      return { data: res.rows[0]?.valor ?? null, count: null, status: 200, escalar: true }
    }
    if (!devuelveFilas) {
      const sql = `select coalesce(json_agg(_s.v), '[]'::json) as filas from ${llamada} as _s(v)`
      return { data: await this.#filasJson(tx, sql, p.valores), count: null, status: 200, escalar: false }
    }
    const where = this.#where(p, null)
    const resto = this.#ordenYLimite(p, null)
    const sql = `select coalesce(json_agg(_t), '[]'::json) as filas from (select ${this.#columnas ?? '*'} from ${llamada} as _f ${where} ${resto}) _t`
    const filas = await this.#filasJson(tx, sql, p.valores)
    // Función que regresa una sola fila compuesta (sin setof): PostgREST responde el objeto.
    if (!funcion.conjunto && !this.#uno) return { data: filas[0] ?? null, count: null, status: 200, escalar: true }
    return { data: filas, count: null, status: 200, escalar: false }
  }
}

/** Fábrica para `from()`. */
export function consultaTabla(entorno: EntornoConsultas, esquema: string, tabla: string): ConsultaDemo {
  return new ConsultaDemo(entorno, esquema, { tipo: 'tabla', nombre: tabla })
}

/** Fábrica para `rpc()`. */
export function consultaRpc(
  entorno: EntornoConsultas,
  esquema: string,
  nombre: string,
  args: Record<string, unknown> = {},
): ConsultaDemo {
  return new ConsultaDemo(entorno, esquema, { tipo: 'rpc', nombre, args })
}

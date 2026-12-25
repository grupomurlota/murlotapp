/**
 * Los tres centros que arrancaron después, INVENTADOS para el modo demostración: Veracruz y Tetela hace
 * unas 8 semanas y Colmena hace unas 3. Aquí van sus áreas y sus parvadas; las rutinas, las capturas y
 * la operación las generan los mismos bloques que en Veranda y CDMX.
 *
 * La historia que se debe poder leer en los tableros: Veracruz baja en postura y Tetela mejora en rutinas.
 *
 * Reglas de `datos.ts`: todo inventado, ids fijos (empiezan con `de000000-`), sin montos. Las fechas se
 * calculan una sola vez, al construir la base: después mandan las que ya están guardadas.
 */
import type { CodigoCentro } from '../routines/tipos'
import type { BaseDemo } from './datos'
import { insertarFilas } from './datosInsertar'

/** Centros que ya usaban la app desde el primer día del historial. */
const CENTROS_DE_ANTES: readonly CodigoCentro[] = ['CDMX', 'VER']

interface ParvadaNueva {
  id: string
  codigo: string
  area: string
  linea: 'Domi' | 'Tetra' | 'Coral'
  hembras: number
  machos: number
  etapa: 'reproductora' | 'crecimiento' | 'postura'
  destino: 'propia' | 'cliente'
  /** Semanas de edad con que entró a la app. */
  semanas: number
}

interface CentroNuevo {
  codigo: CodigoCentro
  /** Hace cuántas semanas empezó (el lunes de esa semana). */
  hace: number
  areas: readonly { id: string; nombre: string; modulo: string | null; tipo: string; capacidad: number | null }[]
  parvadas: readonly ParvadaNueva[]
}

const fijo = (n: number) => `de000000-0000-4000-8000-${String(n).padStart(12, '0')}`

const CENTROS_NUEVOS: readonly CentroNuevo[] = [
  {
    codigo: 'VCZ',
    hace: 8,
    areas: [
      { id: fijo(401), nombre: 'REPRO1', modulo: 'reproductora', tipo: 'caseta', capacidad: 500 },
      { id: fijo(402), nombre: 'REPRO2', modulo: 'reproductora', tipo: 'caseta', capacidad: 500 },
      { id: fijo(403), nombre: 'CRECIMIENTO 1', modulo: 'crecedora', tipo: 'corral', capacidad: 700 },
      { id: fijo(404), nombre: 'INC1', modulo: 'incubacion', tipo: 'incubadora', capacidad: 900 },
      { id: fijo(405), nombre: 'INC2', modulo: 'incubacion', tipo: 'incubadora', capacidad: 900 },
      { id: fijo(406), nombre: 'Bodega', modulo: null, tipo: 'bodega', capacidad: null },
    ],
    parvadas: [
      { id: fijo(411), codigo: 'REP-DOMI-01', area: fijo(401), linea: 'Domi', hembras: 400, machos: 40, etapa: 'reproductora', destino: 'propia', semanas: 40 },
      { id: fijo(412), codigo: 'REP-CORAL-01', area: fijo(402), linea: 'Coral', hembras: 360, machos: 36, etapa: 'reproductora', destino: 'propia', semanas: 34 },
      { id: fijo(413), codigo: 'CRE-VCZ-01', area: fijo(403), linea: 'Domi', hembras: 520, machos: 0, etapa: 'crecimiento', destino: 'cliente', semanas: 2 },
    ],
  },
  {
    codigo: 'TET',
    hace: 8,
    areas: [
      { id: fijo(501), nombre: 'REPRO1', modulo: 'reproductora', tipo: 'caseta', capacidad: 400 },
      { id: fijo(502), nombre: 'CRECIMIENTO 1', modulo: 'crecedora', tipo: 'corral', capacidad: 600 },
      { id: fijo(503), nombre: 'PONEDORA 1', modulo: 'ponedora', tipo: 'caseta', capacidad: 800 },
      { id: fijo(504), nombre: 'Bodega', modulo: null, tipo: 'bodega', capacidad: null },
    ],
    parvadas: [
      { id: fijo(511), codigo: 'REP-TETRA-01', area: fijo(501), linea: 'Tetra', hembras: 340, machos: 34, etapa: 'reproductora', destino: 'propia', semanas: 36 },
      { id: fijo(512), codigo: 'CRE-TET-01', area: fijo(502), linea: 'Tetra', hembras: 480, machos: 0, etapa: 'crecimiento', destino: 'cliente', semanas: 1 },
      { id: fijo(513), codigo: 'POS-TET-01', area: fijo(503), linea: 'Tetra', hembras: 700, machos: 0, etapa: 'postura', destino: 'propia', semanas: 30 },
    ],
  },
  {
    codigo: 'COL',
    hace: 3,
    areas: [
      { id: fijo(601), nombre: 'Corral 1', modulo: 'crecedora', tipo: 'corral', capacidad: 600 },
      { id: fijo(602), nombre: 'Corral 2', modulo: 'crecedora', tipo: 'corral', capacidad: 600 },
      { id: fijo(603), nombre: 'Bodega', modulo: null, tipo: 'bodega', capacidad: null },
    ],
    parvadas: [
      { id: fijo(611), codigo: 'CRE-COL-01', area: fijo(601), linea: 'Coral', hembras: 450, machos: 0, etapa: 'crecimiento', destino: 'cliente', semanas: 3 },
      { id: fijo(612), codigo: 'CRE-COL-02', area: fijo(602), linea: 'Domi', hembras: 360, machos: 0, etapa: 'crecimiento', destino: 'cliente', semanas: 6 },
    ],
  },
]

/** Los cinco centros de la red. */
export const CENTROS_DEMO: readonly CodigoCentro[] = [...CENTROS_DE_ANTES, ...CENTROS_NUEVOS.map((c) => c.codigo)]

function sumar(fecha: string, dias: number): string {
  return new Date(Date.parse(`${fecha}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10)
}

/** El lunes de la semana de hace `semanas`. */
function lunesDeHace(hoy: string, semanas: number): string {
  const f = sumar(hoy, -7 * semanas)
  return sumar(f, -((new Date(`${f}T00:00:00Z`).getUTCDay() + 6) % 7))
}

/** Pone en marcha los centros nuevos con sus áreas y parvadas. Si ya arrancaron no los toca. */
export async function arrancarCentrosNuevos(db: BaseDemo, hoy: string): Promise<void> {
  const enBase = (
    await db.query(`select id::text as id, codigo from public.centros where codigo = any ($1::text[]) and fecha_arranque is null order by codigo`, [
      CENTROS_NUEVOS.map((c) => c.codigo),
    ])
  ).rows as { id: string; codigo: string }[]
  if (enBase.length === 0) return
  const lineas = new Map(((await db.query('select id::text as id, nombre from public.lineas_geneticas')).rows as { id: string; nombre: string }[]).map((l) => [l.nombre, l.id]))
  const modulos = new Map(
    ((await db.query('select id::text as id, centro_id::text as centro_id, tipo::text as tipo from public.modulos_centro')).rows as { id: string; centro_id: string; tipo: string }[]).map(
      (m) => [`${m.centro_id}|${m.tipo}`, m.id],
    ),
  )

  const areas: Record<string, unknown>[] = []
  const parvadas: Record<string, unknown>[] = []
  for (const { id, codigo } of enBase) {
    const centro = CENTROS_NUEVOS.find((c) => c.codigo === codigo)
    if (!centro) continue
    const inicio = lunesDeHace(hoy, centro.hace)
    const marca = `${inicio}T07:00:00-06:00`
    for (const a of centro.areas) {
      areas.push({ id: a.id, centro_id: id, modulo_id: a.modulo ? modulos.get(`${id}|${a.modulo}`) : null, nombre: a.nombre, tipo_area: a.tipo, capacidad: a.capacidad, creado_en: marca, actualizado_en: marca })
    }
    for (const p of centro.parvadas) {
      parvadas.push({
        id: p.id, centro_id: id, area_id: p.area, linea_id: lineas.get(p.linea), codigo: p.codigo, lote_origen: `DEMO-${p.codigo}`,
        fecha_nacimiento: sumar(inicio, -7 * p.semanas), fecha_alta: inicio, hembras_iniciales: p.hembras, machos_iniciales: p.machos,
        etapa: p.etapa, destino: p.destino, creado_en: marca, actualizado_en: marca,
      })
    }
    await db.query('update public.centros set activo = true, fecha_arranque = $2::date where id = $1::uuid', [id, inicio])
  }
  await insertarFilas(db, 'public.areas', [
    ['id', 'uuid'], ['centro_id', 'uuid'], ['modulo_id', 'uuid'], ['nombre', 'text'], ['tipo_area', 'text'], ['capacidad', 'integer'],
    ['creado_en', 'timestamptz'], ['actualizado_en', 'timestamptz'],
  ], areas)
  await insertarFilas(db, 'public.parvadas', [
    ['id', 'uuid'], ['centro_id', 'uuid'], ['area_id', 'uuid'], ['linea_id', 'uuid'], ['codigo', 'text'], ['lote_origen', 'text'],
    ['fecha_nacimiento', 'date'], ['fecha_alta', 'date'], ['hembras_iniciales', 'integer'], ['machos_iniciales', 'integer'],
    ['etapa', 'public.etapa_parvada'], ['destino', 'text'], ['creado_en', 'timestamptz'], ['actualizado_en', 'timestamptz'],
  ], parvadas)
}

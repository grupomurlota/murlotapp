/**
 * Importador del Catálogo de rutinas (RF-CEN-03).
 *
 *   npm run rutinas:importar -- --salida supabase/migrations/0006_plantillas_v2.sql
 *
 * Lee routines/catalogo.csv y routines/campos/R-XX.json, toma las rutinas de fase 1 que aplican a
 * Veranda o CDMX, combina los metadatos del CSV (nombre, módulo, frecuencia, SOP, indicador, fase)
 * con la definición de campos, valida cada plantilla con `validarPlantilla` y escribe:
 *
 *   - La migración de --salida (obligatoria, y no puede existir: una migración aplicada nunca se
 *     reescribe), solo con las plantillas cuya (codigo, version) todavía no está en ninguna
 *     migración. Si no hay versiones nuevas, no escribe SQL.
 *   - src/lib/routines/plantillasFase1.ts: las plantillas vigentes para que la app las tenga aunque
 *     no haya señal en el primer arranque.
 *
 * Si una (codigo, version) ya está en una migración con otro contenido (se cambió el JSON o el CSV
 * sin subir "version"), no escribe nada y pide subir la versión: así una fila ya aplicada nunca se
 * sobrescribe en la base sin aviso.
 *
 * Node 22 con type stripping, sin dependencias. Si algo no cuadra, no escribe nada y sale con error.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { combinarCatalogo, leerCatalogo, plantillaAFila, type DefinicionCampos } from '../src/lib/routines/catalogo.ts'
import type { Plantilla } from '../src/lib/routines/tipos.ts'
import { validarPlantilla } from '../src/lib/routines/validar.ts'

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ARCHIVO_CSV = join(RAIZ, 'routines/catalogo.csv')
const DIR_CAMPOS = join(RAIZ, 'routines/campos')
const DIR_MIGRACIONES = join(RAIZ, 'supabase/migrations')
const SALIDA_TS = join(RAIZ, 'src/lib/routines/plantillasFase1.ts')

/* ------------------------------------------------------------------------------------------
 * SQL
 * ---------------------------------------------------------------------------------------- */

/** Literal de texto de PostgreSQL: comillas simples duplicadas (standard_conforming_strings = on). */
export function sqlTexto(valor: string | null | undefined): string {
  if (valor === null || valor === undefined) return 'null'
  return `'${valor.replaceAll("'", "''")}'`
}

function sqlArreglo(valores: readonly string[], tipo: string): string {
  if (valores.length === 0) return `'{}'::${tipo}[]`
  return `array[${valores.map(sqlTexto).join(', ')}]::${tipo}[]`
}

function sqlJson(valor: unknown): string {
  return `${sqlTexto(JSON.stringify(valor, null, 2))}::jsonb`
}

const COLUMNAS = [
  'codigo',
  'version',
  'vigente',
  'nombre',
  'modulo',
  'centros',
  'frecuencia',
  'frecuencia_texto',
  'por',
  'quien_captura',
  'roles_captura',
  'campos',
  'validaciones',
  'foto',
  'sop',
  'indicador',
  'fase',
] as const

export function sqlPlantilla(p: Plantilla): string {
  const f = plantillaAFila(p)
  const valores: Record<(typeof COLUMNAS)[number], string> = {
    codigo: sqlTexto(f.codigo),
    version: String(f.version),
    vigente: f.vigente ? 'true' : 'false',
    nombre: sqlTexto(f.nombre),
    modulo: sqlTexto(f.modulo),
    centros: sqlArreglo(f.centros, 'text'),
    frecuencia: sqlJson(f.frecuencia),
    frecuencia_texto: sqlTexto(f.frecuencia_texto),
    por: sqlTexto(f.por),
    quien_captura: sqlTexto(f.quien_captura),
    roles_captura: sqlArreglo(f.roles_captura, 'public.rol_app'),
    campos: sqlJson(f.campos),
    validaciones: sqlJson(f.validaciones),
    foto: sqlTexto(f.foto),
    sop: sqlTexto(f.sop),
    indicador: sqlTexto(f.indicador),
    fase: String(f.fase),
  }
  const lineas: string[] = [`-- ${p.codigo} · ${p.nombre} (versión ${p.version})`]
  if (p.vigente) {
    // Solo una versión vigente por código (índice plantillas_rutina_vigente_unica).
    lineas.push(
      `update public.plantillas_rutina set vigente = false where codigo = ${sqlTexto(p.codigo)} and version <> ${p.version} and vigente;`,
    )
  }
  // Si la versión ya existe, solo se restablece su vigencia (para poder volver a correr las
  // migraciones en orden). Su contenido no se toca: una (codigo, version) nunca cambia.
  lineas.push(
    `insert into public.plantillas_rutina (${COLUMNAS.join(', ')})`,
    'values (',
    COLUMNAS.map((c) => `  ${valores[c]}`).join(',\n'),
    ')',
    'on conflict (codigo, version) do update set vigente = excluded.vigente;',
  )
  return lineas.join('\n')
}

/**
 * Alto al inicio: si una de estas rutinas ya se cambió en la app (versión 101 o más), aplicar la migración desharía ese
 * cambio sin avisar.
 */
export function sqlAlto(plantillas: readonly Plantilla[]): string {
  return [
    'do $$',
    'declare',
    '  v_codigo text;',
    'begin',
    `  select codigo into v_codigo from public.plantillas_rutina where vigente and version > 100 and codigo in (${plantillas.map((p) => sqlTexto(p.codigo)).join(', ')}) order by codigo limit 1;`,
    '  if v_codigo is not null then',
    "    raise exception 'Esta rutina se cambió en la app. Junta los cambios antes de aplicar. (%)', v_codigo;",
    '  end if;',
    'end $$;',
  ].join('\n')
}

export function generarSql(plantillas: Plantilla[], nombreArchivo: string): string {
  const encabezado = [
    '-- =============================================================================',
    `-- MurlotApp · ${nombreArchivo}`,
    '-- Plantillas de rutina de fase 1 que aplican a Veranda y CDMX (RF-CEN-03).',
    '--',
    '-- GENERADO por scripts/importar-catalogo.ts (npm run rutinas:importar) a partir de',
    '-- routines/catalogo.csv y routines/campos/R-XX.json. No lo edites a mano.',
    '--',
    '-- Una vez aplicada, esta migración no se edita: para cambiar una plantilla sube su',
    '-- "version" en el JSON y genera una migración nueva con',
    '--   npm run rutinas:importar -- --salida supabase/migrations/00NN_plantillas_vN.sql',
    '-- que solo lleva las versiones nuevas (las capturas guardan la versión con la que se',
    '-- hicieron).',
    '--',
    `-- Plantillas: ${plantillas.map((p) => p.codigo).join(', ')}`,
    '-- =============================================================================',
    '',
  ]
  return `${encabezado.join('\n')}\n${[sqlAlto(plantillas), ...plantillas.map(sqlPlantilla)].join('\n\n')}\n`
}

/* ------------------------------------------------------------------------------------------
 * Migraciones ya escritas: qué (codigo, version) existen y con qué contenido
 * ---------------------------------------------------------------------------------------- */

export interface MigracionSql {
  nombre: string
  sql: string
}

/** Marca que deja `generarSql` en el encabezado: así se reconocen las migraciones de plantillas. */
export const MARCA_MIGRACION_PLANTILLAS = '-- GENERADO por scripts/importar-catalogo.ts'

/** Lee las migraciones de plantillas (las que generó este script) de una carpeta, en orden. */
export function leerMigracionesDePlantillas(dir: string = DIR_MIGRACIONES): MigracionSql[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((nombre) => ({ nombre, sql: readFileSync(join(dir, nombre), 'utf8') }))
    .filter((m) => m.sql.includes(MARCA_MIGRACION_PLANTILLAS))
}

/** Bloques de plantilla de una migración (cada uno empieza con «-- R-XX · nombre (versión N)»). */
function bloquesDePlantilla(sql: string): { codigo: string; version: number; texto: string }[] {
  const bloques: { codigo: string; version: number; texto: string }[] = []
  for (const trozo of sql.split('\n\n')) {
    const texto = trozo.trimEnd()
    const m = /^-- (R-\d+) · .* \(versión (\d+)\)\n/.exec(texto)
    if (m) bloques.push({ codigo: m[1], version: Number(m[2]), texto })
  }
  return bloques
}

export interface ComparacionMigraciones {
  /** Plantillas cuya (codigo, version) no está en ninguna migración: van a la migración nueva. */
  nuevas: Plantilla[]
  /** (codigo, version) que ya están en una migración con otro contenido. */
  errores: string[]
}

/**
 * Compara las plantillas actuales con las migraciones ya escritas. Una (codigo, version) que ya
 * existe debe tener exactamente el mismo SQL; si no, hay que subir "version".
 */
export function compararConMigraciones(plantillas: readonly Plantilla[], migraciones: readonly MigracionSql[]): ComparacionMigraciones {
  const existentes = new Map<string, { nombre: string; texto: string }[]>()
  for (const m of migraciones) {
    for (const b of bloquesDePlantilla(m.sql)) {
      const clave = `${b.codigo}@${b.version}`
      existentes.set(clave, [...(existentes.get(clave) ?? []), { nombre: m.nombre, texto: b.texto }])
    }
  }
  const nuevas: Plantilla[] = []
  const errores: string[] = []
  for (const p of plantillas) {
    const previas = existentes.get(`${p.codigo}@${p.version}`)
    if (!previas) {
      nuevas.push(p)
      continue
    }
    const esperado = sqlPlantilla(p)
    for (const previa of previas) {
      if (previa.texto !== esperado) {
        errores.push(
          `${p.codigo} versión ${p.version} ya está en ${previa.nombre} con otro contenido. ` +
            `Sube "version" en routines/campos/${p.codigo}.json para cambiarla.`,
        )
      }
    }
  }
  return { nuevas, errores }
}

export function generarTs(plantillas: Plantilla[]): string {
  return [
    '/**',
    ' * Plantillas de rutina de fase 1 del piloto (Veranda y CDMX), para que la app las tenga aunque',
    ' * no haya señal en el primer arranque.',
    ' *',
    ' * GENERADO por scripts/importar-catalogo.ts (npm run rutinas:importar) a partir de',
    ' * routines/catalogo.csv y routines/campos/R-XX.json. No lo edites a mano.',
    ' */',
    "import type { Plantilla } from './tipos.ts'",
    '',
    `export const PLANTILLAS_FASE_1: readonly Plantilla[] = ${JSON.stringify(plantillas, null, 2)}`,
    '',
  ].join('\n')
}

/* ------------------------------------------------------------------------------------------
 * Programa
 * ---------------------------------------------------------------------------------------- */

function leerDefiniciones(): DefinicionCampos[] {
  return readdirSync(DIR_CAMPOS)
    .filter((f) => /^R-\d+\.json$/.test(f))
    .sort()
    .map((f) => {
      const ruta = join(DIR_CAMPOS, f)
      let def: DefinicionCampos
      try {
        def = JSON.parse(readFileSync(ruta, 'utf8')) as DefinicionCampos
      } catch (e) {
        throw new Error(`routines/campos/${f} no es un JSON válido: ${(e as Error).message}`, { cause: e })
      }
      if (`${def.codigo}.json` !== f) throw new Error(`routines/campos/${f} dice "codigo": "${def.codigo}".`)
      return def
    })
}

const USO = 'Uso: npm run rutinas:importar -- --salida supabase/migrations/00NN_plantillas_vN.sql'

/** --salida es obligatoria y no puede apuntar a una migración que ya existe. */
export function rutaDeSalida(args: string[], cwd: string = process.cwd()): string {
  const i = args.indexOf('--salida')
  const ruta = i === -1 ? undefined : args[i + 1]
  if (!ruta || !ruta.endsWith('.sql')) throw new Error(USO)
  const absoluta = resolve(cwd, ruta)
  if (existsSync(absoluta)) {
    throw new Error(
      `${relative(RAIZ, absoluta)} ya existe. Una migración aplicada nunca se reescribe: usa un número nuevo (00NN).`,
    )
  }
  return absoluta
}

function principal(): void {
  const salidaSql = rutaDeSalida(process.argv.slice(2))
  const filas = leerCatalogo(readFileSync(ARCHIVO_CSV, 'utf8'))
  const { plantillas, errores, avisos } = combinarCatalogo(filas, leerDefiniciones())

  for (const p of plantillas) {
    const r = validarPlantilla(p)
    errores.push(...r.errores)
  }
  const { nuevas, errores: erroresMigracion } = compararConMigraciones(plantillas, leerMigracionesDePlantillas())
  errores.push(...erroresMigracion)
  for (const a of avisos) console.warn(`Aviso: ${a}`)
  if (errores.length > 0) {
    console.error(`No se generó nada. Hay ${errores.length} problema(s):`)
    for (const e of errores) console.error(`  - ${e}`)
    process.exitCode = 1
    return
  }

  writeFileSync(SALIDA_TS, generarTs(plantillas))
  if (nuevas.length === 0) {
    console.log('No hay versiones nuevas de plantillas: no se escribió ninguna migración.')
  } else {
    const nombreSql = salidaSql.split(/[\\/]/).pop() ?? 'plantillas.sql'
    writeFileSync(salidaSql, generarSql(nuevas, nombreSql))
    console.log(`Listo: ${nuevas.length} plantilla(s) nueva(s) (${nuevas.map((p) => `${p.codigo} v${p.version}`).join(', ')}).`)
    console.log(`  ${relative(RAIZ, salidaSql)}`)
  }
  console.log(`  ${relative(RAIZ, SALIDA_TS)}`)
}

// Solo corre si se llama directamente (las pruebas pueden importar las funciones de SQL).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    principal()
  } catch (e) {
    console.error((e as Error).message)
    process.exitCode = 1
  }
}

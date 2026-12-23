// @vitest-environment node
/**
 * Tope de correos (0014): diez al día por dirección, contados por el servidor.
 *
 * Una sola base para el archivo; la tabla se vacía antes de cada prueba.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

interface Fila {
  huella: string
  dia: string
  cuantos: number
}

const MIGRACION = fileURLToPath(new URL('../migrations/0014_entrar_con_codigo.sql', import.meta.url))

let base: BaseDePrueba
let sesion = ''

/** 'ok' o el código de error de PostgreSQL. */
const codigo = (accion: Promise<unknown>): Promise<string> =>
  accion.then(
    () => 'ok',
    (error: { code?: string }) => error.code ?? String(error),
  )
const LLAMADA = 'select public.apartar_correo($1) as ok'
/** true = se puede enviar; false = llegó al tope. Con la llave de servicio. */
const apartar = (correo: string | null) =>
  base.comoServicio(async (tx) => (await tx.query<{ ok: boolean }>(LLAMADA, [correo])).rows[0]!.ok)
/** Lo guardado, leído sin permisos de por medio. */
const filas = async () =>
  (await base.db.query<Fila>(`select huella, to_char(dia, 'YYYY-MM-DD') as dia, cuantos from public.correos_por_dia order by dia, huella`)).rows
/** Fecha de México con «dias» de diferencia, como AAAA-MM-DD. */
const dia = async (dias: number) =>
  (await base.db.query<{ d: string }>(`select to_char(public.hoy_mx() + $1::int, 'YYYY-MM-DD') as d`, [dias])).rows[0]!.d
const huellaDe = (correo: string) => createHash('sha256').update(correo).digest('hex')

beforeAll(async () => {
  base = await crearBaseDePrueba()
  sesion = await base.crearUsuarioDePrueba('sesion.correos@ejemplo.test', 'campo', 'VER')
})

afterAll(async () => {
  await base.cerrar()
})

beforeEach(async () => {
  await base.db.exec('delete from public.correos_por_dia')
})

describe('apartar_correo', () => {
  it('aparta diez correos al día por dirección, sin importar mayúsculas ni espacios', async () => {
    for (let i = 0; i < 10; i++) expect(await apartar(i % 2 ? ' ANA@ejemplo.test ' : 'ana@ejemplo.test')).toBe(true)
    expect(await apartar('ana@ejemplo.test')).toBe(false)
    expect(await apartar('beto@ejemplo.test')).toBe(true)
  })

  it('al día siguiente vuelve a empezar y borra lo de hace más de 7 días', async () => {
    for (let i = 0; i < 10; i++) await apartar('ana@ejemplo.test')
    expect(await apartar('ana@ejemplo.test')).toBe(false)

    await base.db.exec('update public.correos_por_dia set dia = public.hoy_mx() - 1')
    expect(await apartar('ana@ejemplo.test')).toBe(true)
    expect(await filas()).toEqual([
      { huella: huellaDe('ana@ejemplo.test'), dia: await dia(-1), cuantos: 10 },
      { huella: huellaDe('ana@ejemplo.test'), dia: await dia(0), cuantos: 1 },
    ])

    // Con 7 días exactos la fila se queda; con 8 se borra en la siguiente llamada, sea de quien sea.
    await base.db.exec('update public.correos_por_dia set dia = public.hoy_mx() - 7 where dia = public.hoy_mx() - 1')
    expect(await apartar('beto@ejemplo.test')).toBe(true)
    expect((await filas()).map((f) => f.dia)).toEqual([await dia(-7), await dia(0), await dia(0)])

    await base.db.exec('update public.correos_por_dia set dia = public.hoy_mx() - 8 where dia = public.hoy_mx() - 7')
    expect(await apartar('beto@ejemplo.test')).toBe(true)
    expect((await filas()).map((f) => f.dia)).toEqual([await dia(0), await dia(0)])
  })

  it('un correo vacío o nulo es un error', async () => {
    expect(await codigo(apartar(''))).toBe('22023')
    expect(await codigo(apartar('   '))).toBe('22023')
    expect(await codigo(apartar(null))).toBe('22023')
    expect(await filas()).toEqual([])
  })

  it('solo el servidor aparta, y nadie lee la tabla', async () => {
    expect(await codigo(base.comoUsuario(sesion, (tx) => tx.query(LLAMADA, ['ana@ejemplo.test'])))).toBe('42501')
    expect(await codigo(base.comoAnon((tx) => tx.query(LLAMADA, ['ana@ejemplo.test'])))).toBe('42501')
    expect(await filas()).toEqual([])

    expect(await apartar('ana@ejemplo.test')).toBe(true)
    const directo = [
      'select * from public.correos_por_dia',
      `insert into public.correos_por_dia (huella, dia) values ('x', public.hoy_mx())`,
      'update public.correos_por_dia set cuantos = 1',
      'delete from public.correos_por_dia',
    ]
    for (const sql of directo) {
      expect(await codigo(base.comoServicio((tx) => tx.query(sql))), sql).toBe('42501')
      expect(await codigo(base.comoUsuario(sesion, (tx) => tx.query(sql))), sql).toBe('42501')
      expect(await codigo(base.comoAnon((tx) => tx.query(sql))), sql).toBe('42501')
    }
    expect(await filas()).toEqual([{ huella: huellaDe('ana@ejemplo.test'), dia: await dia(0), cuantos: 1 }])
  })

  it('la tabla no guarda la dirección', async () => {
    await apartar(' ANA@ejemplo.test ')
    await apartar('ana@ejemplo.test')

    const { rows } = await base.db.query<Record<string, unknown>>('select * from public.correos_por_dia')
    expect(rows).toHaveLength(1)
    expect(rows[0]!.huella).toMatch(/^[0-9a-f]{64}$/)
    expect(rows[0]!.huella).toBe(huellaDe('ana@ejemplo.test'))
    expect(rows[0]!.cuantos).toBe(2)
    expect(JSON.stringify(rows).toLowerCase()).not.toContain('ana')
    expect(Object.keys(rows[0]!).sort()).toEqual(['actualizado_en', 'cuantos', 'dia', 'huella'])
  })
})

describe('relleno de 0014', () => {
  it('al aplicarse completa la huella y el correo que falten', async () => {
    const relleno = /-- Relleno: inicio\n([\s\S]*?)-- Relleno: fin/.exec(readFileSync(MIGRACION, 'utf8'))?.[1] ?? ''
    expect(relleno.split(';').filter((s) => s.trim() !== '')).toHaveLength(2)

    const otra = await crearBaseDePrueba()
    try {
      const marcada = await otra.crearUsuarioDePrueba('marcada@ejemplo.test', 'campo', 'VER', { appMetadata: { must_change_password: true } })
      const conHuella = await otra.crearUsuarioDePrueba('con.huella@ejemplo.test', 'campo', 'VER')
      await otra.crearUsuarioDePrueba('sin.marca@ejemplo.test', 'campo', 'VER')
      const sinCorreo = await otra.crearUsuarioDePrueba('Sin.Correo@ejemplo.test', 'campo', 'VER')
      const conCorreo = await otra.crearUsuarioDePrueba('con.correo@ejemplo.test', 'campo', 'VER')
      await otra.db.query(`update auth.users set encrypted_password = 'temporal-inventada' where id = $1`, [marcada])
      await otra.db.query('select public.exigir_cambio_de_contrasena($1)', [conHuella])
      await otra.db.query(`update public.contrasenas_temporales set creado_en = now() - interval '3 days' where persona_id = $1`, [conHuella])
      await otra.db.query('update public.personas set correo = null where id = $1', [sinCorreo])
      await otra.db.query(`update public.personas set correo = 'Escrito.Antes@ejemplo.test' where id = $1`, [conCorreo])

      const estado = (yo: string) =>
        otra.comoUsuario(yo, async (tx) => {
          const { rows } = await tx.query<{ e: { estado: string; contrasena_vence_en: string | null; contrasena_vencida: boolean } }>(
            'select public.mi_estado_de_acceso() as e',
          )
          return rows[0]!.e
        })
      const huellas = async () =>
        (
          await otra.db.query<{ persona_id: string; huella: string; dias: number }>(
            `select persona_id, huella, round(extract(epoch from now() - creado_en) / 86400)::int as dias
               from public.contrasenas_temporales order by creado_en desc, persona_id`,
          )
        ).rows
      const correos = async () =>
        Object.fromEntries(
          (await otra.db.query<{ id: string; correo: string | null }>('select id, correo from public.personas where id = any($1)', [[sinCorreo, conCorreo, marcada]])).rows.map(
            (p) => [p.id, p.correo],
          ),
        )

      expect(await estado(marcada)).toMatchObject({ estado: 'contrasena_temporal', contrasena_vence_en: null })
      const antes = await huellas()
      expect(antes.map((h) => h.persona_id)).toEqual([conHuella])

      await otra.db.exec(relleno)

      const { rows: esperada } = await otra.db.query<{ h: string }>(`select md5('temporal-inventada') as h`)
      expect(await huellas()).toEqual([{ persona_id: marcada, huella: esperada[0]!.h, dias: 0 }, antes[0]])
      expect(antes[0]!.dias).toBe(3)

      const despues = await estado(marcada)
      expect(despues).toMatchObject({ estado: 'contrasena_temporal', contrasena_vencida: false })
      const faltan = new Date(despues.contrasena_vence_en!).getTime() - Date.now()
      expect(Math.abs(faltan - 7 * 86_400_000)).toBeLessThan(60_000)

      expect(await correos()).toEqual({
        [sinCorreo]: 'sin.correo@ejemplo.test',
        [conCorreo]: 'Escrito.Antes@ejemplo.test',
        [marcada]: 'marcada@ejemplo.test',
      })

      // Correrlo otra vez no cambia nada.
      const huellasAntes = await otra.db.query('select * from public.contrasenas_temporales order by persona_id')
      await otra.db.exec(relleno)
      expect((await otra.db.query('select * from public.contrasenas_temporales order by persona_id')).rows).toEqual(huellasAntes.rows)
      expect((await correos())[sinCorreo]).toBe('sin.correo@ejemplo.test')
    } finally {
      await otra.cerrar()
    }
  })
})

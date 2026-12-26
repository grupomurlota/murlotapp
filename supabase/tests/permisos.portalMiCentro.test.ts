// @vitest-environment node
/**
 * «Mi centro» (0041, RF-POR-01): qué ve un socio de su centro y quién decide de quién es un centro.
 * Todo inventado. «Hoy» es el lunes 14 de diciembre de 2026.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { IndicadoresRed } from '../../src/lib/mando/tablero'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro } from './harness'

const CORTE = '2026-12-12'
const ANTERIOR = '2026-12-05'
const TODOS = ['aves', 'postura', 'incubacion', 'sanidad', 'bitacoras']

interface Semana { corte: string; firmado: boolean; [bloque: string]: unknown }
interface MiCentro { centros: { id: string; nombre: string; bloques: string[]; semanas: Semana[] }[] }

let base: BaseDePrueba
const u: Record<string, string> = {}
const centros: Record<string, string> = {}
let org = ''
let otra = ''
let tetela = ''

const consultar = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T[]> => (await base.comoUsuario(yo, (tx) => tx.query<T>(sql, params))).rows
const codigo = (accion: Promise<unknown>): Promise<string> => accion.then(() => 'ok', (error: { code?: string }) => error.code ?? String(error))
const miCentro = async (yo: string, organizacion: string, semanas: number | null = 2) =>
  (await consultar<{ r: MiCentro }>(yo, 'select public.portal_mi_centro($1, $2) as r', [organizacion, semanas]))[0]!.r
const bloques = (cuales: string[]) => consultar(u.direccion!, 'select public.abrir_cliente($1, true, $2)', [org, cuales])
/** Cuántas filas cambió, o el código del error. */
const asignar = (yo: string, centro: CodigoCentro, socio: string | null) =>
  base
    .comoUsuario(yo, async (tx) => String((await tx.query('update public.centros set socio_id = $1 where id = $2', [socio, centros[centro]])).affectedRows))
    .catch((error: { code?: string }) => error.code ?? String(error))

async function capturar(rutina: string, centro: CodigoCentro, fecha: string, datos: Record<string, unknown>, parvada: string | null = null) {
  await base.db.query(
    `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, parvada_id, fecha, datos, capturado_en)
     select $1, $2, id, version, $3, $4::date, $5::text::jsonb, ($4 || 'T12:00:00-06:00')::timestamptz
       from public.plantillas_rutina where vigente and codigo = $6`,
    [randomUUID(), centros[centro], parvada, fecha, JSON.stringify(datos), rutina],
  )
}

beforeAll(async () => {
  base = await crearBaseDePrueba()
  await base.db.exec(`create or replace function public.hoy_mx() returns date language sql stable set search_path = '' as $$ select date '2026-12-14' $$`)
  for (const c of ['VER', 'CDMX', 'TET', 'COL'] as const) centros[c] = await base.idCentro(c)
  for (const rol of ['direccion', 'mvz', 'comercial', 'administracion', 'admin_app'] as const) u[rol] = await base.crearUsuarioDePrueba(`${rol}@ejemplo.test`, rol, null)
  u.direccion_ver = await base.crearUsuarioDePrueba('direccion.ver@ejemplo.test', 'direccion', 'VER')
  u.responsable = await base.crearUsuarioDePrueba('responsable@ejemplo.test', 'responsable_centro', 'VER')

  const alta = async (nombre: string) =>
    (await base.db.query<{ id: string }>(`insert into public.organizaciones (nombre, tipo) values ($1, 'socio_ciidenna') returning id`, [nombre])).rows[0]!.id
  org = await alta('Socio Inventado')
  otra = await alta('Otro Socio Inventado')
  const version = (await consultar<{ v: number }>(u.direccion, 'select public.publicar_aviso_privacidad($1) as v', ['Aviso de privacidad inventado para pruebas. '.repeat(6)]))[0]!.v
  await consultar(u.direccion, 'select public.cambiar_portal(true)')
  await bloques(TODOS)
  await consultar(u.direccion, 'select public.abrir_cliente($1, true, $2)', [otra, TODOS])
  for (const [quien, suya] of [['socio', org], ['otro_socio', otra]] as const) {
    u[quien] = await base.crearUsuarioDePrueba(`${quien}@ejemplo.test`, 'cliente_usuario', null, { organizacionId: suya })
    await consultar(u[quien], 'select public.portal_aceptar_aviso($1)', [version])
  }
  await asignar(u.direccion, 'VER', org)
  await asignar(u.direccion, 'TET', otra)

  await base.db.query(`update public.centros set fecha_arranque = '2026-11-28' where codigo in ('VER', 'TET', 'CDMX')`)
  const parvada = async (nombre: string, centro: CodigoCentro) =>
    (
      await base.db.query<{ id: string }>(
        `insert into public.parvadas (centro_id, codigo, fecha_nacimiento, hembras_iniciales, machos_iniciales, etapa, fecha_alta)
         values ($1, $2, '2026-01-05', 100, 10, 'reproductora', null) returning id`,
        [centros[centro], nombre],
      )
    ).rows[0]!.id
  const ver = await parvada('VER-A', 'VER')
  tetela = await parvada('TET-A', 'TET')
  const bitacora = { hembras_presentes: 100, machos_presentes: 10, total_huevo: 80, mortalidad_hembras: 1, mortalidad_machos: 0, alimento_kg: 40, comentarios: 'Comentario Interno' }
  for (const fecha of ['2026-12-01', '2026-12-08', '2026-12-09', CORTE]) await capturar('R-01', 'VER', fecha, bitacora, ver)
  await capturar('R-01', 'TET', '2026-12-08', bitacora, tetela)
  await capturar('R-14', 'VER', '2026-12-08', { km_recorridos: 12, chofer: 'Chofer Interno', destino: 'Lugar Interno' })
  await capturar('R-15', 'VER', '2026-12-08', { destino: 'Cliente Interno' })
  await capturar('R-16', 'VER', '2026-12-08', { productor: 'Productor Interno', total_piezas: 100, merma: 1 })
  await capturar('R-04', 'VER', '2026-12-08', { lote: 'Lote Interno', fecha_ingreso: '2026-11-17', fecha_nacedora: '2026-12-05', fecha_eclosion: '2026-12-08', huevos_ingresados: 120, huevos_a_nacedora: 100, nacidos_vivos: 90 })
  // Veranda firmó la semana del 12; la del 5, no.
  await capturar('R-21', 'VER', ANTERIOR, { firma: false, faltaron_rutinas: 'no' })
  for (const centro of ['VER', 'TET', 'CDMX'] as const) await capturar('R-21', centro, CORTE, { firma: true, faltaron_rutinas: 'no', comentarios: 'Comentario Interno' })
}, 120_000)
afterAll(() => base?.cerrar())

describe('portal_mi_centro()', () => {
  it('da su centro y nada más: lo mismo que el tablero de Dirección, y sin cifras la semana sin firmar', async () => {
    const red = (await consultar<{ i: IndicadoresRed }>(u.direccion!, `select public.indicadores_red('${CORTE}', 2) as i`))[0]!.i
    const { produccion: p, incubacion: i, sanidad: s, logistica } = red.centros.find((c) => c.codigo === 'VER')!.semanas.find((x) => x.corte === CORTE)!
    // Hay de dónde copiar de más.
    expect(logistica.acopio).not.toBeNull()
    expect(logistica.entregas).not.toBeNull()
    expect(p).toMatchObject({ hembras: 97, machos: 10, mortalidad: 2, postura_num: 160, postura_den: 200, alimento_kg: 80, dias_bitacora: 2, dias_posibles: 7 })
    expect(i).toMatchObject({ nacimiento_num: 90, nacimiento_den: 100 })
    // Comparación exacta: un dato de más también la hace fallar.
    expect(await miCentro(u.socio!, org)).toEqual({
      centros: [
        {
          id: centros.VER,
          nombre: 'Veranda',
          bloques: TODOS,
          semanas: [
            { corte: ANTERIOR, firmado: false, aves: null, postura: null, incubacion: null, sanidad: null, bitacoras: null },
            {
              corte: CORTE,
              firmado: true,
              aves: { hembras: p!.hembras, machos: p!.machos, mortalidad: p!.mortalidad },
              postura: { postura_num: p!.postura_num, postura_den: p!.postura_den },
              incubacion: { nacimiento_num: i!.nacimiento_num, nacimiento_den: i!.nacimiento_den },
              sanidad: { tocaban: s!.tocaban, a_tiempo: s!.a_tiempo, atrasadas: s!.atrasadas },
              bitacoras: { dias_bitacora: p!.dias_bitacora, dias_posibles: p!.dias_posibles },
            },
          ],
        },
      ],
    })
  })

  it('un bloque apagado no viene', async () => {
    try {
      for (const cual of TODOS) {
        await bloques([cual])
        const [centro] = (await miCentro(u.socio!, org)).centros
        expect(centro!.bloques).toEqual([cual])
        for (const s of centro!.semanas) expect(Object.keys(s).sort(), s.corte).toEqual(['corte', 'firmado', cual].sort())
      }
      await bloques([])
      expect((await miCentro(u.socio!, org)).centros[0]!.semanas).toEqual([{ corte: ANTERIOR, firmado: false }, { corte: CORTE, firmado: true }])
    } finally {
      await bloques(TODOS)
    }
  })

  it('lo que el centro no tiene va nulo, aunque la semana esté firmada', async () => {
    try {
      await asignar(u.direccion!, 'CDMX', org)
      const cdmx = (await miCentro(u.socio!, org, 1)).centros.find((c) => c.id === centros.CDMX)!
      expect(cdmx.semanas).toMatchObject([{ corte: CORTE, firmado: true, incubacion: null, sanidad: { tocaban: 0 } }])
    } finally {
      await asignar(u.direccion!, 'CDMX', null)
    }
  })

  it('de 1 a 12 semanas completas; la semana en curso no sale', async () => {
    expect((await miCentro(u.socio!, org, 1)).centros[0]!.semanas.map((s) => s.corte)).toEqual([CORTE])
    expect((await miCentro(u.socio!, org, 12)).centros[0]!.semanas.map((s) => s.corte)).toEqual([ANTERIOR, CORTE])
    for (const n of [0, 13, null]) expect(await codigo(miCentro(u.socio!, org, n)), String(n)).toBe('22023')
  })

  it('si llega una captura después de la firma, da la cifra nueva, igual que el tablero de Dirección', async () => {
    const de = async () => (await miCentro(u.otro_socio!, otra, 1)).centros[0]!.semanas[0]!
    expect(await de()).toMatchObject({ corte: CORTE, firmado: true, aves: { mortalidad: 1 } })
    await capturar('R-01', 'TET', '2026-12-09', { hembras_presentes: 99, machos_presentes: 10, total_huevo: 70, mortalidad_hembras: 4, mortalidad_machos: 0 }, tetela)
    expect(await de()).toMatchObject({ corte: CORTE, firmado: true, aves: { mortalidad: 5 } })
    const red = (await consultar<{ i: IndicadoresRed }>(u.direccion!, `select public.indicadores_red('${CORTE}', 1) as i`))[0]!.i
    expect(red.centros.find((c) => c.codigo === 'TET')!.semanas[0]!.produccion!.mortalidad).toBe(5)
  })

  it('al cambiar el socio de un centro, el anterior deja de verlo; uno sin centros recibe la lista vacía', async () => {
    try {
      expect(await asignar(u.direccion!, 'VER', otra)).toBe('1')
      expect(await miCentro(u.socio!, org)).toEqual({ centros: [] })
      expect((await miCentro(u.otro_socio!, otra)).centros.map((c) => c.id).sort()).toEqual([centros.TET, centros.VER].sort())
    } finally {
      await asignar(u.direccion!, 'VER', org)
    }
    expect((await miCentro(u.otro_socio!, otra)).centros.map((c) => c.id)).toEqual([centros.TET])
  })
})

describe('el socio de un centro', () => {
  it('lo cambia solo Dirección de red', async () => {
    for (const [quien, esperado] of Object.entries({ admin_app: '42501', comercial: '0', mvz: '0', administracion: '0', direccion_ver: '0', responsable: '0', socio: '0', otro_socio: '0' })) {
      expect(await asignar(u[quien]!, 'CDMX', otra), quien).toBe(esperado)
      expect(await asignar(u[quien]!, 'VER', null), quien).toBe(esperado)
    }
    expect((await base.db.query('select codigo, socio_id from public.centros where socio_id is not null order by codigo')).rows).toEqual([
      { codigo: 'TET', socio_id: otra },
      { codigo: 'VER', socio_id: org },
    ])
    expect([await asignar(u.direccion!, 'CDMX', otra), await asignar(u.direccion!, 'CDMX', null)]).toEqual(['1', '1'])
  })

  it('tampoco al dar de alta un centro; lo demás del centro lo sigue editando el Administrador de la app', async () => {
    const alta = (yo: string, socio: string | null) => codigo(consultar(yo, `insert into public.centros (codigo, nombre, socio_id) values ('COL', 'Centro Inventado', $1)`, [socio]))
    // 23505: el código ya existe; el permiso sí lo tenía.
    expect([await alta(u.admin_app!, otra), await alta(u.admin_app!, null), await alta(u.direccion!, otra)]).toEqual(['42501', '23505', '23505'])
    expect(await consultar(u.admin_app!, `update public.centros set municipio = 'Municipio Inventado', socio_id = socio_id where id = $1 returning id`, [centros.VER])).toHaveLength(1)
  })
})

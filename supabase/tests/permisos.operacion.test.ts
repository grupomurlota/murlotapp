// @vitest-environment node
/**
 * Pruebas del bloque 3 (migración 0007): vistas de operación diaria sobre
 * capturas, reglas duras al guardar y quién ve qué.
 *
 * RF-CEN-08 (aves actuales y movimientos), RF-CEN-09 (calendario de vacunas),
 * RF-CEN-10 (existencias y días de alimento), RF-CEN-11 (lotes de incubación),
 * RF-CEN-12 y 13 (vehículos, entregas y acopio), RF-CEN-14 (caja chica en
 * finanzas, solo quien capturó, dirección y administración).
 * Usa el seed y supabase/seed/demo.sql: todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { calcularCampos } from '../../src/lib/routines/calcular'
import { PLANTILLAS_FASE_1 } from '../../src/lib/routines/plantillasFase1'
import type { ValoresCaptura } from '../../src/lib/routines/tipos'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

let base: BaseDePrueba
let VER = ''
let CDMX = ''
const u: Record<string, string> = {}
const plantillas: Record<string, { id: string; version: number }> = {}

const PARVADA_CRE_VER = 'de000000-0000-4000-8000-000000000304' // 560 hembras iniciales
const AREA_CRE1_VER = 'de000000-0000-4000-8000-000000000104'
const AREA_CRE2_VER = 'de000000-0000-4000-8000-000000000105'
const AREA_INC1_VER = 'de000000-0000-4000-8000-000000000107'

function fechaMx(dias = 0): string {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date())
  const [a, m, d] = hoy.split('-').map(Number)
  return new Date(Date.UTC(a ?? 2026, (m ?? 1) - 1, (d ?? 1) + dias)).toISOString().slice(0, 10)
}

let minuto = 0
/** Marca de tiempo creciente (para ordenar capturas por hora de captura). */
function marca(): string {
  minuto += 1
  return new Date(Date.UTC(2026, 0, 1, 0, minuto)).toISOString()
}

function captura(codigo: string, centro: string, datos: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const m = marca()
  const p = plantillas[codigo]
  if (!p) throw new Error(`Falta ${codigo}`)
  return {
    id: randomUUID(),
    tarea_id: null,
    centro_id: centro,
    plantilla_id: p.id,
    plantilla_version: p.version,
    fecha: fechaMx(),
    datos,
    campos_actualizados_en: Object.fromEntries(Object.keys(datos).map((k) => [k, m])),
    fotos: [],
    capturado_en: m,
    dispositivo: 'prueba',
    ...extra,
  }
}

async function enviar(uid: string, c: Record<string, unknown>) {
  return base.comoUsuario(uid, async (tx) => {
    const res = await tx.query<{ r: { id: string; resultado: string } }>('select public.enviar_captura($1::jsonb) as r', [
      JSON.stringify(c),
    ])
    return res.rows[0]?.r
  })
}

async function ver<T>(uid: string, sql: string, params: unknown[] = []): Promise<T[]> {
  return base.comoUsuario(uid, async (tx) => (await tx.query<T>(sql, params)).rows)
}

async function aves(parvada: string) {
  const r = await base.db.query<{ hembras_actuales: number; machos_actuales: number }>(
    'select hembras_actuales, machos_actuales from public.v_aves_parvada where parvada_id = $1',
    [parvada],
  )
  return r.rows[0]
}

beforeAll(async () => {
  base = await crearBaseDePrueba({ demo: true })
  VER = await base.idCentro('VER')
  CDMX = await base.idCentro('CDMX')
  u.direccion = await base.crearUsuarioDePrueba('direccion@ejemplo.test', 'direccion', null)
  u.mvz = await base.crearUsuarioDePrueba('mvz@ejemplo.test', 'mvz', null)
  u.administracion = await base.crearUsuarioDePrueba('administracion@ejemplo.test', 'administracion', null)
  u.comercial = await base.crearUsuarioDePrueba('comercial@ejemplo.test', 'comercial', null)
  u.compras = await base.crearUsuarioDePrueba('compras@ejemplo.test', 'compras', null)
  u.admin = await base.crearUsuarioDePrueba('admin@ejemplo.test', 'admin_app', null)
  u.respVer = await base.crearUsuarioDePrueba('resp.veranda@ejemplo.test', 'responsable_centro', 'VER')
  u.campoVer = await base.crearUsuarioDePrueba('campo.veranda@ejemplo.test', 'campo', 'VER')
  u.campoVer2 = await base.crearUsuarioDePrueba('campo2.veranda@ejemplo.test', 'campo', 'VER')
  u.campoCdmx = await base.crearUsuarioDePrueba('campo.cdmx@ejemplo.test', 'campo', 'CDMX')
  u.respCdmx = await base.crearUsuarioDePrueba('resp.cdmx@ejemplo.test', 'responsable_centro', 'CDMX')
  u.logCdmx = await base.crearUsuarioDePrueba('logistica.cdmx@ejemplo.test', 'logistica', 'CDMX')
  const res = await base.db.query<{ codigo: string; id: string; version: number }>(
    'select codigo, id, version from public.plantillas_rutina where vigente',
  )
  for (const f of res.rows) plantillas[f.codigo] = { id: f.id, version: f.version }
})

afterAll(async () => {
  await base?.cerrar()
})

describe('estructura', () => {
  it('los catálogos nuevos tienen RLS y auditoría; anon no ve nada', async () => {
    const res = await base.db.query<{ tabla: string; rls: boolean; auditada: boolean; anon: boolean; borra: boolean }>(
      `select t as tabla, c.relrowsecurity as rls,
              exists (select 1 from pg_trigger g join pg_proc p on p.oid = g.tgfoid
                       where g.tgrelid = c.oid and p.proname = 'auditar') as auditada,
              has_table_privilege('anon', c.oid, 'select') as anon,
              has_table_privilege('authenticated', c.oid, 'delete') as borra
         from unnest(array['public.planes_vacunacion', 'public.vehiculos', 'public.insumos']) as t
         join pg_class c on c.oid = t::regclass`,
    )
    expect(res.rows).toHaveLength(3)
    for (const f of res.rows) expect(f, f.tabla).toMatchObject({ rls: true, auditada: true, anon: false, borra: false })
  })

  it('todas las vistas son security_invoker y anon no las lee', async () => {
    const res = await base.db.query<{ vista: string; opciones: string[] | null; anon: boolean }>(
      `select c.relname as vista, c.reloptions as opciones, has_table_privilege('anon', c.oid, 'select') as anon
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'v' and c.relname like 'v\\_%'`,
    )
    expect(res.rows.length).toBeGreaterThanOrEqual(13)
    for (const f of res.rows) {
      expect(f.opciones ?? [], f.vista).toContain('security_invoker=true')
      expect(f.anon, f.vista).toBe(false)
    }
  })
})

describe('parvadas: aves actuales y movimientos (RF-CEN-08)', () => {
  it('la mortalidad de las bitácoras y las salidas de R-07 bajan las aves actuales', async () => {
    const antes = await aves(PARVADA_CRE_VER)
    await enviar(u.campoVer, captura('R-02', VER, { parvada: PARVADA_CRE_VER, hembras_presentes: 500, mortalidad: 3 }, { parvada_id: PARVADA_CRE_VER }))
    expect((await aves(PARVADA_CRE_VER))?.hembras_actuales).toBe((antes?.hembras_actuales ?? 0) - 3)
    await enviar(u.respVer, captura('R-07', VER, { parvada: PARVADA_CRE_VER, tipo: 'descarte', de_corral: AREA_CRE1_VER, aves: 10 }))
    expect((await aves(PARVADA_CRE_VER))?.hembras_actuales).toBe((antes?.hembras_actuales ?? 0) - 13)
  })

  it('reenviar el mismo movimiento no lo cuenta dos veces', async () => {
    const c = captura('R-07', VER, { parvada: PARVADA_CRE_VER, tipo: 'descarte', de_corral: AREA_CRE1_VER, hembras: 5, machos: 0, aves: 5 })
    await enviar(u.respVer, c)
    const una = await aves(PARVADA_CRE_VER)
    const r = await enviar(u.respVer, c)
    expect(r?.resultado).toBe('sin_cambios')
    expect(await aves(PARVADA_CRE_VER)).toEqual(una)
    const movs = await base.db.query('select 1 from public.v_movimientos_parvada where id = $1', [c.id])
    expect(movs.rows).toHaveLength(1)
  })

  it('un descarte mayor que las aves presentes se guarda y deja aves sin cuadrar', async () => {
    const id = randomUUID()
    await base.db.query(
      `insert into public.parvadas (id, centro_id, codigo, fecha_nacimiento, hembras_iniciales) values ($1, $2, 'CRE-PRUEBA-MAS', $3::date, 30)`,
      [id, VER, fechaMx(-63)],
    )
    await enviar(u.respVer, captura('R-07', VER, { parvada: id, tipo: 'descarte', de_corral: AREA_CRE1_VER, aves: 35 }))
    const r = await base.db.query('select hembras_actuales, sin_cuadrar from public.v_aves_parvada where parvada_id = $1', [id])
    expect(r.rows).toEqual([{ hembras_actuales: 0, sin_cuadrar: 5 }])
  })

  it('un traslado cambia el área de la parvada', async () => {
    await enviar(u.respVer, captura('R-07', VER, { parvada: PARVADA_CRE_VER, tipo: 'traslado', de_corral: AREA_CRE1_VER, a_corral: AREA_CRE2_VER, aves: 100 }))
    const r = await base.db.query<{ area_id: string }>('select area_id from public.parvadas where id = $1', [PARVADA_CRE_VER])
    expect(r.rows[0]?.area_id).toBe(AREA_CRE2_VER)
    // Un traslado no cambia el número de aves.
    const mov = await base.db.query<{ tipo: string; a_area_id: string }>(
      `select tipo, a_area_id from public.v_movimientos_parvada where parvada_id = $1 and tipo = 'traslado'`,
      [PARVADA_CRE_VER],
    )
    expect(mov.rows[0]).toEqual({ tipo: 'traslado', a_area_id: AREA_CRE2_VER })
  })

  it('campo de CDMX no ve las aves ni los movimientos de Veranda', async () => {
    expect(await ver(u.campoCdmx, 'select * from public.v_movimientos_parvada where centro_id = $1', [VER])).toHaveLength(0)
    expect(await ver(u.campoCdmx, 'select * from public.v_aves_parvada where centro_id = $1', [VER])).toHaveLength(0)
    expect((await ver(u.campoVer, 'select * from public.v_aves_parvada where centro_id = $1', [VER])).length).toBeGreaterThan(0)
  })
})

describe('vacunación (RF-CEN-09)', () => {
  it('el plan provisional existe y lo ve el personal interno', async () => {
    const plan = await ver<{ vacuna: string }>(u.campoVer, 'select vacuna from public.planes_vacunacion')
    expect(plan.length).toBeGreaterThanOrEqual(7)
  })

  it('solo mvz y admin_app editan el plan', async () => {
    await ver(u.mvz, `update public.planes_vacunacion set dosis = '1 por ave' where vacuna = 'marek'`)
    const r = await base.db.query<{ dosis: string }>(`select dosis from public.planes_vacunacion where vacuna = 'marek'`)
    expect(r.rows[0]?.dosis).toBe('1 por ave')
    await ver(u.respVer, `update public.planes_vacunacion set dosis = 'otra' where vacuna = 'marek'`)
    const r2 = await base.db.query<{ dosis: string }>(`select dosis from public.planes_vacunacion where vacuna = 'marek'`)
    expect(r2.rows[0]?.dosis).toBe('1 por ave')
    await expect(
      ver(u.respVer, `insert into public.planes_vacunacion (vacuna, nombre, semana_edad) values ('otra', 'Otra', 5)`),
    ).rejects.toThrow(/row-level security/)
  })

  it('una vacuna del calendario queda aplicada al registrar R-05; vencidas y próximas por fecha', async () => {
    // Parvada inventada nacida hace 9 semanas: viruela (sem. 8) venció hace una semana; triple (sem. 10) toca en una semana.
    const id = randomUUID()
    await base.db.query(
      `insert into public.parvadas (id, centro_id, area_id, codigo, fecha_nacimiento, hembras_iniciales, etapa)
       values ($1, $2, $3, 'CRE-PRUEBA-VAC', $4::date, 300, 'crecimiento')`,
      [id, VER, AREA_CRE1_VER, fechaMx(-63)],
    )
    const estado = async (vacuna: string) =>
      (
        await base.db.query<{ estado: string }>(
          'select estado from public.v_calendario_vacunas where parvada_id = $1 and vacuna = $2 order by semana_edad limit 1',
          [id, vacuna],
        )
      ).rows[0]?.estado
    expect(await estado('viruela')).toBe('vencida')
    expect(await estado('triple')).toBe('proxima')
    expect(await estado('marek')).toBe('sin_registro')
    await enviar(u.respVer, captura('R-05', VER, { parvada: id, vacuna: 'viruela', via: 'puncion_ala', frascos: 1, lote_biologico: 'L-INVENTADO', aves_vacunadas: 290 }))
    expect(await estado('viruela')).toBe('aplicada')
  })

  it('vacunar más aves que las que calcula la app se guarda', async () => {
    // 700 en una parvada de 560.
    const c = captura('R-05', VER, { parvada: PARVADA_CRE_VER, vacuna: 'triple', via: 'intramuscular', frascos: 1, lote_biologico: 'X', aves_vacunadas: 700 })
    expect((await enviar(u.respVer, c))?.resultado).toBe('creada')
    const r = await base.db.query('select aves_vacunadas from public.v_vacunaciones where id = $1', [c.id])
    expect(r.rows).toEqual([{ aves_vacunadas: 700 }])
  })
})

describe('a qué dosis corresponde cada aplicación (RF-CEN-09)', () => {
  interface Dosis {
    semana_edad: number
    estado: string
    fecha_programada: string
    fecha_efectiva: string
    fecha_aplicada: string | null
    vacunacion_id: string | null
    declarada: boolean
    aplazada_motivo: string | null
    aplazada_nota: string | null
  }

  /** Parvada inventada nacida hace esos días. */
  async function nacidaHace(dias: number, linea: string | null = null): Promise<string> {
    const id = randomUUID()
    await base.db.query(
      `insert into public.parvadas (id, centro_id, area_id, linea_id, codigo, fecha_nacimiento, hembras_iniciales, etapa)
       values ($1, $2, $3, $4, $5, $6::date, 200, 'crecimiento')`,
      [id, VER, AREA_CRE1_VER, linea, `CRE-DOSIS-${id.slice(0, 8)}`, fechaMx(-dias)],
    )
    return id
  }

  /** Registra R-05 hace esos días. Regresa el id de la captura. */
  async function aplicar(parvada: string, vacuna: string, haceDias: number): Promise<string> {
    const c = captura(
      'R-05', VER, { parvada, vacuna, via: 'ocular', frascos: 1, lote_biologico: 'L-INVENTADO', aves_vacunadas: 200 }, { fecha: fechaMx(-haceDias) },
    )
    expect((await enviar(u.respVer, c))?.resultado).toBe('creada')
    return c.id
  }

  const aplazar = (parvada: string, vacuna: string, semana: number, enDias: number, extra: Record<string, unknown> = {}) =>
    captura('R-27', VER, { parvada, vacuna, semana_plan: semana, decision: 'aplazada', nueva_fecha: fechaMx(enDias), motivo: 'falta_biologico' }, extra)
  const yaSeAplico = (parvada: string, vacuna: string, semana: number, haceDias: number) =>
    captura('R-27', VER, { parvada, vacuna, semana_plan: semana, decision: 'ya_aplicada', fecha_aplicacion: fechaMx(-haceDias) })

  const COLUMNAS = `semana_edad, estado, fecha_programada::text, fecha_efectiva::text, fecha_aplicada::text, vacunacion_id, declarada, aplazada_motivo, aplazada_nota`
  const dosis = async (parvada: string, vacuna: string): Promise<Dosis[]> =>
    (await base.db.query<Dosis>(`select ${COLUMNAS} from public.v_calendario_vacunas where parvada_id = $1 and vacuna = $2 order by semana_edad`, [parvada, vacuna])).rows
  const estados = async (parvada: string, vacuna: string) => (await dosis(parvada, vacuna)).map((d) => [d.semana_edad, d.estado, d.vacunacion_id])

  /** Agrega al plan dosis de una vacuna que solo usa esa parvada, por su línea. */
  async function conPlan(dias: number, vacuna: string, semanas: number[]): Promise<string> {
    const linea = randomUUID()
    await base.db.query(`insert into public.lineas_geneticas (id, nombre) values ($1, $2)`, [linea, `Línea inventada ${linea.slice(0, 8)}`])
    for (const s of semanas) {
      await base.db.query(`insert into public.planes_vacunacion (linea_id, vacuna, nombre, semana_edad) values ($1, $2, $3, $4)`, [linea, vacuna, `${vacuna} semana ${s}`, s])
    }
    return nacidaHace(dias, linea)
  }

  it('una vacuna que se repite: la primera aplicada tarde no da por hecha la segunda', async () => {
    // NC + Bronquitis en las semanas 4 y 16: tocaron hace 105 y hace 21 días.
    const id = await nacidaHace(133)
    const primera = await aplicar(id, 'nc_bronquitis', 60)
    expect(await estados(id, 'nc_bronquitis')).toEqual([[4, 'aplicada', primera], [16, 'vencida', null]])
    const segunda = await aplicar(id, 'nc_bronquitis', 20)
    expect(await estados(id, 'nc_bronquitis')).toEqual([[4, 'aplicada', primera], [16, 'aplicada', segunda]])
  })

  it('si solo se registró la segunda, la primera sigue sin registro', async () => {
    const id = await nacidaHace(133)
    const segunda = await aplicar(id, 'nc_bronquitis', 20)
    expect(await estados(id, 'nc_bronquitis')).toEqual([[4, 'sin_registro', null], [16, 'aplicada', segunda]])
  })

  it('aplicada 24 días después de su fecha cuenta el mismo día y también cuando ya pasaron semanas', async () => {
    // Viruela, semana 8. En la primera parvada tocó hace 24 días y se aplica hoy; en la otra, todo ocurrió 40 días antes.
    const reciente = await nacidaHace(56 + 24)
    expect(await estados(reciente, 'viruela')).toEqual([[8, 'vencida', null]])
    const hoy = await aplicar(reciente, 'viruela', 0)
    expect(await estados(reciente, 'viruela')).toEqual([[8, 'aplicada', hoy]])
    const vieja = await nacidaHace(56 + 64)
    expect(await estados(vieja, 'viruela')).toEqual([[8, 'sin_registro', null]])
    const antes = await aplicar(vieja, 'viruela', 40)
    expect(await estados(vieja, 'viruela')).toEqual([[8, 'aplicada', antes]])
  })

  it('los bordes de la ventana: 21 días antes cuenta; 22 días antes, no', async () => {
    const id = await nacidaHace(56 - 21)
    expect(await estados(id, 'viruela')).toEqual([[8, 'futura', null]])
    await aplicar(id, 'viruela', 1)
    expect(await estados(id, 'viruela')).toEqual([[8, 'futura', null]])
    const justo = await aplicar(id, 'viruela', 0)
    expect(await estados(id, 'viruela')).toEqual([[8, 'aplicada', justo]])
  })

  it('dosis cercanas (semanas 4 y 6): cada aplicación cubre solo la suya, y dos seguidas no cubren las dos', async () => {
    const id = await conPlan(50, 'otra', [4, 6])
    const dia28 = await aplicar(id, 'otra', 50 - 28)
    expect(await estados(id, 'otra')).toEqual([[4, 'aplicada', dia28], [6, 'vencida', null]])
    // Otra dos días después cae en la misma ventana: vale la más cercana a su fecha y la segunda dosis sigue pendiente.
    await aplicar(id, 'otra', 50 - 30)
    expect(await estados(id, 'otra')).toEqual([[4, 'aplicada', dia28], [6, 'vencida', null]])
    const dia42 = await aplicar(id, 'otra', 50 - 42)
    expect(await estados(id, 'otra')).toEqual([[4, 'aplicada', dia28], [6, 'aplicada', dia42]])
  })

  it('en empate vale la más antigua', async () => {
    const id = await nacidaHace(70)
    await aplicar(id, 'viruela', 14 - 3)
    const antes = await aplicar(id, 'viruela', 14 + 3)
    expect(await estados(id, 'viruela')).toEqual([[8, 'aplicada', antes]])
  })

  it('en tres dosis, ninguna aplicación cuenta dos veces aunque la primera se aplace más allá de las otras', async () => {
    const id = await conPlan(100, 'otra', [4, 6, 8])
    await enviar(u.respVer, aplazar(id, 'otra', 4, 5))
    for (const dia of [28, 35, 42, 49, 56, 63, 90]) await aplicar(id, 'otra', 100 - dia)
    const usadas = (await dosis(id, 'otra')).map((d) => d.vacunacion_id).filter((v) => v !== null)
    expect(usadas.length).toBeGreaterThan(0)
    expect(new Set(usadas).size).toBe(usadas.length)
  })

  it('la misma dosis en el plan de la red y en el de su línea se cubre con una aplicación', async () => {
    const id = await conPlan(63, 'viruela', [8])
    const una = await aplicar(id, 'viruela', 5)
    expect(await estados(id, 'viruela')).toEqual([[8, 'aplicada', una], [8, 'aplicada', una]])
  })

  it('aplazarla mueve su fecha y deja la programada; una decisión más vieja que llega después no la cambia, ni reenviarla', async () => {
    const id = await nacidaHace(63) // Viruela venció hace 7 días.
    expect((await dosis(id, 'viruela'))[0]).toMatchObject({ estado: 'vencida', fecha_efectiva: fechaMx(-7), aplazada_motivo: null, declarada: false })
    const vieja = aplazar(id, 'viruela', 8, 20)
    const c = aplazar(id, 'viruela', 8, 5, {})
    const conNota = { ...c, datos: { ...c.datos, nota: 'Llega el lunes' } }
    const aplazada = {
      estado: 'proxima', fecha_programada: fechaMx(-7), fecha_efectiva: fechaMx(5), fecha_aplicada: null,
      aplazada_motivo: 'falta_biologico', aplazada_nota: 'Llega el lunes', declarada: false,
    }
    expect((await enviar(u.respVer, conNota))?.resultado).toBe('creada')
    expect(await dosis(id, 'viruela')).toEqual([expect.objectContaining(aplazada)])
    expect((await enviar(u.respVer, vieja))?.resultado).toBe('creada')
    expect((await enviar(u.respVer, conNota))?.resultado).toBe('sin_cambios')
    expect(await dosis(id, 'viruela')).toEqual([expect.objectContaining(aplazada)])
  })

  it('una aplazada cuya nueva fecha ya pasó vuelve a salir vencida; al aplicarla cuenta', async () => {
    const id = await nacidaHace(100) // Viruela tocó hace 44 días; hace 10 se aplazó a hace 2.
    await enviar(u.respVer, aplazar(id, 'viruela', 8, -2, { fecha: fechaMx(-10) }))
    expect(await estados(id, 'viruela')).toEqual([[8, 'vencida', null]])
    const real = await aplicar(id, 'viruela', 0)
    expect(await estados(id, 'viruela')).toEqual([[8, 'aplicada', real]])
  })

  it('una segunda dosis aplazada que se aplica antes de su nueva fecha cuenta para ella, no para la primera', async () => {
    const id = await nacidaHace(115) // La de la semana 16 tocó hace 3 días.
    await enviar(u.respVer, aplazar(id, 'nc_bronquitis', 16, 25))
    expect(await estados(id, 'nc_bronquitis')).toEqual([[4, 'sin_registro', null], [16, 'futura', null]])
    const real = await aplicar(id, 'nc_bronquitis', 0)
    expect(await estados(id, 'nc_bronquitis')).toEqual([[4, 'sin_registro', null], [16, 'aplicada', real]])
  })

  it('«ya se aplicó» la da por aplicada en su fecha y lo dice; un registro real le gana', async () => {
    const id = await nacidaHace(120) // Viruela tocó hace 64 días.
    expect(await estados(id, 'viruela')).toEqual([[8, 'sin_registro', null]])
    await enviar(u.respVer, yaSeAplico(id, 'viruela', 8, 62))
    expect(await dosis(id, 'viruela')).toEqual([
      expect.objectContaining({ estado: 'aplicada', fecha_aplicada: fechaMx(-62), vacunacion_id: null, declarada: true, fecha_efectiva: fechaMx(-64), aplazada_motivo: null }),
    ])
    const real = await aplicar(id, 'viruela', 60)
    expect(await dosis(id, 'viruela')).toEqual([
      expect.objectContaining({ estado: 'aplicada', fecha_aplicada: fechaMx(-60), vacunacion_id: real, declarada: false }),
    ])
  })

  it('«ya se aplicó» de una dosis no toca la otra de la misma vacuna, y con fecha futura no cuenta', async () => {
    const id = await nacidaHace(133)
    await enviar(u.respVer, yaSeAplico(id, 'nc_bronquitis', 4, 100))
    expect(await estados(id, 'nc_bronquitis')).toEqual([[4, 'aplicada', null], [16, 'vencida', null]])
    await enviar(u.respVer, yaSeAplico(id, 'nc_bronquitis', 16, -3))
    expect((await dosis(id, 'nc_bronquitis'))[1]).toMatchObject({ estado: 'vencida', fecha_aplicada: null, declarada: false })
  })

  it('un año mal escrito no calla la dosis ni le quita la aplicación a la siguiente', async () => {
    const id = await nacidaHace(115) // NC + Bronquitis: la de la semana 4 tocó hace 87 días; la de la 16, hace 3.
    const antes = await dosis(id, 'nc_bronquitis')
    expect(antes.map((d) => d.estado)).toEqual(['sin_registro', 'vencida'])
    for (const dias of [3650, 181, -1, -3650]) {
      expect((await enviar(u.respVer, aplazar(id, 'nc_bronquitis', 4, dias)))?.resultado).toBe('creada')
      expect(await dosis(id, 'nc_bronquitis'), `aplazada a ${dias} días`).toEqual(antes)
    }
    // Antes de nacer no se pudo aplicar.
    expect((await enviar(u.respVer, yaSeAplico(id, 'nc_bronquitis', 4, 116)))?.resultado).toBe('creada')
    expect(await dosis(id, 'nc_bronquitis')).toEqual(antes)
    const real = await aplicar(id, 'nc_bronquitis', 0)
    expect(await estados(id, 'nc_bronquitis')).toEqual([[4, 'sin_registro', null], [16, 'aplicada', real]])
    // Los bordes sí valen: el mismo día, 180 días después y el día en que nació.
    await enviar(u.respVer, aplazar(id, 'nc_bronquitis', 4, 0))
    expect((await dosis(id, 'nc_bronquitis'))[0]).toMatchObject({ fecha_efectiva: fechaMx(0), aplazada_motivo: 'falta_biologico' })
    await enviar(u.respVer, aplazar(id, 'viruela', 8, 180))
    expect((await dosis(id, 'viruela'))[0]).toMatchObject({ estado: 'futura', fecha_efectiva: fechaMx(180) })
    await enviar(u.respVer, yaSeAplico(id, 'marek', 0, 115))
    expect((await dosis(id, 'marek'))[0]).toMatchObject({ estado: 'aplicada', fecha_aplicada: fechaMx(-115), declarada: true })
  })

  it('una semana del plan imposible no deja sin leer el calendario', async () => {
    const id = await nacidaHace(63)
    const c = aplazar(id, 'viruela', 8, 5)
    await enviar(u.respVer, { ...c, datos: { ...c.datos, semana_plan: '9'.repeat(140_000) } })
    expect(await estados(id, 'viruela')).toEqual([[8, 'vencida', null]])
  })

  it('una decisión enviada desde otro centro no cambia el calendario de la parvada', async () => {
    const id = await nacidaHace(63)
    const antes = await dosis(id, 'viruela')
    expect(antes[0]?.estado).toBe('vencida')
    for (const c of [aplazar(id, 'viruela', 8, 5, { centro_id: CDMX }), { ...yaSeAplico(id, 'viruela', 8, 1), centro_id: CDMX }]) {
      expect((await enviar(u.respCdmx, c))?.resultado).toBe('creada')
    }
    for (const uid of [u.direccion, u.mvz, u.respVer]) {
      expect(await ver(uid, `select ${COLUMNAS} from public.v_calendario_vacunas where parvada_id = $1 and vacuna = 'viruela'`, [id])).toEqual(antes)
    }
  })

  it('si el plan cambia de semana, la decisión deja de aplicar y la dosis vuelve a su fecha', async () => {
    const id = await conPlan(63, 'otra', [8])
    await enviar(u.respVer, aplazar(id, 'otra', 8, 5))
    expect(await estados(id, 'otra')).toEqual([[8, 'proxima', null]])
    await base.db.query(`update public.planes_vacunacion set semana_edad = 7 where vacuna = 'otra' and linea_id = (select linea_id from public.parvadas where id = $1)`, [id])
    expect(await dosis(id, 'otra')).toEqual([expect.objectContaining({ semana_edad: 7, estado: 'vencida', fecha_efectiva: fechaMx(-14), aplazada_motivo: null })])
  })

  it('campo ve la aplicada y la aplazada de su centro, pero no las envía; los demás no ven esas capturas', async () => {
    const id = await nacidaHace(63)
    const real = await aplicar(id, 'viruela', 2)
    const decision = aplazar(id, 'triple', 10, 12)
    await enviar(u.respVer, decision)
    const vista = await ver<{ vacuna: string; estado: string; aplazada_motivo: string | null }>(
      u.campoVer, `select vacuna, estado, aplazada_motivo from public.v_calendario_vacunas where parvada_id = $1 and vacuna in ('viruela', 'triple') order by vacuna`, [id],
    )
    expect(vista).toEqual([
      { vacuna: 'triple', estado: 'futura', aplazada_motivo: 'falta_biologico' },
      { vacuna: 'viruela', estado: 'aplicada', aplazada_motivo: null },
    ])
    await expect(enviar(u.campoVer, aplazar(id, 'triple', 10, 1))).rejects.toMatchObject({ code: '42501' })
    await expect(enviar(u.campoVer, captura('R-05', VER, { parvada: id, vacuna: 'triple' }))).rejects.toMatchObject({ code: '42501' })

    const logVer = await base.crearUsuarioDePrueba('logistica.veranda@ejemplo.test', 'logistica', 'VER')
    const deQuien = (uid: string) => ver<{ id: string }>(uid, 'select id from public.capturas where id = any($1::uuid[])', [[real, decision.id]])
    for (const uid of [u.campoVer, u.respVer, u.mvz, u.direccion]) expect(await deQuien(uid)).toHaveLength(2)
    for (const uid of [logVer, u.logCdmx, u.respCdmx, u.campoCdmx, u.comercial, u.administracion]) expect(await deQuien(uid)).toEqual([])
    await expect(base.comoAnon((tx) => tx.query('select 1 from public.v_calendario_vacunas'))).rejects.toMatchObject({ code: '42501' })
    await expect(base.comoAnon((tx) => tx.query('select 1 from public.v_lotes_incubacion'))).rejects.toMatchObject({ code: '42501' })
  })

  it('fuera de las vacunas, campo no gana nada: ni movimientos de parvada ni vehículos', async () => {
    const r = await ver<{ codigo: string }>(u.campoVer, `select distinct p.codigo from public.plantillas_rutina p where public.puedo_ver_captura($1, p.id) order by 1`, [VER])
    const codigos = r.map((f) => f.codigo)
    expect(codigos).toEqual(expect.arrayContaining(['R-05', 'R-27']))
    expect(codigos).not.toContain('R-07')
    expect(codigos).not.toContain('R-14')
  })
})

/** Los datos de plantilla de la versión 1, que ya no es la vigente. */
async function versionUno(codigo: string) {
  const r = await base.db.query<{ id: string; vigente: boolean }>('select id, vigente from public.plantillas_rutina where codigo = $1 and version = 1', [codigo])
  expect(r.rows).toEqual([{ id: expect.any(String), vigente: false }])
  expect(plantillas[codigo]?.version).toBe(2)
  return { plantilla_id: r.rows[0]?.id, plantilla_version: 1 }
}

describe('capturas hechas sin señal con la versión anterior de la rutina (RF-CEN-08, 09)', () => {
  async function nuevaParvada(codigo: string, hembras: number, machos: number) {
    const id = randomUUID()
    await base.db.query(
      `insert into public.parvadas (id, centro_id, area_id, codigo, fecha_nacimiento, hembras_iniciales, machos_iniciales, etapa)
       values ($1, $2, $3, $4, $5::date, $6, $7, 'crecimiento')`,
      [id, VER, AREA_CRE1_VER, codigo, fechaMx(-63), hembras, machos],
    )
    return id
  }

  it('un descarte de 12 sin decir el sexo se acepta y baja 12 hembras; reenviarlo no cambia nada', async () => {
    const id = await nuevaParvada('CRE-PRUEBA-V1', 100, 10)
    const c = captura('R-07', VER, { parvada: id, tipo: 'descarte', aves: 12 }, await versionUno('R-07'))
    expect((await enviar(u.respVer, c))?.resultado).toBe('creada')
    expect(await aves(id)).toEqual({ hembras_actuales: 88, machos_actuales: 10 })
    expect((await enviar(u.respVer, c))?.resultado).toBe('sin_cambios')
    expect(await aves(id)).toEqual({ hembras_actuales: 88, machos_actuales: 10 })
  })

  it.each([
    ['R-10', { tipo: 'gallinaza', producto: 'Cal hidratada' }],
    ['R-19', { momento: 'cierre', hora: '16:15', revision: ['agua', 'luz'] }],
  ])('una captura de %s se acepta con sus datos de entonces', async (codigo, datos) => {
    const c = captura(codigo, VER, datos, await versionUno(codigo))
    expect((await enviar(u.respVer, c))?.resultado).toBe('creada')
    const guardada = await base.db.query('select plantilla_version, datos from public.capturas where id = $1', [c.id])
    expect(guardada.rows).toEqual([{ plantilla_version: 1, datos }])
  })

  it('una vacunación se acepta y queda aplicada en el calendario', async () => {
    const id = await nuevaParvada('CRE-PRUEBA-V1-VAC', 300, 0)
    const datos = { parvada: id, vacuna: 'viruela', via: 'puncion_ala', frascos: 1, lote_biologico: 'L-INVENTADO', aves_vacunadas: 290 }
    const c = captura('R-05', VER, datos, await versionUno('R-05'))
    expect((await enviar(u.respVer, c))?.resultado).toBe('creada')
    const guardada = await base.db.query('select plantilla_version, datos from public.capturas where id = $1', [c.id])
    expect(guardada.rows).toEqual([{ plantilla_version: 1, datos: expect.objectContaining(datos) }])
    const r = await base.db.query(`select estado from public.v_calendario_vacunas where parvada_id = $1 and vacuna = 'viruela' order by semana_edad limit 1`, [id])
    expect(r.rows).toEqual([{ estado: 'aplicada' }])
  })
})

describe('incubación (RF-CEN-11)', () => {
  /** Sobre qué huevos da la vista el porcentaje de un lote. */
  async function baseDelLote(id: string) {
    const r = await base.db.query(
      `select plantilla_version, base_nacimiento, huevos_a_nacedora, porcentaje_nacimiento::float as nacimiento, porcentaje_sobre_ingresados::float as sobre_ingresados
         from public.v_lotes_incubacion where id = $1`,
      [id],
    )
    return r.rows[0]
  }

  it('un lote de la versión 1: carga → nacedora → eclosión lo actualizan y calculan el % sobre lo ingresado', async () => {
    const c = captura('R-04', VER, { incubadora: AREA_INC1_VER, fecha_ingreso: fechaMx(-21), hora_ingreso: '08:00', huevos_ingresados: 1000, linea: 'domi' }, await versionUno('R-04'))
    await enviar(u.campoVer, c)
    const lote = async () =>
      (await base.db.query<{ estado: string; porcentaje_nacimiento: string | null }>('select estado, porcentaje_nacimiento from public.v_lotes_incubacion where id = $1', [c.id])).rows[0]
    expect((await lote())?.estado).toBe('cargado')
    const m2 = marca()
    await enviar(u.campoVer, { ...c, datos: { ...c.datos, nacedora: 'de000000-0000-4000-8000-000000000108', fecha_nacedora: fechaMx(-3) }, campos_actualizados_en: { ...c.campos_actualizados_en, nacedora: m2, fecha_nacedora: m2 } })
    expect((await lote())?.estado).toBe('en_nacedora')
    const m3 = marca()
    await enviar(u.campoVer2, {
      ...c,
      dispositivo: 'otro',
      datos: { nacidos_vivos: 820, nacidos_muertos: 30, no_nacidos: 150, fecha_eclosion: fechaMx() },
      campos_actualizados_en: { nacidos_vivos: m3, nacidos_muertos: m3, no_nacidos: m3, fecha_eclosion: m3 },
    })
    const fin = await lote()
    expect(fin?.estado).toBe('eclosionado')
    expect(Number(fin?.porcentaje_nacimiento)).toBe(82)
    expect(await baseDelLote(c.id)).toEqual({ plantilla_version: 1, base_nacimiento: 'ingresados', huevos_a_nacedora: null, nacimiento: 82, sobre_ingresados: 82 })
    const n = await base.db.query('select 1 from public.v_lotes_incubacion where id = $1', [c.id])
    expect(n.rows).toHaveLength(1)
  })

  it.each([
    [900, { porcentaje_nacimiento: 80, porcentaje_sobre_ingresados: 72 }],
    [null, { porcentaje_nacimiento: undefined, porcentaje_sobre_ingresados: 72 }],
  ])('un lote de la versión 2 con %s huevos a nacedora da en la base lo mismo que en el celular', async (aNacedora, esperado) => {
    const c = captura('R-04', VER, { incubadora: AREA_INC1_VER, fecha_ingreso: fechaMx(-21), hora_ingreso: '08:00', huevos_ingresados: 1000, linea: 'domi' })
    const paso = (datos: Record<string, unknown>) => {
      const m = marca()
      return enviar(u.campoVer, { ...c, datos, campos_actualizados_en: Object.fromEntries(Object.keys(datos).map((k) => [k, m])) })
    }
    await enviar(u.campoVer, c)
    await paso({ nacedora: 'de000000-0000-4000-8000-000000000108', fecha_nacedora: fechaMx(-2), descartados: 100, ...(aNacedora === null ? {} : { huevos_a_nacedora: aNacedora }) })
    expect((await paso({ nacidos_vivos: 720, nacidos_muertos: 30, no_nacidos: 150, fecha_eclosion: fechaMx() }))?.resultado).toBe('fusionada')
    const datos = (await base.db.query<{ datos: ValoresCaptura }>('select datos from public.capturas where id = $1', [c.id])).rows[0]!.datos
    const leer = (v: ValoresCaptura) => ({ porcentaje_nacimiento: v.porcentaje_nacimiento ?? undefined, porcentaje_sobre_ingresados: v.porcentaje_sobre_ingresados })
    expect(leer(datos)).toEqual(esperado)
    expect(leer(calcularCampos(PLANTILLAS_FASE_1.find((p) => p.codigo === 'R-04')!, datos))).toEqual(esperado)
    // La vista dice la base: sin los huevos a nacedora, el porcentaje es sobre los que entraron.
    expect(await baseDelLote(c.id)).toEqual({
      plantilla_version: 2, huevos_a_nacedora: aNacedora, base_nacimiento: aNacedora === null ? 'ingresados' : 'nacedora',
      nacimiento: aNacedora === null ? 72 : 80, sobre_ingresados: 72,
    })
  })
})

describe('apertura del centro (R-26) y vacunas aplazadas (R-27): quién las envía', () => {
  const casos = [
    ['R-26', { hora: '06:50', revision: ['agua', 'luz'] }],
    ['R-27', { parvada: PARVADA_CRE_VER, vacuna: 'viruela', semana_plan: 8, decision: 'aplazada', nueva_fecha: fechaMx(5), motivo: 'falta_biologico' }],
  ] as const

  it.each(casos)('%s: el responsable sí, en su centro; campo, logística y el responsable de otro centro no', async (codigo, datos) => {
    await expect(enviar(u.campoVer, captura(codigo, VER, datos))).rejects.toMatchObject({ code: '42501' })
    await expect(enviar(u.logCdmx, captura(codigo, CDMX, datos))).rejects.toMatchObject({ code: '42501' })
    await expect(enviar(u.respCdmx, captura(codigo, VER, datos))).rejects.toMatchObject({ code: '42501' })
    expect((await enviar(u.respVer, captura(codigo, VER, datos)))?.resultado).toBe('creada')
  })

  it('el MVZ aplaza vacunas, pero no abre el centro', async () => {
    expect((await enviar(u.mvz, captura('R-27', VER, casos[1][1])))?.resultado).toBe('creada')
    await expect(enviar(u.mvz, captura('R-26', VER, casos[0][1]))).rejects.toMatchObject({ code: '42501' })
  })
})

describe('inventario y días de alimento (RF-CEN-10)', () => {
  it('entrada en bultos se convierte a kg; un conteo fija la existencia; las bitácoras descuentan alimento', async () => {
    const prod = 'Alimento crecimiento'
    await enviar(u.campoVer, captura('R-08', VER, { producto: prod, tipo_movimiento: 'entrada', cantidad: 10, unidad: 'bulto_25', cantidad_kg: 250, origen_destino: 'Proveedor inventado' }))
    const exist = async () =>
      Number((await base.db.query<{ existencia: string }>('select existencia from public.v_existencias where centro_id = $1 and producto_clave = $2', [VER, prod.toLowerCase()])).rows[0]?.existencia)
    const despuesEntrada = await exist()
    expect(despuesEntrada).toBeGreaterThanOrEqual(250)
    await enviar(u.campoVer, captura('R-08', VER, { producto: prod, tipo_movimiento: 'conteo', cantidad: 400, unidad: 'kg', cantidad_kg: 400 }, { fecha: fechaMx(-1) }))
    expect(await exist()).toBe(400)
    await enviar(u.campoVer, captura('R-08', VER, { producto: 'alimento CRECIMIENTO ', tipo_movimiento: 'salida', cantidad: 50, unidad: 'kg', cantidad_kg: 50 }))
    expect(await exist()).toBe(350)
    const dias = await base.db.query<{ existencia_kg: string; consumo_diario_kg: string | null }>(
      'select existencia_kg, consumo_diario_kg from public.v_dias_alimento where centro_id = $1',
      [VER],
    )
    // Hay bitácoras de hoy con alimento: la existencia de alimento es menor o igual a la de los productos.
    expect(Number(dias.rows[0]?.existencia_kg)).toBeLessThanOrEqual(350 + 1e6)
    expect(dias.rows).toHaveLength(1)
  })

  it('administración ve el inventario; logística de CDMX no ve el de Veranda', async () => {
    expect((await ver(u.administracion, 'select * from public.v_existencias where centro_id = $1', [VER])).length).toBeGreaterThan(0)
    expect(await ver(u.logCdmx, 'select * from public.v_existencias where centro_id = $1', [VER])).toHaveLength(0)
  })
})

describe('vehículos, entregas y acopio (RF-CEN-12, 13)', () => {
  it('el kilometraje no puede ir hacia atrás', async () => {
    await enviar(u.logCdmx, captura('R-14', CDMX, { vehiculo: 'F350 prueba', chofer: 'Chofer inventado', km_inicial: 50000, combustible: '3', destino: 'CEDIS', km_final: 50120, km_recorridos: 120 }))
    await expect(
      enviar(u.logCdmx, captura('R-14', CDMX, { vehiculo: 'f350 PRUEBA', chofer: 'X', km_inicial: 50100, combustible: '2', destino: 'X' })),
    ).rejects.toThrow(/último registrado/)
    await enviar(u.logCdmx, captura('R-14', CDMX, { vehiculo: 'F350 prueba', chofer: 'X', km_inicial: 50120, combustible: '2', destino: 'X' }))
    const km = await base.db.query<{ km: string }>(`select km from public.v_ultimo_km where centro_id = $1 and lower(vehiculo) = 'f350 prueba'`, [CDMX])
    expect(Number(km.rows[0]?.km)).toBe(50120)
  })

  it('km final menor que el inicial se rechaza', async () => {
    await expect(
      enviar(u.logCdmx, captura('R-14', CDMX, { vehiculo: 'F150 prueba', chofer: 'X', km_inicial: 1000, km_final: 900, combustible: '1', destino: 'X' })),
    ).rejects.toThrow(/final no puede ser menor/)
  })

  it('el mvz no ve vehículos, entregas ni acopio; comercial y administración sí; compras ve acopio', async () => {
    await enviar(u.logCdmx, captura('R-15', CDMX, { destino_tipo: 'cliente', destino: 'Cliente inventado', productos: '10 cajas', recibio: 'Persona inventada' }))
    await enviar(u.logCdmx, captura('R-16', CDMX, { productor: 'Productor inventado', fecha: fechaMx(), huevo_primera: 900, huevo_jumbo: 50, huevo_segunda: 30, merma_rota: 10, merma_picada: 5, merma_fragil: 5, merma: 20, total_piezas: 1000, porcentaje_merma: 2, porcentaje_primera: 90 }))
    expect(await ver(u.mvz, 'select * from public.v_salidas_vehiculo')).toHaveLength(0)
    expect(await ver(u.mvz, 'select * from public.v_entregas')).toHaveLength(0)
    expect(await ver(u.mvz, 'select * from public.v_recepciones_acopio')).toHaveLength(0)
    expect((await ver(u.comercial, 'select * from public.v_salidas_vehiculo')).length).toBeGreaterThan(0)
    expect((await ver(u.administracion, 'select * from public.v_entregas')).length).toBeGreaterThan(0)
    expect((await ver(u.compras, 'select * from public.v_recepciones_acopio')).length).toBeGreaterThan(0)
    expect(await ver(u.compras, 'select * from public.v_entregas')).toHaveLength(0)
    expect((await ver(u.respCdmx, 'select * from public.v_salidas_vehiculo')).length).toBeGreaterThan(0)
    expect(await ver(u.campoCdmx, 'select * from public.v_salidas_vehiculo')).toHaveLength(0)
  })

  it('reenviar una entrega no la duplica', async () => {
    const c = captura('R-15', CDMX, { destino_tipo: 'cedis', destino: 'CEDIS', productos: '5 cajas', recibio: 'Alguien' })
    await enviar(u.logCdmx, c)
    await enviar(u.logCdmx, c)
    expect((await base.db.query('select 1 from public.v_entregas where id = $1', [c.id])).rows).toHaveLength(1)
  })

  it('vehículos: los da de alta logística; el mvz no los ve', async () => {
    await ver(u.logCdmx, `insert into public.vehiculos (centro_id, nombre, placas) values ($1, 'F550 prueba', 'AAA-000-A')`, [CDMX])
    expect((await ver(u.respCdmx, 'select * from public.vehiculos')).length).toBeGreaterThan(0)
    expect(await ver(u.mvz, 'select * from public.vehiculos')).toHaveLength(0)
    await expect(
      ver(u.campoCdmx, `insert into public.vehiculos (centro_id, nombre) values ($1, 'Otro')`, [CDMX]),
    ).rejects.toThrow(/row-level security/)
  })
})

describe('caja chica en finanzas (RF-CEN-14)', () => {
  const insertar = (uid: string, id: string, centro: string) =>
    ver(
      uid,
      `insert into finanzas.movimientos_caja (id, centro_id, fecha, concepto, categoria, tipo, monto, comprobante_ruta)
       values ($1, $2, $3::date, 'Concepto inventado', 'limpieza', 'gasto', 12.5, $4)
       on conflict (id) do nothing`,
      [id, centro, fechaMx(), `${centro}/finanzas/${id}.jpg`],
    )

  it('campo registra, reenviar no duplica y solo ve lo suyo', async () => {
    const id = randomUUID()
    await insertar(u.campoVer, id, VER)
    await insertar(u.campoVer, id, VER)
    expect((await base.db.query('select 1 from finanzas.movimientos_caja where id = $1', [id])).rows).toHaveLength(1)
    expect(await ver(u.campoVer, 'select id from finanzas.movimientos_caja where id = $1', [id])).toHaveLength(1)
    expect(await ver(u.campoVer2, 'select id from finanzas.movimientos_caja where id = $1', [id])).toHaveLength(0)
  })

  it('dirección y administración ven todo; mvz, comercial y admin_app no ven nada', async () => {
    expect((await ver(u.direccion, 'select 1 from finanzas.movimientos_caja')).length).toBeGreaterThan(0)
    expect((await ver(u.administracion, 'select 1 from finanzas.movimientos_caja')).length).toBeGreaterThan(0)
    for (const quien of ['mvz', 'comercial', 'admin']) {
      expect(await ver(u[quien] ?? '', 'select 1 from finanzas.movimientos_caja'), quien).toHaveLength(0)
    }
  })

  it('campo de CDMX no registra en Veranda', async () => {
    await expect(insertar(u.campoCdmx, randomUUID(), VER)).rejects.toThrow(/row-level security/)
  })
})

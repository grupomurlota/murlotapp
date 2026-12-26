// @vitest-environment node
/**
 * Bandeja de avisos (0035, RF-AVI-01): qué le llega a cada rol y en qué centro, que nadie recibe algo que
 * no puede ver, que lo propio no avisa, que se agrupa y que un tema que falla no tira los demás. Todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { fechaCorta, sumarDiasFecha } from '../../src/lib/dominio/fechas'
import { corteDelInforme } from '../../src/lib/dominio/informe'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro, type RolApp } from './harness'

interface AvisoSql { id: string; tipo: string; critico: boolean; titulo: string; detalle: string; centro_id: string | null; centro: string | null; fecha: string; ruta: string }
interface Bandeja { calculado_en: string; visto_hasta: string | null; faltaron: string[]; avisos: AvisoSql[] }

let base: BaseDePrueba
let VER = ''
let CDMX = ''
let HOY = ''
let CORTE = ''
const u: Record<string, string> = {}
const REPRO = 'de000000-0000-4000-8000-000000000301'

const codigo = (accion: Promise<unknown>): Promise<string> =>
  accion.then(() => 'ok', (error: { code?: string }) => error.code ?? String(error))
const consultar = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T[]> => (await base.comoUsuario(yo, (tx) => tx.query<T>(sql, params))).rows
const bandeja = async (yo: string, centro: string | null): Promise<Bandeja> =>
  (await consultar<{ b: Bandeja }>(yo, 'select public.mis_avisos($1) as b', [centro]))[0]!.b
const avisos = async (yo: string, centro: string | null) => (await bandeja(yo, centro)).avisos
const tipos = async (yo: string, centro: string | null) => [...new Set((await avisos(yo, centro)).map((a) => a.tipo))].sort()
const ver = async (yo: string, centro: string | null) => consultar(yo, 'select public.marcar_avisos_vistos(now(), $1)', [centro])

async function anotar(yo: string, extra: Record<string, unknown> = {}): Promise<string> {
  const fila: Record<string, unknown> = { id: randomUUID(), centro_id: VER, texto: 'Bisagra floja (inventado)', creado_por: yo, ...extra }
  const c = Object.keys(fila)
  await consultar(yo, `insert into public.incidencias (${c.join(', ')}) values (${c.map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(fila))
  return fila.id as string
}
const cambiar = (yo: string, id: string, extra: Record<string, unknown>) => {
  const fila: Record<string, unknown> = { id: randomUUID(), incidencia_id: id, centro_id: VER, hecho_en: new Date().toISOString(), creado_por: yo, ...extra }
  const c = Object.keys(fila)
  return consultar(yo, `insert into public.incidencias_cambios (${c.join(', ')}) values (${c.map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(fila))
}
/** Una captura puesta directo en la base; `por`, quién la mandó. */
async function capturar(rutina: string, centro: string, fecha: string, datos: Record<string, unknown>, por: string, parvada: string | null = null): Promise<string> {
  const id = randomUUID()
  await base.db.query(
    `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, parvada_id, fecha, datos, capturado_en, creado_por)
     select $1, $2, id, version, $3, $4::date, $5::text::jsonb, now(), $6 from public.plantillas_rutina where vigente and codigo = $7`,
    [id, centro, parvada, fecha, JSON.stringify(datos), por, rutina],
  )
  return id
}
/** Mueve la hora de una fila sin que los disparadores la cambien. */
const mover = (sql: string) => base.db.exec(`set session_replication_role = replica; ${sql}; set session_replication_role = origin;`)
const limpiar = () => mover('delete from public.incidencias_cambios; delete from public.incidencias; delete from public.conflictos_sincronizacion; delete from public.avisos_vistos; delete from public.reportes_semanales; delete from public.capturas')

beforeAll(async () => {
  base = await crearBaseDePrueba({ demo: true })
  VER = await base.idCentro('VER')
  CDMX = await base.idCentro('CDMX')
  HOY = (await base.db.query<{ h: string }>('select public.hoy_mx()::text as h')).rows[0]!.h
  CORTE = corteDelInforme(HOY)
  const crear = async (nombre: string, rol: RolApp, centro: CodigoCentro | null) => {
    u[nombre] = await base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, rol, centro, { nombre: `Persona ${nombre}` })
  }
  for (const rol of ['direccion', 'mvz', 'compras', 'comercial', 'administracion', 'admin_app'] as const) await crear(rol, rol, null)
  for (const rol of ['responsable_centro', 'campo', 'logistica', 'formacion'] as const) {
    await crear(`${rol}_ver`, rol, 'VER')
    await crear(`${rol}_cdmx`, rol, 'CDMX')
  }
  await base.db.query(`update public.centros set fecha_arranque = $1::date where id in ($2, $3)`, [sumarDiasFecha(HOY, -60), VER, CDMX])
  // Lo que ya traen los datos de prueba no cuenta aquí.
  await limpiar()
}, 120_000)
afterAll(() => base?.cerrar())

describe('a quién le llega cada tema', () => {
  beforeAll(async () => {
    await limpiar()
    // Quien captura es otra persona, sin membresía en ninguna prueba.
    const otra = await base.crearUsuarioDePrueba('otra@ejemplo.test', 'campo', 'VER')
    const captura = await capturar('R-01', VER, HOY, { hembras_presentes: 400, machos_presentes: 40, mortalidad_hembras: 40, mortalidad_machos: 0 }, otra, REPRO)
    await base.db.query(`insert into public.conflictos_sincronizacion (captura_id, centro_id, campo) values ($1, $2, 'mortalidad_hembras')`, [captura, VER])
    await capturar('R-08', VER, HOY, { producto: 'Melasa inventada', tipo_movimiento: 'entrada', cantidad: 1, unidad: 'kg' }, otra)
    await capturar('R-21', VER, sumarDiasFecha(CORTE, -7), { firma: true, comentario: 'Inventado' }, otra)
    await anotar(otra, { prioridad: 'urgente', texto: 'Se rompió la malla (inventado)' })
    await anotar(otra, { le_toca_a: 'compras', texto: 'Falta lona (inventado)' })
    await anotar(otra, { le_toca_a: 'centro', texto: 'Cambiar foco (inventado)' })
  })

  it.each([
    ['responsable_centro_ver', ['alerta_critica', 'datos_distintos', 'informe_por_firmar', 'pendiente_me_toca', 'pendiente_urgente']],
    ['campo_ver', ['pendiente_urgente']],
    ['logistica_ver', ['pendiente_urgente']],
    ['formacion_ver', []],
  ])('en su centro, %s', async (quien, esperados) => {
    expect(await tipos(u[quien]!, VER)).toEqual(esperados)
  })

  it('nada de Veranda le llega a quien es de otro centro, y no puede pedir su bandeja', async () => {
    for (const rol of ['responsable_centro', 'campo', 'logistica', 'formacion']) {
      const yo = u[`${rol}_cdmx`]!
      expect(await codigo(bandeja(yo, VER)), rol).toBe('42501')
      expect(await codigo(ver(yo, VER)), rol).toBe('42501')
      for (const centro of [CDMX, null]) expect((await avisos(yo, centro)).filter((a) => a.centro_id !== CDMX), rol).toEqual([])
    }
    expect(await codigo(base.comoAnon((tx) => tx.query('select public.mis_avisos()')))).toBe('42501')
  })

  it('en Mando, cada rol de red', async () => {
    const delCentro = async (quien: string) => [...new Set((await avisos(u[quien]!, null)).filter((a) => a.centro_id !== CDMX).map((a) => a.tipo))].filter((t) => t !== 'informe_sin_firmar').sort()
    expect(await delCentro('direccion')).toEqual(['alerta_critica', 'informe_firmado', 'pendiente_urgente'])
    expect(await delCentro('mvz')).toEqual(['alerta_critica', 'informe_firmado', 'pendiente_urgente'])
    expect(await delCentro('compras')).toEqual(['nombres_por_ligar', 'pendiente_me_toca', 'pendiente_urgente'])
    for (const quien of ['comercial', 'administracion', 'admin_app']) expect(await avisos(u[quien]!, null), quien).toEqual([])
  })

  it('cada aviso dice qué pasó, dónde y lleva a su pantalla', async () => {
    const responsable = await avisos(u.responsable_centro_ver!, VER)
    const alerta = responsable.find((a) => a.tipo === 'alerta_critica')!
    expect(alerta).toMatchObject({ critico: true, centro_id: VER, ruta: `/centros/parvadas/${REPRO}` })
    expect(alerta.titulo).toBe('Alerta crítica: mortalidad alta')
    const pendiente = responsable.find((a) => a.tipo === 'pendiente_urgente')!
    expect(pendiente).toMatchObject({ titulo: 'Pendiente urgente', detalle: 'Se rompió la malla (inventado)', ruta: `/centros/pendientes-centro/${pendiente.id.split(':')[1]}` })
    expect(responsable.find((a) => a.tipo === 'informe_por_firmar')).toMatchObject({ titulo: `El informe del ${fechaCorta(CORTE)} está listo para firmar`, ruta: `/centros/informe/${CORTE}` })
    expect(responsable.find((a) => a.tipo === 'datos_distintos')).toMatchObject({ titulo: '1 dato distinto por revisar', ruta: '/centros/choques' })
    const deCompras = await avisos(u.compras!, null)
    expect(deCompras.find((a) => a.tipo === 'nombres_por_ligar')).toMatchObject({ titulo: '1 nombre de producto por ligar', centro_id: null, ruta: '/mando/administracion/productos' })
    expect(deCompras.find((a) => a.tipo === 'pendiente_me_toca')?.ruta).toBe('/mando/pendientes?centro=VER&toca=todos')
    const firmado = (await avisos(u.direccion!, null)).find((a) => a.tipo === 'informe_firmado')!
    expect(firmado).toMatchObject({ ruta: `/mando/reportes?centro=VER&corte=${sumarDiasFecha(CORTE, -7)}` })
    expect((await avisos(u.mvz!, null)).find((a) => a.tipo === 'alerta_critica')?.ruta).toMatch(/^\/mando\/alertas\?centro=VER&alerta=[a-z_]+:[0-9a-f-]{36}:critica$/)
  })

  it('una alerta atendida deja de avisar', async () => {
    const antes = (await avisos(u.mvz!, null)).filter((a) => a.tipo.startsWith('alerta')).length
    await consultar(u.mvz!, `insert into public.alertas_atencion (clave, centro_id, indicador, estado, accion)
      select clave, centro_id, indicador, 'atendida', 'Se revisó (inventado)' from public.v_alertas where indicador = 'mortalidad_diaria'`)
    expect((await avisos(u.mvz!, null)).filter((a) => a.tipo.startsWith('alerta')).length).toBe(antes - 1)
    await base.db.exec('delete from public.alertas_atencion')
  })
})

describe('informe sin firmar', () => {
  it('avisa a Dirección desde el martes, y a nadie más', async () => {
    await limpiar()
    const anterior = sumarDiasFecha(CORTE, -7)
    const de = async (quien: string) => (await avisos(u[quien]!, null)).filter((a) => a.tipo === 'informe_sin_firmar' && a.centro_id === VER).map((a) => a.id.split(':')[2])
    expect(await de('direccion')).toContain(anterior)
    // El de esta semana, solo si ya pasó el lunes.
    expect((await de('direccion')).includes(CORTE)).toBe(HOY >= sumarDiasFecha(CORTE, 3))
    for (const quien of ['mvz', 'compras', 'admin_app']) expect(await de(quien), quien).toEqual([])
    // Una enviada con «No» no es firma; con «Sí», deja de faltar.
    await capturar('R-21', VER, anterior, { firma: false }, u.responsable_centro_ver!)
    expect(await de('direccion')).toContain(anterior)
    await capturar('R-21', VER, anterior, { firma: true }, u.responsable_centro_ver!)
    expect(await de('direccion')).not.toContain(anterior)
  })

  it('un centro que todavía no arrancaba no lo debe', async () => {
    await base.db.query('update public.centros set fecha_arranque = $1::date where id = $2', [CORTE, CDMX])
    expect((await avisos(u.direccion!, null)).filter((a) => a.tipo === 'informe_sin_firmar' && a.centro_id === CDMX)).toEqual([])
    expect(await tipos(u.responsable_centro_cdmx!, CDMX)).toEqual([])
    await base.db.query('update public.centros set fecha_arranque = $1::date where id = $2', [sumarDiasFecha(HOY, -60), CDMX])
  })
})

describe('pendientes', () => {
  const deVer = async (quien: string) => (await avisos(u[quien]!, VER)).filter((a) => a.tipo.startsWith('pendiente'))

  it('lo que yo hice no me avisa; lo que otra persona hizo en el mío, sí', async () => {
    await limpiar()
    const id = await anotar(u.campo_ver!, { prioridad: 'urgente' })
    expect(await deVer('campo_ver')).toEqual([])
    await cambiar(u.campo_ver!, id, { nota: 'Mi propia nota (inventado)' })
    expect(await deVer('campo_ver')).toEqual([])
    await cambiar(u.responsable_centro_ver!, id, { nota: 'Llega el lunes (inventado)' })
    expect(await deVer('campo_ver')).toMatchObject([{ id: `pendiente:${id}`, titulo: 'Hay una nota en un pendiente que anotaste', detalle: 'Bisagra floja (inventado). Nota: Llega el lunes (inventado)' }])
    await cambiar(u.responsable_centro_ver!, id, { estado: 'resuelta' })
    expect(await deVer('campo_ver')).toMatchObject([{ tipo: 'pendiente_cambio', titulo: 'Se resolvió un pendiente que anotaste' }])
    // Ya resuelto, a los demás no les dice nada.
    expect(await deVer('logistica_ver')).toEqual([])
    expect(await deVer('responsable_centro_ver')).toEqual([])
  })

  it('avisa a quien le toca cuando se le pasa, y no a quien se lo pasó', async () => {
    await limpiar()
    const id = await anotar(u.campo_ver!)
    expect((await deVer('responsable_centro_ver')).map((a) => a.tipo)).toEqual(['pendiente_me_toca'])
    await cambiar(u.responsable_centro_ver!, id, { le_toca_a: 'logistica' })
    expect((await deVer('logistica_ver')).map((a) => a.tipo)).toEqual(['pendiente_me_toca'])
    expect(await deVer('responsable_centro_ver')).toEqual([])
  })

  it('con más de 3 va un renglón, y lo de hace más de 14 días ya no sale', async () => {
    await limpiar()
    const ids = []
    for (let i = 0; i < 4; i++) ids.push(await anotar(u.campo_ver!))
    expect(await deVer('responsable_centro_ver')).toMatchObject([{ id: `pendiente_me_toca:${VER}`, titulo: '4 pendientes que te tocan', ruta: '/centros/pendientes-centro' }])
    await mover(`update public.incidencias set creado_en = now() - interval '16 days' where id = '${ids[0]}'`)
    expect((await deVer('responsable_centro_ver')).map((a) => a.titulo)).toEqual(Array(3).fill('Te toca un pendiente'))
  })
})

describe('hasta cuándo vio cada quien', () => {
  it('la marca es de cada persona y bandeja, no regresa y no pasa de ahora', async () => {
    await limpiar()
    const yo = u.responsable_centro_ver!
    expect((await bandeja(yo, VER)).visto_hasta).toBeNull()
    const { calculado_en } = await bandeja(yo, VER)
    const marcar = async (hasta: string) => (await consultar<{ v: Date }>(yo, 'select public.marcar_avisos_vistos($1, $2) as v', [hasta, VER]))[0]!.v.getTime()
    const visto = await marcar(calculado_en)
    expect(await marcar('2026-01-01T00:00:00Z')).toBe(visto)
    expect(await marcar('2999-01-01T00:00:00Z')).toBeLessThanOrEqual(Date.now() + 1000)
    expect((await bandeja(u.campo_ver!, VER)).visto_hasta).toBeNull()
    expect((await bandeja(yo, null)).visto_hasta).toBeNull()
    expect(await codigo(consultar(yo, 'select public.marcar_avisos_vistos($1, $2)', ['infinity', VER]))).toBe('22023')
  })

  it('nadie lee ni escribe la de otra persona', async () => {
    await ver(u.campo_ver!, VER)
    for (const yo of [u.direccion!, u.admin_app!]) expect(await consultar(yo, 'select 1 from public.avisos_vistos')).toEqual([])
    expect(await consultar(u.campo_ver!, 'select persona_id from public.avisos_vistos')).toEqual([{ persona_id: u.campo_ver }])
    for (const sql of ["insert into public.avisos_vistos (persona_id, visto_hasta) values (auth.uid(), now())", 'update public.avisos_vistos set visto_hasta = now()', 'delete from public.avisos_vistos']) {
      expect(await codigo(consultar(u.campo_ver!, sql)), sql).toBe('42501')
    }
  })

  it('lo nuevo no se junta con lo ya visto', async () => {
    await limpiar()
    for (let i = 0; i < 4; i++) await anotar(u.campo_ver!)
    await ver(u.responsable_centro_ver!, VER)
    // El reloj de PGlite cuenta milisegundos: sin esta pausa, lo nuevo puede quedar con la misma hora que la marca.
    await new Promise((listo) => setTimeout(listo, 5))
    const nuevo = await anotar(u.campo_ver!, { texto: 'Uno nuevo (inventado)' })
    const { avisos: lista, visto_hasta } = await bandeja(u.responsable_centro_ver!, VER)
    expect(lista.filter((a) => a.tipo === 'pendiente_me_toca').map((a) => [a.id, a.fecha > visto_hasta!])).toEqual([[`pendiente:${nuevo}`, true], [`pendiente_me_toca:${VER}:vistos`, false]])
  })
})

it('un tema que falla no tira los demás y se dice cuál', async () => {
  await limpiar()
  await anotar(u.campo_ver!, { prioridad: 'urgente' })
  const original = (await base.db.query<{ d: string }>(`select pg_get_functiondef('public.roles_aviso_indicador(text)'::regprocedure) as d`)).rows[0]!.d
  await capturar('R-01', VER, HOY, { hembras_presentes: 400, machos_presentes: 40, mortalidad_hembras: 40, mortalidad_machos: 0 }, u.campo_ver!, REPRO)
  await base.db.exec(`create or replace function public.roles_aviso_indicador(indicador text) returns public.rol_app[] language plpgsql immutable as $$ begin raise exception 'falla inventada'; end $$`)
  const { faltaron, avisos: lista } = await bandeja(u.responsable_centro_ver!, VER)
  expect(faltaron).toEqual(['alertas'])
  expect(lista.map((a) => a.tipo)).toContain('pendiente_urgente')
  await base.db.exec(original)
  expect((await bandeja(u.responsable_centro_ver!, VER)).faltaron).toEqual([])
})

it('fecha_corta() da lo mismo que en la app', async () => {
  const dias = Array.from({ length: 24 }, (_, i) => sumarDiasFecha('2026-01-09', i * 16))
  const { rows } = await base.db.query<{ f: string }>('select public.fecha_corta(d::date) as f from unnest($1::text[]) with ordinality as x (d, n) order by n', [dias])
  expect(rows.map((r) => r.f)).toEqual(dias.map(fechaCorta))
})

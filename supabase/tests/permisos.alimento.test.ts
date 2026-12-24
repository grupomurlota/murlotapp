// @vitest-environment node
/**
 * Bodega (RF-CEN-10): quién cambia el catálogo de productos y sus otros nombres, y qué existencias, diferencias de
 * conteo y nombres por ligar ve cada quien. Productos y cantidades inventados.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

let base: BaseDePrueba
let TET = ''
const u: Record<string, string> = {}

async function ver<T>(uid: string, sql: string, params: unknown[] = []): Promise<T[]> {
  return base.comoUsuario(uid, async (tx) => (await tx.query<T>(sql, params)).rows)
}

async function idInsumo(nombre: string): Promise<string> {
  return (await base.db.query<{ id: string }>('select id from public.insumos where nombre = $1', [nombre])).rows[0]!.id
}

beforeAll(async () => {
  base = await crearBaseDePrueba()
  TET = await base.idCentro('TET')
  u.direccion = await base.crearUsuarioDePrueba('direccion@ejemplo.test', 'direccion', null)
  u.mvz = await base.crearUsuarioDePrueba('mvz@ejemplo.test', 'mvz', null)
  u.compras = await base.crearUsuarioDePrueba('compras@ejemplo.test', 'compras', null)
  u.admin = await base.crearUsuarioDePrueba('admin@ejemplo.test', 'admin_app', null)
  u.resp = await base.crearUsuarioDePrueba('resp.tet@ejemplo.test', 'responsable_centro', 'TET')
  u.campo = await base.crearUsuarioDePrueba('campo.tet@ejemplo.test', 'campo', 'TET')
  u.logistica = await base.crearUsuarioDePrueba('logistica.tet@ejemplo.test', 'logistica', 'TET')
  u.campoCdmx = await base.crearUsuarioDePrueba('campo.cdmx@ejemplo.test', 'campo', 'CDMX')
  const org = await base.db.query<{ id: string }>(`insert into public.organizaciones (tipo, nombre) values ('empresa', 'Empresa Inventada') returning id`)
  u.cliente = await base.crearUsuarioDePrueba('cliente@ejemplo.test', 'cliente_admin', null, { organizacionId: org.rows[0]!.id })
}, 60_000)
afterAll(() => base?.cerrar())

describe('catálogo de productos y otros nombres', () => {
  const ligar = `insert into public.insumos_nombres (nombre, insumo_id) values ($1, $2)
    on conflict (clave) do update set nombre = excluded.nombre, insumo_id = excluded.insumo_id, activo = true returning id, clave`

  it('la tabla nueva tiene RLS y auditoría; anon no la lee y nadie borra', async () => {
    const r = await base.db.query(
      `select c.relrowsecurity as rls,
              exists (select 1 from pg_trigger g join pg_proc p on p.oid = g.tgfoid where g.tgrelid = c.oid and p.proname = 'auditar') as auditada,
              has_table_privilege('anon', c.oid, 'select') as anon, has_table_privilege('authenticated', c.oid, 'delete') as borra
         from pg_class c where c.oid = 'public.insumos_nombres'::regclass`,
    )
    expect(r.rows).toEqual([{ rls: true, auditada: true, anon: false, borra: false }])
    await expect(base.comoAnon((tx) => tx.query('select * from public.insumos_nombres'))).rejects.toThrow(/permission denied/)
  })

  it('solo compras y el administrador de la app agregan otro nombre; un cliente no los ve', async () => {
    const maiz = await idInsumo('Maíz')
    for (const quien of ['resp', 'campo', 'logistica', 'mvz', 'direccion', 'cliente'])
      await expect(ver(u[quien]!, ligar, [`Nombre de ${quien}`, maiz]), quien).rejects.toThrow(/row-level security/)
    expect(await ver(u.compras!, ligar, ['Grano  Inventado', maiz])).toMatchObject([{ clave: 'grano inventado' }])
    expect(await ver(u.admin!, ligar, ['Grano Dos', maiz])).toHaveLength(1)
    expect((await ver(u.campoCdmx!, 'select * from public.insumos_nombres')).length).toBeGreaterThan(0)
    expect(await ver(u.cliente!, 'select * from public.insumos_nombres')).toEqual([])
    expect(await ver(u.resp!, 'update public.insumos_nombres set activo = false returning id')).toEqual([])
  })

  it('un nombre desligado se vuelve a ligar a otro producto y queda una sola fila', async () => {
    const [maiz, soya] = [await idInsumo('Maíz'), await idInsumo('Pasta de soya')]
    await ver(u.compras!, ligar, ['Revuelto Inventado', maiz])
    await ver(u.compras!, `update public.insumos_nombres set activo = false where clave = 'revuelto inventado'`)
    const deQuien = async () => (await ver<{ r: string | null }>(u.campo!, `select public.insumo_de_nombre('REVUELTO inventado') as r`))[0]!.r
    expect(await deQuien()).toBeNull()
    await ver(u.compras!, ligar, ['revuelto  INVENTADO', soya])
    expect(await deQuien()).toBe(soya)
    expect(await ver(u.compras!, `select insumo_id, activo from public.insumos_nombres where clave = 'revuelto inventado'`)).toEqual([{ insumo_id: soya, activo: true }])
  })

  it('al cambiar el nombre de un producto, el anterior lo sigue reconociendo, aunque antes fuera de otro', async () => {
    const [paja, maiz] = [await idInsumo('Paja'), await idInsumo('Maíz')]
    // Antes de tener producto propio, «paja» se había ligado a otro.
    await ver(u.compras!, ligar, ['paja', maiz])
    await ver(u.compras!, `update public.insumos set nombre = 'Paja Inventada' where id = $1`, [paja])
    expect(await ver(u.campo!, `select public.insumo_de_nombre('PAJA') as viejo, public.insumo_de_nombre('paja inventada') as nuevo`)).toEqual([{ viejo: paja, nuevo: paja }])
    // Cambiar solo un acento o una mayúscula no deja otro nombre.
    await ver(u.compras!, `update public.insumos set nombre = 'PAJA Inventada' where id = $1`, [paja])
    expect(await ver(u.compras!, `select 1 from public.insumos_nombres where clave = 'paja inventada'`)).toEqual([])
  })

  it('la etapa solo va en alimentos y los del catálogo inicial ya la traen', async () => {
    const r = await base.db.query(`select nombre, etapa_alimento as etapa from public.insumos where etapa_alimento is not null order by nombre`)
    expect(r.rows).toEqual([
      { nombre: 'Alimento crecimiento', etapa: 'crecimiento' }, { nombre: 'Alimento desarrollo', etapa: 'desarrollo' }, { nombre: 'Alimento iniciador', etapa: 'iniciador' },
      { nombre: 'Alimento postura', etapa: 'postura' }, { nombre: 'Alimento reproductora', etapa: 'reproductora' },
    ])
    await expect(ver(u.compras!, `update public.insumos set etapa_alimento = 'postura' where nombre = 'Maíz'`)).rejects.toThrow(/check constraint/)
    await expect(ver(u.compras!, `update public.insumos set unidad_habitual = 'tarimas' where nombre = 'Maíz'`)).rejects.toThrow(/check constraint/)
  })

  it('el día de conteo es lunes mientras no se diga otro; lo cambia dirección, no el responsable', async () => {
    const cambiar = (dia: number) => `update public.centros set dia_conteo = ${dia} where id = '${TET}' returning dia_conteo`
    expect(await ver(u.resp!, 'select dia_conteo from public.centros where id = $1', [TET])).toEqual([{ dia_conteo: 1 }])
    expect(await ver(u.resp!, cambiar(3))).toEqual([])
    expect(await ver(u.direccion!, cambiar(3))).toEqual([{ dia_conteo: 3 }])
    await expect(ver(u.direccion!, cambiar(7))).rejects.toThrow(/check constraint/)
  })
})

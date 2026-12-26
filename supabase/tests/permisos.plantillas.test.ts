// @vitest-environment node
/**
 * Editor de plantillas de rutina (0050, RF-ADM-02): quién puede qué, qué no cambia nunca, y que publicar no mueve nada de
 * lo ya capturado. Todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { contenidoDe, contenidoParaRegresar, type ContenidoPlantilla, type Libertades } from '../../src/lib/routines/cambiosPlantilla'
import { sqlAlto } from '../../scripts/importar-catalogo'
import type { Plantilla } from '../../src/lib/routines/tipos'
import { sembrarTodasLasTablas } from './datosDeTodas'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

let base: BaseDePrueba
let HOY = ''
const u: Record<string, string> = {}
const ABIERTAS = ['R-01', 'R-02', 'R-03', 'R-04', 'R-05', 'R-07', 'R-08', 'R-10', 'R-14', 'R-15', 'R-16', 'R-19', 'R-24', 'R-26', 'R-27']
const CERRADAS = ['R-17', 'R-20', 'R-21', 'R-99']
const SOLO_LECTURA = ['mvz', 'compras', 'comercial', 'administracion', 'responsable', 'campo', 'logistica', 'formacion']
const SIN_ACCESO = ['vencida', 'pausada', 'inactiva', 'cliente']

type Fila = Plantilla & { id: string; esperada_desde: string | null; vigente_desde: string | null; anterior_id: string | null; roles_captura: string[] }
interface Borrador { id: string; actualizado_en: string; plantilla: Pick<Fila, 'nombre' | 'centros' | 'frecuencia' | 'campos'> }

const dia = (dias: number) => new Date(Date.parse(`${HOY}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10)
const resultado = (accion: Promise<unknown>): Promise<string> => accion.then(() => 'ok', (e: { code?: string; message?: string }) => e.message ?? String(e))
const codigo = (accion: Promise<unknown>): Promise<string> => accion.then(() => 'ok', (e: { code?: string }) => e.code ?? String(e))
const valor = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T> =>
  (await base.comoUsuario(yo, (tx) => tx.query<{ v: T }>(sql, params))).rows[0]?.v as T

const vigente = async (rutina: string): Promise<Fila> =>
  (await base.db.query<{ f: Fila }>('select to_jsonb(p) as f from public.plantillas_rutina p where codigo = $1 and vigente', [rutina])).rows[0]!.f
const versiones = async (rutina: string): Promise<Fila[]> =>
  (await base.db.query<{ f: Fila }>('select to_jsonb(p) as f from public.plantillas_rutina p where codigo = $1 order by version', [rutina])).rows.map((r) => r.f)
const libertades = (rutina: string, yo = u.admin!) => valor<Libertades | null>(yo, 'select public.libertades_de_plantilla($1) as v', [rutina])

const guardar = (rutina: string, de: string, contenido: unknown, visto: string | null = null, regresaA: string | null = null, yo = u.admin!) =>
  valor<Borrador>(yo, 'select public.guardar_borrador_plantilla($1, $2, $3::text::jsonb, $4, $5) as v', [rutina, de, JSON.stringify(contenido), visto, regresaA])
const publicar = (b: Pick<Borrador, 'id' | 'actualizado_en'>, motivo = 'Prueba inventada', yo = u.admin!) =>
  valor<{ id: string; version: number; vigente_desde: string }>(yo, 'select public.publicar_plantilla($1, $2, $3) as v', [b.id, b.actualizado_en, motivo])
const descartar = (b: Pick<Borrador, 'id' | 'actualizado_en'>, yo = u.admin!) => valor<null>(yo, 'select public.descartar_borrador_plantilla($1, $2) as v', [b.id, b.actualizado_en])

/** Cambia el contenido de la vigente y lo publica. */
async function cambiar(rutina: string, cambio: (c: ContenidoPlantilla) => void, regresaA: string | null = null) {
  const v = await vigente(rutina)
  const contenido = contenidoDe(v)
  cambio(contenido)
  return publicar(await guardar(rutina, v.id, contenido, null, regresaA))
}
const nueva = (n: number, datos: object = {}) => ({ id: `extra_${n}`, etiqueta: `Pregunta inventada ${n}`, ayuda: '', obligatorio: false, tipo: 'texto', ...datos }) as ContenidoPlantilla['campos'][number]
/** El primer paso que siempre sale. */
const pasoDe = (v: Fila) => v.campos.find((c) => !c.visibleSi)!.paso!
const pregunta = (c: ContenidoPlantilla, id: string) => c.campos.find((x) => x.id === id)!

beforeAll(async () => {
  base = await crearBaseDePrueba({ demo: true })
  HOY = (await base.db.query<{ h: string }>('select public.hoy_mx()::text as h')).rows[0]!.h
  for (const rol of ['direccion', 'mvz', 'compras', 'comercial', 'administracion'] as const) u[rol] = await base.crearUsuarioDePrueba(`${rol}@ejemplo.test`, rol, null)
  u.admin = await base.crearUsuarioDePrueba('admin@ejemplo.test', 'admin_app', null)
  u.responsable = await base.crearUsuarioDePrueba('responsable@ejemplo.test', 'responsable_centro', 'VER')
  for (const rol of ['campo', 'logistica', 'formacion'] as const) u[rol] = await base.crearUsuarioDePrueba(`${rol}@ejemplo.test`, rol, 'VER')
  // Vencida, con contraseña temporal, desactivada y de un cliente.
  u.vencida = await base.crearUsuarioDePrueba('vencida@ejemplo.test', 'admin_app', null, { desde: '2020-01-01', hasta: '2020-12-31' })
  u.pausada = await base.crearUsuarioDePrueba('pausada@ejemplo.test', 'admin_app', null, { appMetadata: { must_change_password: true } })
  u.inactiva = await base.crearUsuarioDePrueba('inactiva@ejemplo.test', 'admin_app', null, { activa: false })
  const org = (await base.db.query<{ id: string }>(`insert into public.organizaciones (nombre, tipo) values ('Granja inventada', 'productor') returning id`)).rows[0]!.id
  u.cliente = await base.crearUsuarioDePrueba('cliente@ejemplo.test', 'cliente_admin', null, { organizacionId: org })
  u.toda = await base.crearUsuarioDePrueba('toda@ejemplo.test', 'direccion', null)
  await base.agregarMembresia(u.toda, 'mvz', null)
  await base.agregarMembresia(u.toda, 'admin_app', null)
  await base.agregarMembresia(u.toda, 'responsable_centro', 'VER')
  await sembrarTodasLasTablas(base, u.toda)
  // Lo mismo una semana antes: así también sale en un informe que ya se puede pedir.
  await base.db.exec(`
    insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, parvada_id, fecha, datos, capturado_en)
    select gen_random_uuid(), centro_id, plantilla_id, plantilla_version, parvada_id, fecha - 7, datos, capturado_en - interval '7 days' from public.capturas where tarea_id is null`)
}, 180_000)
afterAll(() => base?.cerrar())

// Cada prueba empieza sin cambios hechos en la app.
beforeEach(async () => {
  await base.db.exec(`
    set session_replication_role = replica;
    delete from public.ediciones_plantilla;
    delete from public.capturas c using public.plantillas_rutina p where p.id = c.plantilla_id and (p.version > 100 or p.codigo = 'R-26');
    delete from public.tareas_rutina t using public.plantillas_rutina p where p.id = t.plantilla_id and (p.version > 100 or p.codigo = 'R-26');
    delete from public.plantillas_rutina where version > 100;
    update public.plantillas_rutina p set vigente = (p.version = (select max(q.version) from public.plantillas_rutina q where q.codigo = p.codigo));
    set session_replication_role = origin;
  `)
})

describe('quién puede qué', () => {
  it('solo quien administra la app en toda la red edita, publica y descarta', async () => {
    const v = await vigente('R-10')
    const contenido = { ...contenidoDe(v), nombre: 'Limpieza inventada' }
    for (const quien of [...SOLO_LECTURA, ...SIN_ACCESO, 'direccion']) expect(await codigo(guardar('R-10', v.id, contenido, null, null, u[quien]!)), quien).toBe('42501')
    const borrador = await guardar('R-10', v.id, contenido)
    for (const quien of [...SOLO_LECTURA, ...SIN_ACCESO, 'direccion']) {
      expect(await codigo(publicar(borrador, 'Motivo', u[quien]!)), quien).toBe('42501')
      expect(await codigo(descartar(borrador, u[quien]!)), quien).toBe('42501')
    }
    expect(await codigo(base.comoAnon((tx) => tx.query('select public.publicar_plantilla($1, $2, $3)', [borrador.id, borrador.actualizado_en, 'x'])))).toBe('42501')
    expect((await publicar(borrador)).version).toBe(101)
  })

  it('quien administra la app lo hace en toda la red: no existe el de un solo centro', async () => {
    await expect(base.crearUsuarioDePrueba('admin.centro@ejemplo.test', 'admin_app', 'CDMX')).rejects.toThrow(/check constraint/)
  })

  it('el borrador y el historial los leen Dirección y quien administra la app', async () => {
    const v = await vigente('R-10')
    await publicar(await guardar('R-10', v.id, { ...contenidoDe(v), nombre: 'Limpieza inventada' }), 'Por claridad')
    const contar = (yo: string) => valor<number>(yo, 'select count(*)::int as v from public.ediciones_plantilla')
    const historial = (yo: string) => valor<Record<string, unknown>[]>(yo, `select public.historial_de_plantilla('R-10') as v`)
    for (const quien of ['direccion', 'admin']) {
      expect(await contar(u[quien]!), quien).toBe(1)
      const h = await historial(u[quien]!)
      expect(h.map((x) => x.version)).toEqual([101, 2, 1])
      expect(h[0]).toMatchObject({ motivo: 'Por claridad', vigente_desde: dia(1), regresa_a: null, persona: expect.any(String) })
      expect(h[1]).toMatchObject({ persona: null, motivo: null, publicada_en: null })
    }
    for (const quien of [...SOLO_LECTURA, ...SIN_ACCESO]) {
      expect(await contar(u[quien]!), quien).toBe(0)
      expect(await codigo(historial(u[quien]!)), quien).toBe('42501')
    }
    expect(await codigo(base.comoAnon((tx) => tx.query('select 1 from public.ediciones_plantilla')))).toBe('42501')
  })

  it('nadie escribe directo en las rutinas ni en los borradores, y lo interno no se llama', async () => {
    const v = await vigente('R-10')
    for (const quien of ['admin', 'direccion', ...SOLO_LECTURA, ...SIN_ACCESO]) {
      const intentar = (sql: string, params: unknown[] = []) => codigo(base.comoUsuario(u[quien]!, (tx) => tx.query(sql, params)))
      for (const sql of [
        `update public.plantillas_rutina set nombre = 'Otra' where id = '${v.id}'`,
        `insert into public.plantillas_rutina select * from public.plantillas_rutina where false`,
        `delete from public.plantillas_rutina where id = '${v.id}'`,
        `insert into public.ediciones_plantilla (codigo, base_id, contenido, plantilla) values ('R-10', '${v.id}', '{}', '{}')`,
        `update public.ediciones_plantilla set motivo = 'x'`,
        `delete from public.ediciones_plantilla`,
        `select public.armar_plantilla('${v.id}', '{}')`,
        `select public.enviar_captura_interna('{}')`,
        `select public.borrador_de_plantilla('${v.id}', now())`,
        `select public.exigir_editor_de_plantillas('R-10')`,
      ])
        expect(await intentar(sql), `${quien}: ${sql}`).toBe('42501')
    }
  })

  it('el equipo sigue leyendo todas las versiones, y un cliente ninguna', async () => {
    const contar = (yo: string) => valor<number>(yo, 'select count(*)::int as v from public.plantillas_rutina')
    const todas = (await base.db.query<{ n: number }>('select count(*)::int as n from public.plantillas_rutina')).rows[0]!.n
    for (const quien of ['admin', 'direccion', ...SOLO_LECTURA]) expect(await contar(u[quien]!), quien).toBe(todas)
    for (const quien of ['vencida', 'inactiva', 'cliente']) expect(await contar(u[quien]!), quien).toBe(0)
  })
})

describe('lo que no cambia nunca', () => {
  it.each(CERRADAS)('%s está cerrada', async (rutina) => {
    expect(await libertades(rutina)).toBeNull()
    const v = rutina === 'R-99' ? null : await vigente(rutina)
    expect(await resultado(guardar(rutina, v?.id ?? randomUUID(), v ? { ...contenidoDe(v), nombre: 'Otro título' } : {}))).toMatch(v ? /no se cambia aquí/ : /ya publicó/)
  })

  it.each(ABIERTAS)('%s: tipo, unidad, límites, fórmula, condición, paso y valores salen siempre de la vigente', async (rutina) => {
    const v = await vigente(rutina)
    const l = (await libertades(rutina))!
    const contenido = contenidoDe(v)
    // Se manda todo cambiado: solo el título debe entrar.
    const alterado = {
      ...contenido, nombre: 'Título inventado', modulo: 'otro', por: 'centro', roles_captura: ['mvz'], validaciones: [], foto: 'no', fase: 3, codigo: 'R-17',
      campos: contenido.campos.map((c) => ({
        ...c, tipo: 'texto', unidad: 'otra', min: 7, max: 9, formula: 'suma(a, b)', visibleSi: { campo: 'x', igual: 1 }, paso: 'Otro paso', recordar: true, destino: 'finanzas.movimientos_caja',
        ...(l.obligatoria.includes(c.id) ? {} : { obligatorio: !c.obligatorio }),
        ...(l.opciones.includes(c.id) ? {} : { opciones: [{ valor: 'inventado', etiqueta: 'Inventado' }] }),
      })),
    }
    const b = await guardar(rutina, v.id, alterado)
    expect(b.plantilla.campos).toEqual(v.campos)
    if (!l.centros) expect((await guardar(rutina, v.id, { ...alterado, centros: ['COL'] }, b.actualizado_en)).plantilla.centros).toEqual(v.centros)
    const p = await publicar((await base.db.query<{ e: Borrador }>(`select to_jsonb(e) as e from public.ediciones_plantilla e where estado = 'borrador'`)).rows[0]!.e)
    const publicada = await vigente(rutina)
    expect(publicada).toMatchObject({ id: p.id, version: 101, nombre: 'Título inventado', anterior_id: v.id, vigente_desde: dia(1) })
    for (const columna of ['modulo', 'por', 'roles_captura', 'validaciones', 'foto', 'fase', 'sop', 'indicador', 'quien_captura', 'esperada_desde', 'centros', 'frecuencia', 'frecuencia_texto'] as const)
      expect(publicada[columna as keyof Fila], columna).toEqual(v[columna as keyof Fila])
  })

  it.each(ABIERTAS)('%s: una pregunta de siempre no se quita, salvo las de su lista', async (rutina) => {
    const v = await vigente(rutina)
    const l = (await libertades(rutina))!
    let visto: string | null = null
    for (const c of v.campos) {
      const contenido = contenidoDe(v)
      contenido.campos = contenido.campos.filter((x) => x.id !== c.id)
      const r = await guardar(rutina, v.id, contenido, visto).then((b) => ((visto = b.actualizado_en), 'ok'), (e: Error) => e.message)
      if (l.quitar.includes(c.id)) expect(r, c.id).toBe('ok')
      // La primera puede fallar por ser la primera: igual no entra.
      else expect(r, c.id).toMatch(/no se puede quitar/)
    }
  })

  it('los textos de las fotos y los de opciones cerradas tampoco', async () => {
    const v = await vigente('R-05')
    const contenido = contenidoDe(v)
    pregunta(contenido, 'foto_frasco').etiqueta = 'Foto de cualquier cosa'
    pregunta(contenido, 'vacuna').opciones = [{ valor: 'marek', etiqueta: 'Otra vacuna' }]
    contenido.nombre = 'Vacunas'
    expect((await guardar('R-05', v.id, contenido)).plantilla.campos).toEqual(v.campos)
  })

  it('el orden: la parvada o el área va primero, los pasos no se mueven y una pregunta va después de la que depende', async () => {
    const mover = async (rutina: string, id: string, a: number) => {
      const v = await vigente(rutina)
      const c = contenidoDe(v)
      c.campos.splice(a, 0, ...c.campos.splice(c.campos.findIndex((x) => x.id === id), 1))
      const visto = (await base.db.query<{ v: string }>(`select to_jsonb(actualizado_en) #>> '{}' as v from public.ediciones_plantilla where codigo = $1 and estado = 'borrador'`, [rutina])).rows[0]?.v ?? null
      return guardar(rutina, v.id, c, visto).then((b) => b.plantilla.campos.map((x) => x.id), (e: Error) => e.message)
    }
    expect(await mover('R-10', 'tipo', 0)).toMatch(/«Área» va primero/)
    expect(await mover('R-10', 'tipo_otro', 1)).toMatch(/va después/)
    expect(await mover('R-10', 'observaciones', 1)).toEqual(['area', 'observaciones', 'tipo', 'tipo_otro', 'producto', 'foto_antes', 'foto_despues'])
    // A otro paso no se va: se queda al principio del suyo.
    expect(await mover('R-10', 'foto_antes', 1)).toEqual(['area', 'tipo', 'tipo_otro', 'producto', 'observaciones', 'foto_antes', 'foto_despues'])
    expect(await mover('R-01', 'machos_presentes', 1)).toMatch(/no cambian de lugar/)
  })

  it('las opciones: «Otro» se queda, queda al menos una y un valor no se inventa ni se reusa', async () => {
    const v = await vigente('R-10')
    const con = async (cambio: (o: { valor: string; etiqueta: string }[]) => { valor: string; etiqueta: string }[]) => {
      const c = contenidoDe(await vigente('R-10'))
      pregunta(c, 'tipo').opciones = cambio(pregunta(c, 'tipo').opciones!)
      const visto = (await base.db.query<{ v: string }>(`select to_jsonb(actualizado_en) #>> '{}' as v from public.ediciones_plantilla where estado = 'borrador'`)).rows[0]?.v ?? null
      return guardar('R-10', (await vigente('R-10')).id, c, visto)
    }
    expect(await resultado(con((o) => o.filter((x) => x.valor !== 'otro')))).toMatch(/«Otro» no se quita/)
    expect(await resultado(con(() => []))).toMatch(/al menos una/)
    expect(await resultado(con((o) => [...o, { valor: 'bebederos', etiqueta: 'Bebederos' }]))).toMatch(/no es de esta pregunta/)
    expect(await resultado(con((o) => [...o, { valor: 'extra_1', etiqueta: 'Equipo' }]))).toMatch(/repetida/)
    await publicar(await con((o) => [...o.filter((x) => x.valor !== 'nidos'), { valor: 'extra_1', etiqueta: 'Bebederos' }]))
    expect((await vigente('R-10')).campos.find((c) => c.id === 'tipo')!.opciones!.map((o) => o.valor)).toEqual([
      ...v.campos.find((c) => c.id === 'tipo')!.opciones!.map((o) => o.valor).filter((x) => x !== 'nidos'), 'extra_1',
    ])
    await publicar(await con((o) => o.filter((x) => x.valor !== 'extra_1')))
    expect(await resultado(con((o) => [...o, { valor: 'extra_1', etiqueta: 'Comederos' }]))).toMatch(/ya se usó con otro texto/)
    expect(await resultado(con((o) => [...o, { valor: 'extra_1', etiqueta: 'Bebederos' }, { valor: 'nidos', etiqueta: 'Nidos' }]))).toBe('ok')
  })

  it('el texto de una opción no pasa a otra, y sí vuelve a la suya', async () => {
    const con = async (textos: Record<string, string>) => {
      const v = await vigente('R-10')
      const c = contenidoDe(v)
      pregunta(c, 'tipo').opciones = pregunta(c, 'tipo').opciones!.map((o) => ({ ...o, etiqueta: textos[o.valor] ?? o.etiqueta }))
      const visto = (await base.db.query<{ v: string }>(`select to_jsonb(actualizado_en) #>> '{}' as v from public.ediciones_plantilla where estado = 'borrador'`)).rows[0]?.v ?? null
      return guardar('R-10', v.id, c, visto)
    }
    const [a, b] = (await vigente('R-10')).campos.find((c) => c.id === 'tipo')!.opciones!
    expect(await resultado(con({ [a!.valor]: b!.etiqueta, [b!.valor]: a!.etiqueta }))).toMatch(/es o fue el texto de otra opción/)
    await publicar(await con({ [a!.valor]: 'Texto inventado' }))
    expect(await resultado(con({ [b!.valor]: a!.etiqueta.toUpperCase() }))).toMatch(/es o fue el texto de otra opción/)
    expect(await resultado(con({ [a!.valor]: a!.etiqueta }))).toBe('ok')
  })

  it('lo que se puede quitar no lo lee ninguna vista ni regla, salvo lo que acepta venir vacío', async () => {
    const aceptanVacio = ['producto', 'carga', 'solicitud']
    const sql = (await base.db.query<{ d: string }>(
      `select string_agg(d, ' ') as d from (
         select pg_get_viewdef(c.oid) as d from pg_class c where c.relkind = 'v' and c.relnamespace = 'public'::regnamespace
         union all
         select pg_get_functiondef(p.oid) from pg_proc p where p.pronamespace in ('public'::regnamespace, 'finanzas'::regnamespace) and p.prokind = 'f' and p.proname <> 'libertades_de_plantilla'
       ) x`,
    )).rows[0]!.d
    for (const rutina of ABIERTAS) {
      const v = await vigente(rutina)
      for (const id of (await libertades(rutina))!.quitar) {
        expect(v.validaciones.some((r) => JSON.stringify(r).includes(`"${id}"`)), `${rutina} ${id}`).toBe(false)
        expect(v.campos.some((c) => c.visibleSi?.campo === id || c.formula?.includes(id)), `${rutina} ${id}`).toBe(false)
        if (!aceptanVacio.includes(id)) expect(sql.includes(`'${id}'`), `${rutina} ${id}`).toBe(false)
      }
    }
  })
})

describe('textos y dinero', () => {
  const con = async (rutina: string, cambio: (c: ContenidoPlantilla) => void) => {
    const v = await vigente(rutina)
    const c = contenidoDe(v)
    cambio(c)
    const visto = (await base.db.query<{ v: string }>(`select to_jsonb(actualizado_en) #>> '{}' as v from public.ediciones_plantilla where codigo = $1 and estado = 'borrador'`, [rutina])).rows[0]?.v ?? null
    return guardar(rutina, v.id, c, visto)
  }

  it('los largos se revisan solo en lo que cambió', async () => {
    expect(await resultado(con('R-10', (c) => (c.nombre = 'ab')))).toMatch(/el título de la rutina con más letras/)
    expect(await resultado(con('R-10', (c) => (c.nombre = ' ')))).toMatch(/Escribe el título/)
    expect(await resultado(con('R-10', (c) => (c.nombre = 'x'.repeat(61))))).toMatch(/caben 60/)
    expect(await resultado(con('R-10', (c) => (pregunta(c, 'producto').etiqueta = 'x'.repeat(81))))).toMatch(/caben 80/)
    expect(await resultado(con('R-10', (c) => (pregunta(c, 'producto').ayuda = 'x'.repeat(201))))).toMatch(/caben 200/)
    // «R» o textos largos de origen no estorban a otro cambio.
    expect(await resultado(con('R-24', (c) => (pregunta(c, 'cantidad').etiqueta = '¿Cuántos  necesitas?')))).toBe('ok')
    expect((await con('R-24', (c) => (pregunta(c, 'cantidad').etiqueta = ' ¿Cuántos  necesitas? '))).plantilla.campos.find((c) => c.id === 'cantidad')!.etiqueta).toBe('¿Cuántos necesitas?')
  })

  const COMUNES = [
    '¿Cuánto dinero hay en caja?', '¿Cuánto costó el viaje?', '¿CUÁNTO COSTÓ?', '¿Cuánto cuesta?', '¿Cuánto se pagó?', '¿Cuánto pagaste?', '¿Cuánto cobraste hoy?', '¿Cuánto se cobró?',
    '¿Cuánto efectivo quedó?', 'Total vendido', 'Ventas de hoy', '¿Cuánto gastaste?', 'Gastos', 'Utilidad del mes', 'Ganancias', 'Crédito del cliente', 'credito', 'Deudas', 'Dólares', 'dolar',
  ]

  it('no se pregunta por dinero en ningún texto; «Peso» y «Costales» sí pasan', async () => {
    const paso = pasoDe(await vigente('R-10'))
    for (const texto of ['¿Cuánto costó en $?', 'Monto del día', 'IMPORTES', 'Precio', '¿Qué costo tuvo?', 'Pagos hechos', 'Son 20 pesos', 'Sueldo', 'Número de factura', 'En MXN', ...COMUNES]) {
      expect(await resultado(con('R-10', (c) => (c.nombre = texto))), texto).toMatch(/dinero/)
      expect(await resultado(con('R-10', (c) => (pregunta(c, 'producto').ayuda = texto))), texto).toMatch(/dinero/)
      expect(await resultado(con('R-10', (c) => c.campos.push(nueva(1, { paso, etiqueta: texto })))), texto).toMatch(/dinero/)
      expect(await resultado(con('R-10', (c) => c.campos.push(nueva(1, { paso, tipo: 'opcion', opciones: [{ valor: 'extra_1', etiqueta: texto }, { valor: 'extra_2', etiqueta: 'No' }] })))), texto).toMatch(/dinero/)
    }
    for (const texto of ['Peso del ave', 'Costales vacíos', 'Costado del corral', 'Facturación no', 'Sulfato de cobre', 'Página del cuaderno', 'Ganancia de peso', 'Ganancia diaria de peso']) expect(await resultado(con('R-10', (c) => (c.nombre = texto))), texto).toBe('ok')
  })

  it('ningún texto de las rutinas que se cambian en la app se confunde con dinero', async () => {
    const { rows } = await base.db.query<{ codigo: string; texto: string }>(`
      select distinct p.codigo, t.texto
        from public.plantillas_rutina p
        cross join jsonb_array_elements(p.campos) as c (campo)
        left join lateral jsonb_array_elements(c.campo -> 'opciones') as o (opcion) on true
        cross join lateral unnest(array[p.nombre, p.frecuencia ->> 'momento', c.campo ->> 'etiqueta', c.campo ->> 'ayuda', o.opcion ->> 'etiqueta']) as t (texto)
       where t.texto is not null and public.libertades_de_plantilla(p.codigo) is not null`)
    expect(rows.length).toBeGreaterThan(200)
    for (const { codigo: rutina, texto } of rows) {
      expect(await resultado(base.db.query(`select public.texto_de_plantilla($1, null, 'el texto', 0, 10000)`, [texto])), `${rutina}: ${texto}`).toBe('ok')
    }
  })
})

describe('preguntas nuevas', () => {
  it('las cuatro formas se publican, se guardan y se fusionan', async () => {
    const paso = pasoDe(await vigente('R-26'))
    await cambiar('R-26', (c) => c.campos.push(
      nueva(1, { paso, tipo: 'decimal', unidad: 'L', obligatorio: true }), nueva(2, { paso }), nueva(3, { paso, tipo: 'booleano' }),
      nueva(4, { paso, tipo: 'opcion', opciones: [{ valor: 'extra_1', etiqueta: 'Bien' }, { valor: 'extra_2', etiqueta: 'Mal' }] }),
    ))
    const v = await vigente('R-26')
    expect(v.campos.filter((c) => c.id.startsWith('extra_'))).toEqual([
      { id: 'extra_1', tipo: 'decimal', min: 0, unidad: 'L', paso, etiqueta: 'Pregunta inventada 1', obligatorio: true },
      { id: 'extra_2', tipo: 'texto', paso, etiqueta: 'Pregunta inventada 2' },
      { id: 'extra_3', tipo: 'booleano', paso, etiqueta: 'Pregunta inventada 3' },
      { id: 'extra_4', tipo: 'opcion', paso, etiqueta: 'Pregunta inventada 4', opciones: [{ valor: 'extra_1', etiqueta: 'Bien' }, { valor: 'extra_2', etiqueta: 'Mal' }] },
    ])
    const id = randomUUID()
    expect(await enviar(v, { id, datos: { hora: '06:45', extra_1: 12.5, extra_2: 'Sí' } })).toMatchObject({ resultado: 'creada' })
    expect(await enviar(v, { id, datos: { extra_3: true, extra_4: 'extra_2' }, hora: 1 })).toMatchObject({ resultado: 'fusionada' })
    expect(await datosDe(id)).toMatchObject({ extra_1: 12.5, extra_2: 'Sí', extra_3: true, extra_4: 'extra_2' })
  })

  it('solo una temperatura puede ser menor que cero', async () => {
    const v = await vigente('R-26')
    const paso = pasoDe(v)
    const minimo = async (unidad: string) =>
      (await base.db.query<{ p: { campos: { id: string; min?: number }[] } }>('select public.armar_plantilla($1, $2::text::jsonb) as p', [
        v.id, JSON.stringify({ ...contenidoDe(v), campos: [...contenidoDe(v).campos.filter((c) => !c.id.startsWith('extra_')), nueva(77, { paso, tipo: 'decimal', unidad })] }),
      ])).rows[0]!.p.campos.find((c) => c.id === 'extra_77')!.min
    expect([await minimo('°C'), await minimo('kg')]).toEqual([undefined, 0])
  })

  it('caben cinco, en un paso que siempre sale, con un tipo y una unidad de la lista', async () => {
    const v = await vigente('R-07')
    const con = (...n: ReturnType<typeof nueva>[]) => resultado(guardar('R-07', v.id, { ...contenidoDe(v), campos: [...contenidoDe(v).campos, ...n] }))
    const paso = pasoDe(v)
    expect(await con(...[1, 2, 3, 4, 5, 6].map((n) => nueva(n, { paso })))).toMatch(/Ya hay 5/)
    expect(await con(nueva(1, { paso: 'Salida de aves' }))).toMatch(/en qué paso/)
    expect(await con(nueva(1, { paso: 'Inventado' }))).toMatch(/en qué paso/)
    for (const tipo of ['foto', 'parvada', 'area', 'calculado', 'entero', 'fecha', '']) expect(await con(nueva(1, { paso, tipo })), tipo).toMatch(/cómo se contesta/)
    expect(await con(nueva(1, { paso, tipo: 'decimal', unidad: 'MXN' }))).toMatch(/unidad de la lista/)
    expect(await con(nueva(1, { paso, tipo: 'opcion', opciones: [{ valor: 'extra_1', etiqueta: 'Una' }] }))).toMatch(/de 2 a 8/)
    expect(await con(nueva(1, { paso, id: 'inventada' }))).toMatch(/no es de esta rutina/)
    expect(await con(nueva(1, { paso }), nueva(1, { paso }))).toMatch(/repetida/)
  })

  it.each(['R-04', 'R-07', 'R-08', 'R-14'])('en %s solo pueden ser opcionales', async (rutina) => {
    const v = await vigente(rutina)
    const con = (obligatorio: boolean) => resultado(guardar(rutina, v.id, { ...contenidoDe(v), campos: [...contenidoDe(v).campos, nueva(1, { paso: pasoDe(v), obligatorio })] }))
    expect(await con(true)).toMatch(/opcionales/)
    expect(await con(false)).toBe('ok')
  })

  it('en R-27 no se agregan', async () => {
    const v = await vigente('R-27')
    expect(await resultado(guardar('R-27', v.id, { ...contenidoDe(v), campos: [...contenidoDe(v).campos, nueva(1, { paso: pasoDe(v) })] }))).toMatch(/no se le agregan/)
  })

  it('una que se quitó no vuelve con otro tipo ni otra unidad', async () => {
    const paso = pasoDe(await vigente('R-10'))
    await cambiar('R-10', (c) => c.campos.push(nueva(1, { paso, tipo: 'decimal', unidad: 'kg' })))
    await cambiar('R-10', (c) => (c.campos = c.campos.filter((x) => x.id !== 'extra_1')))
    expect(await resultado(cambiar('R-10', (c) => c.campos.push(nueva(1, { paso, tipo: 'texto' }))))).toMatch(/de otra forma/)
    expect(await resultado(cambiar('R-10', (c) => c.campos.push(nueva(1, { paso, tipo: 'decimal', unidad: 'L' }))))).toMatch(/de otra forma/)
    expect(await resultado(cambiar('R-10', (c) => c.campos.push(nueva(1, { paso, tipo: 'decimal', unidad: 'kg' }))))).toBe('ok')
  })
})

describe('publicar y regresar', () => {
  it('numera desde 101, deja una sola vigente y conserva todas', async () => {
    const antes = await versiones('R-10')
    expect((await cambiar('R-10', (c) => (c.nombre = 'Limpieza A'))).version).toBe(101)
    expect((await cambiar('R-10', (c) => (c.nombre = 'Limpieza B'))).version).toBe(102)
    const ahora = await versiones('R-10')
    expect(ahora.filter((v) => v.vigente).map((v) => v.version)).toEqual([102])
    expect(ahora.slice(0, antes.length).map((v) => ({ ...v, vigente: null, actualizado_en: null }))).toEqual(antes.map((v) => ({ ...v, vigente: null, actualizado_en: null })))
    expect(ahora.at(-1)!.anterior_id).toBe(ahora.at(-2)!.id)
  })

  it('no publica un borrador viejo, sin cambios, sin motivo ni sobre una versión que ya no es la vigente', async () => {
    const v = await vigente('R-10')
    const c = contenidoDe(v)
    const igual = await guardar('R-10', v.id, c)
    expect(await resultado(publicar(igual))).toMatch(/No hay cambios/)
    const b = await guardar('R-10', v.id, { ...c, nombre: 'Limpieza A' }, igual.actualizado_en)
    expect(await resultado(publicar(igual))).toMatch(/Otra persona cambió este borrador/)
    expect(await resultado(guardar('R-10', v.id, c, igual.actualizado_en))).toMatch(/Otra persona cambió este borrador/)
    expect(await resultado(guardar('R-10', v.id, c))).toMatch(/Otra persona cambió este borrador/)
    expect(await resultado(publicar(b, '  '))).toMatch(/Escribe por qué/)
    expect(await resultado(publicar(b, 'x'.repeat(201)))).toMatch(/caben 200/)
    await publicar(b)
    expect(await resultado(publicar(b))).toMatch(/Otra persona cambió este borrador/)
    expect(await resultado(guardar('R-10', v.id, { ...c, nombre: 'Limpieza B' }))).toMatch(/ya publicó un cambio/)
    // Una migración publicó por su lado: el borrador ya no sirve.
    const w = await vigente('R-10')
    const otro = await guardar('R-10', w.id, { ...contenidoDe(w), nombre: 'Limpieza C' })
    await base.db.query('update public.plantillas_rutina set vigente = (id = $1) where codigo = $2 and (vigente or id = $1)', [v.id, 'R-10']).catch(async () => {
      await base.db.query('update public.plantillas_rutina set vigente = false where id = $1', [w.id])
      await base.db.query('update public.plantillas_rutina set vigente = true where id = $1', [v.id])
    })
    expect(await resultado(publicar(otro))).toMatch(/ya publicó un cambio/)
    expect(await resultado(descartar(otro))).toBe('ok')
  })

  it('hay un borrador por rutina, y descartarlo no lo borra', async () => {
    const v = await vigente('R-10')
    const b = await guardar('R-10', v.id, { ...contenidoDe(v), nombre: 'Limpieza A' })
    await descartar(b)
    expect((await base.db.query('select estado from public.ediciones_plantilla')).rows).toEqual([{ estado: 'descartada' }])
    expect((await vigente('R-10')).id).toBe(v.id)
    await guardar('R-10', v.id, { ...contenidoDe(v), nombre: 'Limpieza B' })
    await expect(base.db.query(`insert into public.ediciones_plantilla (codigo, base_id, contenido, plantilla) values ('R-10', $1, '{}', '{}')`, [v.id])).rejects.toThrow(/un_borrador/)
  })

  it('queda quién la publicó, en la auditoría y en el historial', async () => {
    const p = await cambiar('R-10', (c) => (c.nombre = 'Limpieza A'))
    const r = await base.db.query<{ persona_id: string }>(`select persona_id from public.auditoria where tabla = 'public.plantillas_rutina' and registro_id::text = $1 and accion ilike 'insert'`, [p.id])
    expect(r.rows).toEqual([{ persona_id: u.admin }])
  })

  it('días y centros: uno o más; los siete son «diaria»; conserva desde cuándo se espera', async () => {
    await base.db.query(`update public.plantillas_rutina set esperada_desde = '2026-01-15' where codigo = 'R-26'`)
    await cambiar('R-26', (c) => Object.assign(c, { dias: [5, 1, 1, 3], momento: '07:00', centros: ['TET', 'VER'] }))
    const v = await vigente('R-26')
    expect(v.frecuencia).toMatchObject({ tipo: 'semanal', dias: [1, 3, 5], momento: '07:00' })
    expect(v).toMatchObject({ frecuencia_texto: 'lunes, miércoles, viernes · 07:00', centros: ['VER', 'TET'], esperada_desde: '2026-01-15' })
    await cambiar('R-26', (c) => (c.dias = [0, 1, 2, 3, 4, 5, 6]))
    expect((await vigente('R-26')).frecuencia).toEqual({ ...v.frecuencia, tipo: 'diaria', dias: undefined })
    expect(await resultado(cambiar('R-26', (c) => (c.dias = [])))).toMatch(/al menos un día/)
    expect(await resultado(cambiar('R-26', (c) => (c.centros = [])))).toMatch(/al menos un centro/)
    expect(await resultado(cambiar('R-26', (c) => (c.dias = [9])))).toMatch(/no existe/)
    expect(await resultado(cambiar('R-26', (c) => (c.centros = ['XXX'])))).toMatch(/no existe/)
    // En una bitácora solo la hora.
    await cambiar('R-01', (c) => Object.assign(c, { dias: [1], momento: '18:00' }))
    expect((await vigente('R-01')).frecuencia).toMatchObject({ tipo: 'diaria', momento: '18:00' })
  })

  it('regresar entra hoy si no mueve días ni centros de lo que se usa hoy, y conserva las preguntas de siempre', async () => {
    const [v1, v2] = await versiones('R-01')
    const l = (await libertades('R-01'))!
    const contenido = contenidoParaRegresar(v2!, v1!, v2!, l)
    contenido.nombre = 'Bitácora de antes'
    const p = await publicar(await guardar('R-01', v2!.id, contenido, null, v1!.id))
    expect(p.vigente_desde).toBe(HOY)
    expect((await vigente('R-01')).campos.map((c) => c.id)).toEqual(v2!.campos.map((c) => c.id))

    // Un cambio de días que entra mañana, y regresar antes de que entre: hoy no cambió nada, así que entra hoy.
    const original = await vigente('R-26')
    await cambiar('R-26', (c) => (c.dias = [1]))
    const sinViernes = await vigente('R-26')
    const deRegreso = (de: Fila, a: Fila) => contenidoParaRegresar(de, a, original, { orden: true, obligatoria: [], quitar: [], opciones: ['revision'], cuando: 'dias', centros: true, nuevas: 'si' })
    expect((await publicar(await guardar('R-26', sinViernes.id, deRegreso(sinViernes, original), null, original.id))).vigente_desde).toBe(HOY)
    // Si ya se usan otros días, entra mañana.
    const actual = await vigente('R-26')
    expect((await publicar(await guardar('R-26', actual.id, deRegreso(actual, sinViernes), null, sinViernes.id))).vigente_desde).toBe(dia(1))
    expect(await resultado(guardar('R-26', (await vigente('R-26')).id, contenido, null, v1!.id))).toMatch(/no es de esta rutina/)
  })
})

describe('publicar no mueve nada', () => {
  /** Todo lo que calcula algo con capturas. */
  const calculos = async () => {
    const yo = u.toda!
    const sabado = -((new Date(`${HOY}T12:00:00Z`).getUTCDay() + 1) % 7)
    const vistas = ['v_alertas', 'v_indicadores_parvada_dia', 'v_datos_por_revisar', 'v_aves_parvada', 'v_existencias', 'v_lotes_incubacion', 'v_calendario_vacunas', 'v_movimientos_inventario', 'v_movimientos_parvada', 'v_tendencia_parvada', 'v_tareas_tardias']
    const r: Record<string, unknown> = {}
    for (const v of vistas) r[v] = await valor(yo, `select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text), '[]') as v from public.${v} x`)
    for (const c of ['VER', 'CDMX', 'TET'] as const) for (const corte of [dia(sabado - 7), dia(sabado)]) r[`informe ${c} ${corte}`] = await valor(yo, 'select public.informe_semanal($1, $2) as v', [await base.idCentro(c), corte])
    r.tableros = await valor(yo, 'select public.indicadores_red($1, 4) as v', [dia(sabado + 7)])
    r.abasto = await valor(yo, 'select public.abasto_de_la_red() as v')
    r.avisos = await valor(yo, 'select public.mis_avisos() as v')
    // La hora en que se arma cada uno no cuenta.
    return JSON.parse(JSON.stringify(r, (k, x: unknown) => (k === 'calculado_en' ? undefined : x))) as Record<string, unknown>
  }

  it('alertas, indicadores, informe, tableros, Abasto, datos por revisar y avisos dan lo mismo antes y después', async () => {
    const antes = await calculos()
    expect((antes.v_alertas as unknown[]).length).toBeGreaterThan(0)
    expect((antes.v_datos_por_revisar as unknown[]).length).toBeGreaterThan(0)
    expect(JSON.stringify(antes)).toContain('Camioneta inventada')
    for (const rutina of ABIERTAS) {
      const l = (await libertades(rutina))!
      const v = await vigente(rutina)
      await cambiar(rutina, (c) => {
        c.nombre = `Título inventado ${rutina}`
        c.momento = 'Al terminar el día'
        for (const x of c.campos) x.etiqueta = `${x.etiqueta} (nuevo)`.slice(0, 80)
        if (l.cuando === 'dias') c.dias = [2]
        if (l.centros) c.centros = ['VER']
        c.campos = c.campos.filter((x) => !l.quitar.includes(x.id))
        if (l.nuevas !== 'no') c.campos.push(nueva(1, { paso: pasoDe(v), tipo: 'decimal', obligatorio: l.nuevas === 'si' }))
      })
    }
    const despues = await calculos()
    for (const clave of Object.keys(antes)) expect(despues[clave], clave).toEqual(antes[clave])
  })
})

/* ------------------------------------------------------------------------------------------ */

const datosDe = async (id: string) => (await base.db.query<{ datos: Record<string, unknown> }>('select datos from public.capturas where id = $1', [id])).rows[0]?.datos

const INICIO = Date.now() - 3_600_000
/** Una captura como la manda el celular. `hora` separa los cambios de cada uno. */
async function enviar(
  v: Fila,
  { id = randomUUID(), datos, tarea = null, parvada = null, hora = 0, centro = 'VER', fecha = HOY, yo = u.responsable! }: {
    id?: string; datos: Record<string, unknown>; tarea?: string | null; parvada?: string | null; hora?: number; centro?: 'VER' | 'CDMX'; fecha?: string; yo?: string
  },
): Promise<{ resultado: string; conflictos: number }> {
  const marca = new Date(INICIO + hora * 60_000).toISOString()
  return valor(yo, 'select public.enviar_captura($1::text::jsonb) as v', [
    JSON.stringify({
      id, tarea_id: tarea, centro_id: await base.idCentro(centro), plantilla_id: v.id, plantilla_version: v.version, fecha, parvada_id: parvada, datos,
      campos_actualizados_en: Object.fromEntries(Object.keys(datos).map((k) => [k, marca])), fotos: [], capturado_en: marca, dispositivo: `celular-${hora}`, autor_id: yo,
    }),
  ])
}

describe('envíos con versiones distintas', () => {
  const tareaDe = async (rutina: string) => (await base.db.query<{ t: string }>('select public.id_tarea($1, $2, $3, null) as t', [await base.idCentro('VER'), rutina, HOY])).rows[0]!.t

  it('una captura hecha sin señal con la versión anterior llega después de publicar y conserva la suya', async () => {
    const vieja = await vigente('R-26')
    const id = await tareaDe('R-26')
    await cambiar('R-26', (c) => (c.nombre = 'Abrir el centro'))
    await cambiar('R-26', (c) => c.campos.push(nueva(1, { paso: 'Revisión', obligatorio: true })))
    const captura = { id, tarea: id, datos: { hora: '06:45', revision: ['agua'] } }
    expect(await enviar(vieja, captura)).toMatchObject({ resultado: 'creada' })
    expect(await enviar(vieja, captura)).toMatchObject({ resultado: 'sin_cambios' })
    expect((await base.db.query('select plantilla_id, plantilla_version from public.capturas where id = $1', [id])).rows).toEqual([{ plantilla_id: vieja.id, plantilla_version: vieja.version }])
    // No le falta nada por no traer la pregunta que no existía.
    expect(await valor(u.toda!, `select count(*)::int as v from public.v_datos_por_revisar where captura_id = $1`, [id])).toBe(0)
  })

  it.each([[true], [false]])('dos celulares con la misma tarea se juntan (primero la versión anterior: %s)', async (primeroVieja) => {
    const vieja = await vigente('R-26')
    await cambiar('R-26', (c) => c.campos.push(nueva(1, { paso: 'Revisión' })))
    const publicada = await vigente('R-26')
    const id = await tareaDe('R-26')
    const [a, b] = primeroVieja ? [vieja, publicada] : [publicada, vieja]
    const de = (v: Fila) => (v === vieja ? { id, tarea: id, datos: { hora: '06:45', observaciones: 'Todo bien' }, hora: 1 } : { id, tarea: id, datos: { hora: '06:45', extra_1: 'Nueva' }, hora: 2 })
    // A la vez, como cuando los dos recuperan la señal.
    const [ra, rb] = await Promise.all([enviar(a!, de(a!)), enviar(b!, de(b!))])
    expect([ra.resultado, rb.resultado]).toEqual(['creada', 'fusionada'])
    expect(await enviar(b!, de(b!))).toMatchObject({ resultado: 'sin_cambios' })
    expect(await enviar(a!, de(a!))).toMatchObject({ resultado: 'sin_cambios' })
    const filas = (await base.db.query('select plantilla_id, plantilla_version, datos from public.capturas where tarea_id = $1', [id])).rows
    expect(filas).toEqual([{ plantilla_id: a!.id, plantilla_version: a!.version, datos: { hora: '06:45', observaciones: 'Todo bien', extra_1: 'Nueva' } }])
  })

  it('con otra rutina, otro centro, otra fecha, otra parvada o una versión que no existe falla igual que siempre', async () => {
    const vieja = await vigente('R-26')
    await cambiar('R-26', (c) => (c.nombre = 'Abrir el centro'))
    const publicada = await vigente('R-26')
    const id = randomUUID()
    const datos = { hora: '06:45' }
    await enviar(vieja, { id, datos })
    expect(await codigo(enviar(await vigente('R-19'), { id, datos }))).toBe('22023')
    expect(await codigo(enviar(publicada, { id, datos, fecha: dia(-1) }))).toBe('22023')
    expect(await codigo(enviar(publicada, { id, datos, centro: 'CDMX', yo: u.toda! }))).not.toBe('ok')
    expect(await codigo(enviar(publicada, { id, datos, parvada: 'de000000-0000-4000-8000-000000000301' }))).toBe('22023')
    expect(await codigo(enviar({ ...publicada, version: 77 }, { id, datos }))).toBe('23503')
    // Y quien no captura esa rutina tampoco entra por ahí.
    expect(await codigo(enviar(publicada, { id, datos, yo: u.campo! }))).toBe('42501')
  })

  it('el conteo de bodega se envía igual con una pregunta opcional publicada', async () => {
    await cambiar('R-08', (c) => c.campos.push(nueva(1, { paso: 'Movimiento' })))
    expect(await enviar(await vigente('R-08'), { datos: { producto: 'Alimento postura', tipo_movimiento: 'conteo', cantidad: 10, unidad: 'kg', cantidad_kg: 10 } })).toMatchObject({ resultado: 'creada' })
  })

  it('quién captura es igual en todas las versiones de cada rutina', async () => {
    const r = await base.db.query<{ codigo: string }>(`select codigo from public.plantillas_rutina group by codigo having count(distinct (select array_agg(x order by x) from unnest(roles_captura) x)) > 1`)
    expect(r.rows).toEqual([])
  })
})

describe('una migración de plantillas hecha después de un cambio en la app', () => {
  it('pasa si nadie cambió la rutina; si ya se cambió, se detiene y lo dice', async () => {
    const [v] = (await base.db.query<{ codigo: string }>(`select codigo from public.plantillas_rutina where vigente and version < 100 and codigo in ('R-02', 'R-03', 'R-16', 'R-24', 'R-27') order by codigo limit 1`)).rows
    const alto = sqlAlto([v as Plantilla])
    await base.db.exec(alto)
    await cambiar(v!.codigo, (c) => (c.nombre = 'Nombre inventado'))
    await expect(base.db.exec(alto)).rejects.toThrow(`Esta rutina se cambió en la app. Junta los cambios antes de aplicar. (${v!.codigo})`)
  })
})

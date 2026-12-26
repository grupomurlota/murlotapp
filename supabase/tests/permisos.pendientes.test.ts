// @vitest-environment node
/**
 * Pendientes del centro (0034, RF-CEN-16 y RF-CEN-17): permisos por fila, fotos, cambios que llegan en
 * cualquier orden, cuenta en pausa, solicitudes de insumos (R-24) y las mismas cuentas que hace el celular.
 * Todo inventado.
 */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { aplicarCambios, diasAbierta, type CambioIncidencia, type Incidencia } from '../../src/lib/dominio/incidencias'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

let base: BaseDePrueba
let VER = ''
let CDMX = ''
/** Hoy en México según la base. */
let HOY = ''
const u = { direccion: '', mvz: '', compras: '', admin: '', comercial: '', administracion: '', formacion: '', respVer: '', logisticaVer: '', campoVer: '', betoVer: '', respCdmx: '' }

type Fila = Incidencia & { dias_abierta: number; actualizado_por: string | null }

// --- Fechas -------------------------------------------------------------------

/** `AAAA-MM-DD`, `dias` después (o antes) de hoy. */
const dia = (dias: number) => new Date(Date.parse(`${HOY}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10)
/** Mediodía en México de ese día, como lo escribe el celular. */
const hora = (dias: number, hhmm = '18:00') => `${dia(dias)}T${hhmm}:00.000Z`

// --- Hacer --------------------------------------------------------------------

/** 'ok' o el código de error de PostgreSQL. */
const codigo = (accion: Promise<unknown>): Promise<string> =>
  accion.then(
    () => 'ok',
    (error: { code?: string }) => error.code ?? String(error),
  )
const consultar = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T[]> => (await base.comoUsuario(yo, (tx) => tx.query<T>(sql, params))).rows

/** Como la app: insert … on conflict do nothing. */
async function insertar(yo: string, tabla: string, fila: Record<string, unknown>): Promise<string> {
  const columnas = Object.keys(fila)
  await consultar(yo, `insert into public.${tabla} (${columnas.join(', ')}) values (${columnas.map((_, i) => `$${i + 1}`).join(', ')}) on conflict (id) do nothing`, Object.values(fila))
  return fila.id as string
}
const agregar = (yo: string, extra: Record<string, unknown> = {}) =>
  insertar(yo, 'incidencias', { id: randomUUID(), centro_id: VER, texto: 'Bisagra floja (inventado)', creado_por: yo, ...extra })
const cambiar = (yo: string, incidencia: string, extra: Record<string, unknown>) =>
  insertar(yo, 'incidencias_cambios', { id: randomUUID(), incidencia_id: incidencia, centro_id: VER, hecho_en: new Date().toISOString(), creado_por: yo, ...extra })
/** La fila como la recibe la app: fechas en texto. */
const leer = async (id: string): Promise<Fila | undefined> =>
  (await base.db.query<{ f: Fila }>('select to_jsonb(v) as f from public.v_incidencias v where id = $1', [id])).rows[0]?.f
const cuantas = async (yo: string, tabla: string, id: string) => (await consultar(yo, `select 1 from public.${tabla} where id = $1`, [id])).length

async function subirFoto(yo: string, carpeta = '2026-12', centro = VER): Promise<string> {
  const ruta = `${centro}/${carpeta}/${randomUUID()}.jpg`
  await consultar(yo, `insert into storage.objects (bucket_id, name) values ('evidencias', $1)`, [ruta])
  return ruta
}
const veFoto = async (yo: string, ruta: string) => (await consultar(yo, 'select 1 from storage.objects where name = $1', [ruta])).length === 1

/** Captura como la manda la app. Reenviar con el mismo id y otros datos es corregirla. */
async function capturar(yo: string, rutina: string, id: string, datos: Record<string, unknown>, minuto = 0, fecha = dia(-2)): Promise<void> {
  const marca = hora(-2, `18:${String(minuto).padStart(2, '0')}`)
  const p = (await base.db.query<{ id: string; version: number }>('select id, version from public.plantillas_rutina where vigente and codigo = $1', [rutina])).rows[0]!
  await consultar(yo, 'select public.enviar_captura($1::text::jsonb)', [
    JSON.stringify({
      id, centro_id: VER, plantilla_id: p.id, plantilla_version: p.version, fecha, datos,
      campos_actualizados_en: Object.fromEntries(Object.keys(datos).map((k) => [k, marca])), capturado_en: marca, dispositivo: 'celular-a', autor_id: yo,
    }),
  ])
}
const pedido = (extra: Record<string, unknown> = {}) => ({ insumo_tipo: 'otro', descripcion: 'Lona (inventado)', cantidad: 2, unidad: 'rollos', fecha_requerida: dia(10), ...extra })

beforeAll(async () => {
  base = await crearBaseDePrueba({ demo: true })
  VER = await base.idCentro('VER')
  CDMX = await base.idCentro('CDMX')
  HOY = (await base.db.query<{ h: string }>('select public.hoy_mx()::text as h')).rows[0]!.h
  u.direccion = await base.crearUsuarioDePrueba('direccion@ejemplo.test', 'direccion', null)
  u.mvz = await base.crearUsuarioDePrueba('mvz@ejemplo.test', 'mvz', null)
  u.compras = await base.crearUsuarioDePrueba('compras@ejemplo.test', 'compras', null)
  u.admin = await base.crearUsuarioDePrueba('admin@ejemplo.test', 'admin_app', null)
  u.comercial = await base.crearUsuarioDePrueba('comercial@ejemplo.test', 'comercial', null)
  u.administracion = await base.crearUsuarioDePrueba('administracion@ejemplo.test', 'administracion', null)
  u.formacion = await base.crearUsuarioDePrueba('formacion@ejemplo.test', 'formacion', 'VER')
  u.respVer = await base.crearUsuarioDePrueba('resp.veranda@ejemplo.test', 'responsable_centro', 'VER')
  u.logisticaVer = await base.crearUsuarioDePrueba('logistica.veranda@ejemplo.test', 'logistica', 'VER')
  u.campoVer = await base.crearUsuarioDePrueba('campo.veranda@ejemplo.test', 'campo', 'VER')
  u.betoVer = await base.crearUsuarioDePrueba('beto.veranda@ejemplo.test', 'campo', 'VER')
  u.respCdmx = await base.crearUsuarioDePrueba('resp.cdmx@ejemplo.test', 'responsable_centro', 'CDMX')
})

afterAll(async () => {
  await base?.cerrar()
})

describe('quién ve y quién escribe', () => {
  it('campo agrega un pendiente y reenviarlo no lo duplica', async () => {
    const id = await agregar(u.campoVer)
    await agregar(u.campoVer, { id })
    expect(await cuantas(u.campoVer, 'incidencias', id)).toBe(1)
    expect(await leer(id)).toMatchObject({ estado: 'abierta', categoria: 'otra', prioridad: 'normal', le_toca_a: 'centro', abierta_el: HOY, creado_por: u.campoVer })
  })

  it('quien no debe no ve ni escribe', async () => {
    const id = await agregar(u.campoVer)
    const cambio = await cambiar(u.campoVer, id, { nota: 'Ya se midió (inventado)' })
    for (const [quien, yo] of Object.entries({ respCdmx: u.respCdmx, comercial: u.comercial, administracion: u.administracion, formacion: u.formacion })) {
      for (const tabla of ['incidencias', 'v_incidencias']) expect(await consultar(yo, `select 1 from public.${tabla} where centro_id = $1`, [VER]), quien).toEqual([])
      expect(await cuantas(yo, 'incidencias_cambios', cambio), quien).toBe(0)
      expect(await codigo(agregar(yo)), quien).toBe('42501')
      expect(await codigo(cambiar(yo, id, { nota: 'No debe pasar (inventado)' })), quien).toBe('42501')
    }
    for (const sql of ['select 1 from public.incidencias', 'select 1 from public.incidencias_cambios', 'select 1 from public.v_incidencias',
      `insert into public.incidencias (id, centro_id, texto) values (gen_random_uuid(), '${VER}', 'x')`]) {
      expect(await codigo(base.comoAnon((tx) => tx.query(sql))), sql).toBe('42501')
    }
  })

  it('la red, el responsable y logística agregan y cambian; quien administra la app solo ve', async () => {
    for (const quien of ['direccion', 'mvz', 'compras', 'respVer', 'logisticaVer'] as const) {
      const id = await agregar(u[quien])
      await cambiar(u[quien], id, { estado: 'en_atencion', prioridad: 'urgente', le_toca_a: 'mvz' })
      expect(await leer(id), quien).toMatchObject({ estado: 'en_atencion', prioridad: 'urgente', le_toca_a: 'mvz' })
      expect(await cuantas(u.admin, 'incidencias', id)).toBe(1)
      expect(await codigo(cambiar(u.admin, id, { nota: 'No debe pasar (inventado)' }))).toBe('42501')
    }
    expect(await codigo(agregar(u.admin))).toBe('42501')
  })

  it('nadie registra a nombre de otra persona', async () => {
    expect(await codigo(agregar(u.campoVer, { creado_por: u.betoVer }))).toBe('PT401')
    const id = await agregar(u.campoVer)
    expect(await codigo(cambiar(u.campoVer, id, { nota: 'Inventado', creado_por: u.betoVer }))).toBe('PT401')
  })

  it('campo anota pero no cambia estado, prioridad ni a quién le toca', async () => {
    const id = await agregar(u.campoVer)
    for (const extra of [{ estado: 'resuelta' }, { prioridad: 'urgente' }, { le_toca_a: 'compras' }, { estado: 'resuelta', nota: 'Con nota (inventado)' }]) {
      expect(await codigo(cambiar(u.campoVer, id, extra)), JSON.stringify(extra)).toBe('42501')
    }
    expect(await codigo(cambiar(u.campoVer, id, { nota: 'Ya se midió (inventado)' }))).toBe('ok')
    expect(await leer(id)).toMatchObject({ estado: 'abierta', prioridad: 'normal', le_toca_a: 'centro' })
  })

  it('nadie actualiza ni borra directo', async () => {
    const id = await agregar(u.campoVer)
    for (const yo of [u.direccion, u.respVer]) {
      for (const tabla of ['incidencias', 'incidencias_cambios']) {
        expect(await codigo(consultar(yo, `update public.${tabla} set centro_id = centro_id`))).toBe('42501')
        expect(await codigo(consultar(yo, `delete from public.${tabla}`))).toBe('42501')
      }
    }
    expect(await leer(id)).toBeDefined()
  })

  it('un cambio no apunta a un pendiente de otro centro', async () => {
    const id = await agregar(u.respCdmx, { centro_id: CDMX })
    expect(await codigo(cambiar(u.respVer, id, { estado: 'resuelta' }))).toBe('23503')
    expect(await codigo(cambiar(u.respVer, id, { estado: 'resuelta', centro_id: CDMX }))).toBe('42501')
    expect(await leer(id)).toMatchObject({ estado: 'abierta' })
  })

  it.each(['temporal', 'desactivada'])('con la cuenta en pausa (%s) espera, y al activarse se envía lo mismo', async (causa) => {
    const ana = await base.crearUsuarioDePrueba(`ana.${causa}@ejemplo.test`, 'campo', 'VER')
    const previo = await agregar(ana)
    const id = randomUUID()
    const nota = { id: randomUUID(), nota: 'Ya se midió (inventado)' }

    if (causa === 'temporal') await base.db.query('select public.exigir_cambio_de_contrasena($1)', [ana])
    else await base.db.query('update public.personas set activa = false where id = $1', [ana])
    expect(await codigo(agregar(ana, { id }))).toBe('PT401')
    // La foto no llega a revisarse: un rechazo haría perder el pendiente.
    expect(await codigo(agregar(ana, { id, foto_ruta: `${VER}/2026-12/${randomUUID()}.jpg` }))).toBe('PT401')
    expect(await codigo(cambiar(ana, previo, nota))).toBe('PT401')
    expect(await codigo(cambiar(ana, previo, { estado: 'resuelta' }))).toBe('PT401')
    expect(await cuantas(ana, 'incidencias', previo)).toBe(0)

    if (causa === 'temporal') {
      await base.db.query('delete from public.contrasenas_temporales where persona_id = $1', [ana])
      await base.db.query(`update auth.users set raw_app_meta_data = '{}' where id = $1`, [ana])
    } else await base.db.query('update public.personas set activa = true where id = $1', [ana])
    await agregar(ana, { id })
    await cambiar(ana, previo, nota)
    expect(await cuantas(ana, 'incidencias', id)).toBe(1)
    expect(await cuantas(ana, 'incidencias_cambios', nota.id)).toBe(1)
  })
})

describe('fotos', () => {
  it('la propia ya subida pasa; una ajena, de otro lugar o que no existe, no', async () => {
    const propia = await subirFoto(u.campoVer)
    const ajena = await subirFoto(u.betoVer)
    const deCdmx = await subirFoto(u.respCdmx, '2026-12', CDMX)
    const comprobante = await subirFoto(u.respVer, 'finanzas')

    // Compras la ve solo cuando el pendiente la cita; el responsable de otro centro, nunca.
    expect(await veFoto(u.compras, propia)).toBe(false)
    const id = await agregar(u.campoVer, { foto_ruta: propia })
    await agregar(u.campoVer, { id, foto_ruta: propia })
    expect((await leer(id))?.foto_ruta).toBe(propia)
    for (const yo of [u.compras, u.betoVer]) expect(await veFoto(yo, propia)).toBe(true)
    for (const yo of [u.respCdmx, u.comercial, u.formacion]) expect(await veFoto(yo, propia)).toBe(false)

    expect(await codigo(agregar(u.campoVer, { foto_ruta: ajena }))).toBe('22023')
    // Verla en un pendiente ajeno no da permiso de citarla.
    expect(await codigo(agregar(u.betoVer, { foto_ruta: propia }))).toBe('22023')
    expect(await codigo(agregar(u.campoVer, { foto_ruta: `${VER}/2026-12/${randomUUID()}.jpg` }))).toBe('22023')
    expect(await codigo(agregar(u.direccion, { foto_ruta: deCdmx }))).toBe('22023')
    expect(await codigo(agregar(u.respVer, { foto_ruta: comprobante }))).toBe('22023')
    for (const ruta of [ajena, deCdmx, comprobante]) expect(await veFoto(u.compras, ruta)).toBe(false)
  })

  it('una foto propia de un centro no se cita en el pendiente de otro', async () => {
    const dos = await base.crearUsuarioDePrueba('dos.centros@ejemplo.test', 'responsable_centro', 'VER')
    await base.agregarMembresia(dos, 'responsable_centro', 'CDMX')
    const ruta = await subirFoto(dos, '2026-12', CDMX)
    expect(await codigo(agregar(dos, { foto_ruta: ruta }))).toBe('22023')
    expect(await codigo(agregar(dos, { foto_ruta: ruta, centro_id: CDMX }))).toBe('ok')
  })
})

describe('estado y fechas', () => {
  it('gana el cambio más reciente aunque llegue primero', async () => {
    const id = await agregar(u.respVer, { abierta_el: dia(-6) })
    await cambiar(u.respVer, id, { estado: 'resuelta', hecho_en: hora(-3) })
    await cambiar(u.compras, id, { estado: 'en_atencion', prioridad: 'urgente', hecho_en: hora(-4) })
    expect(await leer(id)).toMatchObject({ estado: 'resuelta', cerrada_el: dia(-3), prioridad: 'urgente', dias_abierta: 3 })
  })

  it('reabrir borra la fecha de cierre', async () => {
    const id = await agregar(u.respVer, { abierta_el: dia(-4) })
    await cambiar(u.respVer, id, { estado: 'resuelta', hecho_en: hora(-3) })
    await cambiar(u.respVer, id, { estado: 'abierta', hecho_en: hora(-2) })
    expect(await leer(id)).toMatchObject({ estado: 'abierta', cerrada_el: null, dias_abierta: 4 })
  })

  it('una hora adelantada se recorta y no gana para siempre', async () => {
    const id = await agregar(u.respVer)
    const cambio = await cambiar(u.respVer, id, { estado: 'resuelta', hecho_en: hora(2) })
    expect((await base.db.query('select 1 from public.incidencias_cambios where id = $1 and hecho_en <= now()', [cambio])).rows).toHaveLength(1)
    await new Promise((listo) => setTimeout(listo, 5))
    await cambiar(u.respVer, id, { estado: 'abierta' })
    expect(await leer(id)).toMatchObject({ estado: 'abierta', cerrada_el: null })
  })

  it('el alta no puede venir ya cerrada y una fecha adelantada se recorta a hoy', async () => {
    expect(await leer(await agregar(u.respVer, { estado: 'resuelta', cerrada_el: HOY }))).toMatchObject({ estado: 'abierta', cerrada_el: null })
    expect(await leer(await agregar(u.respVer, { abierta_el: dia(2) }))).toMatchObject({ abierta_el: HOY, estado: 'abierta' })
    // Una fecha sin fin rompería la cuenta de días de toda la lista.
    expect(await codigo(agregar(u.respVer, { abierta_el: '-infinity' }))).toBe('23514')
  })

  it('un cambio trae algo, y cancelar lleva nota', async () => {
    const id = await agregar(u.respVer)
    expect(await codigo(cambiar(u.respVer, id, {}))).toBe('23514')
    expect(await codigo(cambiar(u.respVer, id, { estado: 'cancelada' }))).toBe('23514')
    expect(await codigo(cambiar(u.respVer, id, { estado: 'cancelada', nota: 'Ya no hace falta (inventado)' }))).toBe('ok')
    expect(await leer(id)).toMatchObject({ estado: 'cancelada', cerrada_el: HOY })
    expect(await codigo(agregar(u.respVer, { texto: ' \n ' }))).toBe('23514')
  })
})

describe('igual que en el celular (src/lib/dominio/incidencias.ts)', () => {
  it('días abiertos', async () => {
    const casos: [string, string | null, string][] = [
      [dia(-4), null, HOY], [dia(-4), dia(-1), HOY], [dia(1), null, HOY], [HOY, null, HOY], [dia(-1), dia(-3), HOY], ['2027-02-26', null, '2027-03-08'],
    ]
    const enSql: number[] = []
    for (const caso of casos) enSql.push((await base.db.query<{ d: number }>('select public.dias_abierta($1, $2, $3) as d', caso)).rows[0]!.d)
    expect(enSql).toEqual([4, 3, 0, 0, 0, 10])
    expect(casos.map((c) => diasAbierta(...c))).toEqual(enSql)
  })

  it('una secuencia de cambios, en cualquier orden de llegada', async () => {
    const [idA, idB] = [randomUUID(), randomUUID()].sort() as [string, string]
    const nada = { estado: null, prioridad: null, le_toca_a: null, nota: null }
    // Dos con la misma hora (desempata el id) y un cierre a las 11 de la noche de México, que en UTC ya es otro día.
    const cambios: Omit<CambioIncidencia, 'incidencia_id' | 'centro_id' | 'creado_por'>[] = [
      { ...nada, id: randomUUID(), estado: 'en_atencion', prioridad: 'urgente', hecho_en: hora(-5) },
      { ...nada, id: idA, estado: 'abierta', le_toca_a: 'compras', hecho_en: hora(-4) },
      { ...nada, id: idB, estado: 'en_atencion', le_toca_a: 'mvz', hecho_en: hora(-4) },
      { ...nada, id: randomUUID(), estado: 'resuelta', hecho_en: hora(-2, '05:00') },
      { ...nada, id: randomUUID(), prioridad: 'normal', nota: 'Quedó bien (inventado)', hecho_en: hora(-1) },
    ]
    for (const orden of [[0, 1, 2, 3, 4], [4, 3, 2, 1, 0], [3, 1, 4, 2, 0]]) {
      const id = await agregar(u.respVer, { abierta_el: dia(-6) })
      const alta = (await leer(id))!
      // Cada pendiente lleva sus propios cambios: se conserva qué id de los empatados va después.
      const suyos = cambios.map((c, i) => ({ ...c, id: c.id.slice(0, -2) + String(orden[0]) + String(i) }))
      for (const i of orden) await cambiar(u.respVer, id, suyos[i]!)
      const final = (await leer(id))!
      expect(final, orden.join()).toMatchObject({ estado: 'resuelta', prioridad: 'normal', le_toca_a: 'mvz', cerrada_el: dia(-3), dias_abierta: 3 })
      const enCelular = aplicarCambios(alta, suyos.map((c) => ({ ...c, incidencia_id: id, centro_id: VER, creado_por: u.respVer })))
      for (const campo of ['estado', 'prioridad', 'le_toca_a', 'cerrada_el'] as const) expect(final[campo], campo).toBe(enCelular[campo])
    }
  })
})

describe('solicitudes de insumos (R-24)', () => {
  it('una R-24 crea su pendiente y reenviarla no lo duplica', async () => {
    const id = randomUUID()
    await capturar(u.respVer, 'R-24', id, pedido())
    await capturar(u.respVer, 'R-24', id, pedido())
    expect(await cuantas(u.compras, 'incidencias', id)).toBe(1)
    expect(await leer(id)).toMatchObject({
      centro_id: VER, categoria: 'abasto', texto: 'Lona (inventado)', cantidad: '2 rollos', para_el: dia(10), le_toca_a: 'compras', estado: 'abierta',
      abierta_el: dia(-2), creado_por: u.respVer,
    })
  })

  it('corregirla actualiza el pendiente abierto, no el atendido', async () => {
    const id = randomUUID()
    await capturar(u.respVer, 'R-24', id, pedido())
    await cambiar(u.compras, id, { prioridad: 'urgente', le_toca_a: 'logistica' })
    await capturar(u.respVer, 'R-24', id, pedido({ descripcion: 'Lona azul (inventado)' }), 1)
    expect(await leer(id)).toMatchObject({ texto: 'Lona azul (inventado)', prioridad: 'urgente', le_toca_a: 'logistica' })
    await cambiar(u.compras, id, { estado: 'en_atencion' })
    await capturar(u.respVer, 'R-24', id, pedido({ descripcion: 'Lona verde (inventado)' }), 2)
    expect(await leer(id)).toMatchObject({ texto: 'Lona azul (inventado)', estado: 'en_atencion' })
  })

  it('otra persona del centro la corrige y el pendiente conserva a su autor', async () => {
    const otra = await base.crearUsuarioDePrueba('otra.resp@ejemplo.test', 'responsable_centro', 'VER')
    const id = randomUUID()
    await capturar(u.respVer, 'R-24', id, pedido())
    await capturar(otra, 'R-24', id, pedido({ cantidad: 3 }), 1)
    expect(await leer(id)).toMatchObject({ cantidad: '3 rollos', creado_por: u.respVer, actualizado_por: otra })
  })

  it('una solicitud con el id de un pendiente ajeno no le cambia el texto', async () => {
    const id = await agregar(u.campoVer, { categoria: 'abasto', texto: 'Malla (inventado)' })
    await capturar(u.respVer, 'R-24', id, pedido())
    await capturar(u.respVer, 'R-24', id, pedido({ descripcion: 'Otra cosa (inventado)' }), 1)
    expect(await leer(id)).toMatchObject({ texto: 'Malla (inventado)', creado_por: u.campoVer })
  })

  it('otras rutinas no crean pendientes', async () => {
    const id = randomUUID()
    await capturar(u.respVer, 'R-08', id, { producto: 'Producto Inventado', tipo_movimiento: 'entrada', cantidad: 1, unidad: 'kg' })
    expect((await base.db.query('select 1 from public.capturas where id = $1', [id])).rows).toHaveLength(1)
    expect(await leer(id)).toBeUndefined()
  })

  it('con datos raros o largos la captura y su pendiente se guardan', async () => {
    const casos: [Record<string, unknown>, Partial<Fila>][] = [
      [{}, { texto: 'Pedido de insumos', cantidad: null, para_el: null }],
      [{ descripcion: ' \n ', cantidad: 'unos', unidad: ' ', fecha_requerida: '2027-13-40' }, { texto: 'Pedido de insumos', cantidad: 'unos', para_el: null }],
      [{ descripcion: 'x'.repeat(900), cantidad: '2.50', unidad: 'y'.repeat(200), fecha_requerida: 5 }, { texto: 'x'.repeat(500), cantidad: `2.5 ${'y'.repeat(56)}` }],
      [{ descripcion: { a: 1 }, cantidad: [1], unidad: null }, { para_el: null }],
    ]
    for (const [datos, esperado] of casos) {
      const id = randomUUID()
      await capturar(u.respVer, 'R-24', id, datos)
      expect(await leer(id), JSON.stringify(datos).slice(0, 60)).toMatchObject(esperado)
    }
  })

  const relleno = /-- relleno: inicio\n([\s\S]*?)-- relleno: fin/.exec(
    readFileSync(fileURLToPath(new URL('../migrations/0034_pendientes.sql', import.meta.url)), 'utf8'),
  )![1]!

  it('si el pendiente falla, la captura se guarda igual y el relleno lo recupera', async () => {
    const id = randomUUID()
    await base.db.exec(`alter table public.incidencias add constraint falla_de_prueba check (texto not like 'Falla%')`)
    await capturar(u.respVer, 'R-24', id, pedido({ descripcion: 'Falla (inventado)' }))
    // Corregirla tampoco se detiene.
    await capturar(u.respVer, 'R-24', id, pedido({ descripcion: 'Falla otra vez (inventado)' }), 1)
    await base.db.exec('alter table public.incidencias drop constraint falla_de_prueba')
    expect((await base.db.query<{ d: string }>(`select datos ->> 'descripcion' as d from public.capturas where id = $1`, [id])).rows).toEqual([{ d: 'Falla otra vez (inventado)' }])
    expect(await leer(id)).toBeUndefined()
    await base.db.exec(relleno)
    expect(await leer(id)).toMatchObject({ texto: 'Falla otra vez (inventado)', estado: 'abierta', creado_por: u.respVer })
  })

  it('las que ya existían quedan en la lista, una por captura', async () => {
    await base.db.exec('delete from public.incidencias_cambios; delete from public.incidencias')
    await base.db.exec(relleno)
    await base.db.exec(relleno)
    const ids = async (sql: string) => (await base.db.query<{ id: string }>(`${sql} order by 1`)).rows.map((f) => f.id)
    const capturas = await ids(`select id from public.capturas where public.codigo_de_plantilla(plantilla_id) = 'R-24'`)
    expect(capturas.length).toBeGreaterThan(3)
    expect(await ids('select id from public.incidencias')).toEqual(capturas)
    expect((await base.db.query(`select 1 from public.incidencias where estado <> 'abierta' or categoria <> 'abasto' or creado_por is distinct from $1`, [u.respVer])).rows).toEqual([])
  })
})

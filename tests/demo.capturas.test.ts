// @vitest-environment node
/**
 * Bloque 2 en el modo demostración: las capturas inventadas de `src/lib/demo/datosCapturas.ts` y el
 * cliente de demostración con la RPC `enviar_captura` y el bucket privado `evidencias` (migración
 * 0006), con los permisos por fila igual que en Supabase.
 */
import { abrirBaseDemo, ponerDatosAlDia, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo, type ClienteDemo } from '../src/lib/demo/clienteDemo'
import { DIAS_HISTORIAL, generarDatosDemo, sumarDias } from '../src/lib/demo/datos'
import { idCapturaDemo } from '../src/lib/demo/datosCapturas'
import { PERSONAS_DEMO } from '../src/lib/demo/personas'
import { idTarea } from '../src/lib/routines/tareas'

// Viernes 18 de diciembre de 2026.
const HOY = '2026-12-18'

let base: BaseDemo

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true, hoy: HOY })
})

afterAll(async () => {
  await base?.cerrar()
})

function persona(correo: string) {
  const p = PERSONAS_DEMO.find((x) => x.email.startsWith(correo))
  if (!p) throw new Error(`Falta la persona de demostración ${correo}`)
  return p
}

async function entrarComo(correo: string): Promise<ClienteDemo> {
  const cliente = crearClienteDemo({ obtenerBase: async () => base })
  const { error } = await cliente.auth.signInWithPassword({ email: persona(correo).email, password: CONTRASENA_DEMO })
  if (error) throw new Error(`No pudo entrar ${correo}: ${error.message}`)
  return cliente
}

async function consulta<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await base.db.query<T>(sql, params)).rows
}

interface FilaCaptura {
  id: string
  tarea_id: string
  codigo: string
  centro: string
  fecha: string
  datos: Record<string, number | string | boolean | string[]>
  fotos: string[]
  estado: string
  version_ok: boolean
  campos_ok: boolean
}

async function leerCapturas(): Promise<FilaCaptura[]> {
  return consulta<FilaCaptura>(
    `select k.id::text as id, k.tarea_id::text as tarea_id, p.codigo, c.codigo as centro,
            to_char(k.fecha, 'YYYY-MM-DD') as fecha, k.datos, k.fotos, t.estado::text as estado,
            (k.plantilla_version = t.plantilla_version and k.centro_id = t.centro_id and k.fecha = t.fecha) as version_ok,
            not exists (
              select 1 from jsonb_object_keys(k.datos) as d (clave)
               where not exists (select 1 from jsonb_array_elements(p.campos) as e (campo) where e.campo ->> 'id' = d.clave)
            ) as campos_ok
       from public.capturas k
       join public.tareas_rutina t on t.id = k.tarea_id
       join public.plantillas_rutina p on p.id = k.plantilla_id
       join public.centros c on c.id = k.centro_id
      order by k.fecha, k.id`,
  )
}

describe('capturas de demostración (generarCapturas)', () => {
  let capturas: FilaCaptura[]

  beforeAll(async () => {
    capturas = await leerCapturas()
  })

  it('cada tarea enviada o revisada tiene exactamente una captura, coherente con su tarea y su plantilla', async () => {
    const tareas = await consulta<{ id: string }>(
      `select id::text as id from public.tareas_rutina where estado in ('enviada', 'revisada') order by id`,
    )
    expect(tareas.length).toBeGreaterThan(100)
    expect(capturas.map((c) => c.tarea_id).sort()).toEqual(tareas.map((t) => t.id))
    for (const c of capturas) {
      expect(c.id).toBe(idCapturaDemo(c.tarea_id))
      expect(['enviada', 'revisada']).toContain(c.estado)
      expect(c.version_ok, `${c.codigo} ${c.fecha}`).toBe(true)
      expect(c.campos_ok, `${c.codigo} ${c.fecha}: campos que no son de su plantilla`).toBe(true)
      // Ninguna cifra de dinero fuera de finanzas.
      expect(Object.keys(c.datos).some((k) => /monto|importe/.test(k))).toBe(false)
    }
    expect(new Set(capturas.map((c) => c.centro))).toEqual(new Set(['CDMX', 'VER', 'VCZ', 'TET', 'COL']))
  })

  it('cada centro tiene dos o tres capturas tardías en la última semana, y generar otra vez no agrega nada', async () => {
    const tardias = () =>
      consulta<{ centro: string; n: number }>(
        `select c.codigo as centro, count(*)::int as n from public.v_tareas_tardias t join public.centros c on c.id = t.centro_id
          where t.fecha >= $1::date group by 1 order by 1`,
        [sumarDias(HOY, -7)],
      )
    const antes = await tardias()
    expect(antes.map((f) => f.centro)).toEqual(['CDMX', 'COL', 'TET', 'VCZ', 'VER'])
    for (const f of antes) expect([2, 3], f.centro).toContain(f.n)
    await generarDatosDemo(base.db, { hoy: HOY })
    expect(await tardias()).toEqual(antes)
    expect(await leerCapturas()).toHaveLength(capturas.length)
  })

  it('la apertura del centro se espera desde el primer día del historial', async () => {
    const r = await consulta(`select to_char(esperada_desde, 'YYYY-MM-DD') as desde from public.plantillas_rutina where codigo = 'R-26'`)
    expect(r).toEqual([{ desde: sumarDias(HOY, -DIAS_HISTORIAL) }])
    expect(capturas.some((c) => c.codigo === 'R-26')).toBe(true)
  })

  it('las bitácoras de reproductoras son verosímiles y tienen días con alerta en la última semana', () => {
    const r01 = capturas.filter((c) => c.codigo === 'R-01')
    expect(r01.length).toBeGreaterThan(30)
    for (const c of r01) {
      const hembras = Number(c.datos.hembras_presentes)
      expect(hembras).toBeGreaterThanOrEqual(300)
      expect(hembras).toBeLessThanOrEqual(560)
      expect(Number(c.datos.mortalidad_hembras)).toBeLessThanOrEqual(15)
      const postura = Number(c.datos.porcentaje_postura)
      expect(postura).toBeGreaterThan(40)
      expect(postura).toBeLessThan(90)
      // El total calculado cuadra con las clases.
      const clases = Object.entries(c.datos).filter(([k]) => k.startsWith('huevo_')).reduce((s, [, v]) => s + Number(v), 0)
      expect(Number(c.datos.total_huevo)).toBe(clases)
    }
    const normales = r01.filter((c) => Number(c.datos.mortalidad_hembras) <= 3 && Number(c.datos.porcentaje_postura) >= 65)
    expect(normales.length).toBeGreaterThan(r01.length * 0.75)

    const semana = sumarDias(HOY, -7)
    const recientes = capturas.filter((c) => c.fecha >= semana)
    expect(recientes.some((c) => c.codigo === 'R-01' && Number(c.datos.mortalidad_hembras) >= 8)).toBe(true)
    expect(recientes.some((c) => c.codigo === 'R-01' && Number(c.datos.porcentaje_postura) < 60)).toBe(true)
  })

  it('crecimiento: mortalidad 0-5 en días normales y alimento por etapa', () => {
    const r02 = capturas.filter((c) => c.codigo === 'R-02')
    expect(r02.length).toBeGreaterThan(20)
    for (const c of r02) {
      expect(['iniciador', 'crecimiento', 'desarrollo']).toContain(c.datos.alimento_etapa)
      expect(Number(c.datos.alimento_kg)).toBeGreaterThan(0)
      if (c.datos.comportamiento === 'normal') expect(Number(c.datos.mortalidad)).toBeLessThanOrEqual(5)
    }
  })

  it('las bitácoras dicen si el alimento se pesó o se calculó, y algunas van sin agua', () => {
    const bitacoras = capturas.filter((c) => c.codigo === 'R-01' || c.codigo === 'R-02')
    for (const como of ['pesado', 'calculado']) expect(bitacoras.filter((c) => c.datos.alimento_como === como).length, como).toBeGreaterThan(10)
    expect(bitacoras.every((c) => ['pesado', 'calculado'].includes(String(c.datos.alimento_como)))).toBe(true)
    const sinAgua = bitacoras.filter((c) => !('agua_litros' in c.datos)).length / bitacoras.length
    expect(sinAgua).toBeGreaterThan(0.1)
    expect(sinAgua).toBeLessThan(0.3)
  })

  it('las fotos obligatorias existen en el bucket evidencias, en la carpeta de su centro', async () => {
    const conFotos = capturas.filter((c) => c.fotos.length > 0)
    expect(conFotos.some((c) => c.codigo === 'R-10')).toBe(true)
    const centros = await consulta<{ id: string; codigo: string }>('select id::text as id, codigo from public.centros')
    for (const c of conFotos) {
      const centroId = centros.find((x) => x.codigo === c.centro)?.id
      for (const ruta of c.fotos) expect(ruta.startsWith(`${centroId}/`)).toBe(true)
    }
    const rutas = conFotos.flatMap((c) => c.fotos)
    const objetos = await consulta<{ n: number }>(
      `select count(*)::int as n from storage.objects where bucket_id = 'evidencias' and name = any ($1::text[])`,
      [rutas],
    )
    expect(objetos[0]?.n).toBe(rutas.length)
    const archivos = await consulta<{ n: number }>(
      `select count(*)::int as n from demo_interno.archivos where bucket_id = 'evidencias' and name = any ($1::text[])`,
      [rutas],
    )
    expect(archivos[0]?.n).toBe(rutas.length)
  })

  it('deja un par de conflictos de ejemplo: los ve el responsable de Veranda o de CDMX según su centro, no campo', async () => {
    const conflictos = await consulta<{ revisado: boolean }>(
      `select revisado_en is not null as revisado from public.conflictos_sincronizacion`,
    )
    expect(conflictos.length).toBe(2)
    expect(conflictos.filter((c) => c.revisado)).toHaveLength(1)

    const responsableVer = await entrarComo('graciela.')
    const responsableCdmx = await entrarComo('adriana.')
    const direccion = await entrarComo('lucia.')
    const campo = await entrarComo('efrain.')
    const ver = ((await responsableVer.from('conflictos_sincronizacion').select('id')).data ?? []) as unknown[]
    const cdmx = ((await responsableCdmx.from('conflictos_sincronizacion').select('id')).data ?? []) as unknown[]
    expect(ver.length + cdmx.length).toBe(2)
    expect((await direccion.from('conflictos_sincronizacion').select('id')).data).toHaveLength(2)
    expect((await campo.from('conflictos_sincronizacion').select('id')).data).toEqual([])
  })
})

describe('cliente de demostración: enviar_captura y Storage', () => {
  it('campo de Veranda envía por RPC, el reenvío no duplica y la tarea queda enviada', async () => {
    const cliente = await entrarComo('efrain.')
    const { data: centros } = await cliente.from('centros').select('id, codigo').eq('codigo', 'VER')
    const ver = (centros as { id: string }[])[0]!.id
    const { data: plantillas } = await cliente.from('plantillas_rutina').select('id, version').eq('codigo', 'R-21').eq('vigente', true)
    const r21 = (plantillas as { id: string; version: number }[])[0]!
    // R-21 (informe del sábado) no lo captura campo: lo rechaza con el código de PostgreSQL.
    const noPuede = await cliente.rpc('enviar_captura', {
      p: { id: crypto.randomUUID(), centro_id: ver, plantilla_id: r21.id, plantilla_version: r21.version, datos: {} },
    })
    expect(noPuede.error?.code).toBe('42501')

    const { data: plantillasR10 } = await cliente.from('plantillas_rutina').select('id, version').eq('codigo', 'R-10').eq('vigente', true)
    const r10 = (plantillasR10 as { id: string; version: number }[])[0]!
    const fecha = sumarDias(HOY, 1)
    const captura = {
      id: crypto.randomUUID(),
      tarea_id: idTarea(ver, 'R-10', fecha),
      centro_id: ver,
      plantilla_id: r10.id,
      plantilla_version: r10.version,
      fecha,
      datos: { tipo: 'gallinaza', producto: 'Cal hidratada' },
      campos_actualizados_en: { tipo: `${fecha}T15:00:00.000Z`, producto: `${fecha}T15:00:00.000Z` },
      fotos: [`${ver}/${fecha.slice(0, 7)}/prueba-demo.jpg`],
      capturado_en: `${fecha}T15:00:00.000Z`,
      dispositivo: 'celular-prueba',
    }
    const primera = await cliente.rpc('enviar_captura', { p: captura })
    expect(primera.error).toBeNull()
    expect(primera.data).toEqual({ id: captura.id, resultado: 'creada', conflictos: 0 })
    const segunda = await cliente.rpc('enviar_captura', { p: captura })
    expect(segunda.data).toEqual({ id: captura.id, resultado: 'sin_cambios', conflictos: 0 })

    const { data: tarea } = await cliente.from('tareas_rutina').select('estado').eq('id', captura.tarea_id).single()
    expect(tarea).toEqual({ estado: 'enviada' })
    const { data: filas } = await cliente.from('capturas').select('id').eq('tarea_id', captura.tarea_id)
    expect(filas).toHaveLength(1)
  })

  it('subida idempotente al bucket evidencias en la carpeta de su centro; otro centro no la ve', async () => {
    const campoVer = await entrarComo('efrain.')
    const campoCdmx = await entrarComo('julio.')
    const ids = await consulta<{ id: string; codigo: string }>(`select id::text as id, codigo from public.centros`)
    const ver = ids.find((c) => c.codigo === 'VER')!.id
    const cdmx = ids.find((c) => c.codigo === 'CDMX')!.id
    const ruta = `${ver}/2026-12/${crypto.randomUUID()}.jpg`
    const foto = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' })

    const subida = await campoVer.storage.from('evidencias').upload(ruta, foto, { contentType: 'image/jpeg' })
    expect(subida.error).toBeNull()
    // Mismo nombre = misma foto: Storage responde «ya existe» (409) y la app lo toma como subida hecha.
    const repetida = await campoVer.storage.from('evidencias').upload(ruta, foto, { contentType: 'image/jpeg' })
    expect(repetida.error?.statusCode).toBe('409')
    // Con upsert tampoco se reemplaza: nadie actualiza evidencias.
    const reemplazo = await campoVer.storage.from('evidencias').upload(ruta, foto, { upsert: true })
    expect(reemplazo.error).not.toBeNull()

    const otroCentro = await campoVer.storage.from('evidencias').upload(`${cdmx}/2026-12/${crypto.randomUUID()}.jpg`, foto)
    expect(otroCentro.error?.statusCode).toBe('403')

    expect((await campoVer.storage.from('evidencias').download(ruta)).error).toBeNull()
    expect((await campoCdmx.storage.from('evidencias').download(ruta)).error?.message).toBe('Object not found')

    // Nadie borra: remove no quita nada.
    const borrado = await campoVer.storage.from('evidencias').remove([ruta])
    expect(borrado.data).toEqual([])
    expect((await campoVer.storage.from('evidencias').download(ruta)).error).toBeNull()
  })

  it('las fotos inventadas de las capturas se pueden descargar con los permisos de la persona', async () => {
    const [conFoto] = await consulta<{ ruta: string }>(
      `select k.fotos[1] as ruta from public.capturas k join public.centros c on c.id = k.centro_id
        where c.codigo = 'VER' and cardinality(k.fotos) > 0 and k.dispositivo like 'celular-d%' order by k.id limit 1`,
    )
    expect(conFoto).toBeDefined()
    const responsable = await entrarComo('graciela.')
    const bajada = await responsable.storage.from('evidencias').download(conFoto!.ruta)
    expect(bajada.error).toBeNull()
    expect(bajada.data?.type).toBe('image/jpeg')
    expect((await bajada.data!.arrayBuffer()).byteLength).toBeGreaterThan(100)
  })
})

describe('capturas al poner los datos al día', () => {
  it('no duplica al correr otra vez y agrega las capturas de los días nuevos sin tocar las anteriores', async () => {
    const huella = async () =>
      (
        await consulta<{ h: string; n: number }>(
          `select md5(string_agg(id::text || datos::text, ',' order by id)) as h, count(*)::int as n
             from public.capturas where fecha < $1::date and dispositivo like 'celular-d%'
              -- Lo que llega después de firmar el informe del sábado sí es nuevo.
              and capturado_en < $1::date + 1`,
          [HOY],
        )
      )[0]
    const antes = await huella()
    await generarDatosDemo(base.db, { hoy: HOY })
    expect(await huella()).toEqual(antes)

    const manana = sumarDias(HOY, 2)
    expect(await ponerDatosAlDia(base.db, generarDatosDemo, manana)).toBe(true)
    expect(await huella()).toEqual(antes)
    const nuevas = await consulta<{ n: number }>(`select count(*)::int as n from public.capturas where fecha > $1::date`, [
      sumarDias(HOY, 1),
    ])
    expect(nuevas[0]?.n).toBeGreaterThan(0)
  })
})

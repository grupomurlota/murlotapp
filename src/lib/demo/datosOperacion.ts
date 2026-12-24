/**
 * Bloque 3 · Operación diaria INVENTADA del modo demostración (docs/TECNICO-PILOTO.md §10).
 *
 * Las rutinas por evento entran como capturas (igual que desde el celular) y las vistas de la
 * migración 0007 las leen:
 *
 * - R-07 movimientos: un traslado, una salida a cliente y descartes, sin pasar de las aves presentes.
 * - R-05 vacunas: las dosis del plan provisional que tocaron en el historial, menos una reciente en
 *   Veranda que queda vencida (para ver el aviso).
 * - R-04 lotes de incubación en Veranda: carga los jueves, nacedora a los 19 (martes) y eclosión a los
 *   21; cada lote es una sola captura que se fue completando.
 * - R-08 inventario: conteo los lunes, entradas en bultos y algunas salidas; CDMX queda con pocos
 *   días de alimento (para la alerta del bloque 4) y Veranda con suficiente.
 * - R-14 salidas de vehículo en CDMX con kilometraje que siempre sube; catálogo de vehículos.
 * - R-15 entregas y R-16 acopio de cuatro productores inventados (uno con merma que sube).
 * - Caja chica: SOLO en finanzas.movimientos_caja, montos pequeños inventados.
 *
 * Reglas de `datos.ts`: todo inventado; determinista (semillas por texto, ids UUID v5); respeta
 * `ctx.desde`; corre como superusuario con los disparadores apagados.
 */
import { uuidV5 } from '../routines/tareas'
import { crearAzar, semillaDeTexto, type Azar } from './azar'
import type { ContextoDemo } from './datos'
import { insertarFotos } from './datosCapturas'

/** Espacio de nombres (UUID v5) de los ids del bloque 3. No cambia. */
const NAMESPACE_OPERACION_DEMO = '2d6c1f0a-7b3e-4c59-a8d1-5e4f3a2b1c90'

const ZONA_MX = '-06:00'

/** Desde aquí se acumula el kilometraje inventado de los vehículos. */
const EPOCA_KM = '2026-01-01'

interface Captura {
  id: string
  centroId: string
  codigo: string
  fecha: string
  /** Solo si la rutina pide un área: la app manda el lugar aparte de los datos. */
  areaId?: string
  parvadaId: string | null
  datos: Record<string, unknown>
  /** Marca ISO por campo (por omisión, la de `capturadoEn`). */
  marcas?: Record<string, string>
  capturadoEn: string
  creadoPor: string | null
  fotos: string[]
}

function id(texto: string): string {
  return uuidV5(texto, NAMESPACE_OPERACION_DEMO)
}

function msDeFecha(fecha: string): number {
  const [a, m, d] = fecha.split('-').map(Number)
  return Date.UTC(a ?? 1970, (m ?? 1) - 1, d ?? 1)
}

function sumar(fecha: string, dias: number): string {
  return new Date(msDeFecha(fecha) + dias * 86_400_000).toISOString().slice(0, 10)
}

function diaSemana(fecha: string): number {
  return new Date(msDeFecha(fecha)).getUTCDay()
}

function marca(fecha: string, hora: number, minuto = 0): string {
  return `${fecha}T${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}:00${ZONA_MX}`
}

function iso(marcaMx: string): string {
  return new Date(marcaMx).toISOString()
}

async function filas<T>(ctx: ContextoDemo, sql: string, params?: unknown[]): Promise<T[]> {
  return (await ctx.db.query(sql, params)).rows as T[]
}

function persona(ctx: ContextoDemo, centroId: string, roles: string[]): string | null {
  const c = ctx.centros.find((x) => x.id === centroId)
  for (const rol of roles) {
    const p = c?.personas.find((x) => x.rol === rol)
    if (p) return p.personaId
  }
  return c?.revisor ?? null
}

/* ------------------------------------------------------------------------------------------ */

interface ParvadaFila {
  id: string
  centro_id: string
  codigo: string
  area_id: string | null
  hembras_iniciales: number
  nacimiento: string
  etapa: string
}

const PRODUCTORES = ['Rancho El Mezquite (inventado)', 'Granja Tres Arroyos (inventada)', 'Familia Ocampo (inventada)', 'Avícola La Loma (inventada)'] as const
const CLIENTES = ['Granja San Isidro (inventada)', 'Cooperativa El Roble (inventada)', 'Tienda Don Lalo (inventada)'] as const
const CONCEPTOS: readonly { concepto: string; categoria: string; min: number; max: number }[] = [
  { concepto: 'Garrafones de agua', categoria: 'servicios', min: 60, max: 180 },
  { concepto: 'Cloro y jabón', categoria: 'limpieza', min: 80, max: 250 },
  { concepto: 'Tornillería para corral', categoria: 'mantenimiento', min: 50, max: 300 },
  { concepto: 'Gasolina de la motobomba', categoria: 'combustible', min: 150, max: 500 },
  { concepto: 'Libreta y plumas', categoria: 'papeleria', min: 30, max: 120 },
]

export async function generarOperacion(ctx: ContextoDemo): Promise<number> {
  const ver = ctx.centros.find((c) => c.codigo === 'VER')
  const cdmx = ctx.centros.find((c) => c.codigo === 'CDMX')
  if (!ver || !cdmx) return 0
  const hoy = ctx.hoy
  const desde = ctx.desde
  const inicio = ctx.diasPasados[0] ?? sumar(hoy, -30)
  // Una semilla por cosa (no por día de inicio): la base se pone al día cada día y lo ya insertado
  // debe seguir cuadrando con lo nuevo.
  const az = (clave: string): Azar => crearAzar(semillaDeTexto(`demo:operacion:${clave}`))

  const plantillas = new Map(
    (await filas<{ codigo: string; id: string; version: number }>(ctx, `select codigo, id::text as id, version from public.plantillas_rutina where vigente`)).map(
      (p) => [p.codigo, p],
    ),
  )
  const parvadas = await filas<ParvadaFila>(
    ctx,
    `select id::text as id, centro_id::text as centro_id, codigo, area_id::text as area_id, hembras_iniciales,
            to_char(fecha_nacimiento, 'YYYY-MM-DD') as nacimiento, etapa::text as etapa
       from public.parvadas where centro_id = any($1::uuid[]) and activa and archivado_en is null order by codigo`,
    [[ver.id, cdmx.id]],
  )
  const areas = await filas<{ id: string; centro_id: string; nombre: string; tipo_area: string }>(
    ctx,
    `select id::text as id, centro_id::text as centro_id, nombre, tipo_area from public.areas
      where centro_id = any($1::uuid[]) and activa and archivado_en is null order by nombre`,
    [[ver.id, cdmx.id]],
  )
  const capturas: Captura[] = []
  const fotos: { ruta: string; dueno: string | null; ms: number }[] = []
  const foto = (centroId: string, fecha: string, clave: string, dueno: string | null, ms: number) => {
    const ruta = `${centroId}/${fecha.slice(0, 7)}/${id(`foto|${clave}`)}.jpg`
    fotos.push({ ruta, dueno, ms })
    return ruta
  }

  // R-07 · Movimientos -----------------------------------------------------------------------
  const creVer = parvadas.find((p) => p.centro_id === ver.id && p.etapa === 'crecimiento')
  const creCdmx = parvadas.find((p) => p.centro_id === cdmx.id && p.etapa === 'crecimiento')
  const respVer = persona(ctx, ver.id, ['responsable_centro'])
  const respCdmx = persona(ctx, cdmx.id, ['responsable_centro'])
  if (creVer?.area_id) {
    const otro = areas.find((a) => a.centro_id === ver.id && a.tipo_area === 'corral' && a.id !== creVer.area_id)
    if (otro) {
      const f = sumar(hoy, -20)
      capturas.push({ id: id(`r07|traslado|${creVer.id}|${f}`), centroId: ver.id, codigo: 'R-07', fecha: f, parvadaId: creVer.id, datos: { parvada: creVer.id, tipo: 'traslado', de_corral: otro.id, a_corral: creVer.area_id, aves: creVer.hembras_iniciales - 8 }, capturadoEn: marca(f, 9, 15), creadoPor: respVer, fotos: [] })
    }
    const f2 = sumar(hoy, -5)
    const ruta = foto(ver.id, f2, `r07|salida|${creVer.id}`, respVer, Date.parse(marca(f2, 7, 40)))
    capturas.push({ id: id(`r07|salida|${creVer.id}|${f2}`), centroId: ver.id, codigo: 'R-07', fecha: f2, parvadaId: creVer.id, datos: { parvada: creVer.id, tipo: 'salida_cliente', de_corral: creVer.area_id, aves: 40, cliente_granja: CLIENTES[0], foto_salida: ruta }, capturadoEn: marca(f2, 7, 40), creadoPor: respVer, fotos: [ruta] })
  }
  if (creCdmx?.area_id) {
    for (const [dias, aves] of [[-12, 12], [-4, 6]] as const) {
      const f = sumar(hoy, dias)
      capturas.push({ id: id(`r07|descarte|${creCdmx.id}|${f}`), centroId: cdmx.id, codigo: 'R-07', fecha: f, parvadaId: creCdmx.id, datos: { parvada: creCdmx.id, tipo: 'descarte', de_corral: creCdmx.area_id, aves }, capturadoEn: marca(f, 8, 30), creadoPor: respCdmx, fotos: [] })
    }
  }

  // R-05 · Vacunas ---------------------------------------------------------------------------
  const plan = await filas<{ vacuna: string; via: string | null; semana_edad: number }>(
    ctx,
    `select vacuna, via, semana_edad from public.planes_vacunacion where activo and linea_id is null order by semana_edad, vacuna`,
  )
  for (const p of parvadas) {
    const dosis = plan
      .map((d) => ({ ...d, fecha: sumar(p.nacimiento, d.semana_edad * 7) }))
      .filter((d) => d.fecha >= sumar(hoy, -70) && d.fecha < hoy)
    // La dosis más reciente de la parvada de crecimiento de Veranda queda sin registrar (vencida).
    const pendiente = p.id === creVer?.id ? dosis.at(-1) : undefined
    for (const d of dosis) {
      if (d === pendiente) continue
      const f = diaSemana(d.fecha) === 0 ? sumar(d.fecha, 1) : d.fecha
      if (f >= hoy) continue
      const quien = persona(ctx, p.centro_id, ['responsable_centro'])
      const azar = az(`r05|${p.id}|${d.vacuna}|${d.semana_edad}`)
      const ruta = foto(p.centro_id, f, `r05|${p.id}|${d.vacuna}|${d.semana_edad}`, quien, Date.parse(marca(f, 10)))
      capturas.push({
        id: id(`r05|${p.id}|${d.vacuna}|${d.semana_edad}`),
        centroId: p.centro_id,
        codigo: 'R-05',
        fecha: f,
        parvadaId: p.id,
        datos: { parvada: p.id, vacuna: d.vacuna, via: d.via ?? 'agua', frascos: Math.max(1, Math.ceil(p.hembras_iniciales / 500)), lote_biologico: `DEMO-${d.vacuna.slice(0, 3).toUpperCase()}-${azar.entero(100, 999)}`, aves_vacunadas: p.hembras_iniciales - azar.entero(10, 30), foto_frasco: ruta },
        capturadoEn: marca(f, 10, azar.entero(0, 50)),
        creadoPor: quien,
        fotos: [ruta],
      })
    }
  }

  // R-04 · Lotes de incubación (Veranda) -----------------------------------------------------
  const incubadoras = areas.filter((a) => a.centro_id === ver.id && a.tipo_area === 'incubadora')
  const campoVer = persona(ctx, ver.id, ['campo', 'responsable_centro'])
  for (let f = sumar(hoy, -34); f <= hoy; f = sumar(f, 1)) {
    if (diaSemana(f) !== 4 || incubadoras.length === 0) continue
    // Se alterna por semana del calendario: un lote no cambia de incubadora cuando la base se pone al día.
    const semana = Math.floor(msDeFecha(f) / (7 * 86_400_000))
    const inc = incubadoras[semana % incubadoras.length]
    const nac = incubadoras[(semana + 1) % incubadoras.length]
    if (!inc || !nac) continue
    const a = crearAzar(semillaDeTexto(`demo:lote:${f}`))
    const huevos = a.entero(8, 12) * 100
    const descartados = a.entero(5, 30)
    const mCarga = marca(f, 8, 20)
    const datos: Record<string, unknown> = { incubadora: inc.id, fecha_ingreso: f, hora_ingreso: '08:20', huevos_ingresados: huevos, linea: a.elegir(['domi', 'tetra', 'coral']), descartados }
    const marcas: Record<string, string> = Object.fromEntries(Object.keys(datos).map((k) => [k, iso(mCarga)]))
    const fNac = sumar(f, 19)
    if (fNac <= hoy) {
      Object.assign(datos, { nacedora: nac.id, fecha_nacedora: fNac })
      for (const k of ['nacedora', 'fecha_nacedora']) marcas[k] = iso(marca(fNac, 9))
    }
    const fEcl = sumar(f, 21)
    if (fEcl <= hoy) {
      const vivos = Math.round(huevos * (a.entero(76, 88) / 100))
      const muertos = a.entero(10, 40)
      const noNacidos = huevos - descartados - vivos - muertos
      const hembras = Math.round(vivos * 0.5)
      Object.assign(datos, { fecha_eclosion: fEcl, nacidos_vivos: vivos, nacidos_muertos: muertos, no_nacidos: Math.max(noNacidos, 0), hembras, machos: vivos - hembras, resultado_total: vivos + muertos + Math.max(noNacidos, 0), sexados: vivos, porcentaje_nacimiento: Math.round((vivos / huevos) * 1000) / 10 })
      for (const k of ['fecha_eclosion', 'nacidos_vivos', 'nacidos_muertos', 'no_nacidos', 'hembras', 'machos']) marcas[k] = iso(marca(fEcl, 11))
    }
    capturas.push({ id: id(`r04|${f}`), centroId: ver.id, codigo: 'R-04', fecha: f, areaId: inc.id, parvadaId: null, datos, marcas, capturadoEn: mCarga, creadoPor: campoVer, fotos: [] })
  }

  // R-08 · Inventario ------------------------------------------------------------------------
  // Consumo de alimento de las bitácoras (ya generadas) por centro y día.
  const bitacoras = await filas<{ centro_id: string; fecha: string; kg: number }>(
    ctx,
    `select c.centro_id::text as centro_id, to_char(c.fecha, 'YYYY-MM-DD') as fecha,
            coalesce(sum(public.numero_captura(c.datos -> 'alimento_kg')), 0)::float8 as kg
       from public.capturas c join public.plantillas_rutina p on p.id = c.plantilla_id and p.version = c.plantilla_version
      where p.codigo in ('R-01', 'R-02') and c.centro_id = any($1::uuid[])
      group by 1, 2`,
    [[ver.id, cdmx.id]],
  )
  const ultimoLunes = (() => {
    let f = hoy
    while (diaSemana(f) !== 1) f = sumar(f, -1)
    return f
  })()
  for (const [centro, producto, diasObjetivo] of [
    [ver, 'Alimento crecimiento', 22],
    [cdmx, 'Alimento crecimiento', 5],
  ] as const) {
    const quien = persona(ctx, centro.id, centro.codigo === 'CDMX' ? ['campo', 'logistica'] : ['campo'])
    const delCentro = bitacoras.filter((b) => b.centro_id === centro.id)
    const ultimos = delCentro.filter((b) => b.fecha > sumar(hoy, -7) && b.kg > 0)
    const diario = ultimos.length ? ultimos.reduce((s, b) => s + b.kg, 0) / ultimos.length : 100
    for (let lunes = ultimoLunes; lunes >= inicio; lunes = sumar(lunes, -7)) {
      const consumidoDesde = delCentro.filter((b) => b.fecha > lunes).reduce((s, b) => s + b.kg, 0)
      // El último conteo deja los días objetivo a hoy; los anteriores, un nivel cómodo.
      const azar = az(`r08|${centro.id}|${lunes}`)
      const kg = lunes === ultimoLunes ? Math.round(consumidoDesde + diasObjetivo * diario) : Math.round(diario * (14 + azar.entero(0, 6)))
      capturas.push({ id: id(`r08|conteo|${centro.id}|${lunes}`), centroId: centro.id, codigo: 'R-08', fecha: lunes, parvadaId: null, datos: { producto, tipo_movimiento: 'conteo', cantidad: kg, unidad: 'kg', cantidad_kg: kg }, capturadoEn: marca(lunes, 7, 10), creadoPor: quien, fotos: [] })
      // Entradas el miércoles de esa semana (si ya pasó y no es de la semana en curso).
      const miercoles = sumar(lunes, 2)
      if (lunes !== ultimoLunes && miercoles < hoy) {
        const bultos = azar.entero(20, 40)
        const ruta = foto(centro.id, miercoles, `r08|entrada|${centro.id}|${miercoles}`, quien, Date.parse(marca(miercoles, 12)))
        capturas.push({ id: id(`r08|entrada|${centro.id}|${miercoles}`), centroId: centro.id, codigo: 'R-08', fecha: miercoles, parvadaId: null, datos: { producto, tipo_movimiento: 'entrada', cantidad: bultos, unidad: 'bulto_25', cantidad_kg: bultos * 25, origen_destino: 'Proveedor de alimento (inventado)', comprobante: ruta }, capturadoEn: marca(miercoles, 12), creadoPor: quien, fotos: [ruta] })
      }
    }
    // Otros insumos: un conteo y una salida.
    for (const [prod, unidad, cant] of [['Cal hidratada', 'kg', 120], ['Etiquetas', 'piezas', 2000]] as const) {
      capturas.push({ id: id(`r08|conteo|${centro.id}|${prod}|${ultimoLunes}`), centroId: centro.id, codigo: 'R-08', fecha: ultimoLunes, parvadaId: null, datos: { producto: prod, tipo_movimiento: 'conteo', cantidad: cant, unidad, ...(unidad === 'kg' ? { cantidad_kg: cant } : {}) }, capturadoEn: marca(ultimoLunes, 7, 20), creadoPor: quien, fotos: [] })
    }
  }

  // R-14 · Vehículos (CDMX) ------------------------------------------------------------------
  const logCdmx = persona(ctx, cdmx.id, ['logistica', 'responsable_centro'])
  const vehiculos = [
    { nombre: 'F150', placas: 'DEM-101-A', km: 48_200 },
    { nombre: 'F350', placas: 'DEM-202-B', km: 112_900 },
    { nombre: 'F550', placas: 'DEM-303-C', km: 87_300 },
  ]
  for (const v of vehiculos) {
    await ctx.db.query(
      `insert into public.vehiculos (id, centro_id, nombre, placas, creado_en, actualizado_en)
       values ($1::uuid, $2::uuid, $3, $4, now(), now()) on conflict do nothing`,
      [id(`vehiculo|${cdmx.id}|${v.nombre}`), cdmx.id, v.nombre, v.placas],
    )
  }
  const destinos = ['CEDIS', 'Planta de alimento', CLIENTES[1], CLIENTES[2], 'Veranda']
  // El kilometraje se acumula desde una fecha fija, así siempre sube aunque la base se ponga al día.
  for (let f = EPOCA_KM, i = 0; f <= hoy; f = sumar(f, 1), i += 1) {
    if (diaSemana(f) === 0) continue
    const v = vehiculos[i % vehiculos.length]
    if (!v) continue
    const azar = az(`r14|${f}`)
    const recorridos = azar.entero(35, 180)
    const inicial = v.km
    v.km += recorridos
    if (f < inicio) continue
    const abierta = f === hoy
    const ruta = foto(cdmx.id, f, `r14|${f}`, logCdmx, Date.parse(marca(f, 7)))
    capturas.push({
      id: id(`r14|${f}`),
      centroId: cdmx.id,
      codigo: 'R-14',
      fecha: f,
      parvadaId: null,
      datos: { vehiculo: v.nombre, chofer: 'Rocío Galván Medina', km_inicial: inicial, combustible: String(azar.entero(1, 4)), destino: azar.elegir(destinos), carga: azar.elegir(['Huevo en cajas', 'Alimento', 'Pollita', 'Vacío']), foto_odometro: ruta, ...(abierta ? {} : { km_final: v.km, km_recorridos: recorridos }) },
      capturadoEn: marca(f, 7, i % 50),
      creadoPor: logCdmx,
      fotos: [ruta],
    })
  }

  // R-15 · Entregas y R-16 · Acopio (CDMX) ---------------------------------------------------
  for (let f = inicio; f < hoy; f = sumar(f, 1)) {
    const d = diaSemana(f)
    const azar = az(`r15r16|${f}`)
    if (d === 2 || d === 5) {
      const ev = foto(cdmx.id, f, `r15|ev|${f}`, logCdmx, Date.parse(marca(f, 13)))
      const fi = foto(cdmx.id, f, `r15|fi|${f}`, logCdmx, Date.parse(marca(f, 13)))
      capturas.push({ id: id(`r15|${f}`), centroId: cdmx.id, codigo: 'R-15', fecha: f, parvadaId: null, datos: { destino_tipo: d === 2 ? 'cedis' : 'cliente', destino: d === 2 ? 'CEDIS' : azar.elegir(CLIENTES), productos: `${azar.entero(10, 60)} cajas de huevo`, recibio: azar.elegir(['Encargado de recepción', 'Responsable de tienda']), ...(azar.entero(1, 10) === 1 ? { incidencias: 'Dos cajas golpeadas' } : {}), foto_evidencia: ev, foto_firma: fi }, capturadoEn: marca(f, 13), creadoPor: logCdmx, fotos: [ev, fi] })
    }
    if (d === 3) {
      PRODUCTORES.forEach((productor, k) => {
        const total = azar.entero(9, 30) * 100
        // El último productor sube su merma en las semanas recientes (para el bloque 4).
        const pct = k === 3 ? 1.5 + (Math.round((msDeFecha(f) - msDeFecha(EPOCA_KM)) / 86_400_000) % 56) / 8 : azar.entero(10, 35) / 10
        const merma = Math.round((total * pct) / 100)
        const rota = Math.round(merma * 0.5)
        const picada = Math.round(merma * 0.3)
        const fragil = merma - rota - picada
        const buenas = total - merma
        const primera = Math.round(buenas * 0.8)
        const jumbo = Math.round(buenas * 0.1)
        capturas.push({ id: id(`r16|${f}|${k}`), centroId: cdmx.id, codigo: 'R-16', fecha: f, parvadaId: null, datos: { productor, fecha: f, huevo_primera: primera, huevo_jumbo: jumbo, huevo_segunda: buenas - primera - jumbo, merma_rota: rota, merma_picada: picada, merma_fragil: fragil, merma, total_piezas: total, porcentaje_merma: Math.round((merma / total) * 1000) / 10, porcentaje_primera: Math.round((primera / total) * 1000) / 10 }, capturadoEn: marca(f, 10, k * 10), creadoPor: logCdmx, fotos: [] })
      })
    }
  }

  // Inserción de capturas --------------------------------------------------------------------
  const nuevas = capturas.filter((c) => !desde || c.fecha >= desde || (c.codigo === 'R-04' && sumar(c.fecha, 21) >= desde))
  for (const c of nuevas) {
    const p = plantillas.get(c.codigo)
    if (!p) continue
    const m = iso(c.capturadoEn)
    const marcas = c.marcas ?? Object.fromEntries(Object.keys(c.datos).map((k) => [k, m]))
    await ctx.db.query(
      `insert into public.capturas (id, tarea_id, centro_id, plantilla_id, plantilla_version, area_id, parvada_id, fecha, datos,
                                    campos_actualizados_en, fotos, capturado_en, recibido_en, dispositivo,
                                    creado_en, creado_por, actualizado_en, actualizado_por)
       values ($1::uuid, null, $2::uuid, $3::uuid, $4, $13::uuid, $5::uuid, $6::date, $7::jsonb, $8::jsonb, $9::text[],
               $10::timestamptz, $10::timestamptz + interval '3 minutes', 'celular-demo', $10::timestamptz + interval '3 minutes',
               $11::uuid, $10::timestamptz + interval '3 minutes', $11::uuid)
       on conflict (id) do update set area_id = excluded.area_id, datos = excluded.datos, campos_actualizados_en = excluded.campos_actualizados_en
         where $12 and public.capturas.dispositivo = 'celular-demo'`,
      [c.id, c.centroId, p.id, p.version, c.parvadaId, c.fecha, JSON.stringify(c.datos), JSON.stringify(marcas), c.fotos, m, c.creadoPor, c.codigo === 'R-04', c.areaId ?? null],
    )
  }
  await insertarFotos(ctx, fotos.filter((f) => !desde || new Date(f.ms).toISOString().slice(0, 10) >= desde))

  // Caja chica (solo finanzas) ---------------------------------------------------------------
  let movimientos = 0
  for (const centro of [ver, cdmx]) {
    const quien = persona(ctx, centro.id, centro.codigo === 'CDMX' ? ['logistica', 'campo'] : ['campo', 'responsable_centro'])
    for (let f = inicio; f < hoy; f = sumar(f, 1)) {
      const d = diaSemana(f)
      if (d !== 1 && d !== 4) continue
      if (desde && f < desde) continue
      const a = crearAzar(semillaDeTexto(`demo:caja:${centro.id}:${f}`))
      const ingreso = d === 1 && a.entero(1, 4) === 1
      const c = a.elegir(CONCEPTOS)
      const idMov = id(`caja|${centro.id}|${f}`)
      const ruta = `${centro.id}/finanzas/${idMov}.jpg`
      const m = marca(f, 15, a.entero(0, 59))
      await ctx.db.query(
        `insert into finanzas.movimientos_caja (id, centro_id, fecha, concepto, categoria, tipo, monto, comprobante_ruta,
                                                responsable_id, creado_en, creado_por, actualizado_en, actualizado_por)
         values ($1::uuid, $2::uuid, $3::date, $4, $5, $6, $7, $8, $9::uuid, $10::timestamptz, $9::uuid, $10::timestamptz, $9::uuid)
         on conflict (id) do nothing`,
        [idMov, centro.id, f, ingreso ? 'Reposición de caja chica' : c.concepto, ingreso ? 'reposicion' : c.categoria, ingreso ? 'ingreso' : 'gasto', ingreso ? 1500 : a.entero(c.min, c.max), ruta, quien, m],
      )
      await insertarFotos(ctx, [{ ruta, dueno: quien, ms: Date.parse(m) }])
      movimientos += 1
    }
  }
  return nuevas.length + movimientos
}

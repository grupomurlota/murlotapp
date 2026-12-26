/**
 * Lo que la demostración siembra para los clientes inventados (`datosPortal.ts`) y lo que ve cada quien, con las
 * funciones y los permisos de verdad. También qué borra «Reiniciar datos de demostración» del navegador.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Bandeja } from '../src/lib/dominio/avisos'
import { borrarDatosLocalesDeLaApp } from '../src/features/demo/borrarDatosLocales'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo, type ClienteDemo } from '../src/lib/demo/clienteDemo'
import {
  ORGANIZACION_EMPRESA_DEMO as EMPRESA,
  ORGANIZACION_GOBIERNO_DEMO as GOBIERNO,
  ORGANIZACION_PRODUCTORA_DEMO as PRODUCTORA,
  ORGANIZACION_SOCIA_DEMO as SOCIA,
} from '../src/lib/demo/personas'
import { cargarEntregas, cargarPedidos, cargarRecepciones, registrarEntrega } from '../src/features/clientes/datosPedidos'
import { agregarBeneficiarios, cargarPrograma, cargarProgramas, guardarDocumentoPrograma, guardarPrograma } from '../src/features/clientes/datosProgramas'
import { subirPdf, rutaPdf } from '../src/features/clientes/datosBiblioteca'
import { cargarPlanPortal, queLeFalta, type Preparacion } from '../src/features/clientes/datosClientes'
import { bajarPdf } from '../src/features/portal/guardados'
import type { MisPedidosPortal } from '../src/features/portal/MisPedidos'
import type { AbastoRed } from '../src/lib/mando/abasto'
import type { ProgramaPortal } from '../src/features/portal/programasPortal'
import { sumarDiasFecha } from '../src/lib/dominio/fechas'
import { fechaHoyMexico } from '../src/lib/supabase/tipos'

let base: BaseDemo

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true })
}, 120_000)
afterAll(() => base?.cerrar())

async function entrar(nombre: string): Promise<ClienteDemo> {
  const cliente = crearClienteDemo({ obtenerBase: async () => base })
  const { error } = await cliente.auth.signInWithPassword({ email: `${nombre}@ejemplo.test`, password: CONTRASENA_DEMO })
  if (error) throw new Error(error.message)
  return cliente
}
async function pedir<T>(cliente: ClienteDemo, funcion: string, p: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await cliente.rpc(funcion, p)
  if (error) throw new Error(`${funcion}: ${error.message}`)
  return data as T
}
async function entrarAlPortal(nombre: string): Promise<ClienteDemo> {
  const cliente = await entrar(nombre)
  const { aviso } = await pedir<{ aviso: { version: number } }>(cliente, 'portal_inicio')
  await pedir(cliente, 'portal_aceptar_aviso', { p_version: aviso.version })
  return cliente
}

it('la productora ve su biblioteca, sus casos, el catálogo y su cotización vigente', async () => {
  const teresa = await entrarAlPortal('teresa.olvera')
  const documentos = await pedir<{ tipo: string; archivo: string | null; texto: string | null; enlace: string | null }[]>(teresa, 'portal_biblioteca', { p_org: PRODUCTORA })
  expect(documentos.map((d) => d.tipo).sort()).toEqual(['faq', 'manual', 'video'])
  expect(documentos.find((d) => d.tipo === 'video')!.enlace).toMatch(/^https:\/\/example\.com\//)
  expect(documentos.find((d) => d.tipo === 'faq')!.texto).toMatch(/ejemplo/)

  const { data: pdf, error } = await teresa.storage.from('biblioteca').download(documentos.find((d) => d.archivo)!.archivo!)
  expect(error).toBeNull()
  expect(pdf!.type).toBe('application/pdf')
  const texto = new TextDecoder('latin1').decode(await pdf!.arrayBuffer())
  expect(texto).toMatch(/^%PDF-1\.4\n[^]*%%EOF\n$/)
  // Cada posición de la tabla lleva a su objeto: sin eso, el lector tiene que repararlo.
  const lugares = [...texto.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]))
  expect(lugares).toHaveLength(5)
  lugares.forEach((lugar, i) => expect(texto.slice(lugar)).toMatch(new RegExp(`^${i + 1} 0 obj\n`)))
  expect(texto.slice(Number(/startxref\n(\d+)/.exec(texto)![1]))).toMatch(/^xref\n/)

  const casos = await pedir<{ folio: string; estado: string; ultimo_del_equipo: boolean; medio: string | null }[]>(teresa, 'portal_incidencias', { p_org: PRODUCTORA })
  expect(casos.map((c) => [c.estado, c.ultimo_del_equipo, c.medio])).toEqual([['abierta', false, null], ['en_atencion', true, null], ['en_atencion', true, 'llamada'], ['resuelta', true, null]])
  expect(new Set(casos.map((c) => c.folio)).size).toBe(4)

  const catalogo = await pedir<{ vende_murlota: boolean; proveedor_recomendado: string | null }[]>(teresa, 'portal_catalogo', { p_org: PRODUCTORA })
  expect(catalogo).toHaveLength(4)
  expect(catalogo.filter((p) => !p.vende_murlota)).toMatchObject([{ proveedor_recomendado: expect.stringContaining('Inventado') as string }])

  const solicitudes = await pedir<{ id: string; estado: string; cotizacion: string | null }[]>(teresa, 'portal_solicitudes', { p_org: PRODUCTORA })
  expect(solicitudes.map((s) => [s.estado, s.cotizacion])).toEqual([['cotizada', 'vigente'], ['confirmada', null]])
  const [solicitud] = solicitudes
  expect(await pedir(teresa, 'portal_solicitud', { p_id: solicitud!.id })).toMatchObject({ granja: 'Los Mezquites' })
  const cotizacion = await pedir<{ id: string; conceptos: { importe: number }[]; total: number }>(teresa, 'portal_cotizacion', { p_solicitud: solicitud!.id })
  expect(cotizacion.conceptos.reduce((suma, c) => suma + c.importe, 0)).toBe(Number(cotizacion.total))
  // Vigente de verdad: se puede aceptar.
  await pedir(teresa, 'portal_aceptar_cotizacion', { p_cotizacion: cotizacion.id })
})

it('la socia ve vencida la cotización de lo que pidió por WhatsApp; pide otra y Comercial lo ve en la lista', async () => {
  const beatriz = await entrarAlPortal('beatriz.landa')
  const [solicitud, ...otras] = await pedir<{ id: string }[]>(beatriz, 'portal_solicitudes', { p_org: SOCIA })
  expect(otras).toEqual([])
  expect(solicitud).toMatchObject({ estado: 'cotizada', medio: 'whatsapp', cotizacion: 'vencida' })
  const { avisos } = await pedir<Bandeja>(beatriz, 'portal_avisos', { p_org: SOCIA })
  expect(avisos.filter((a) => a.tipo === 'solicitud').map((a) => a.id)).toEqual([`solicitud:${solicitud!.id}:vencida`, `solicitud:${solicitud!.id}:registrada`])

  expect(await pedir(await entrar('paulina.cervantes'), 'cotizaciones_por_renovar')).toEqual([{ solicitud_id: solicitud!.id, estado: 'vencida' }])
  await pedir(await entrar('beatriz.landa'), 'portal_pedir_cotizacion_nueva', { p_solicitud: solicitud!.id })
  expect(await pedir(await entrar('paulina.cervantes'), 'cotizaciones_por_renovar')).toEqual([{ solicitud_id: solicitud!.id, estado: 'nueva_pedida' }])
})

it('el portal de demostración trae un teléfono inventado, y a la fundación recién dada de alta se le ve lo que le falta', async () => {
  expect(await pedir(await entrar('teresa.olvera'), 'portal_inicio')).toMatchObject({ contacto: { telefono: '5500000000', horario: expect.any(String) as string } })
  const preparacion = await pedir<Preparacion[]>(await entrar('lucia.ortega'), 'preparacion_del_portal')
  const de = (id: string) => preparacion.find((p) => p.organizacion_id === id)!
  expect(queLeFalta('productor', de(PRODUCTORA))).toEqual([])
  expect(queLeFalta('fundacion', de('de000000-0000-4000-8000-000000000705'))).toEqual(['una cuenta para entrar', 'su programa', 'productos para pedir'])
})

it('la empresa también es de la sociedad: empieza en la suya y en la otra hay avisos', async () => {
  const ofelia = await entrarAlPortal('ofelia.zarate')
  const { organizaciones, suyas } = await pedir<{ organizaciones: { id: string; rol: string }[]; suyas: string[] }>(ofelia, 'portal_inicio')
  expect(organizaciones.map((o) => [o.id, o.rol])).toEqual([[EMPRESA, 'cliente_admin'], [SOCIA, 'cliente_usuario']])
  expect(suyas).toEqual([SOCIA, EMPRESA])
  expect((await pedir<Bandeja>(ofelia, 'portal_avisos', { p_org: SOCIA })).avisos.map((a) => a.tipo)).toContain('documento')
})

it('Compras ve en Abasto lo que aceptó la productora, sin decir quién es', async () => {
  const { clientes } = await pedir<AbastoRed>(await entrar('noemi.fuentes'), 'abasto_de_la_red')
  expect(clientes).toContainEqual(expect.objectContaining({ folio: 'S-DE000755', estado: 'confirmada', producto: 'Alimento de ejemplo', cantidad: 3 }))
  expect(JSON.stringify(clientes)).not.toMatch(/Mezquites|Teresa/)
})

it('la socia ve semanas firmadas y una sin firmar, el catálogo y la biblioteca, y nada de la productora', async () => {
  const beatriz = await entrarAlPortal('beatriz.landa')
  const { centros } = await pedir<{ centros: { nombre: string; bloques: string[]; semanas: { firmado: boolean; aves: unknown }[] }[] }>(beatriz, 'portal_mi_centro', { p_org: SOCIA })
  expect(centros).toHaveLength(1)
  expect(centros[0]!.bloques.length).toBeGreaterThan(0)
  const semanas = centros[0]!.semanas
  expect(semanas.at(-1)).toMatchObject({ firmado: false, aves: null })
  expect(semanas.at(-2)).toMatchObject({ firmado: true, aves: { hembras: expect.any(Number) as number } })
  expect(await pedir<unknown[]>(beatriz, 'portal_biblioteca', { p_org: SOCIA })).toHaveLength(3)
  expect(await pedir<unknown[]>(beatriz, 'portal_catalogo', { p_org: SOCIA })).toHaveLength(4)
  expect(await pedir<unknown[]>(beatriz, 'portal_incidencias', { p_org: SOCIA })).toEqual([])
  expect((await beatriz.rpc('portal_incidencias', { p_org: PRODUCTORA })).error?.code).toBe('42501')
})

const HOY = fechaHoyMexico()
const comoApp = (cliente: ClienteDemo) => cliente as unknown as SupabaseClient

it('la empresa ve sus pedidos; logística de CDMX registra la atrasada con su origen y la empresa la ve sin el productor', async () => {
  let ofelia = await entrarAlPortal('ofelia.zarate')
  const antes = await pedir<MisPedidosPortal>(ofelia, 'portal_mis_pedidos', { p_org: EMPRESA })
  expect(antes.pedidos.map((p) => [p.nombre, p.frecuencia, p.lineas.length])).toEqual([['Cocina Ejemplo Sur', 'mensual', 1], ['Comedor Ejemplo Norte', 'semanal', 2]])
  expect(antes.proximas[0]).toMatchObject({ nombre: 'Comedor Ejemplo Norte', fecha: HOY, cambio_de: null })
  expect(antes.proximas).toContainEqual(expect.objectContaining({ fecha: sumarDiasFecha(HOY, 5), cambio_de: sumarDiasFecha(HOY, 4) }))
  expect(antes.entregas.map((e) => [e.estado, e.origen?.length])).toEqual([['cancelada', 0], ['entregada', 2], ['entregada', 1], ['entregada', 1]])

  const rocio = comoApp(await entrar('rocio.galvan'))
  const { data: cdmx } = await rocio.from('centros').select('id').eq('codigo', 'CDMX').single()
  const entregas = await cargarEntregas(rocio, cdmx!.id as string)
  const atrasada = entregas.find((e) => e.estado === 'programada' && e.fecha_efectiva < HOY)!
  expect(atrasada).toMatchObject({ entrega_id: null, fecha: sumarDiasFecha(HOY, -3), pedidas: [expect.objectContaining({ cantidad: 6 }), expect.objectContaining({ cantidad: 2 })] })
  const recepcion = (await cargarRecepciones(rocio, atrasada.pedido_id)).find((r) => r.comunidad === 'San Ejemplo')!
  const cambio = {
    estado: 'entregada' as const, fecha_efectiva: HOY, lineas: atrasada.pedidas, nota_cliente: null, nota_interna: 'Nota inventada del equipo', fotos: [],
    origenes: [{ captura_id: recepcion.captura_id, productor: recepcion.productor, comunidad: recepcion.comunidad!, municipio: recepcion.municipio!, estado: recepcion.estado! }],
  }
  const foto = { id: crypto.randomUUID(), blob: new Blob(['foto inventada'], { type: 'image/jpeg' }) }
  await registrarEntrega(rocio, crypto.randomUUID(), atrasada, cambio, [foto] as Parameters<typeof registrarEntrega>[4])

  // Recién registrada, se puede corregir; y Comercial ve los dos pedidos en el Mando.
  expect((await cargarEntregas(rocio, cdmx!.id as string)).find((e) => e.fecha === atrasada.fecha)?.entregada_en).toEqual(expect.any(String))
  expect((await cargarPedidos(comoApp(await entrar('paulina.cervantes')))).map((p) => p.lineas.length)).toEqual([1, 2])

  // La sesión es una por navegador: vuelve a entrar.
  ofelia = await entrar('ofelia.zarate')
  const { entregas: ya } = await pedir<MisPedidosPortal>(ofelia, 'portal_mis_pedidos', { p_org: EMPRESA })
  expect(ya[0]).toMatchObject({ estado: 'entregada', fecha: HOY, origen: [{ comunidad: 'San Ejemplo' }], fotos: [expect.stringMatching(new RegExp(`^${EMPRESA}/`))] })
  expect(JSON.stringify(ya)).not.toMatch(/Mezquite|Nota inventada/)
  expect((await ofelia.storage.from('portal').download(ya[0]!.fotos![0]!)).error).toBeNull()
  expect((await ofelia.rpc('portal_mis_pedidos', { p_org: PRODUCTORA })).error?.code).toBe('42501')
})

it('el gobierno ve su programa en conteos: 6 meses se mide, 12 todavía no, y baja su documento', async () => {
  const damian = await entrarAlPortal('damian.ocampo')
  const [programa, ...otros] = await pedir<ProgramaPortal[]>(damian, 'portal_mi_programa', { p_org: GOBIERNO })
  expect(otros).toEqual([])
  expect(programa).toMatchObject({
    metas: { granjas: 20, aves: 600, capacitaciones: 5 },
    avance: { beneficiarios: 14, granjas_entregadas: 11, aves_entregadas: 330, granjas_visitadas: 9, capacitaciones: 3 },
    meses_6: { cumplen: 8, medidas: 7, activas: 6 },
    meses_12: null,
  })
  expect(programa!.municipios.map((m) => [m.municipio, m.beneficiarios])).toEqual([['San Ejemplo', 5], ['Villa Ejemplo', 6], [null, 3]])
  expect(JSON.stringify(programa)).not.toMatch(/EJ-0|Gallinero de ejemplo/)
  expect((await bajarPdf(comoApp(damian), programa!.documentos[0]!.archivo, 'programas')).type).toBe('application/pdf')
})

it('Comercial crea un programa, pega beneficiarios y sube un borrador que el cliente no ve', async () => {
  const paulina = comoApp(await entrar('paulina.cervantes'))
  const { programas, red } = await cargarProgramas(paulina)
  expect(programas[0]).toMatchObject({ organizacion_id: GOBIERNO, meses_12: { cumplen: 3, medidas: 3, activas: 2 } })
  // Las 11 del programa y la de la productora.
  expect(red).toMatchObject({ granjas_entregadas: 12, meses_6: { medidas: 7 } })

  const id = crypto.randomUUID()
  const datos = { nombre: 'Programa Nuevo Inventado', convenio: null, inicio: HOY, fin: null, estado: 'activo' as const, meta_granjas: null, meta_aves: null, meta_capacitaciones: null }
  await guardarPrograma(paulina, id, datos, GOBIERNO)
  const renglones = [{ clave: 'NV-1', municipio: 'Villa Ejemplo' }, { clave: 'NV-2', municipio: 'Villa Ejemplo' }]
  expect([await agregarBeneficiarios(paulina, id, renglones), await agregarBeneficiarios(paulina, id, renglones)]).toEqual([2, 0])
  const documento = crypto.randomUUID()
  const carpeta = `${id}/${documento}`
  const version = await subirPdf(paulina, carpeta, 1, new File(['%PDF-1.4 inventado'], 'inventado.pdf', { type: 'application/pdf' }), 'programas')
  await guardarDocumentoPrograma(paulina, id, documento, { titulo: 'Borrador inventado', tipo: 'otro' }, { version, archivo: rutaPdf(carpeta, version) }, true)
  const ficha = await cargarPrograma(paulina, id)
  expect(ficha.programa?.avance.beneficiarios).toBe(2)
  expect(ficha.beneficiarios.map((b) => b.clave)).toEqual(['NV-1', 'NV-2'])
  expect(ficha.documentos).toEqual([expect.objectContaining({ version: 1, publicado_en: null })])

  const damian = await entrarAlPortal('damian.ocampo')
  const suyos = await pedir<ProgramaPortal[]>(damian, 'portal_mi_programa', { p_org: GOBIERNO })
  expect(suyos.find((p) => p.id === id)?.documentos).toEqual([])
  expect((await damian.storage.from('programas').download(rutaPdf(carpeta, version))).error).not.toBeNull()
})

it('el equipo ve el borrador y el retirado, y a Comercial le avisa del caso sin contestar', async () => {
  const paulina = await entrar('paulina.cervantes')
  const { data } = await paulina.from('documentos_biblioteca').select('publicado_en, retirado_en')
  const documentos = data as { publicado_en: string | null; retirado_en: string | null }[]
  expect(documentos.filter((d) => !d.publicado_en)).toHaveLength(1)
  expect(documentos.filter((d) => d.retirado_en)).toHaveLength(1)
  const { faltaron, avisos } = await pedir<Bandeja>(paulina, 'mis_avisos', { p_centro: null })
  expect(faltaron).toEqual([])
  expect(avisos.find((a) => a.tipo === 'casos_clientes')).toMatchObject({ titulo: '1 caso de cliente sin contestar', detalle: 'Es urgente.', ruta: '/mando/clientes?parte=incidencias' })
  // Los montos, solo en finanzas y solo para quien los puede leer.
  expect((await paulina.schema('finanzas').from('cotizaciones').select('id')).data ?? []).toEqual([])
  expect((await (await entrar('hector.villasenor')).schema('finanzas').from('cotizaciones').select('id')).data).toHaveLength(3)
})

it('cada cliente de la demostración tiene avisos, y al equipo que entrega le avisa de las entregas por registrar', async () => {
  for (const [nombre, org, tipo] of [
    ['teresa.olvera', PRODUCTORA, 'caso'],
    ['beatriz.landa', SOCIA, 'documento'],
    ['ofelia.zarate', EMPRESA, 'entrega'],
    ['damian.ocampo', GOBIERNO, 'documento'],
  ] as const) {
    const { avisos } = await pedir<Bandeja>(await entrarAlPortal(nombre), 'portal_avisos', { p_org: org })
    expect(avisos.map((a) => a.tipo), nombre).toContain(tipo)
  }
  const cdmx = (await base.db.query<{ id: string }>(`select id from public.centros where codigo = 'CDMX'`)).rows[0]!.id
  for (const [nombre, p_centro] of [['paulina.cervantes', null], ['noemi.fuentes', null], ['rocio.galvan', cdmx]] as const) {
    const { avisos } = await pedir<Bandeja>(await entrar(nombre), 'mis_avisos', { p_centro })
    expect(avisos.map((a) => a.tipo), nombre).toContain('entregas_clientes')
  }
})

it('el MVZ de la red lee las vacunas que verían los clientes, y sus avisos se marcan como vistos', async () => {
  const mvz = comoApp(await entrar('ramiro.castaneda'))
  expect(await cargarPlanPortal(mvz)).toContainEqual({ nombre: expect.any(String) as string, semana_edad: expect.any(Number) as number })
  const teresa = await entrarAlPortal('teresa.olvera')
  const { calculado_en } = await pedir<Bandeja>(teresa, 'portal_avisos', { p_org: PRODUCTORA })
  await pedir(teresa, 'portal_marcar_avisos_vistos', { p_org: PRODUCTORA, p_hasta: calculado_en })
  const { visto_hasta, avisos } = await pedir<Bandeja>(teresa, 'portal_avisos', { p_org: PRODUCTORA })
  expect(visto_hasta).not.toBeNull()
  expect(avisos.every((a) => Date.parse(a.fecha) <= Date.parse(visto_hasta!))).toBe(true)
})

it('reiniciar la demostración borra del navegador lo del portal, los borradores y la biblioteca guardada', async () => {
  const deLaApp = ['murlotapp.portal.x', 'murlotapp.portalVistos.x', 'murlotapp.borradorCaso.x.y']
  for (const clave of [...deLaApp, 'otra-cosa']) localStorage.setItem(clave, '1')
  const guardadas = new Set(['murlota-biblioteca:x', 'murlota-biblioteca:y', 'app-shell'])
  vi.stubGlobal('caches', { keys: async () => [...guardadas], delete: async (nombre: string) => guardadas.delete(nombre) })
  try {
    await borrarDatosLocalesDeLaApp()
  } finally {
    vi.unstubAllGlobals()
  }
  expect(deLaApp.filter((clave) => localStorage.getItem(clave) !== null)).toEqual([])
  expect(localStorage.getItem('otra-cosa')).toBe('1')
  expect([...guardadas]).toEqual(['app-shell'])
})

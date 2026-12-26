/**
 * Lo que la demostración siembra para los clientes inventados (`datosPortal.ts`) y lo que ve cada quien, con las
 * funciones y los permisos de verdad. También qué borra «Reiniciar datos de demostración» del navegador.
 */
import type { Bandeja } from '../src/lib/dominio/avisos'
import { borrarDatosLocalesDeLaApp } from '../src/features/demo/borrarDatosLocales'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo, type ClienteDemo } from '../src/lib/demo/clienteDemo'
import { ORGANIZACION_PRODUCTORA_DEMO as PRODUCTORA, ORGANIZACION_SOCIA_DEMO as SOCIA } from '../src/lib/demo/personas'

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

  const casos = await pedir<{ folio: string; estado: string; ultimo_del_equipo: boolean }[]>(teresa, 'portal_incidencias', { p_org: PRODUCTORA })
  expect(casos.map((c) => [c.estado, c.ultimo_del_equipo])).toEqual([['abierta', false], ['en_atencion', true], ['resuelta', true]])
  expect(new Set(casos.map((c) => c.folio)).size).toBe(3)

  const catalogo = await pedir<{ vende_murlota: boolean; proveedor_recomendado: string | null }[]>(teresa, 'portal_catalogo', { p_org: PRODUCTORA })
  expect(catalogo).toHaveLength(4)
  expect(catalogo.filter((p) => !p.vende_murlota)).toMatchObject([{ proveedor_recomendado: expect.stringContaining('Inventado') as string }])

  const [solicitud] = await pedir<{ id: string; estado: string }[]>(teresa, 'portal_solicitudes', { p_org: PRODUCTORA })
  expect(solicitud!.estado).toBe('cotizada')
  const cotizacion = await pedir<{ id: string; conceptos: { importe: number }[]; total: number }>(teresa, 'portal_cotizacion', { p_solicitud: solicitud!.id })
  expect(cotizacion.conceptos.reduce((suma, c) => suma + c.importe, 0)).toBe(Number(cotizacion.total))
  // Vigente de verdad: se puede aceptar.
  await pedir(teresa, 'portal_aceptar_cotizacion', { p_cotizacion: cotizacion.id })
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
  expect((await (await entrar('hector.villasenor')).schema('finanzas').from('cotizaciones').select('id')).data).toHaveLength(1)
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

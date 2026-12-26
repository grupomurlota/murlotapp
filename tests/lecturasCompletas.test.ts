import type { SupabaseClient } from '@supabase/supabase-js'
import { cargarBandeja } from '../src/features/clientes/datosCasos'
import { cargarGranjas } from '../src/features/clientes/datosClientes'
import { db } from '../src/lib/offline/db'
import { sincronizarOperacion } from '../src/lib/offline/operacion'
import { respuestaEstado } from './apoyo/clienteFalso'

/* Listas largas: Supabase corta cada respuesta en 1000 filas y no avisa. Datos INVENTADOS. */
type Fila = Record<string, unknown>
interface Pedido { tabla: string; filas: number; ids: number }

/** Una base de mentiras que filtra, ordena y corta en 1000 filas, y anota cada consulta. */
function baseLarga(tablas: Record<string, Fila[]>) {
  const pedidos: Pedido[] = []
  const from = (tabla: string) => {
    let filas = [...(tablas[tabla] ?? [])]
    let ids = 0
    const ordenes: [string, number][] = []
    let corte = [0, 1000]
    const consulta: Record<string, unknown> = {
      select: () => consulta,
      eq: (c: string, v: unknown) => ((filas = filas.filter((f) => f[c] === v)), consulta),
      neq: (c: string, v: unknown) => ((filas = filas.filter((f) => f[c] !== v)), consulta),
      is: () => consulta,
      gte: (c: string, v: string) => ((filas = filas.filter((f) => String(f[c]) >= v)), consulta),
      in: (c: string, v: string[]) => ((ids = v.length), (filas = filas.filter((f) => v.includes(String(f[c])))), consulta),
      order: (c: string, { ascending = true } = {}) => (ordenes.push([c, ascending ? 1 : -1]), consulta),
      limit: (n: number) => ((corte = [0, Math.min(n, 1000)]), consulta),
      range: (de: number, a: number) => ((corte = [de, Math.min(a + 1, de + 1000)]), consulta),
      then: (bien: (r: unknown) => unknown, mal?: (e: unknown) => unknown) => {
        const comparar = (a: Fila, b: Fila) => ordenes.reduce((r, [c, s]) => r || s * String(a[c]).localeCompare(String(b[c])), 0)
        const data = filas.sort(comparar).slice(...corte)
        pedidos.push({ tabla, filas: data.length, ids })
        return Promise.resolve({ data, error: null }).then(bien, mal)
      },
    }
    return consulta
  }
  const rpc = async (nombre: string) => (nombre === 'mi_estado_de_acceso' ? respuestaEstado('activa') : { data: [], error: null })
  return { cliente: { from, rpc } as unknown as SupabaseClient, de: (tabla: string) => pedidos.filter((p) => p.tabla === tabla) }
}
const numero = (n: number) => String(n).padStart(5, '0')
const dia = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString().slice(0, 10)

it('la bandeja de casos no baja los mensajes de los cerrados, por viejo que sea uno abierto', async () => {
  const caso = (id: string, estado: string, creado_en: string) => ({ id, estado, creado_en, categoria: 'entrega', urgencia: 'normal', primera_respuesta_en: creado_en, cerrada_en: estado === 'cerrada' ? creado_en : null })
  const abiertos = Array.from({ length: 130 }, (_, i) => caso(`a${numero(i)}`, 'en_atencion', `${dia(i)}T10:00:00Z`))
  const cerrados = Array.from({ length: 1500 }, (_, i) => caso(`c${numero(i)}`, 'cerrada', `${dia(200)}T10:00:00Z`))
  const mensajes = [...abiertos, ...cerrados].flatMap((c) => [
    { id: `${c.id}-1`, incidencia_id: c.id, del_cliente: false, creado_en: `${dia(210)}T10:00:00Z` },
    { id: `${c.id}-2`, incidencia_id: c.id, del_cliente: c.id === 'a00007', creado_en: `${dia(211)}T10:00:00Z` },
  ])
  const { cliente, de } = baseLarga({ incidencias_cliente: [...abiertos, ...cerrados], mensajes_incidencia: mensajes })
  const { casos } = await cargarBandeja(cliente)
  expect(de('mensajes_incidencia').reduce((n, p) => n + p.filas, 0)).toBe(260)
  expect(Math.max(...de('mensajes_incidencia').map((p) => p.ids))).toBe(100)
  expect(casos.filter((c) => c.espera_respuesta).map((c) => c.id)).toEqual(['a00007'])
  expect(casos.find((c) => c.id === 'a00129')?.ultimo_en).toBe(`${dia(211)}T10:00:00Z`)
})

it('la ficha de un cliente trae todas sus granjas y visitas, de la más reciente a la más vieja', async () => {
  const granjas = Array.from({ length: 1511 }, (_, i) => ({ id: `g${numero(i)}`, organizacion_id: 'org', nombre: `Granja ${numero(i)}` }))
  const visitas = granjas.flatMap((g, i) => [0, 1].map((v) => ({ id: `${g.id}-${v}`, granja_id: g.id, fecha: dia((i + v * 100) % 300) })))
  const { cliente, de } = baseLarga({ granjas_cliente: granjas, seguimientos_granja: visitas })
  const leido = await cargarGranjas(cliente, 'org')
  expect(leido.granjas).toHaveLength(1511)
  expect(leido.granjas.at(-1)?.nombre).toBe('Granja 01510')
  expect(new Set(leido.seguimientos.map((s) => s.id)).size).toBe(3022)
  const fechas = leido.seguimientos.map((s) => s.fecha)
  expect(fechas).toEqual([...fechas].sort().reverse())
  // Los ids van en la dirección de la consulta: nunca más de 100.
  expect(Math.max(...de('seguimientos_granja').map((p) => p.ids))).toBe(100)
})

it('acopio baja completo: la pantalla suma los 45 días', async () => {
  await db.operacion.clear()
  const recepciones = Array.from({ length: 1336 }, (_, i) => ({
    id: `r${numero(i)}`, centro_id: 'centro', fecha: '2026-12-10', capturado_en: `2026-12-10T10:00:00.${numero(i)}Z`, productor: 'Productor inventado', total_piezas: 30, merma: 1, porcentaje_merma: 3.3,
  }))
  const { cliente } = baseLarga({ v_recepciones_acopio: [...recepciones, { ...recepciones[0]!, id: 'vieja', fecha: '2026-09-01' }] })
  const { acopio } = await sincronizarOperacion('centro', cliente, '2026-12-18')
  expect(acopio).toHaveLength(1336)
  expect(acopio.reduce((n, r) => n + (r.total_piezas ?? 0), 0)).toBe(1336 * 30)
})

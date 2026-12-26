import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { ContextoPortal, type OrganizacionPortal } from '../src/features/portal/contextoPortal'
import { MiCentro } from '../src/features/portal/MiCentro'
import type { SemanaCentroPortal } from '../src/features/portal/tiposPortal'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'

/* «Mi centro» en el portal. Datos INVENTADOS. */

const SOCIA: OrganizacionPortal = { id: '00000000-0000-4000-8000-0000000000c2', nombre: 'Socia Inventada', tipo: 'socio_ciidenna', rol: 'cliente_usuario' }
const TODOS = ['aves', 'postura', 'incubacion', 'sanidad', 'bitacoras']
const firmada: SemanaCentroPortal = {
  corte: '2026-12-12',
  firmado: true,
  aves: { hembras: 1200, machos: 110, mortalidad: null },
  postura: { postura_num: 5880, postura_den: 8400 },
  incubacion: null,
  sanidad: { tocaban: 3, a_tiempo: 2, atrasadas: 1 },
  bitacoras: { dias_bitacora: 41, dias_posibles: 42 },
}
const sinFirmar: SemanaCentroPortal = { corte: '2026-12-19', firmado: false, aves: null, postura: null, incubacion: null, sanidad: null, bitacoras: null }
const anterior: SemanaCentroPortal = { corte: '2026-12-05', firmado: true, postura: { postura_num: 0, postura_den: null }, sanidad: { tocaban: 0, a_tiempo: 0, atrasadas: 0 } }
const centro = (cambios = {}) => ({ id: 'c1', nombre: 'Prueba', bloques: TODOS, semanas: [anterior, firmada, sinFirmar], ...cambios })

function montar(respuesta: { data: unknown; error: unknown }) {
  const rpc = vi.fn(async () => respuesta)
  const revisar = vi.fn(async () => true)
  render(
    <SesionContexto value={{ cliente: { rpc } } as unknown as EstadoSesion}>
      <ContextoPortal value={{ portal: { organizacion: SOCIA, organizaciones: [SOCIA], elegir: () => undefined }, aviso: null, revisar }}>
        <MiCentro />
      </ContextoPortal>
    </SesionContexto>,
  )
  return { rpc, revisar, user: userEvent.setup() }
}
const bien = (...centros: unknown[]) => ({ data: { centros }, error: null })
const dato = (etiqueta: string) => screen.getByText(etiqueta).nextElementSibling?.textContent

describe('Portal · Mi centro', () => {
  it('abre la semana firmada más reciente; la que no está firmada lo dice y no se abre', async () => {
    const { rpc, user } = montar(bien(centro()))
    expect(await screen.findByRole('heading', { name: 'CIIDENNA Prueba' })).toBeVisible()
    expect(rpc).toHaveBeenCalledWith('portal_mi_centro', { p_org: SOCIA.id, p_semanas: 8 })
    const filas = screen.getAllByRole('listitem').map((f) => f.textContent)
    expect(filas).toEqual([/^12 dic a 18 dic/, /^5 dic a 11 dic/, /^28 nov a 4 dic/].map((t) => expect.stringMatching(t)))
    expect(screen.getByText('Todavía no está el informe de esta semana')).toBeVisible()
    expect(screen.queryByRole('button', { name: /12 dic a 18 dic/ })).toBeNull()

    expect(dato('Hembras')).toBe('1,200')
    expect(dato('Aves muertas')).toBe('Sin dato')
    expect(dato('Postura')).toBe('70\u00a0%')
    expect(dato('Vacunas a tiempo')).toBe('2')
    expect(dato('Bitácoras hechas')).toBe('41 de 42')
    expect(screen.queryByText('Nacimiento')).toBeNull()

    // Sin gallinas que contar no hay porcentaje, y un bloque apagado no sale.
    await user.click(screen.getByRole('button', { name: /28 nov a 4 dic/ }))
    expect(dato('Postura')).toBe('Sin dato')
    expect(dato('Vacunas')).toBe('No tocaba ninguna')
    expect(screen.queryByText('Hembras')).toBeNull()
  })

  it.each([
    ['sin centro', bien(), 'Aún no hay un centro'],
    ['sin bloques encendidos', bien(centro({ bloques: [] })), 'Aún no hay datos'],
    ['sin semanas', bien(centro({ semanas: [] })), 'Aún no hay semanas'],
  ])('%s lo dice', async (_caso, respuesta, texto) => {
    montar(respuesta)
    expect(await screen.findByText(texto)).toBeVisible()
  })

  it('con varios centros se elige uno; si ya no tiene acceso, vuelve a preguntar por el portal', async () => {
    const { user } = montar(bien(centro(), centro({ id: 'c2', nombre: 'Ejemplo' })))
    await user.click(await screen.findByRole('radio', { name: 'CIIDENNA Ejemplo' }))
    expect(screen.getByRole('heading', { name: 'CIIDENNA Ejemplo' })).toBeVisible()

    const { revisar } = montar({ data: null, error: { code: '42501', message: 'no' } })
    await waitFor(() => expect(revisar).toHaveBeenCalled())
    expect(await screen.findByRole('button', { name: 'Intentar otra vez' })).toBeVisible()
  })
})

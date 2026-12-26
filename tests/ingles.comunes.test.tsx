import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'
import { Aviso } from '../src/components/Aviso'
import { BotonPdf } from '../src/components/BotonPdf'
import { CampoEleccion } from '../src/components/CampoEleccion'
import { CampoNumero } from '../src/components/CampoNumero'
import { CampoTexto } from '../src/components/CampoTexto'
import { Cargando } from '../src/components/Cargando'
import { Confirmar } from '../src/components/Confirmar'
import { FotoEvidencia } from '../src/components/FotoEvidencia'
import { Insignia } from '../src/components/Insignia'
import { MensajeCampo } from '../src/components/MensajeCampo'
import { PasoCaptura } from '../src/components/PasoCaptura'
import { SaltarAlContenido } from '../src/components/SaltarAlContenido'
import { enLista } from '../src/components/trenteraConteo'
import { AvisoContrasenaCambiada } from '../src/features/acceso/AvisoContrasenaCambiada'
import { ErrorCarga } from '../src/features/admin/Avisos'
import { cuandoFue, fechaYHora } from '../src/features/centros/formatoHora'
import { numero, porciento } from '../src/features/centros/operacion/formato'
import { ListaCorta } from '../src/features/centros/operacion/ListaCorta'
import { AvisoDemo } from '../src/features/demo/AvisoDemo'
import { Imprimir } from '../src/features/informe/Papel'
import { fechaConAnio, fechaCorta, fechaLarga } from '../src/lib/dominio/fechas'
import { EspacioIdioma } from '../src/lib/idioma/EspacioIdioma'
import { faltantes, marcarEspacio } from '../src/lib/idioma/idioma'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { enEspanol, enIngles } from './apoyo/ingles'

/* Lo que comparten las pantallas del portal, en inglés (RF-POR-15). Datos INVENTADOS. */

const montar = (que: ReactElement) => {
  render(<EspacioIdioma>{que}</EspacioIdioma>)
  return userEvent.setup()
}

beforeEach(enIngles)
afterEach(() => {
  const sinTraducir = [...faltantes]
  enEspanol()
  marcarEspacio(false)
  localStorage.clear()
  expect(sinTraducir).toEqual([])
})

describe('Piezas compartidas en inglés', () => {
  it('avisos, estados y esperas', () => {
    montar(
      <>
        <SaltarAlContenido />
        <Aviso tipo="atencion" onCerrar={() => {}}>
          Uno
        </Aviso>
        <Insignia estado="pendiente" />
        <MensajeCampo id="x" tipo="error" mensajes={['Two']} />
        <ErrorCarga mensaje="Three" alReintentar={() => {}} />
        <Cargando />
      </>,
    )
    expect(screen.getByRole('link', { name: 'Skip to content' })).toBeInTheDocument()
    expect(screen.getByText('Attention:')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close message' })).toBeVisible()
    expect(screen.getByText('Pending')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Load again' })).toBeVisible()
    expect(screen.getByText('Loading…')).toBeVisible()
  })

  it('los campos: se guarda el valor y no lo que se lee', async () => {
    const alElegir = vi.fn()
    const alEscribir = vi.fn()
    function Campos() {
      const [aves, setAves] = useState('')
      return (
        <>
          <CampoTexto id="t" etiqueta="Name" valor="" onCambio={() => {}} />
          <CampoEleccion id="e" etiqueta="Days" modo="varias" valor={[]} onCambio={alElegir} opciones={[{ valor: 'lunes', etiqueta: 'Monday' }]} />
          <CampoNumero
            id="n"
            etiqueta="Birds"
            obligatorio
            unidad="crates of 30"
            valor={aves}
            sugerido={1250}
            ofrecerIgual
            onCambio={(v) => {
              alEscribir(v)
              setAves(v)
            }}
          />
        </>
      )
    }
    const user = montar(<Campos />)
    expect(screen.getByLabelText('Name (optional)')).toBeVisible()
    expect(screen.getByText('You can choose more than one.')).toBeVisible()
    await user.click(screen.getByRole('checkbox', { name: 'Monday' }))
    expect(alElegir).toHaveBeenCalledWith(['lunes'])
    expect(screen.getByText('Yesterday 1,250')).toBeInTheDocument()
    expect(document.getElementById('n-unidad')!.parentElement).toHaveTextContent('In crates of 30')
    await user.click(screen.getByRole('button', { name: 'Use 1,250, same as yesterday, in Birds' }))
    expect(alEscribir).toHaveBeenLastCalledWith('1250')
    await user.click(screen.getByRole('button', { name: 'Add 1 to Birds' }))
    expect(alEscribir).toHaveBeenLastCalledWith('1251')
    expect(screen.getByRole('button', { name: 'Subtract 1 from Birds' })).toBeEnabled()
  })

  it('confirmar, un paso de la captura y la lista corta', async () => {
    const alConfirmar = vi.fn()
    const user = montar(
      <>
        <PasoCaptura numero={2} total={3} titulo="Products" accion={null} onAtras={() => {}}>
          <Confirmar pregunta="Cancel the request?" textoConfirmar="Yes, cancel it" alConfirmar={alConfirmar} alCancelar={() => {}} />
        </PasoCaptura>
        <ListaCorta nombre="deliveries" filas={Array.from({ length: 9 }, (_, i) => <li key={i}>{i}</li>)} />
      </>,
    )
    expect(screen.getByRole('heading', { name: 'Step 2 of 3: Products' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Back' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Yes, cancel it' }))
    expect(alConfirmar).toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Show 4 more deliveries' }))
    expect(screen.getByRole('button', { name: 'Show fewer deliveries' })).toBeVisible()
  })

  it.each([
    [{}, 'You need a signal to see the photo.'],
    [{ status: 404 }, 'The photo could not be opened.'],
  ])('una foto que no llega (%j)', async (error, dice) => {
    const cliente = { storage: { from: () => ({ download: async () => ({ data: null, error }) }) } }
    montar(
      <SesionContexto value={{ cliente } as unknown as EstadoSesion}>
        <FotoEvidencia ruta="a/b.jpg" alt="Photo 1" cargar />
      </SesionContexto>,
    )
    expect(screen.getByText('Downloading photo…')).toBeVisible()
    expect(await screen.findByText(dice)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Try again Photo 1' })).toBeVisible()
  })

  it('un documento que no abre, imprimir, la contraseña y la demostración', async () => {
    const user = montar(
      <MemoryRouter initialEntries={[{ pathname: '/portal', state: { contrasenaCambiada: true } }]}>
        <BotonPdf titulo="Manual" usted obtener={() => Promise.reject(new Error('x'))} />
        <Imprimir usted sinFotos />
        <AvisoContrasenaCambiada usted />
        <AvisoDemo />
      </MemoryRouter>,
    )
    await user.click(screen.getByRole('button', { name: 'Read Manual' }))
    expect(await screen.findByText('We could not open it. Please check your signal and try again.', { exact: false })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Print or save as PDF' })).toBeVisible()
    expect(screen.getByText('Your password was changed')).toBeVisible()
    expect(screen.getByRole('region', { name: 'Demo mode' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'What this is' }))
    expect(screen.getByText(/^This is a trial copy of MurlotApp/)).toBeVisible()
  })

  it('fechas, cifras y listas', () => {
    montar(<p>x</p>)
    expect(fechaLarga('2026-12-18')).toBe('Friday, 18 December')
    expect(fechaConAnio('2026-12-18')).toBe('18 December 2026')
    expect(fechaCorta('2026-12-18')).toBe('18 Dec')
    expect(fechaCorta(null)).toBe('No date')
    expect(fechaYHora('2026-12-18T20:05:00Z')).toBe('18 December 2026 at 14:05')
    expect(cuandoFue('2026-12-18T20:05:00Z', new Date('2026-12-18T22:00:00Z'))).toBe('today at 14:05')
    expect(cuandoFue('2026-12-18T20:05:00Z', new Date('2026-12-19T22:00:00Z'))).toBe('yesterday at 14:05')
    expect([numero(1234), numero(null), porciento(84.5)]).toEqual(['1,234', 'No data', '84.5%'])
    expect([enLista(['a']), enLista(['a', 'b']), enLista(['a', 'b', 'c'])]).toEqual(['a', 'a and b', 'a, b, and c'])
  })
})

it('fuera del portal todo sigue en español, aunque se haya elegido inglés', () => {
  render(<Confirmar pregunta="¿Quitar?" textoConfirmar="Sí, quitar" alConfirmar={() => {}} alCancelar={() => {}} />)
  expect(screen.getByRole('button', { name: 'Cancelar' })).toBeVisible()
  expect([porciento(84), enLista(['a', 'b', 'c']), numero(null)]).toEqual(['84\u00a0%', 'a, b y c', 'Sin dato'])
})

import userEvent from '@testing-library/user-event'
import { render, screen, within } from '@testing-library/react'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router'
import { Aviso } from '../src/components/Aviso'
import { Boton } from '../src/components/Boton'
import { CampoEleccion } from '../src/components/CampoEleccion'
import { CampoNumero } from '../src/components/CampoNumero'
import { CampoTexto } from '../src/components/CampoTexto'
import { FilaLista, ListaFilas } from '../src/components/FilaLista'
import { PasoCaptura } from '../src/components/PasoCaptura'
import { BarraInferior } from '../src/features/centros/BarraInferior'
import { CampoCaptura } from '../src/features/centros/captura/CampoCaptura'
import { EstadoCapturaGuardada } from '../src/features/centros/captura/ConfirmacionEnvio'
import { FilaPendiente } from '../src/features/centros/pendientes/FilaPendiente'
import { FilaVacuna } from '../src/features/centros/operacion/VacunasFilas'
import type { VacunaCalendario } from '../src/lib/offline/operacion'
import type { Campo, Plantilla } from '../src/lib/routines/tipos'
import { crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

/*
 * Con letra grande (115 a 200 %) o pantalla angosta nada importante se corta ni se sale de la pantalla.
 * jsdom no mide: aquí se cuida la estructura que lo logra (qué puede encogerse y qué no). Las medidas
 * reales se tomaron en un navegador a 240, 320 y 360 px. Datos INVENTADOS.
 */

const clases = (e: Element | null | undefined) => (e?.getAttribute('class') ?? '').split(/\s+/)

describe('CampoNumero con letra grande', () => {
  const montar = (valor: string, unidad = 'piezas') =>
    render(<CampoNumero id="n" etiqueta="Primera incubable" unidad={unidad} valor={valor} onCambio={() => undefined} />)

  it('el cuadro guarda lugar para todas las cifras del número (y para tres mientras está vacío)', () => {
    const { unmount } = montar('')
    expect(screen.getByRole('textbox', { name: /Primera incubable/ }).style.getPropertyValue('--cifras')).toBe('3')
    unmount()
    montar('12,500')
    const cuadro = screen.getByRole('textbox', { name: /Primera incubable/ })
    expect(cuadro.style.getPropertyValue('--cifras')).toBe('6')
    // El ancho mínimo sale de las cifras, no de lo que sobre junto a los botones.
    expect(clases(cuadro).some((c) => c.startsWith('min-w-[') && c.includes('var(--cifras)') && c.includes('1ch'))).toBe(true)
    expect(clases(cuadro)).not.toContain('min-w-0')
  })

  it('los botones − y + miden 60 px fijos: no crecen con la letra ni le quitan lugar al número', () => {
    montar('388')
    const restar = screen.getByRole('button', { name: 'Restar 1 a Primera incubable' })
    const sumar = screen.getByRole('button', { name: 'Sumar 1 a Primera incubable' })
    const caja = restar.parentElement!
    expect(sumar.parentElement).toBe(caja)
    expect(clases(caja)).toContain('grid-cols-[60px_minmax(0,1fr)_60px]')
    for (const boton of [restar, sumar]) expect(clases(boton).some((c) => /^w-\d/.test(c))).toBe(false)
  })

  it('la unidad baja de renglón antes que recortar el número', () => {
    montar('388')
    const cuadro = screen.getByRole('textbox', { name: /Primera incubable/ })
    const unidad = screen.getByText('piezas')
    expect(unidad.parentElement).toBe(cuadro.parentElement)
    expect(clases(cuadro.parentElement)).toEqual(expect.arrayContaining(['flex', 'flex-wrap', '@container', 'min-w-0']))
    expect(clases(unidad)).toContain('shrink-0')
    // Sigue ligada al campo para el lector de pantalla.
    expect(cuadro).toHaveAccessibleDescription('piezas')
  })
})

describe('Pie de la captura con letra grande', () => {
  it('un pie que taparía casi media pantalla se suelta y va al final del paso', () => {
    const alto = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(window.innerHeight * 0.45)
    const { container } = render(
      <PasoCaptura numero={3} total={3} titulo="Revisa y envía" onAtras={() => undefined} accion={<Boton type="submit">Enviar registro</Boton>}>
        <p>Campos</p>
      </PasoCaptura>,
    )
    alto.mockRestore()
    expect(container.querySelector('[data-pie-captura]')).not.toHaveClass('fixed')
    expect(container.querySelector('section')).toHaveStyle({ paddingBottom: '0px' })
  })

  it('Atrás y el botón principal se apilan cuando no caben; el texto no se sale de su botón', () => {
    const { container } = render(
      <PasoCaptura numero={2} total={7} titulo="Mortalidad" onAtras={() => undefined} accion={<Boton type="submit">Siguiente</Boton>}>
        <p>Campos</p>
      </PasoCaptura>,
    )
    const pie = container.querySelector<HTMLElement>('[data-pie-captura]')!
    const atras = within(pie).getByRole('button', { name: 'Atrás' })
    const principal = within(pie).getByRole('button', { name: 'Siguiente' })
    const fila = atras.parentElement!
    expect(clases(fila)).toEqual(expect.arrayContaining(['flex', 'flex-wrap']))
    // El principal pide el ancho de sus palabras completas: si no lo hay junto a Atrás, baja de renglón.
    const lugar = principal.parentElement!
    expect(lugar.parentElement).toBe(fila)
    expect(clases(lugar)).toEqual(expect.arrayContaining(['grow', 'basis-[min-content]', 'min-w-0']))
    expect(clases(lugar)).not.toContain('flex-1')
    // Atrás va primero y no se encoge.
    expect(atras.compareDocumentPosition(principal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(clases(atras)).toContain('shrink-0')
  })
})

describe('Botones al terminar una captura con letra grande', () => {
  it('«Volver» y «Registrar otra área» van uno sobre otro, a todo el ancho y con alto que puede crecer', () => {
    render(
      <MemoryRouter>
        <EstadoCapturaGuardada
          captura={null}
          nombre="Limpieza y desinfección"
          volverA="/centros/hoy"
          volverTexto="Volver a Hoy"
          otra={{ a: '/centros/capturar/x?otra=1', texto: 'Registrar otra área' }}
        />
      </MemoryRouter>,
    )
    const volver = screen.getByRole('link', { name: 'Volver a Hoy' })
    const otra = screen.getByRole('link', { name: 'Registrar otra área' })
    expect(otra.parentElement).toBe(volver.parentElement)
    expect(clases(volver.parentElement)).toEqual(expect.arrayContaining(['flex', 'flex-col']))
    expect(volver.compareDocumentPosition(otra) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    for (const boton of [volver, otra]) {
      expect(clases(boton)).toEqual(expect.arrayContaining(['w-full', 'min-h-14']))
      expect(clases(boton).some((c) => /^(h-\d|truncate|whitespace-nowrap)/.test(c))).toBe(false)
    }
    // Un solo botón amarillo: el de volver.
    expect(clases(volver)).toContain('bg-yema')
    expect(clases(otra)).not.toContain('bg-yema')
  })
})

describe('Barra inferior con letra grande', () => {
  it('las cinco secciones caben siempre: columnas de 48 px o más y nombres que bajan de renglón en lugar de salirse', () => {
    const router = createMemoryRouter([{ path: '/centros/hoy', element: <BarraInferior />, handle: { titulo: 'Hoy' } }], {
      initialEntries: ['/centros/hoy'],
    })
    render(<RouterProvider router={router} />)
    const barra = screen.getByRole('navigation', { name: 'Secciones de Centros' })
    const enlaces = within(barra).getAllByRole('link')
    expect(enlaces.map((e) => e.textContent)).toEqual(['Hoy', 'Capturar', 'Parvadas', 'Inventario', 'Más'])
    // Cinco columnas que caben siempre. El mínimo va en pixeles: en rem crecía con la letra y «Más»
    // quedaba fuera de la pantalla.
    expect(clases(barra.querySelector('ul'))).toEqual(expect.arrayContaining(['grid', `grid-cols-[repeat(${enlaces.length},minmax(48px,auto))]`]))
    for (const enlace of enlaces) {
      const columna = enlace.closest('li')!
      expect(clases(columna)).toContain('min-w-0')
      expect(clases(columna).some((c) => /^min-w-[1-9[]/.test(c))).toBe(false)
      expect(clases(enlace)).toEqual(expect.arrayContaining(['min-w-0', 'min-h-16']))
      const nombre = enlace.querySelector('span')!
      expect(clases(nombre)).toEqual(expect.arrayContaining(['max-w-full', 'wrap-anywhere']))
      expect(clases(nombre)).not.toContain('truncate')
    }
  })
})

describe('Barra del Mando en el celular con letra grande', () => {
  it('el botón del menú no se encoge ni se sale: el nombre de la app es lo que se recorta', async () => {
    montarApp(
      crearClienteFalso({
        sesion: crearSesionFalsa(),
        tablas: {
          membresias: [membresia('direccion', null)],
          centros: [{ id: '00000000-0000-4000-8000-0000000000a1', codigo: 'VER', nombre: 'Prueba Uno', activo: true }],
        },
      }).comoSupabase,
      '/mando/alertas',
    )
    const boton = await screen.findByRole('button', { name: 'Menú' })
    expect(clases(boton)).toEqual(expect.arrayContaining(['shrink-0', 'min-h-12']))
    const fila = boton.parentElement!
    // La barra puede crecer hacia abajo, no tiene alto fijo.
    expect(clases(fila)).toContain('min-h-14')
    expect(clases(fila)).not.toContain('h-14')
    const nombre = within(fila).getByText('MurlotApp')
    // A 320 px con la campana no cabe completo: queda solo el sello.
    expect(clases(nombre)).toEqual(expect.arrayContaining(['min-w-0', 'flex-1', 'truncate', '@max-[21rem]:sr-only']))
    expect(clases(within(fila).getByRole('img', { name: 'Grupo Murlota' }))).toContain('shrink-0')
    // Escape cierra el menú y deja el foco en su botón.
    const user = userEvent.setup()
    await user.click(boton)
    expect(boton).toHaveAttribute('aria-expanded', 'true')
    await user.tab()
    await user.keyboard('{Escape}')
    expect(boton).toHaveAttribute('aria-expanded', 'false')
    expect(boton).toHaveFocus()
  })
})

describe('Barra de arriba de Centros con letra grande', () => {
  it('puede crecer y el estado baja de renglón antes que dejar el título en una letra', async () => {
    montarApp(
      crearClienteFalso({
        sesion: crearSesionFalsa(),
        tablas: {
          membresias: [membresia('responsable_centro', '00000000-0000-4000-8000-0000000000a1')],
          centros: [{ id: '00000000-0000-4000-8000-0000000000a1', codigo: 'VER', nombre: 'Prueba Uno', activo: true }],
        },
      }).comoSupabase,
      '/centros/mas',
    )
    await screen.findByRole('heading', { level: 1, name: 'Más' })
    const barra = screen.getByRole('banner')
    const fila = within(barra).getByRole('img', { name: 'Grupo Murlota' }).parentElement!
    expect(clases(fila)).toEqual(expect.arrayContaining(['flex', 'flex-wrap', 'min-h-[3.375rem]']))
    expect(clases(fila).some((c) => /^h-/.test(c))).toBe(false)
    // El centro pide lugar para unas siete letras; el estado no se encoge y, si no cabe, baja.
    const centro = within(barra).getByText('CIIDENNA Prueba Uno').parentElement!
    expect(clases(centro)).toEqual(expect.arrayContaining(['min-w-0', 'flex-[1_1_7ch]']))
    expect(clases(within(barra).getByRole('link', { name: /Ver pendientes por enviar/ }))).toContain('shrink-0')
  })
})

describe('Opciones y renglones con letra grande', () => {
  it('el grupo de opciones se encoge con la pantalla y una palabra larga se parte dentro de su opción', () => {
    render(
      <CampoEleccion
        id="c"
        etiqueta="Categoría"
        modo="una"
        opciones={[{ valor: 'm', etiqueta: 'Mantenimiento' }]}
        valor={null}
        onCambio={() => undefined}
      />,
    )
    expect(clases(screen.getByRole('group', { name: /Categoría/ }))).toContain('min-w-0')
    expect(clases(screen.getByText('Mantenimiento').parentElement)).toEqual(expect.arrayContaining(['min-w-0', 'wrap-anywhere']))
  })

  it('en un renglón, la cifra baja de renglón antes que dejar el texto en dos letras', () => {
    render(
      <MemoryRouter>
        <ListaFilas>
          <FilaLista a="/x" titulo="Mortalidad en Prueba" detalle="Con su comprobante" valor="2.86 %" />
        </ListaFilas>
      </MemoryRouter>,
    )
    const enlace = screen.getByRole('link', { name: /Mortalidad en Prueba/ })
    expect(clases(enlace)).toEqual(expect.arrayContaining(['flex', 'flex-wrap']))
    const texto = screen.getByText('Mortalidad en Prueba').parentElement!
    // Título y detalle se parten si hace falta; antes solo el título.
    expect(clases(texto)).toEqual(expect.arrayContaining(['min-w-0', 'flex-[1_1_8ch]', 'wrap-anywhere']))
    expect(texto).toContainElement(screen.getByText('Con su comprobante'))
    expect(clases(screen.getByText('2.86 %'))).toEqual(expect.arrayContaining(['ml-auto', 'shrink-0']))
  })

  it('un renglón en rojo no se pinta de pulpa al pasar ni al tocar: fondo blanco y título subrayado', () => {
    render(
      <MemoryRouter>
        <ListaFilas>
          <FilaLista a="/vacunas" tono="error" icono="alertas" titulo="1 vacuna vencida" textoAccion="Registrar" />
          <FilaLista a="/caja" titulo="Caja chica" />
        </ListaFilas>
      </MemoryRouter>,
    )
    // #C8382A sobre el tinte pulpa da 4.3:1 (al pasar) y 4.0:1 (al tocar); sobre blanco, 5.0:1.
    const rojo = screen.getByRole('link', { name: /1 vacuna vencida/ })
    expect(clases(rojo).filter((c) => /^(hover|active):bg-/.test(c))).toEqual(['hover:bg-white', 'active:bg-white'])
    expect(clases(screen.getByText('1 vacuna vencida'))).toEqual(expect.arrayContaining(['text-error', 'group-hover:underline', 'group-active:underline']))
    expect(clases(rojo)).toContain('group')
    // El foco se ve igual en los dos.
    expect(clases(rojo)).toEqual(expect.arrayContaining(['focus-visible:outline-3', 'focus-visible:outline-tinta']))
    const normal = screen.getByRole('link', { name: /Caja chica/ })
    expect(clases(normal)).toEqual(expect.arrayContaining(['hover:bg-pulpa/40', 'active:bg-pulpa/60']))
    expect(clases(screen.getByText('Caja chica'))).not.toContain('group-hover:underline')
  })
})

describe('Textos largos con letra grande', () => {
  it('un número calculado baja de renglón si no cabe junto a su nombre', () => {
    const campo = { id: 'total', etiqueta: 'Vivos, muertos y no nacidos', tipo: 'calculado', unidad: 'huevos' } as Campo
    render(
      <CampoCaptura
        plantilla={{ campos: [campo] } as unknown as Plantilla} campo={campo} valores={{}} calculados={{ total: 12500 }} ayer={null}
        errores={[]} avisos={[]} onCambio={() => undefined} parvadas={[]} areas={[]} datosFoto={{ centroId: 'c1', tomadaPor: null }}
      />,
    )
    const numero = screen.getByText('12,500 huevos')
    expect(clases(numero.parentElement)).toContain('flex-wrap')
    expect(clases(numero)).not.toContain('shrink-0')
    expect(clases(numero.previousElementSibling)).toContain('basis-[min-content]')
  })

  it('la cifra de un renglón nunca es más angosta que su palabra más larga', () => {
    render(<ListaFilas><FilaLista titulo="Carga" valor="nacimiento" /></ListaFilas>)
    expect(clases(screen.getByText('nacimiento'))).toContain('min-w-min')
  })

  it('el título de la confirmación deja de crecer en una pantalla angosta', () => {
    render(<MemoryRouter><EstadoCapturaGuardada captura={null} nombre="Bitácora" volverA="/centros/hoy" volverTexto="Volver a Hoy" /></MemoryRouter>)
    expect(clases(screen.getByRole('heading', { name: 'Ya se envió' }))).toEqual(expect.arrayContaining(['text-[min(1.875rem,16vw)]', 'wrap-anywhere']))
  })

  it('un aviso parte la palabra que no cabe y una fecha deja lugar para el año', () => {
    render(<Aviso tipo="info" titulo="Seguiste donde te quedaste." />)
    expect(clases(screen.getByText('Seguiste donde te quedaste.').parentElement)).toContain('wrap-anywhere')
    render(<CampoTexto id="f" etiqueta="Fecha" tipo="fecha" valor="" onCambio={() => undefined} />)
    expect(clases(screen.getByLabelText(/Fecha/))).toEqual(expect.arrayContaining(['px-[min(0.75rem,12px)]!', 'text-[min(1.125rem,9vw)]!']))
  })
})

it('Renglón de un pendiente con letra grande: las marcas bajan de renglón y nada se corta', () => {
  render(
    <MemoryRouter>
      <FilaPendiente
        hoy="2026-12-22"
        sinEnviar
        pendiente={{
          id: 'i1', centro_id: 'c1', area_id: null, categoria: 'envio', texto: 'Cajas por mandar (inventado)', cantidad: null, para_el: '2026-12-20', prioridad: 'urgente',
          le_toca_a: 'logistica', estado: 'abierta', foto_ruta: null, abierta_el: '2026-12-15', cerrada_el: null, creado_por: null,
        }}
      />
    </MemoryRouter>,
  )
  const renglon = screen.getByRole('link', { name: /Cajas por mandar/ })
  const marcas = screen.getByText('Urgente').parentElement!.parentElement!
  expect(clases(marcas)).toContain('flex-wrap')
  for (const texto of ['Urgente', 'Era para el 20 dic', 'Por enviar']) expect(marcas).toContainElement(screen.getByText(texto))
  for (const e of [renglon, ...renglon.querySelectorAll('*')]) {
    expect(clases(e).some((c) => /^(h-\d|truncate|whitespace-nowrap|line-clamp)/.test(c))).toBe(false)
  }
})

describe('Renglón de una vacuna con letra grande', () => {
  it('«Aplazar» va debajo del renglón y no dentro de su enlace; el motivo largo baja de renglón', () => {
    const v: VacunaCalendario = {
      parvada_id: 'p1', parvada_codigo: 'CRE-EJEMPLO-01', plan_id: 'v1', vacuna: 'nc_bronquitis', nombre: 'Newcastle + Bronquitis', via: 'aspersion', semana_edad: 16,
      fecha_programada: '2026-03-10', fecha_efectiva: '2026-03-20', fecha_aplicada: null, estado: 'proxima', aplazada_motivo: 'falta_biologico', declarada: false,
    }
    render(
      <MemoryRouter>
        <ListaFilas>
          <FilaVacuna vacuna={v} acciones={{ registra: true, aclara: true, decisiones: new Map() }} conParvada />
        </ListaFilas>
      </MemoryRouter>,
    )
    const [registrar, aplazar] = screen.getAllByRole('link')
    expect(registrar!.contains(aplazar!)).toBe(false)
    expect(registrar!.compareDocumentPosition(aplazar!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(clases(registrar)).toEqual(expect.arrayContaining(['min-h-16', 'flex-wrap']))
    expect(clases(aplazar)).toContain('min-h-12')
    const motivo = screen.getByText(/Aplazada al 20\smar, no llegó el biológico/)
    expect(clases(motivo.closest('.wrap-anywhere'))).toContain('min-w-0')
  })
})

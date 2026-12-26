import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState, type FormEvent } from 'react'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'
import { Aviso } from '../src/components/Aviso'
import { Boton } from '../src/components/Boton'
import { CampoEleccion } from '../src/components/CampoEleccion'
import { CampoNumero } from '../src/components/CampoNumero'
import { CampoTexto } from '../src/components/CampoTexto'
import { Confirmar } from '../src/components/Confirmar'
import { EstadoVacio } from '../src/components/EstadoVacio'
import { FilaLista, ListaFilas } from '../src/components/FilaLista'
import { Huevo } from '../src/components/Huevo'
import { PasoCaptura } from '../src/components/PasoCaptura'
import { Seccion } from '../src/components/Seccion'
import { Selector } from '../src/components/Selector'
import { TarjetaParvada } from '../src/components/TarjetaParvada'
import { TarjetaRutina } from '../src/components/TarjetaRutina'
import { dobleToque } from '../src/lib/dobleToque'

/* Piezas compartidas del aspecto Costal (docs/05 §3). Datos INVENTADOS. */

describe('Boton ocupado', () => {
  it('no repite la acción, conserva el foco y dice que está trabajando', async () => {
    const user = userEvent.setup()
    const alGuardar = vi.fn()
    const { rerender } = render(<Boton onClick={alGuardar}>Guardar</Boton>)
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(alGuardar).toHaveBeenCalledTimes(1)

    rerender(
      <Boton onClick={alGuardar} ocupado disabled textoOcupado="Guardando…">
        Guardar
      </Boton>,
    )
    const boton = screen.getByRole('button', { name: 'Guardando…' })
    expect(boton).toHaveFocus()
    expect(boton).toBeEnabled()
    expect(boton).toHaveAttribute('aria-busy', 'true')
    expect(boton).toHaveAttribute('aria-disabled', 'true')
    await user.click(boton)
    await user.keyboard('{Enter}')
    expect(alGuardar).toHaveBeenCalledTimes(1)
  })

  it('tampoco vuelve a enviar el formulario, ni con Enter en un campo', async () => {
    const user = userEvent.setup()
    const alEnviar = vi.fn((e: FormEvent) => e.preventDefault())
    render(
      <form onSubmit={alEnviar}>
        <input aria-label="Usuario" />
        <Boton type="submit" ocupado>
          Entrar
        </Boton>
      </form>,
    )
    await user.type(screen.getByLabelText('Usuario'), 'prueba{Enter}')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(alEnviar).not.toHaveBeenCalled()
  })
})

function Numero({ valor = '', ...resto }: Partial<Parameters<typeof CampoNumero>[0]>) {
  const [v, setV] = useState(valor)
  return <CampoNumero id="n" etiqueta="Hembras" obligatorio unidad="aves" {...resto} valor={v} onCambio={setV} />
}

describe('CampoNumero', () => {
  it('vacío se ve vacío: el número de ayer va aparte y queda ligado al campo', () => {
    render(<Numero sugerido={1388} />)
    const campo = screen.getByLabelText('Hembras')
    expect(campo).toHaveValue('')
    expect(campo).not.toHaveAttribute('placeholder')
    expect(screen.getByText('Ayer 1,388')).toBeInTheDocument()
    expect(campo).toHaveAccessibleDescription('aves Ayer 1,388')
    expect(screen.queryByRole('button', { name: /como ayer/ })).not.toBeInTheDocument()
  })

  it('«Usar 388, como ayer» llena el campo, se quita y no pierde el foco', async () => {
    const user = userEvent.setup()
    render(<Numero sugerido={388} ofrecerIgual />)
    await user.click(screen.getByRole('button', { name: 'Usar 388, como ayer, en Hembras' }))
    expect(screen.getByLabelText('Hembras')).toHaveValue('388')
    expect(screen.queryByRole('button', { name: /como ayer/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sumar 1 a Hembras' })).toHaveFocus()
    expect(screen.getByText('Hembras: 388')).toHaveAttribute('aria-live', 'polite')
  })

  it('no ofrece lo de ayer si ya se escribió algo, si no hay dato o si no se pidió', () => {
    const { unmount } = render(<Numero sugerido={388} ofrecerIgual valor="0" />)
    expect(screen.queryByRole('button', { name: /como ayer/ })).not.toBeInTheDocument()
    unmount()
    render(<Numero sugerido={null} ofrecerIgual />)
    expect(screen.queryByRole('button', { name: /como ayer/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/^Ayer/)).not.toBeInTheDocument()
  })

  it('el error queda pegado al campo, antes de «Usar 388, como ayer»', () => {
    render(<CampoNumero id="aves" etiqueta="Hembras" valor="" onCambio={() => undefined} sugerido={388} ofrecerIgual errores={['Escribe cuántas hay.']} />)
    const error = screen.getByRole('alert')
    const usar = screen.getByRole('button', { name: /^Usar 388, como ayer/ })
    expect(error.compareDocumentPosition(usar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('una unidad larga se lee arriba del cuadro', () => {
    render(<Numero unidad="costales de 25 kg" />)
    expect(screen.getByText('costales de 25 kg').parentElement).toHaveTextContent('En costales de 25 kg')
    expect(screen.getByLabelText('Hembras')).toHaveAccessibleDescription('costales de 25 kg')
  })
})

describe('CampoNumero bajo cero', () => {
  it('deja escribir el signo menos y restar por debajo de cero; lo demás sigue con teclado de números y sin negativos', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<Numero etiqueta="Temperatura del cuarto frío" unidad="°C" decimal bajoCero />)
    const campo = screen.getByLabelText('Temperatura del cuarto frío')
    // Los teclados de números de iPhone y de algunos Android no traen el signo menos.
    expect(campo).toHaveAttribute('inputmode', 'text')
    await user.type(campo, '-0.5')
    await user.click(screen.getByRole('button', { name: 'Restar 1 a Temperatura del cuarto frío' }))
    expect(campo).toHaveValue('-1.5')
    unmount()

    render(<Numero decimal />)
    expect(screen.getByLabelText('Hembras')).toHaveAttribute('inputmode', 'decimal')
    await user.click(screen.getByRole('button', { name: 'Restar 1 a Hembras' }))
    expect(screen.getByLabelText('Hembras')).toHaveValue('0')
    expect(screen.getByRole('button', { name: 'Restar 1 a Hembras' })).toBeDisabled()
  })

  it('con un mínimo menor que cero y vacío, los botones parten de cero', async () => {
    const user = userEvent.setup()
    render(<Numero min={-5} bajoCero />)
    await user.click(screen.getByRole('button', { name: 'Sumar 1 a Hembras' }))
    expect(screen.getByLabelText('Hembras')).toHaveValue('1')
  })
})

describe('CampoEleccion', () => {
  const montar = (etiquetas: string[], enLinea = true) =>
    render(
      <CampoEleccion
        id="c"
        etiqueta="Tipo"
        modo="una"
        obligatorio
        enLinea={enLinea}
        opciones={etiquetas.map((etiqueta) => ({ valor: etiqueta, etiqueta }))}
        valor={etiquetas[0]!}
        onCambio={() => undefined}
      />,
    )
  const enColumnas = () => screen.getAllByRole('radio')[0]!.closest('label')!.parentElement!.className.includes('grid')

  it('usa dos columnas solo si se piden y todas las opciones son cortas', () => {
    let r = montar(['Gasto', 'Ingreso'])
    expect(enColumnas()).toBe(true)
    r.unmount()
    // «Mantenimiento» se salía de su cuadro a 360 px.
    r = montar(['Mantenimiento', 'Otro'])
    expect(enColumnas()).toBe(false)
    r.unmount()
    montar(['Sí', 'No'], false)
    expect(enColumnas()).toBe(false)
  })
})

describe('CampoTexto', () => {
  it('liga la ayuda y el error al control y avisa el error', () => {
    render(<CampoTexto id="t" etiqueta="Concepto" obligatorio ayuda="En pocas palabras." errores={['Escribe el concepto.']} valor="" onCambio={() => undefined} />)
    const campo = screen.getByLabelText('Concepto')
    expect(campo).toBeInvalid()
    expect(campo).toHaveAccessibleDescription('En pocas palabras. Error: Escribe el concepto.')
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe el concepto.')
  })

  it('dice «(opcional)» si no es obligatorio y respeta los atributos nativos y la referencia', async () => {
    const user = userEvent.setup()
    const alCambiar = vi.fn()
    const ref = { current: null as HTMLInputElement | HTMLTextAreaElement | null }
    render(<CampoTexto id="f" etiqueta="Fecha" tipo="fecha" max="2026-12-18" ref={ref} valor="" onCambio={alCambiar} />)
    const campo = screen.getByLabelText('Fecha (opcional)')
    expect(campo).toHaveAttribute('type', 'date')
    expect(campo).toHaveAttribute('max', '2026-12-18')
    expect(ref.current).toBe(campo)
    await user.type(campo, '2026-12-17')
    expect(alCambiar).toHaveBeenCalledWith('2026-12-17')
  })

  it('el monto se escribe como texto con teclado de números; el largo es un cuadro de varios renglones', () => {
    render(
      <>
        <CampoTexto id="m" etiqueta="Monto" tipo="monto" obligatorio valor="1,250.50" onCambio={() => undefined} />
        <CampoTexto id="n" etiqueta="Notas" tipo="multilinea" obligatorio valor="" onCambio={() => undefined} />
      </>,
    )
    expect(screen.getByLabelText('Monto')).toHaveValue('1,250.50')
    expect(screen.getByLabelText('Monto')).toHaveAttribute('inputmode', 'decimal')
    expect(screen.getByLabelText('Notas').tagName).toBe('TEXTAREA')
  })
})

describe('Confirmar', () => {
  function Prueba({ alConfirmar = () => undefined, ocupado = false }: { alConfirmar?: () => void; ocupado?: boolean }) {
    const [abierta, setAbierta] = useState(false)
    const disparador = useRef<HTMLButtonElement>(null)
    return abierta ? (
      <Confirmar
        pregunta="¿Desactivar a Rosa Prueba?"
        textoConfirmar="Sí, desactivar"
        ocupado={ocupado}
        disparador={disparador}
        alConfirmar={alConfirmar}
        alCancelar={() => setAbierta(false)}
      >
        Ya no podrá entrar.
      </Confirmar>
    ) : (
      <Boton ref={disparador} onClick={() => setAbierta(true)}>
        Desactivar
      </Boton>
    )
  }

  it('recibe el foco con la pregunta y la consecuencia, y un Enter de más no confirma', async () => {
    const user = userEvent.setup()
    const alConfirmar = vi.fn()
    render(<Prueba alConfirmar={alConfirmar} />)
    await user.click(screen.getByRole('button', { name: 'Desactivar' }))
    const caja = screen.getByRole('alertdialog', { name: '¿Desactivar a Rosa Prueba?' })
    expect(caja).toHaveFocus()
    expect(caja).toHaveAccessibleDescription('Ya no podrá entrar.')
    await user.keyboard('{Enter}')
    expect(alConfirmar).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Sí, desactivar' }))
    expect(alConfirmar).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['Cancelar', (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Cancelar' }))],
    ['Escape', (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
  ])('con %s se cierra y el foco regresa al botón que la abrió', async (_, cerrar) => {
    const user = userEvent.setup()
    render(<Prueba />)
    await user.click(screen.getByRole('button', { name: 'Desactivar' }))
    await cerrar(user)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desactivar' })).toHaveFocus()
  })

  it('un doble toque en el botón que la abre no la confirma; después sí, con el dedo o con el teclado', async () => {
    const user = userEvent.setup()
    const alConfirmar = vi.fn()
    const pausa = () => new Promise((listo) => setTimeout(listo, 350))
    dobleToque.espera = 300
    try {
      render(<Prueba alConfirmar={alConfirmar} />)
      // «Sí, desactivar» puede quedar justo donde estaba «Desactivar»: el segundo toque le cae encima.
      await user.click(screen.getByRole('button', { name: 'Desactivar' }))
      await user.click(screen.getByRole('button', { name: 'Sí, desactivar' }))
      expect(alConfirmar).not.toHaveBeenCalled()
      expect(screen.getByRole('alertdialog', { name: '¿Desactivar a Rosa Prueba?' })).toBeInTheDocument()

      await pausa()
      await user.click(screen.getByRole('button', { name: 'Sí, desactivar' }))
      expect(alConfirmar).toHaveBeenCalledTimes(1)
      screen.getByRole('button', { name: 'Sí, desactivar' }).focus()
      await user.keyboard('{Enter}')
      expect(alConfirmar).toHaveBeenCalledTimes(2)

      // Cancelar no espera: no cambia nada.
      await user.click(screen.getByRole('button', { name: 'Cancelar' }))
      await user.click(screen.getByRole('button', { name: 'Desactivar' }))
      await user.click(screen.getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    } finally {
      dobleToque.espera = 0
    }
  })

  it('mientras trabaja no se cancela ni se confirma dos veces', async () => {
    const user = userEvent.setup()
    const alConfirmar = vi.fn()
    render(<Prueba alConfirmar={alConfirmar} ocupado />)
    await user.click(screen.getByRole('button', { name: 'Desactivar' }))
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Guardando…' }))
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled()
    expect(alConfirmar).not.toHaveBeenCalled()
  })
})

describe('FilaLista', () => {
  it('es enlace, botón o solo texto; el nombre dice qué hace y de quién', async () => {
    const user = userEvent.setup()
    const alTocar = vi.fn()
    render(
      <MemoryRouter>
        <ListaFilas aria-label="Alertas">
          <FilaLista a="/alertas/1" verbo="Atender" titulo="Mortalidad de REP-DOMI-01" valor="3.09 %" />
          <FilaLista alTocar={alTocar} abierta={false} titulo="Humedad">
            <p>Detalle</p>
          </FilaLista>
          <FilaLista titulo="Cal hidratada" valor="40 kg" />
        </ListaFilas>
      </MemoryRouter>,
    )
    const filas = within(screen.getByRole('list', { name: 'Alertas' })).getAllByRole('listitem')
    expect(filas).toHaveLength(3)
    expect(screen.getByRole('link', { name: /^Atender Mortalidad de REP-DOMI-01/ })).toHaveAttribute('href', '/alertas/1')
    const boton = screen.getByRole('button', { name: 'Humedad' })
    expect(boton).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Detalle')).not.toBeInTheDocument()
    await user.click(boton)
    expect(alTocar).toHaveBeenCalledTimes(1)
    expect(within(filas[2]!).queryByRole('button')).not.toBeInTheDocument()
    expect(filas[2]).toHaveTextContent('Cal hidratada40 kg')
  })

  it('las claves van en una pieza que no se parte en los guiones', () => {
    render(
      <ListaFilas>
        <FilaLista titulo="REP-DOMI-01 · Caseta 1" detalle="Sin claves aquí" />
      </ListaFilas>,
    )
    expect(screen.getByText('REP-DOMI-01')).toHaveClass('inline-block')
    expect(screen.getByRole('listitem')).toHaveTextContent('REP-DOMI-01 · Caseta 1')
    expect(screen.getByText('Sin claves aquí')).toBeInTheDocument()
  })
})

describe('Renglones de rutina y de parvada', () => {
  it('la rutina dice primero el lugar, luego el estado y la hora, sin la clave interna', () => {
    render(
      <MemoryRouter>
        <TarjetaRutina codigo="R-01" nombre="Bitácora diaria" lugar="REP-DEMO-01" estado="borrador" horaSugerida="Cierre del día" a="/c/1" />
        <TarjetaRutina codigo="R-19" nombre="Cierre del centro" lugar={null} estado="pendiente" horaSugerida="16:15" a="/c/2" />
        <TarjetaRutina codigo="R-02" nombre="Limpieza" lugar="Corral 2" estado="enviada" horaEnvio="8:10" conAviso a="/c/3" />
      </MemoryRouter>,
    )
    const [medias, pendiente, enviada] = screen.getAllByRole('article') as HTMLElement[]
    expect(within(medias!).getByRole('heading', { name: 'Seguir capturando REP-DEMO-01' })).toBeInTheDocument()
    expect(medias).toHaveTextContent('A medias, al cierre del día')
    expect(medias).not.toHaveTextContent('R-01')
    expect(within(pendiente!).getByRole('link', { name: /^Capturar Cierre del centro/ })).toHaveAttribute('href', '/c/2')
    expect(pendiente).toHaveTextContent('Pendiente, a las 16:15')
    expect(within(enviada!).getByRole('link', { name: /^Ver Corral 2/ })).toBeInTheDocument()
    expect(enviada).toHaveTextContent('Enviada a las 8:10')
    expect(within(enviada!).getByText('Con aviso')).toBeInTheDocument()
  })

  it('lo que falta por enviar se ve por enviar, aunque tenga un aviso: igual que en la charola', () => {
    const fila = (estado: 'por_enviar' | 'enviada') => (
      <MemoryRouter>
        <TarjetaRutina nombre="Bitácora" lugar="REP-DEMO-01" estado={estado} conAviso a="/x" />
      </MemoryRouter>
    )
    const { rerender, container } = render(fila('por_enviar'))
    expect(container.querySelector('[data-huevo]')).toHaveAttribute('data-huevo', 'por_enviar')
    expect(screen.getByRole('link')).toHaveTextContent('Por enviarCon aviso')
    rerender(fila('enviada'))
    expect(container.querySelector('[data-huevo]')).toHaveAttribute('data-huevo', 'alerta')
  })

  it('una vacuna de hoy se recuerda sin rojo', () => {
    render(
      <MemoryRouter>
        <TarjetaParvada codigo="REP-DEMO-01" linea={null} area={null} etapa="Postura" edad="30 semanas" hembras={10} machos={0} recordatorio="Vacuna hoy: Triple" a="/x" />
      </MemoryRouter>,
    )
    expect(screen.getByText('Vacuna hoy: Triple').parentElement).not.toHaveClass('text-error')
  })

  it('la parvada muestra las aves de hoy (o las iniciales) y lo que hay que atender', () => {
    const comun = { linea: 'Línea Demo', area: 'Corral 1', etapa: 'Crecimiento', edad: '12 semanas', hembras: 1520, machos: 40, a: '/p/1' }
    render(
      <MemoryRouter>
        <TarjetaParvada {...comun} codigo="CRE-DEMO-02" hembrasActuales={1510} machosActuales={1} alerta="Vacuna vencida" />
        <TarjetaParvada {...comun} codigo="CRE-DEMO-03" />
      </MemoryRouter>,
    )
    const [conAves, sinAves] = screen.getAllByRole('link') as HTMLElement[]
    expect(conAves).toHaveTextContent('1,510 hembras y 1 macho')
    expect(within(conAves!).getByText('Vacuna vencida')).toBeInTheDocument()
    expect(sinAves).toHaveTextContent('1,520 hembras y 40 machos al inicio')
  })
})

describe('PasoCaptura', () => {
  it('el pie tiene Atrás y la acción; la página reserva su lugar y lo devuelve al salir', async () => {
    const user = userEvent.setup()
    const atras = vi.fn()
    const { container, unmount } = render(
      <PasoCaptura numero={2} total={7} titulo="Mortalidad" onAtras={atras} avisos={<p>Seguiste donde te quedaste.</p>} accion={<Boton>Siguiente</Boton>}>
        <p>Campos</p>
      </PasoCaptura>,
    )
    const pie = container.querySelector<HTMLElement>('[data-pie-captura]')!
    expect(pie).toHaveClass('fixed')
    await user.click(within(pie).getByRole('button', { name: 'Atrás' }))
    expect(atras).toHaveBeenCalledTimes(1)
    expect(within(pie).getByRole('button', { name: 'Siguiente' })).toBeInTheDocument()
    expect(screen.getByText('Paso 2 de 7')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Paso 2 de 7: Mortalidad' })).toBeInTheDocument()
    // Un huevo por paso: hecho, en este y los que faltan.
    expect([...container.querySelectorAll('[data-huevo]')].map((h) => h.getAttribute('data-huevo'))).toEqual([
      'enviado',
      'a_medias',
      ...Array.from({ length: 5 }, () => 'vacio'),
    ])
    expect(document.documentElement.style.scrollPaddingBottom).not.toBe('')
    expect(container.querySelector('section')!.style.paddingBottom).not.toBe('')
    unmount()
    expect(document.documentElement.style.scrollPaddingBottom).toBe('')
  })
})

describe('Avisos, filtros y vacíos', () => {
  it('Aviso: el error interrumpe, lo demás no; la palabra acompaña al ícono y se puede cerrar', async () => {
    const user = userEvent.setup()
    const cerrar = vi.fn()
    render(
      <>
        <Aviso tipo="error" titulo="No se guardó" />
        <Aviso tipo="exito" titulo="Guardado" />
        <Aviso tipo="info" onCerrar={cerrar}>
          Los límites son provisionales.
        </Aviso>
      </>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Error: No se guardó')
    expect(screen.getByRole('status')).toHaveTextContent('Listo: Guardado')
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }))
    expect(cerrar).toHaveBeenCalledTimes(1)
  })

  it('Selector: radios con nombre de grupo, cuenta y teclado', async () => {
    const user = userEvent.setup()
    const alCambiar = vi.fn()
    render(
      <Selector
        etiqueta="Qué alertas ver"
        opciones={[
          { valor: 'abiertas', etiqueta: 'Abiertas', cuenta: 14 },
          { valor: 'todas', etiqueta: 'Todas' },
        ]}
        valor="abiertas"
        onCambio={alCambiar}
      />,
    )
    const grupo = screen.getByRole('group', { name: 'Qué alertas ver' })
    expect(within(grupo).getByRole('radio', { name: /Abiertas\s*14/ })).toBeChecked()
    await user.tab()
    await user.keyboard('{ArrowRight}')
    expect(alCambiar).toHaveBeenCalledWith('todas')
  })

  it('EstadoVacio: letra a mano solo en listas vacías y celebraciones', () => {
    render(
      <>
        <EstadoVacio nota="Necesitas señal la primera vez" />
        <EstadoVacio nota="Aún no hay parvadas" vacia />
        <EstadoVacio nota="¡Todo enviado!" celebracion />
      </>,
    )
    expect(screen.getByText('Necesitas señal la primera vez')).not.toHaveClass('font-marcador')
    expect(screen.getByText('Aún no hay parvadas')).toHaveClass('font-marcador')
    expect(screen.getByText('¡Todo enviado!')).toHaveClass('font-marcador')
  })

  it('Seccion lleva el nombre de su título y Huevo solo es imagen si tiene etiqueta', () => {
    render(
      <Seccion titulo="Existencias">
        <Huevo estado="enviado" />
        <Huevo estado="faltante" etiqueta="Lunes: sin capturar" />
      </Seccion>,
    )
    expect(screen.getByRole('region', { name: 'Existencias' })).toBeInTheDocument()
    expect(screen.getAllByRole('img')).toHaveLength(1)
    expect(screen.getByRole('img', { name: 'Lunes: sin capturar' })).toBeInTheDocument()
  })
})

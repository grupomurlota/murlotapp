import type { SupabaseClient } from '@supabase/supabase-js'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'
import type { Cliente } from '../src/features/clientes/datosClientes'
import { leerRenglones, permisosProgramas, type ProgramaEquipo } from '../src/features/clientes/datosProgramas'
import { ProgramasMando } from '../src/features/clientes/ProgramasMando'
import { ContextoPortal, type OrganizacionPortal } from '../src/features/portal/contextoPortal'
import { MiPrograma } from '../src/features/portal/MiPrograma'
import type { ProgramaPortal } from '../src/features/portal/programasPortal'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { membresia } from './apoyo/clienteFalso'

/* Programas de gobiernos y fundaciones, en el portal y en el Mando. Datos INVENTADOS. */

const ORG = '00000000-0000-4000-8000-0000000000a1'
const PROGRAMA = '00000000-0000-4000-8000-0000000000b1'
const AVANCE: ProgramaEquipo = {
  id: PROGRAMA,
  organizacion_id: ORG,
  nombre: 'Programa Inventado',
  convenio: 'INV-1',
  inicio: '2026-01-15',
  fin: null,
  estado: 'activo',
  metas: { granjas: 40, aves: null, capacitaciones: 4 },
  avance: { beneficiarios: 30, granjas_entregadas: 21, aves_entregadas: 1260, granjas_visitadas: 18, visitas: 35, capacitaciones: 5, asistentes: 1 },
  municipios: [{ municipio: 'Villa Inventada', beneficiarios: 28, granjas_entregadas: 1 }],
  meses_6: { cumplen: 23, medidas: 21, activas: 18, aves_vivas: 900, aves_entregadas: 1000 },
  meses_12: { cumplen: 2, medidas: 0, activas: 0, aves_vivas: 0, aves_entregadas: 0 },
}
const PROPIO: ProgramaPortal = {
  ...AVANCE,
  municipios: [...AVANCE.municipios, { municipio: null, beneficiarios: 2, granjas_entregadas: 0 }],
  meses_12: null,
  capacitaciones: [{ fecha: '2026-03-02', tema: 'Tema inventado', municipio: 'Villa Inventada', asistentes: 12 }],
  documentos: [{ id: 'd1', titulo: 'Informe inventado', tipo: 'informe', version: 2, publicado_en: '2026-04-01T18:00:00Z', archivo: `${PROGRAMA}/d1/2.pdf` }],
}
const dato = (nombre: string) => screen.getByText(nombre, { selector: 'dt' }).nextElementSibling?.textContent

describe('Portal · Mi programa', () => {
  const GOBIERNO: OrganizacionPortal = { id: ORG, nombre: 'Gobierno Inventado', tipo: 'gobierno', rol: 'cliente_usuario' }
  function montar(respuesta: { data: unknown; error: unknown }) {
    const rpc = vi.fn(async () => respuesta)
    const revisar = vi.fn(async () => true)
    const download = vi.fn(async () => ({ data: null, error: new Error('no') }))
    const from = vi.fn(() => ({ download }))
    render(
      <SesionContexto value={{ cliente: { rpc, storage: { from } } } as unknown as EstadoSesion}>
        <ContextoPortal value={{ portal: { organizacion: GOBIERNO, organizaciones: [GOBIERNO], elegir: () => undefined }, aviso: null, revisar }}>
          <MiPrograma />
        </ContextoPortal>
      </SesionContexto>,
    )
    return { rpc, revisar, from, download, user: userEvent.setup() }
  }

  it('dice el avance contra las metas, los municipios juntos y solo lo que ya se puede medir', async () => {
    const { rpc, from, download, user } = montar({ data: [PROPIO], error: null })
    expect(await screen.findByRole('heading', { name: 'Programa Inventado' })).toBeVisible()
    expect(rpc).toHaveBeenCalledWith('portal_mi_programa', { p_org: ORG })
    expect(screen.getByText('Convenio INV-1. Desde el 15 de enero de 2026')).toBeVisible()
    expect(dato('Granjas entregadas')).toBe('21 de 40')
    expect(screen.getByText('52 % de la meta')).toBeVisible()
    expect(dato('Aves entregadas')).toBe('1,260')
    expect(screen.getByText('Otros municipios')).toBeVisible()
    expect(screen.getByText('18 de 21 medidas')).toBeVisible()
    expect(screen.getByText('Todavía no hay suficientes granjas medidas.')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Leer Informe inventado' }))
    expect(await screen.findByText(/Revise su señal/)).toBeVisible()
    expect(from).toHaveBeenCalledWith('programas')
    expect(download).toHaveBeenCalledWith(`${PROGRAMA}/d1/2.pdf`)
  })

  it('imprime el avance con su título y todos los renglones, sin los documentos', async () => {
    const municipios = Array.from({ length: 9 }, (_, i) => ({ municipio: `Municipio ${i + 1}`, beneficiarios: 6, granjas_entregadas: 5 }))
    const capacitaciones = Array.from({ length: 9 }, (_, i) => ({ fecha: '2026-03-02', tema: `Tema ${i + 1}`, municipio: null, asistentes: 12 }))
    const { user } = montar({ data: [{ ...PROPIO, municipios, capacitaciones }], error: null })
    const imprimir = vi.spyOn(window, 'print').mockImplementation(() => {
      window.dispatchEvent(new Event('beforeprint'))
      expect(document.title).toBe('Avance de Programa Inventado')
      window.dispatchEvent(new Event('afterprint'))
    })
    await user.click(await screen.findByRole('button', { name: 'Imprimir o guardar PDF' }))
    expect(imprimir).toHaveBeenCalledOnce()
    expect(screen.getByText('Avance de Programa Inventado').parentElement).toHaveClass('hidden', 'print:block')
    expect(screen.getByRole('region', { name: 'Documentos' })).toHaveClass('print:hidden')
    // Lo que en la pantalla falta por ver está listo para el papel, una sola vez.
    for (const [region, que] of [['Municipios', 'Municipio'], ['Capacitaciones', 'Tema']] as const) {
      const parte = within(screen.getByRole('region', { name: region }))
      expect(parte.getAllByRole('listitem')).toHaveLength(9)
      expect(parte.getByText(`${que} 5`).closest('ul')).not.toHaveClass('hidden')
      expect(parte.getByText(`${que} 9`).closest('ul')).toHaveClass('hidden', 'print:block')
      await user.click(parte.getByRole('button', { name: /^Ver 4 más/ }))
      expect(parte.getAllByRole('listitem')).toHaveLength(9)
      expect(parte.getByText(`${que} 9`).closest('ul')).not.toHaveClass('hidden')
    }
  })

  it('con varios abre el activo y deja elegir; sin ninguno lo dice; sin acceso pregunta por el portal', async () => {
    const { user } = montar({ data: [{ ...PROPIO, id: 'viejo', nombre: 'Programa Anterior', estado: 'cerrado' }, PROPIO], error: null })
    expect(await screen.findByRole('radio', { name: 'Programa Inventado' })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: 'Programa Anterior' }))
    expect(screen.getByText('Este programa ya terminó.')).toBeVisible()

    cleanup()
    montar({ data: [], error: null })
    expect(await screen.findByText('Aún no hay programas')).toBeVisible()

    cleanup()
    const { revisar } = montar({ data: null, error: { code: '42501', message: 'no' } })
    await waitFor(() => expect(revisar).toHaveBeenCalled())
    expect(await screen.findByRole('button', { name: 'Intentar otra vez' })).toBeVisible()
  })
})

type Fila = Record<string, unknown>

/** Tablas en memoria con lo que usa la pantalla. `fallar` hace que lo siguiente que se escriba dé ese error. */
function baseFalsa() {
  const tablas: Record<string, Fila[]> = { programas: [], beneficiarios: [], capacitaciones_programa: [], documentos_programa: [], granjas_cliente: [] }
  const estado = { tablas, fallar: null as unknown, subidos: [] as string[], programas: [AVANCE] as ProgramaEquipo[] }
  const from = (tabla: string) => {
    let filas = [...tablas[tabla]!]
    let cambio: Fila | null = null
    let error: unknown = null
    const escribir = () => {
      error = estado.fallar
      estado.fallar = null
      return !error
    }
    const consulta = {
      select: () => consulta,
      order: () => consulta,
      range: () => consulta,
      eq: (campo: string, valor: unknown) => {
        filas = filas.filter((f) => f[campo] === valor)
        if (cambio && escribir()) for (const f of filas) Object.assign(f, cambio)
        return consulta
      },
      update: (datos: Fila) => {
        cambio = datos
        return consulta
      },
      insert: (nuevas: Fila | Fila[]) => {
        filas = [nuevas].flat().map((f, i) => ({ id: `${tabla}-${tablas[tabla]!.length + i}`, baja_en: null, publicado_en: null, retirado_en: null, ...f }))
        if (escribir()) tablas[tabla]!.push(...filas)
        return consulta
      },
      then: (bien: (r: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve(error ? { data: null, error } : { data: filas, error: null }).then(bien, mal),
    }
    return consulta
  }
  const rpc = async (funcion: string, p?: { p_programa: string | null }) => ({
    data: funcion === 'avance_programas' ? estado.programas.filter((x) => !p?.p_programa || x.id === p.p_programa) : { ...AVANCE.avance, meses_6: AVANCE.meses_6, meses_12: AVANCE.meses_12 },
    error: null,
  })
  const storage = {
    from: (bucket: string) => ({
      upload: async (ruta: string) => {
        estado.subidos.push(`${bucket}/${ruta}`)
        return { error: null }
      },
    }),
  }
  return { estado, cliente: { from, rpc, storage } as unknown as SupabaseClient }
}

const ORGANIZACIONES = [
  { id: ORG, nombre: 'Gobierno Inventado', tipo: 'gobierno', activa: true },
  { id: 'e1', nombre: 'Empresa Inventada', tipo: 'empresa', activa: true },
] as Cliente[]

function montarMando(rol: string, { ruta = `?parte=programas&programa=${PROGRAMA}`, hayAviso = true, falsa = baseFalsa() } = {}) {
  render(
    <SesionContexto value={{ cliente: falsa.cliente, membresias: [membresia(rol)] } as unknown as EstadoSesion}>
      <MemoryRouter initialEntries={[`/mando/clientes${ruta}`]}>
        <ProgramasMando cliente={falsa.cliente} organizaciones={ORGANIZACIONES} hayAviso={hayAviso} />
      </MemoryRouter>
    </SesionContexto>,
  )
  return { ...falsa.estado, estado: falsa.estado, user: userEvent.setup() }
}

describe('Mando · Programas', () => {
  it('enseña el seguimiento de la red y crea un programa solo para gobiernos y fundaciones', async () => {
    const { user, tablas } = montarMando('comercial', { ruta: '?parte=programas' })
    expect(await screen.findByRole('link', { name: /Programa Inventado.*Granjas entregadas: 21 de 40/ })).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Seguimiento de la red' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Nuevo programa' }))
    expect(screen.queryByRole('option', { name: 'Empresa Inventada' })).toBeNull()
    await user.selectOptions(screen.getByLabelText('Gobierno o fundación'), 'Gobierno Inventado')
    await user.type(screen.getByLabelText('Nombre del programa'), 'Otro inventado')
    await user.type(screen.getByLabelText(/^Meta de granjas/), '0')
    await user.type(screen.getByLabelText('Empieza'), '2026-02-01')
    await user.click(screen.getByRole('button', { name: 'Guardar programa' }))
    expect(screen.getByText(/número entero mayor que cero/)).toBeVisible()
    await user.clear(screen.getByLabelText(/^Meta de granjas/))
    await user.type(screen.getByLabelText(/^Meta de granjas/), '1,200')
    await user.click(screen.getByRole('button', { name: 'Guardar programa' }))
    await waitFor(() => expect(tablas.programas).toHaveLength(1))
    expect(tablas.programas![0]).toMatchObject({ organizacion_id: ORG, nombre: 'Otro inventado', inicio: '2026-02-01', fin: null, estado: 'activo', meta_granjas: 1200, meta_aves: null })
  })

  it('pega beneficiarios: señala lo que está mal, conserva lo escrito si falla y no repite claves', async () => {
    const falsa = baseFalsa()
    const { estado } = falsa
    const { tablas } = estado
    tablas.beneficiarios!.push({ id: 'b0', programa_id: PROGRAMA, clave: 'a-001', municipio: 'Villa Inventada', granja_id: null, baja_en: null })
    const { user } = montarMando('admin_app', { falsa })
    await user.click(await screen.findByRole('button', { name: 'Pegar una lista' }))
    const campo = screen.getByLabelText('Clave y municipio')
    await user.click(campo)
    await user.paste('Clave\tMunicipio\nA-001\tVilla Inventada\nPersona Inventada, Villa Inventada\nA-002\tVilla Inventada')
    await user.click(screen.getByRole('button', { name: 'Agregar 2 beneficiarios' }))
    expect(screen.getByText(/Renglón 3: La clave no lleva espacios/)).toBeVisible()
    expect(tablas.beneficiarios).toHaveLength(1)

    await user.clear(campo)
    await user.paste('A-001, Villa Inventada\nA-002, Villa Inventada')
    estado.fallar = { code: '', message: 'Failed to fetch' }
    await user.click(screen.getByRole('button', { name: 'Agregar 2 beneficiarios' }))
    expect(await screen.findByText(/No hay conexión/)).toBeVisible()
    expect(campo).toHaveValue('A-001, Villa Inventada\nA-002, Villa Inventada')

    await user.click(screen.getByRole('button', { name: 'Agregar 2 beneficiarios' }))
    expect(await screen.findByText('Agregamos 1 beneficiario. 1 clave ya estaba en el programa.')).toBeVisible()
    expect(tablas.beneficiarios!.map((b) => b.clave)).toEqual(['a-001', 'A-002'])
  })

  it('liga una granja que no esté usada y da de baja', async () => {
    const falsa = baseFalsa()
    const { tablas } = falsa.estado
    const granja = (id: string, nombre: string) => ({ id, nombre, organizacion_id: ORG, municipio: null, fecha_entrega: '2026-02-03' })
    tablas.granjas_cliente!.push(granja('g1', 'Granja Uno'), granja('g2', 'Granja Dos'))
    tablas.beneficiarios!.push(
      { id: 'b1', programa_id: PROGRAMA, clave: 'A-1', municipio: 'Villa Inventada', granja_id: 'g1', baja_en: null },
      { id: 'b2', programa_id: PROGRAMA, clave: 'A-2', municipio: 'Villa Inventada', granja_id: null, baja_en: null },
    )
    const { user } = montarMando('comercial', { falsa })
    expect(await screen.findByText('Villa Inventada. Granja Uno, entregada el 3 de febrero de 2026')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Editar A-2' }))
    expect(screen.queryByRole('option', { name: /Granja Uno/ })).toBeNull()
    await user.selectOptions(screen.getByLabelText(/^Su granja/), 'g2')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(tablas.beneficiarios![1]).toMatchObject({ granja_id: 'g2' }))

    await user.click(await screen.findByRole('button', { name: 'Dar de baja A-1' }))
    const pregunta = screen.getByRole('alertdialog')
    // El segundo toque de un doble toque no confirma.
    await waitFor(async () => {
      await user.click(within(pregunta).getByRole('button', { name: 'Sí, dar de baja' }))
      expect(tablas.beneficiarios![0]!.baja_en).not.toBeNull()
    })
    expect(await screen.findByText('Dimos de baja la clave A-1.')).toBeVisible()
  })

  it('un PDF sube a la carpeta de su programa, y reintentar no lo sube otra vez', async () => {
    const { user, tablas, estado } = montarMando('direccion')
    await user.click(await screen.findByRole('button', { name: 'Agregar documento' }))
    await user.type(screen.getByLabelText('Título'), 'Informe inventado')
    await user.selectOptions(screen.getByLabelText('Qué es'), 'informe')
    await user.upload(screen.getByLabelText('PDF'), new File(['%PDF-inventado'], 'informe.pdf', { type: 'application/pdf' }))
    estado.fallar = { code: '', message: 'Failed to fetch' }
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }))
    expect(await screen.findByText(/No hay conexión/)).toBeVisible()
    expect(screen.getByLabelText('Título')).toHaveValue('Informe inventado')
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }))
    expect(await screen.findByRole('button', { name: 'Publicar Informe inventado' })).toBeEnabled()
    const [doc] = tablas.documentos_programa!
    expect(doc).toMatchObject({ programa_id: PROGRAMA, version: 1, archivo: `${PROGRAMA}/${String(doc!.id)}/1.pdf` })
    expect(estado.subidos).toEqual([`programas/${String(doc!.archivo)}`])
  })

  it('cada rol ve solo sus botones, y sin aviso publicado nadie escribe', async () => {
    const BOTONES = ['Editar el programa', 'Pegar una lista', 'Registrar una capacitación', 'Agregar documento']
    const ven = async (rol: string, hayAviso = true) => {
      cleanup()
      montarMando(rol, { hayAviso })
      await screen.findByRole('heading', { name: 'Beneficiarios (0)' })
      return BOTONES.filter((b) => screen.queryByRole('button', { name: b }))
    }
    expect(await ven('comercial')).toEqual(BOTONES)
    expect(await ven('mvz')).toEqual([BOTONES[2]])
    expect(await ven('direccion')).toEqual([BOTONES[3]])
    expect(await ven('compras')).toEqual([])
    expect(await ven('comercial', false)).toEqual([])
  })
})

it('los roles de un centro no cuentan', () => {
  expect(permisosProgramas([membresia('comercial', 'c1')] as never)).toEqual({ ver: false, editar: false, capacitaciones: false, documentos: false })
})

it('lo pegado: no acepta datos de personas, columnas de más ni claves repetidas', () => {
  const { renglones, errores } = leerRenglones(
    ['A-1; Villa Inventada', '', 'XXXX000101HXXXXX00, Villa Inventada', 'uno@ejemplo.test, Villa Inventada', 'A-2, 5550000000', 'A-3, Villa Inventada, otra', 'a-1, Villa Inventada', 'A-4'].join('\n'),
  )
  expect(renglones).toEqual([{ clave: 'A-1', municipio: 'Villa Inventada' }])
  expect(errores.map((e) => e.split(':')[0])).toEqual(['Renglón 3', 'Renglón 4', 'Renglón 5', 'Renglón 6', 'Renglón 7', 'Renglón 8'])
  expect(errores.join()).not.toContain('5550000000')
})

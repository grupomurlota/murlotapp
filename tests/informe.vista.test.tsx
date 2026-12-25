import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { VistaInforme } from '../src/features/informe/VistaInforme'
import { textoSemana } from '../src/features/informe/textos'
import type { AreaInforme, ContenidoInforme, FirmaInforme, InformeSemanal, LogisticaInforme, ParvadaInforme, RutinaFaltante, VacunaPendienteInforme } from '../src/lib/mando/informe'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'

/* La vista del informe semanal. Datos INVENTADOS. */
const parvada = (cambios: Partial<ParvadaInforme> = {}): ParvadaInforme => ({
  parvada_id: 'p1', codigo: 'PRB-01', etapa: 'reproductora', hembras: 381, machos: 39, mortalidad: 6, mortalidad_anterior: 4, salidas: 10,
  huevo: 400, huevo_anterior: 280, postura: 66.7, postura_anterior: 70, incubable: 72.5, incubable_anterior: null, dias_bitacora: 2, dias_bitacora_anterior: 1, ...cambios,
})
const area = (cambios: Partial<AreaInforme> = {}): AreaInforme => ({
  area_id: 'a1', nombre: 'Caseta Prueba 1', modulo: 'reproductora', tipo_area: 'caseta', parvadas: [parvada()], huevo_area: null, huevo_area_anterior: null,
  dias_huevo_area: 0, dias_huevo_area_anterior: 0, labores: [], observaciones: [], foto: null, ...cambios,
})
const contenido = (semana: Partial<ContenidoInforme['semana']> = {}, cambios: Partial<ContenidoInforme> = {}): ContenidoInforme => ({
  version: 1, centro: { id: 'c1', codigo: 'VER', nombre: 'CIIDENNA Prueba' }, corte: '2026-12-19', desde: '2026-12-12', hasta: '2026-12-18', semana_iso: 51,
  calculado_en: '2026-12-19T15:00:00+00:00', apartados: ['aves', 'vacunas', 'movimientos'],
  semana: { areas: [area()], observaciones_centro: [], incubacion: [], bodega: [], vacunas: [], movimientos: [], logistica: {}, ...semana },
  al_dia: { existencias: [], dias_alimento: null, vacunas_pendientes: [] }, ...cambios,
})
const firma = (cambios: Partial<FirmaInforme> = {}): FirmaInforme => ({
  nombre: 'Persona Prueba', firmado_en: '2026-12-19T16:00:00+00:00', comentario: null, motivo_faltantes: null, rutinas_faltantes: null, llegaron_despues: 0, contenido: contenido(), ...cambios,
})
const informe = (actual = contenido(), cambios: Partial<InformeSemanal> = {}): InformeSemanal => ({ actual, firma: null, tareas: [], arranque: '2026-01-01', oculto: [], ...cambios })
const conFotos = contenido({
  areas: [area({ foto: { ruta: 'c1/uno.jpg', fecha: '2026-12-18' } }), area({ area_id: 'a2', nombre: 'Caseta Prueba 2', parvadas: [], foto: { ruta: 'c1/dos.jpg', fecha: '2026-12-14' } })],
})

const conFoto = async (_ruta: string): Promise<{ data: Blob | null; error: unknown }> => ({ data: new Blob(['x'], { type: 'image/jpeg' }), error: null })
const descargar = vi.fn(conFoto)
const sesion = { cliente: { storage: { from: () => ({ download: descargar }) } } } as unknown as EstadoSesion
const montar = (props: Partial<ComponentProps<typeof VistaInforme>> = {}) =>
  render(<VistaInforme informe={informe()} faltantes={null} fotos="al_pedir" {...props} />, { wrapper: ({ children }) => <SesionContexto value={sesion}>{children}</SesionContexto> })

const seccion = (nombre: string | RegExp) => within(screen.getByRole('region', { name: nombre }))
/** Lo que se lee del renglón de una cifra, con espacios normales. */
const cifra = (etiqueta: string, en = screen as Pick<typeof screen, 'getByText'>) => en.getByText(etiqueta).parentElement!.textContent.replace(/\s+/g, ' ').replace(' ,', ',')

const IMPRIMIR = 'Imprimir o guardar PDF'
const imprimir = vi.fn()

const conSenal = (si: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => si })
  window.dispatchEvent(new Event(si ? 'online' : 'offline'))
}

beforeEach(() => {
  descargar.mockReset().mockImplementation(conFoto)
  imprimir.mockClear()
  window.print = imprimir
  let n = 0
  URL.createObjectURL = vi.fn(() => `blob:foto-${++n}`)
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  Reflect.deleteProperty(navigator, 'onLine')
})

describe('Cifras de la semana', () => {
  it('la semana anterior va al lado, con palabras, y siempre se dice cuántos días tienen bitácora', () => {
    montar()
    expect(screen.getByRole('heading', { name: 'Sábado 12 a viernes 18 de diciembre de 2026' })).toBeVisible()
    expect(cifra('Postura')).toBe('Postura 66.7 %, semana anterior 70 %')
    expect(cifra('Huevo incubable')).toBe('Huevo incubable 72.5 %, semana anterior sin dato')
    expect(cifra('Aves al terminar la semana')).toBe('Aves al terminar la semana 381 hembras y 39 machos')
    expect(screen.getByText('Reproductora, 2 de 7 días con bitácora; la semana anterior, 1')).toBeVisible()
  })

  it('la semana que cambia de mes o de año dice los dos', () => {
    expect(textoSemana('2026-12-26', '2027-01-01')).toBe('Sábado 26 de diciembre a viernes 1 de enero de 2027')
  })

  it('lo vacío se dice y nunca es un cero', () => {
    const sinNada = { mortalidad: null, mortalidad_anterior: null, huevo: null, huevo_anterior: null, postura: null, postura_anterior: null, dias_bitacora: 0, dias_bitacora_anterior: 0 }
    montar({ informe: informe(contenido({ areas: [area({ parvadas: [parvada(sinNada)] }), area({ area_id: 'a9', nombre: 'Bodega Prueba', modulo: null, parvadas: [] })] })) })
    expect(seccion('Caseta Prueba 1').getByText('Sin limpieza registrada esta semana')).toBeVisible()
    for (const dato of ['Mortalidad', 'Huevo', 'Postura']) expect(cifra(dato)).toBe(`${dato} Sin dato, semana anterior sin dato`)
    // Un área sin nada no gasta un apartado: va en una lista.
    expect(screen.queryByRole('heading', { name: 'Bodega Prueba' })).not.toBeInTheDocument()
    expect(seccion('Otras áreas').getByText('Sin limpieza registrada esta semana: Bodega Prueba.')).toBeVisible()
  })

  it('a una parvada en crecimiento no se le pide huevo; en ponedoras el huevo es del área', () => {
    const joven = parvada({ codigo: 'CRE-01', etapa: 'crecimiento', machos: 0, huevo: null, huevo_anterior: null, postura: null, postura_anterior: null, incubable: null })
    const ponedora = { ...joven, parvada_id: 'p3', codigo: 'PON-01', etapa: 'postura', mortalidad: null, mortalidad_anterior: null, dias_bitacora: 0, dias_bitacora_anterior: 0 }
    montar({
      informe: informe(contenido({
        areas: [area({ modulo: 'crecedora', parvadas: [joven] }), area({ area_id: 'a2', nombre: 'Gallinero Prueba', modulo: 'ponedora', parvadas: [ponedora], huevo_area: 1500, dias_huevo_area: 5 })],
      })),
    })
    expect(seccion('Caseta Prueba 1').queryByText('Huevo')).not.toBeInTheDocument()
    const gallinero = seccion('Gallinero Prueba')
    expect(cifra('Huevo', gallinero)).toBe('Huevo 1,500, semana anterior sin dato')
    expect(gallinero.getByText('5 de 7 días con registro; la semana anterior, 0')).toBeVisible()
    expect(gallinero.queryByText(/bitácora/)).not.toBeInTheDocument()
  })
})

describe('Solo lo que el centro tiene y la persona puede ver', () => {
  const titulos = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
  const logistica: LogisticaInforme = {
    acopio: { recepciones: 3, piezas: 2400, piezas_anterior: 1800, por_clase: [{ clase: 'primera', piezas: 2000 }], merma_piezas: 48, merma_porcentaje: 2 },
    entregas: { hechas: 4, hechas_anterior: 2, con_incidencia: 1 },
    vehiculos: { salidas: 5, km: 320.5 },
  }

  it('sin incubación, bodega ni logística no se mencionan', () => {
    montar({ informe: informe(contenido({ logistica: { acopio: null, entregas: null, vehiculos: null } })) })
    expect(titulos().slice(1)).toEqual(['Caseta Prueba 1', 'Vacunas', 'Movimientos de aves', 'Comentario y firma'])
  })

  it('la logística va en totales', () => {
    montar({ informe: informe(contenido({ logistica })) })
    expect(cifra('Piezas')).toBe('Piezas 2,400, semana anterior 1,800')
    expect(cifra('Merma')).toBe('Merma 48 2 % de las piezas')
    expect(cifra('Con incidencia')).toBe('Con incidencia 1')
    expect(cifra('Recorrido')).toBe('Recorrido 320.5 km')
  })

  it('lo oculto no se menciona, tampoco entre los cambios', () => {
    montar({ informe: informe(contenido({ logistica: {} }), { oculto: ['acopio', 'entregas', 'vehiculos'], firma: firma({ contenido: contenido({ logistica: {} }) }) }) })
    expect(document.body.textContent).not.toMatch(/acopio|entregas|vehículo|ocult|permiso/i)
  })

  it('incubación, bodega, vacunas y movimientos se leen en palabras', () => {
    montar({
      informe: informe(contenido(
        {
          incubacion: [{ captura_id: 'i1', linea: 'Línea Prueba', huevos_ingresados: 900, fecha_ingreso: '2026-11-24', fecha_nacedora: '2026-12-12', fecha_eclosion: '2026-12-15', nacidos_vivos: 700, porcentaje_nacimiento: 82.4, base_nacimiento: 'nacedora', estado: 'eclosionado' }],
          bodega: [{ clave: 'maiz', producto: 'Maíz', unidad: 'kg', entradas: 500, salidas: null, consumos: 120, conteo: 380, conteo_fecha: '2026-12-18' }],
          vacunas: [{ parvada_id: 'p1', parvada_codigo: 'PRB-01', vacuna: 'viruela', nombre: 'Viruela', fecha: '2026-12-16', aves_vacunadas: null, declarada: true }],
          movimientos: [{ captura_id: 'm1', parvada_id: 'p1', parvada_codigo: 'PRB-01', fecha: '2026-12-16', tipo: 'traslado', hembras: 10, machos: 0, aves: 10, de_area_id: 'a1', de_area: 'Caseta Prueba 1', a_area_id: 'a2', a_area: 'Caseta Prueba 2', parvada_destino_id: null, parvada_destino_codigo: null }],
        },
        {
          apartados: ['aves', 'incubacion', 'bodega', 'vacunas', 'movimientos'],
          al_dia: {
            existencias: [{ producto: 'Maíz', unidad: 'kg', existencia: 380 }],
            dias_alimento: { existencia_kg: 380, consumo_diario_kg: 50 },
            vacunas_pendientes: [
              { parvada_id: 'p1', parvada_codigo: 'PRB-01', vacuna: 'coriza', nombre: 'Coriza', fecha_programada: '2026-12-10', fecha_efectiva: '2026-12-10', aplazada_motivo: null, estado: 'vencida' },
              { parvada_id: 'p1', parvada_codigo: 'PRB-01', vacuna: 'triple', nombre: 'Triple', fecha_programada: '2026-12-15', fecha_efectiva: '2026-12-23', aplazada_motivo: 'clima', estado: 'proxima' },
              { parvada_id: 'p1', parvada_codigo: 'PRB-01', vacuna: 'colera', nombre: 'Cólera', fecha_programada: '2026-10-01', fecha_efectiva: '2026-10-01', aplazada_motivo: null, estado: 'sin_registro' },
            ],
          },
        },
      )),
    })
    const texto = document.body.textContent.replace(/\s+/g, ' ')
    for (const frase of [
      '82.4 % de los que pasaron a nacedora', 'Entradas 500 kg, consumo 120 kg', 'Conteo del 18 dic: 380 kg', 'Alcanza el alimento 7 días', 'PRB-01, 16 dic, según el centro, sin foto',
      'Vencida desde el 10 dic', 'Aplazada al 23 dic, por el clima', 'Tocaba el 1 de octubre de 2026', 'PRB-01, 10 hembras, de Caseta Prueba 1 a Caseta Prueba 2, 16 dic',
    ]) expect(texto).toContain(frase)
  })
})

describe('Vacunas por aplicar', () => {
  const dosis = (nombre: string, fecha: string, estado: VacunaPendienteInforme['estado'] = 'sin_registro', parvada_codigo = 'PRB-01'): VacunaPendienteInforme => ({
    parvada_id: parvada_codigo, parvada_codigo, vacuna: nombre.toLowerCase(), nombre, fecha_programada: fecha, fecha_efectiva: fecha, aplazada_motivo: null, estado,
  })
  const conVacunas = (vacunas_pendientes: VacunaPendienteInforme[]) => montar({ informe: informe(contenido({}, { al_dia: { existencias: [], dias_alimento: null, vacunas_pendientes } })) })
  const renglones = () => seccion('Vacunas').getAllByRole('listitem').map((l) => l.textContent.replace(/\s+/g, ' '))

  it('las que nadie registró van en un renglón por parvada, con su año', () => {
    conVacunas([
      dosis('Newcastle', '2026-02-10'), dosis('Viruela', '2025-12-01'), dosis('Newcastle', '2025-11-03'), dosis('Coriza', '2026-10-01', 'sin_registro', 'PRB-02'), dosis('Cólera', '2026-10-20', 'sin_registro', 'PRB-02'),
      dosis('Triple', '2026-12-10', 'vencida'),
    ])
    expect(renglones()).toEqual([
      'TriplePRB-01Vencida desde el 10 dic',
      'PRB-013 vacunas: Newcastle (2 dosis) y ViruelaTocaban del 3 de noviembre de 2025 al 10 de febrero de 2026',
      'PRB-022 vacunas: Coriza y CóleraTocaban del 1 de octubre al 20 de octubre de 2026',
    ])
  })

  it('la de hoy no está vencida', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-18T18:00:00Z') })
    try {
      conVacunas([dosis('Triple', '2026-12-18', 'vencida'), dosis('Viruela', '2026-12-17', 'vencida')])
      expect(renglones()).toEqual(['TriplePRB-01Toca hoy', 'ViruelaPRB-01Vencida desde el 17 dic'])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('Firma, cambios y faltantes', () => {
  it('firmado, enseña lo que se firmó y aparte lo que cambió, con antes y ahora', () => {
    const hoy = contenido({ areas: [area({ parvadas: [parvada({ huevo: 490, postura: 70 })] })] })
    montar({ informe: informe(hoy, { firma: firma({ llegaron_despues: 2 }) }) })
    expect(screen.getByText('Firmado por Persona Prueba')).toBeVisible()
    // La hora de la firma se dice una vez, y no la del cálculo, que es de minutos después.
    expect(screen.getByText('Estas son las cifras que se firmaron.')).toBeVisible()
    expect(screen.queryByText(/^Datos hasta/)).not.toBeInTheDocument()
    expect(seccion('Comentario y firma').queryByText(/ a las /)).not.toBeInTheDocument()
    expect(screen.getByText('Después de revisarlo llegaron o cambiaron 2 capturas de la semana.')).toBeVisible()
    const cambios = seccion('Cambió después de la firma')
    expect(cambios.getByText('Huevo: antes 400, ahora 490')).toBeVisible()
    expect(cambios.getByText(/Postura: antes 66\.7\s%, ahora 70\s%/)).toBeVisible()
    expect(cifra('Huevo', seccion('Caseta Prueba 1'))).toBe('Huevo 400, semana anterior 280')
  })

  it('sin cambios no hay apartado; sin copia lo dice', () => {
    const { unmount } = montar({ informe: informe(contenido(), { firma: firma() }) })
    expect(screen.queryByText('Cambió después de la firma')).not.toBeInTheDocument()
    unmount()
    montar({ informe: informe(contenido(), { firma: firma({ contenido: null, motivo_faltantes: 'Se fue la luz', rutinas_faltantes: 1 }) }) })
    expect(screen.getByText('Se firmó sin copia guardada; estas cifras son las de hoy.')).toBeVisible()
    expect(screen.getByText(/^Datos hasta/)).toBeVisible()
    expect(screen.getByText('Se fue la luz')).toBeVisible()
    expect(screen.getByText('Al firmar faltaba 1 rutina.')).toBeVisible()
  })

  it('las faltantes de la misma rutina van juntas, y lo que no se hizo con motivo o sigue en el celular, aparte', () => {
    const falta = (fecha: string, motivo?: string): RutinaFaltante => ({ tareaId: fecha, fecha, codigo: 'R-01', nombre: 'Bitácora de prueba', lugar: 'PRB-01', ...(motivo ? { motivo } : {}) })
    montar({ faltantes: { faltan: [falta('2026-12-14'), falta('2026-12-15')], omitidas: [falta('2026-12-16', 'Sin agua')], porEnviar: [falta('2026-12-17')], hoySinContar: false } })
    const rutinas = seccion('Rutinas que faltaron')
    expect(rutinas.getByText('Faltaron 2 rutinas.')).toBeVisible()
    expect(rutinas.getAllByRole('listitem').map((l) => l.textContent.replace(/\s+/g, ' '))).toEqual([
      'Bitácora de pruebaPRB-01, 2 días: 14 dic y 15 dic',
      'Bitácora de pruebaPRB-01, 1 día: 16 dic, motivo: Sin agua',
      'Bitácora de pruebaPRB-01, 1 día: 17 dic',
    ])
    expect(screen.queryByText(/todavía no se cuentan/)).not.toBeInTheDocument()
  })

  it('con la semana en curso dice que hoy no cuenta', () => {
    montar({ faltantes: { faltan: [], omitidas: [], porEnviar: [], hoySinContar: true } })
    expect(seccion('Rutinas que faltaron').getByText('Las rutinas de hoy todavía no se cuentan.')).toBeVisible()
  })

  it('no pinta ningún botón amarillo', () => {
    montar({ informe: informe(conFotos) })
    expect(document.querySelectorAll('.bg-yema')).toHaveLength(0)
  })
})

describe('Fotos', () => {
  it('no descarga ninguna hasta tocar «Ver fotos», y al salir libera las direcciones', async () => {
    const { unmount } = montar({ informe: informe(conFotos) })
    expect(descargar).not.toHaveBeenCalled()
    expect(seccion('Caseta Prueba 1').getByText(/^Con foto del/)).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Ver fotos (2)' }))
    expect(await screen.findByRole('img', { name: /Limpieza de Caseta Prueba 1, 18\sdic/ })).toHaveAttribute('src', expect.stringContaining('blob:'))
    expect(await screen.findByRole('img', { name: /Limpieza de Caseta Prueba 2/ })).toBeVisible()
    expect(descargar.mock.calls.map(([ruta]) => ruta).sort()).toEqual(['c1/dos.jpg', 'c1/uno.jpg'])
    unmount()
    expect(vi.mocked(URL.revokeObjectURL).mock.calls.map(([u]) => u).sort()).toEqual(['blob:foto-1', 'blob:foto-2'])
  })

  it('sin señal lo dice y no hay botón; una foto ya abierta no se pierde al irse la señal', async () => {
    conSenal(false)
    montar({ informe: informe(conFotos) })
    expect(screen.getByText('Las fotos se ven con señal.')).toBeVisible()
    expect(screen.queryByRole('button', { name: /Ver fotos/ })).not.toBeInTheDocument()
    act(() => conSenal(true))
    await userEvent.click(screen.getByRole('button', { name: /Ver fotos/ }))
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(2))
    act(() => conSenal(false))
    expect(screen.getAllByRole('img')).toHaveLength(2)
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
  })

  it('la que falla se dice, se puede volver a intentar y no detiene la impresión', async () => {
    descargar.mockImplementation(async (ruta) => (ruta.includes('dos') ? { data: null, error: { status: 400, message: 'Object not found' } } : { data: new Blob(['x']), error: null }))
    montar({ informe: informe(conFotos), fotos: 'automaticas' })
    expect(screen.queryByRole('button', { name: /Ver fotos/ })).not.toBeInTheDocument()
    expect(await screen.findByText('No se pudo abrir la foto.')).toBeVisible()
    const imagen = await screen.findByRole('img')
    // Falta una: tocar no imprime.
    await userEvent.click(screen.getByRole('button', { name: 'Preparando fotos…' }))
    expect(imprimir).not.toHaveBeenCalled()
    fireEvent.load(imagen)
    await userEvent.click(await screen.findByRole('button', { name: IMPRIMIR }))
    expect(imprimir).toHaveBeenCalledTimes(1)
    descargar.mockImplementation(async () => ({ data: new Blob(['x']), error: null }))
    await userEvent.click(screen.getByRole('button', { name: /Volver a intentar/ }))
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(2))
  })

  it('baja tres a la vez como máximo', async () => {
    const seguir: (() => void)[] = []
    descargar.mockImplementation(() => new Promise((r) => seguir.push(() => r({ data: new Blob(['x']), error: null }))))
    const areas = [1, 2, 3, 4, 5].map((n) => area({ area_id: `a${n}`, nombre: `Caseta ${n}`, parvadas: [], foto: { ruta: `c1/${n}.jpg`, fecha: '2026-12-18' } }))
    montar({ informe: informe(contenido({ areas })), fotos: 'automaticas' })
    await waitFor(() => expect(descargar).toHaveBeenCalledTimes(3))
    seguir[0]!()
    await waitFor(() => expect(descargar).toHaveBeenCalledTimes(4))
    // Se dejan terminar todas: el turno es de toda la app.
    for (let i = 1; i < 5; i++) {
      await waitFor(() => expect(seguir.length).toBeGreaterThan(i))
      seguir[i]!()
    }
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(5))
  })
})

describe('Imprimir', () => {
  it('sin fotos a la vista imprime de una vez; al pedirlas espera a que lleguen', async () => {
    montar({ informe: informe(conFotos) })
    expect(screen.getByText('Las fotos solo salen si están a la vista.')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: IMPRIMIR }))
    expect(imprimir).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: /Ver fotos/ }))
    expect(screen.getByRole('button', { name: 'Preparando fotos…' })).toBeVisible()
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(2))
    const fotos = screen.getAllByRole('img')
    fotos.forEach((i) => fireEvent.load(i))
    expect(await screen.findByRole('button', { name: IMPRIMIR })).toBeVisible()
    // Ocultas no salen, pero no se sueltan: la segunda vez son las mismas, sin bajarlas ni esperarlas.
    await userEvent.click(screen.getByRole('button', { name: 'Ocultar fotos' }))
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Ver fotos/ }))
    expect(screen.getAllByRole('img')).toEqual(fotos)
    expect(screen.getByRole('button', { name: IMPRIMIR })).toBeVisible()
  })

  it('el PDF lleva el centro y la semana en su nombre, y la página recupera el suyo', () => {
    document.title = 'Reportes · Mando · MurlotApp'
    montar()
    window.dispatchEvent(new Event('beforeprint'))
    expect(document.title).toBe('Informe semanal, CIIDENNA Prueba, 2026-12-19')
    window.dispatchEvent(new Event('afterprint'))
    expect(document.title).toBe('Reportes · Mando · MurlotApp')
  })

  it('en papel no salen los botones, y sin señal no se ofrece imprimir', () => {
    montar({ informe: informe(conFotos) })
    for (const boton of screen.getAllByRole('button')) expect(boton.closest('.print\\:hidden')).not.toBeNull()
    act(() => conSenal(false))
    expect(screen.queryByRole('button', { name: IMPRIMIR })).not.toBeInTheDocument()
  })
})

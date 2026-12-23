/** Recorridos vistos: lo que recuerda el celular y lo que se guarda en la cuenta. Personas inventadas. */
import {
  PREFIJO_RECORRIDO,
  guardarPaso,
  leerMemoria,
  marcarVisto,
  sincronizarRecorridos,
  soltarPaso,
  yaVisto,
} from '../src/lib/recorrido/memoria'
import { ERROR_SIN_SENAL, crearClienteFalso } from './apoyo/clienteFalso'

const ANA = '00000000-0000-4000-8000-0000000000a1'
const BETO = '00000000-0000-4000-8000-0000000000b2'
const CAMPO = 'centros.campo'
const VACIA = { vistos: {}, porSubir: [], enCurso: null }

const guardar = (texto: string, uid = ANA) => localStorage.setItem(PREFIJO_RECORRIDO + uid, texto)

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('Lo visto en el celular', () => {
  it('sin nada guardado responde vacío', () => {
    expect(leerMemoria(ANA)).toEqual(VACIA)
  })

  it('con el almacenamiento bloqueado o texto dañado responde vacío y no lanza', () => {
    guardar('{esto no es')
    expect(leerMemoria(ANA)).toEqual(VACIA)

    const bloqueado = () => {
      throw new DOMException('Bloqueado', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(bloqueado)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(bloqueado)
    expect(leerMemoria(ANA)).toEqual(VACIA)
    expect(() => marcarVisto(ANA, CAMPO, 1)).not.toThrow()
    expect(() => guardarPaso(ANA, CAMPO, 1, 2)).not.toThrow()
    expect(() => soltarPaso(ANA)).not.toThrow()
  })

  it.each(['[]', '{"vistos":"x"}', '{"vistos":{"centros.campo":"1"},"porSubir":[]}', '{"vistos":{},"porSubir":[1]}'])(
    'una memoria con forma rara responde vacío: %s',
    (texto) => {
      guardar(texto)
      expect(leerMemoria(ANA)).toEqual(VACIA)
    },
  )

  it.each([
    { clave: CAMPO, version: 1, paso: -1 },
    { clave: CAMPO, version: 1, paso: 1.5 },
    { clave: CAMPO, version: 1, paso: '2' },
    { clave: CAMPO, paso: 2 },
  ])('un paso en curso con forma rara se descarta y lo visto se conserva: %j', (enCurso) => {
    guardar(JSON.stringify({ vistos: { 'mando.mvz': 1 }, porSubir: ['mando.mvz'], enCurso }))
    expect(leerMemoria(ANA)).toEqual({ vistos: { 'mando.mvz': 1 }, porSubir: ['mando.mvz'], enCurso: null })
  })

  it('lo de una persona no cuenta para otra', () => {
    marcarVisto(ANA, CAMPO, 1)
    expect(leerMemoria(ANA).vistos).toEqual({ [CAMPO]: 1 })
    expect(leerMemoria(BETO).vistos).toEqual({})
  })

  it('guarda el paso con su versión y lo conserva al volver a leer', () => {
    const memoria = guardarPaso(ANA, CAMPO, 1, 2)
    expect(memoria.enCurso).toEqual({ clave: CAMPO, version: 1, paso: 2 })
    expect(leerMemoria(ANA)).toEqual(memoria)
    expect(soltarPaso(ANA).enCurso).toBeNull()
    expect(leerMemoria(ANA).enCurso).toBeNull()
  })

  it('marcar visto quita el paso en curso y lo deja por subir', () => {
    guardarPaso(ANA, CAMPO, 1, 2)
    const memoria = marcarVisto(ANA, CAMPO, 1)
    expect(memoria).toEqual({ vistos: { [CAMPO]: 1 }, porSubir: [CAMPO], enCurso: null })
    expect(leerMemoria(ANA)).toEqual(memoria)
  })

  it('marcar visto otro recorrido conserva el paso en curso', () => {
    guardarPaso(ANA, CAMPO, 1, 2)
    expect(marcarVisto(ANA, 'centros.foto', 1).enCurso).toEqual({ clave: CAMPO, version: 1, paso: 2 })
  })

  it('una versión nueva vuelve a contar como no vista', () => {
    const memoria = marcarVisto(ANA, CAMPO, 1)
    expect(yaVisto(memoria, CAMPO, 1)).toBe(true)
    expect(yaVisto(memoria, CAMPO, 2)).toBe(false)
    expect(yaVisto(memoria, 'mando.red', 1)).toBe(false)
  })
})

describe('Lo visto en la cuenta', () => {
  it('sube lo pendiente y lo quita de por subir', async () => {
    const { comoSupabase, control } = crearClienteFalso()
    marcarVisto(ANA, CAMPO, 1)
    expect(await sincronizarRecorridos(comoSupabase, ANA)).toBe(true)
    expect(control.escritos).toEqual([
      { tabla: 'recorridos_vistos', filas: [{ persona_id: ANA, recorrido: CAMPO, version: 1 }] },
    ])
    expect(leerMemoria(ANA)).toEqual({ vistos: { [CAMPO]: 1 }, porSubir: [], enCurso: null })
  })

  it('pide solo lo de esa persona y guarda un renglón por recorrido', async () => {
    const { cliente, comoSupabase } = crearClienteFalso()
    const consulta = cliente.from('recorridos_vistos')
    const espias = { select: vi.spyOn(consulta, 'select'), eq: vi.spyOn(consulta, 'eq'), upsert: vi.spyOn(consulta, 'upsert') }
    cliente.from.mockReturnValue(consulta)
    marcarVisto(ANA, CAMPO, 1)
    await sincronizarRecorridos(comoSupabase, ANA)
    expect(espias.select).toHaveBeenCalledWith('recorrido, version')
    expect(espias.eq).toHaveBeenCalledWith('persona_id', ANA)
    expect(espias.upsert).toHaveBeenCalledWith(expect.anything(), { onConflict: 'persona_id,recorrido' })
  })

  it('si la base no contesta, lo pendiente se queda y responde false', async () => {
    const { cliente, comoSupabase, control } = crearClienteFalso({ errorConsultas: ERROR_SIN_SENAL })
    const antes = marcarVisto(ANA, CAMPO, 1)
    expect(await sincronizarRecorridos(comoSupabase, ANA)).toBe(false)
    expect(leerMemoria(ANA)).toEqual(antes)
    expect(control.escritos).toEqual([])

    cliente.from.mockImplementation(() => {
      throw new TypeError('Failed to fetch')
    })
    expect(await sincronizarRecorridos(comoSupabase, ANA)).toBe(false)
    expect(leerMemoria(ANA)).toEqual(antes)
  })

  it('lo visto en otro celular llega a este', async () => {
    const { comoSupabase, control } = crearClienteFalso({ tablas: { recorridos_vistos: [{ recorrido: 'mando.mvz', version: 1 }] } })
    expect(await sincronizarRecorridos(comoSupabase, ANA)).toBe(true)
    expect(leerMemoria(ANA).vistos).toEqual({ 'mando.mvz': 1 })
    expect(control.escritos).toEqual([])
  })

  it('nunca baja la versión que ya tenía el celular', async () => {
    const { comoSupabase } = crearClienteFalso({ tablas: { recorridos_vistos: [{ recorrido: CAMPO, version: 1 }] } })
    marcarVisto(ANA, CAMPO, 2)
    expect(marcarVisto(ANA, CAMPO, 1).vistos).toEqual({ [CAMPO]: 2 })
    await sincronizarRecorridos(comoSupabase, ANA)
    expect(leerMemoria(ANA).vistos).toEqual({ [CAMPO]: 2 })
  })

  it('no baja la versión que ya tiene la cuenta', async () => {
    const { comoSupabase, control } = crearClienteFalso({ tablas: { recorridos_vistos: [{ recorrido: CAMPO, version: 2 }] } })
    marcarVisto(ANA, CAMPO, 1)
    expect(await sincronizarRecorridos(comoSupabase, ANA)).toBe(true)
    expect(control.escritos).toEqual([])
    expect(leerMemoria(ANA)).toEqual({ vistos: { [CAMPO]: 2 }, porSubir: [], enCurso: null })
  })

  it('con dos celulares, el atrasado no baja lo que subió el otro', async () => {
    const { comoSupabase, control } = crearClienteFalso()
    marcarVisto(ANA, CAMPO, 1)
    const copiaAtrasada = localStorage.getItem(PREFIJO_RECORRIDO + ANA)!

    marcarVisto(ANA, CAMPO, 2)
    await sincronizarRecorridos(comoSupabase, ANA)
    expect(control.escritos).toHaveLength(1)
    control.tablas.recorridos_vistos = control.escritos[0].filas as unknown[]
    control.escritos.length = 0

    localStorage.clear()
    guardar(copiaAtrasada)
    expect(leerMemoria(ANA)).toMatchObject({ vistos: { [CAMPO]: 1 }, porSubir: [CAMPO] })
    await sincronizarRecorridos(comoSupabase, ANA)
    expect(control.escritos).toEqual([])
    expect(leerMemoria(ANA)).toMatchObject({ vistos: { [CAMPO]: 2 }, porSubir: [] })
  })

  // PGRST205: Supabase. 42P01: PostgreSQL, que es lo que responde la base de demostración.
  it.each(['PGRST205', '42P01'])('si la base no tiene la tabla, no lanza y responde true (%s)', async (code) => {
    const { comoSupabase, control } = crearClienteFalso({ errorConsultas: { code, message: 'No existe la tabla' } })
    marcarVisto(ANA, CAMPO, 1)
    expect(await sincronizarRecorridos(comoSupabase, ANA)).toBe(true)
    expect(leerMemoria(ANA).porSubir).toEqual([CAMPO])
    expect(control.escritos).toEqual([])
  })

  it('si la cuenta contesta pero no deja guardar, lo pendiente se queda', async () => {
    const { comoSupabase, control } = crearClienteFalso()
    let contestar = () => {}
    control.esperas.recorridos_vistos = new Promise<void>((listo) => (contestar = listo))
    marcarVisto(ANA, CAMPO, 1)
    const sincronizando = sincronizarRecorridos(comoSupabase, ANA)
    control.errorConsultas = ERROR_SIN_SENAL
    contestar()
    expect(await sincronizando).toBe(true)
    expect(control.escritos).toHaveLength(1)
    expect(leerMemoria(ANA).porSubir).toEqual([CAMPO])
  })

  it('no pisa el paso que se guardó mientras contestaba la cuenta', async () => {
    const { comoSupabase, control } = crearClienteFalso({ tablas: { recorridos_vistos: [{ recorrido: 'mando.mvz', version: 1 }] } })
    let contestar = () => {}
    control.esperas.recorridos_vistos = new Promise<void>((listo) => (contestar = listo))
    const sincronizando = sincronizarRecorridos(comoSupabase, ANA)
    guardarPaso(ANA, CAMPO, 1, 3)
    contestar()
    await sincronizando
    expect(leerMemoria(ANA)).toEqual({ vistos: { 'mando.mvz': 1 }, porSubir: [], enCurso: { clave: CAMPO, version: 1, paso: 3 } })
  })

  it('no pisa lo que pasó en el celular mientras subía: el paso guardado y una versión más nueva', async () => {
    const { cliente, comoSupabase, control } = crearClienteFalso()
    marcarVisto(ANA, CAMPO, 1)
    let contestar = () => {}
    const consultar = cliente.from.getMockImplementation()!
    cliente.from.mockImplementationOnce(consultar).mockImplementationOnce((tabla) => {
      control.esperas[tabla] = new Promise<void>((listo) => (contestar = listo))
      return consultar(tabla)
    })
    const sincronizando = sincronizarRecorridos(comoSupabase, ANA)
    await vi.waitFor(() => expect(control.escritos).toHaveLength(1))
    marcarVisto(ANA, CAMPO, 2)
    guardarPaso(ANA, 'mando.mvz', 1, 3)
    contestar()
    expect(await sincronizando).toBe(true)
    expect(leerMemoria(ANA)).toEqual({
      vistos: { [CAMPO]: 2 },
      porSubir: [CAMPO],
      enCurso: { clave: 'mando.mvz', version: 1, paso: 3 },
    })
  })
})

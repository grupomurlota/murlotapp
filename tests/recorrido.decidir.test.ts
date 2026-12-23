/** Cuándo empieza el recorrido, cuándo sigue y cuándo no se muestra. */
import { describe, expect, it } from 'vitest'
import { decidir } from '../src/features/recorrido/decidir'
import { recorridoDe } from '../src/features/recorrido/pasos'
import type { DefRecorrido } from '../src/features/recorrido/pasos'
import type { MemoriaRecorrido, PasoEnCurso } from '../src/lib/recorrido/memoria'

type Situacion = Parameters<typeof decidir>[0]

const CAMPO = recorridoDe('centros', ['campo']) as DefRecorrido
const ULTIMO = CAMPO.pasos.length - 1

const vistos = (lista: Record<string, number>): MemoriaRecorrido => ({
  vistos: lista,
  porSubir: [],
  enCurso: null,
})
const enCurso = (paso: PasoEnCurso, lista: Record<string, number> = {}): MemoriaRecorrido => ({
  ...vistos(lista),
  enCurso: paso,
})
const enPaso = (paso: number) => enCurso({ clave: CAMPO.clave, version: CAMPO.version, paso })

/** Primera vez en Hoy, con datos en la pantalla y la cuenta ya contestada. */
const PRIMERA_VEZ: Situacion = {
  def: CAMPO,
  pathname: '/centros/hoy',
  memoria: vistos({}),
  lista: true,
  repetir: false,
  solo: true,
  destino: null,
  cuenta: 'contesto',
  tocada: false,
}
const con = (cambio: Partial<Situacion> = {}) => decidir({ ...PRIMERA_VEZ, ...cambio })

const NADA = { tipo: 'nada' }
const DESCARTAR = { tipo: 'descartar' }
const EMPIEZA_SOLO = { tipo: 'empezar', motivo: 'solo' }
const EMPIEZA_REPETIR = { tipo: 'empezar', motivo: 'repetir' }
const muestra = (paso: number) => ({ tipo: 'mostrar', paso })

describe('empezar solo', () => {
  it('la primera vez, con datos y la cuenta ya contestada, empieza solo', () => {
    expect(con()).toEqual(EMPIEZA_SOLO)
  })

  it.each<[string, Partial<Situacion>]>([
    ['sin datos en la pantalla', { lista: false }],
    ['sin pedirlo (pruebas y cliente inyectado)', { solo: false }],
    ['ya visto en esta versión', { memoria: vistos({ 'centros.campo': 1 }) }],
    ['en otra pantalla', { pathname: '/centros/capturar/t1' }],
    ['con la cuenta en pausa', { destino: '/sin-acceso' }],
    ['con contraseña temporal', { destino: '/cambiar-contrasena' }],
    ['si la persona ya tocó la pantalla', { tocada: true }],
    ['sin recorrido para sus roles', { def: null }],
  ])('%s no empieza; sin eso, sí', (_, cambio) => {
    expect(con(cambio)).toEqual(NADA)
    expect(con()).toEqual(EMPIEZA_SOLO)
  })

  it('mientras la cuenta no contesta, espera; sin señal o al vencer la espera, empieza', () => {
    expect(con({ cuenta: 'esperando' })).toEqual({ tipo: 'esperar' })
    expect(con({ cuenta: 'sin_senal' })).toEqual(EMPIEZA_SOLO)
    expect(con({ cuenta: 'vencio' })).toEqual(EMPIEZA_SOLO)
  })

  it('si no va a empezar, tampoco espera a la cuenta', () => {
    expect(con({ cuenta: 'esperando', tocada: true })).toEqual(NADA)
    expect(con({ cuenta: 'esperando', memoria: vistos({ 'centros.campo': 1 }) })).toEqual(NADA)
  })

  it('una versión nueva lo vuelve a mostrar', () => {
    const memoria = vistos({ 'centros.campo': 1 })
    expect(con({ memoria })).toEqual(NADA)
    expect(con({ memoria, def: { ...CAMPO, version: 2 } })).toEqual(EMPIEZA_SOLO)
  })
})

describe('seguir donde se quedó', () => {
  it('sigue en el paso guardado, aunque ya esté visto y aunque no se pida empezar solo', () => {
    expect(con({ memoria: enPaso(0) })).toEqual(muestra(0))
    expect(con({ memoria: enPaso(ULTIMO) })).toEqual(muestra(ULTIMO))
    const visto = enCurso({ clave: 'centros.campo', version: 1, paso: 2 }, { 'centros.campo': 1 })
    expect(con({ memoria: visto, solo: false, tocada: true, cuenta: 'esperando' })).toEqual(muestra(2))
  })

  it('mientras la pantalla carga no muestra el paso guardado, y con datos sí', () => {
    expect(con({ memoria: enPaso(2), lista: false })).toEqual(NADA)
    expect(con({ memoria: enPaso(2) })).toEqual(muestra(2))
  })

  it('con la cuenta en pausa no muestra el paso guardado, y al quedar activa lo muestra', () => {
    expect(con({ memoria: enPaso(2), destino: '/sin-acceso' })).toEqual(NADA)
    expect(con({ memoria: enPaso(2) })).toEqual(muestra(2))
  })

  it.each<[string, PasoEnCurso]>([
    ['de otra versión', { clave: 'centros.campo', version: 2, paso: 1 }],
    ['que ya no existe', { clave: 'centros.campo', version: 1, paso: 9 }],
    ['justo después del último', { clave: 'centros.campo', version: 1, paso: ULTIMO + 1 }],
    ['negativo', { clave: 'centros.campo', version: 1, paso: -1 }],
    ['que no es entero', { clave: 'centros.campo', version: 1, paso: 1.5 }],
    ['de otro recorrido del mismo espacio', { clave: 'centros.responsable', version: 1, paso: 1 }],
  ])('un paso guardado %s se descarta', (_, paso) => {
    expect(con({ memoria: enCurso(paso) })).toEqual(DESCARTAR)
    // En pausa se conserva: se decide cuando la cuenta vuelve a estar activa.
    expect(con({ memoria: enCurso(paso), destino: '/sin-acceso' })).toEqual(NADA)
  })

  it('un paso guardado del otro espacio no se toca', () => {
    const memoria = enCurso({ clave: 'mando.direccion', version: 7, paso: 3 })
    expect(con({ memoria })).toEqual(EMPIEZA_SOLO)
    expect(con({ memoria, solo: false })).toEqual(NADA)
  })
})

describe('repetir', () => {
  it('repetir empieza aunque ya se haya visto y aunque la pantalla todavía cargue', () => {
    const visto = { memoria: vistos({ 'centros.campo': 1 }), solo: false, tocada: true, lista: false }
    expect(con({ ...visto, repetir: true })).toEqual(EMPIEZA_REPETIR)
    expect(con(visto)).toEqual(NADA)
  })

  it('repetir con un paso a medias empieza desde el principio', () => {
    expect(con({ memoria: enPaso(2), repetir: true })).toEqual(EMPIEZA_REPETIR)
  })

  it('repetir no pasa por encima de la cuenta en pausa ni de otra pantalla', () => {
    expect(con({ repetir: true, destino: '/sin-acceso' })).toEqual(NADA)
    expect(con({ repetir: true, pathname: '/centros/mas' })).toEqual(NADA)
  })
})

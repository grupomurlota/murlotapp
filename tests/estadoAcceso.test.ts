// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js'
import { abrirBaseDemo, type PersonaParaBase } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo } from '../src/lib/demo/clienteDemo'
import { ErrorAccesoPausado, alPausarAcceso, avisarPausa, conAccesoActivo, leerEstadoAcceso } from '../src/lib/supabase/estadoAcceso'
import { ERROR_SIN_SENAL, RESPUESTA_SIN_FUNCION, crearClienteFalso, respuestaEstado, type Respuesta } from './apoyo/clienteFalso'

/** Cliente que da estas respuestas, en orden, al preguntar el estado. */
function conRespuestas(...respuestas: Respuesta[]) {
  const { cliente, comoSupabase } = crearClienteFalso()
  for (const r of respuestas) cliente.rpc.mockResolvedValueOnce(r)
  return comoSupabase
}

describe('leerEstadoAcceso', () => {
  it('lee lo que responde la base', async () => {
    const vencida = { contrasena_vence_en: '2026-12-01T00:00:00Z', contrasena_vencida: true }
    expect(await leerEstadoAcceso(conRespuestas(respuestaEstado('contrasena_temporal', vencida)))).toEqual({
      estado: 'contrasena_temporal',
      segundo_paso: 'no_requerido',
      ...vencida,
    })
  })

  it('si la función todavía no existe responde nulo', async () => {
    expect(await leerEstadoAcceso(conRespuestas(RESPUESTA_SIN_FUNCION))).toBeNull()
  })

  it('un error de red se lanza, no se interpreta', async () => {
    await expect(leerEstadoAcceso(conRespuestas({ data: null, error: ERROR_SIN_SENAL }))).rejects.toMatchObject(ERROR_SIN_SENAL)
  })

  it('una respuesta vacía o rara se lanza: no es activa ni pausa', async () => {
    for (const data of [null, {}, [], 'activa', { estado: null }]) {
      const intento = leerEstadoAcceso(conRespuestas({ data, error: null }))
      await expect(intento).rejects.toBeInstanceOf(Error)
      await expect(intento).rejects.not.toBeInstanceOf(ErrorAccesoPausado)
    }
  })
})

describe('conAccesoActivo', () => {
  it('con la cuenta activa entrega lo descargado y el estado', async () => {
    const r = await conAccesoActivo(conRespuestas(respuestaEstado('activa'), respuestaEstado('activa')), async () => ['fila'])
    expect(r).toMatchObject({ datos: ['fila'], acceso: { estado: 'activa' } })
  })

  it('sin la función en la base descarga y devuelve el estado nulo', async () => {
    const r = await conAccesoActivo(conRespuestas(RESPUESTA_SIN_FUNCION, RESPUESTA_SIN_FUNCION), async () => ['fila'])
    expect(r).toEqual({ datos: ['fila'], acceso: null })
  })

  it.each([
    ['activa', 'desactivada'],
    ['contrasena_temporal', 'activa'],
    ['activa', 'invitada'],
  ])('una pausa que empieza o termina durante la descarga también cuenta (%s → %s)', async (antes, despues) => {
    await expect(conAccesoActivo(conRespuestas(respuestaEstado(antes), respuestaEstado(despues)), async () => [])).rejects.toBeInstanceOf(
      ErrorAccesoPausado,
    )
  })

  it('si falla la segunda lectura no entrega datos ni dice que hay pausa', async () => {
    const intento = conAccesoActivo(conRespuestas(respuestaEstado('activa'), { data: null, error: ERROR_SIN_SENAL }), async () => [])
    await expect(intento).rejects.toMatchObject(ERROR_SIN_SENAL)
  })
})

describe('avisarPausa', () => {
  it('avisa a quien escucha hasta que deja de escuchar', () => {
    const oyente = vi.fn()
    const quitar = alPausarAcceso(oyente)
    avisarPausa()
    quitar()
    avisarPausa()
    expect(oyente).toHaveBeenCalledTimes(1)
  })
})

describe('Modo demostración', () => {
  it('el cliente de demostración responde igual: activa y contraseña temporal', async () => {
    const roles = [{ rol: 'campo', centroCodigo: 'VER' }] as const
    const activa: PersonaParaBase = { id: 'd2000000-0000-4000-8000-000000000001', email: 'activa@ejemplo.test', nombre: 'Rosa Prueba', roles }
    const nueva: PersonaParaBase = { id: 'd2000000-0000-4000-8000-000000000002', email: 'nueva@ejemplo.test', nombre: 'Elena Prueba', roles, mustChangePassword: true }
    const base = await abrirBaseDemo({ enMemoria: true, hoy: '2026-12-18', personas: [activa, nueva], generarDatos: async () => undefined })
    try {
      const cliente = crearClienteDemo({ obtenerBase: async () => base })
      const estadoDe = async (email: string) => {
        expect((await cliente.auth.signInWithPassword({ email, password: CONTRASENA_DEMO })).error).toBeNull()
        return leerEstadoAcceso(cliente as unknown as SupabaseClient)
      }
      expect(await estadoDe(activa.email)).toEqual({ estado: 'activa', contrasena_vence_en: null, contrasena_vencida: false, segundo_paso: 'no_requerido' })
      expect(await estadoDe(nueva.email)).toMatchObject({ estado: 'contrasena_temporal', contrasena_vence_en: expect.any(String), contrasena_vencida: false })
    } finally {
      await base.cerrar()
    }
  })
})

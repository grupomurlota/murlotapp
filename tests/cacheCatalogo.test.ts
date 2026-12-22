import { ErrorSinConexion, leerCatalogo, sincronizarCatalogo } from '../src/lib/offline/cache'
import { db } from '../src/lib/offline/db'
import { crearClienteFalso } from './apoyo/clienteFalso'

/* Datos INVENTADOS. */
const CENTRO = 'c0000000-0000-4000-8000-0000000000aa'
const tablas = {
  centros: [{ id: CENTRO, codigo: 'CDMX', nombre: 'CIIDENNA Ejemplo', activo: true }],
  modulos_centro: [{ id: 'm1', centro_id: CENTRO, tipo: 'crecedora', activo: true }],
  areas: [{ id: 'a1', centro_id: CENTRO, modulo_id: 'm1', nombre: 'Corral Ejemplo', tipo_area: 'corral', capacidad: 100, activa: true }],
  lineas_geneticas: [{ id: 'l1', nombre: 'Línea Ejemplo', color_huevo: 'blanco' }],
  plan_semanal: [{ centro_id: CENTRO, dia_semana: 3, actividad: 'vacunas' }],
  parvadas: [],
  plantillas_rutina: [
    { id: 'p1', codigo: 'R-02', version: 1, vigente: true, nombre: 'Bitácora', campos: [], centros: ['CDMX'] },
    // Fila incompleta: se descarta para no romper la pantalla Hoy.
    { id: 'p2', codigo: 'R-99', version: 1, vigente: true, nombre: 'Rota' },
  ],
  tareas_rutina: [],
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('Caché del catálogo del centro', () => {
  it('descarga, guarda en el celular y se puede leer sin red', async () => {
    const { comoSupabase } = crearClienteFalso({ tablas })
    const antes = await leerCatalogo(CENTRO)
    expect(antes.sincronizadoEn).toBeNull()

    await sincronizarCatalogo(CENTRO, comoSupabase, '2026-12-18')
    const guardado = await leerCatalogo(CENTRO)
    expect(guardado.centro?.nombre).toBe('CIIDENNA Ejemplo')
    expect(guardado.areas).toHaveLength(1)
    expect(guardado.planSemanal[0].actividad).toBe('vacunas')
    expect(guardado.plantillas.map((p) => p.codigo)).toEqual(['R-02'])
    expect(guardado.sincronizadoEn).not.toBeNull()
  })

  it('si la descarga falla, conserva lo que ya estaba guardado', async () => {
    const { comoSupabase, control } = crearClienteFalso({ tablas })
    await sincronizarCatalogo(CENTRO, comoSupabase, '2026-12-18')
    control.errorConsultas = { message: 'Failed to fetch' }
    await expect(sincronizarCatalogo(CENTRO, comoSupabase, '2026-12-18')).rejects.toBeTruthy()
    expect((await leerCatalogo(CENTRO)).areas).toHaveLength(1)
  })

  it('sin cliente de Supabase avisa que no hay conexión', async () => {
    await expect(sincronizarCatalogo(CENTRO, null)).rejects.toBeInstanceOf(ErrorSinConexion)
  })
})

import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fechaConAnio, sumarDiasFecha } from '../../lib/dominio/fechas'
import { contenidoDe, type ContenidoPlantilla, type VersionEditable } from '../../lib/routines/cambiosPlantilla'
import type { Campo } from '../../lib/routines/tipos'
import { fechaHoyMexico, type PlantillaRutinaFila } from '../../lib/supabase/tipos'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { esErrorDeRed, mensajeErrorCatalogo } from './errores'

/** Datos del editor de rutinas (RF-ADM-02): todas las versiones, los borradores y el guardado solo. */

/** Lo que cambia de una versión a otra, ya armado por la base. */
export type PlantillaArmada = Pick<PlantillaRutinaFila, 'nombre' | 'centros' | 'frecuencia' | 'frecuencia_texto' | 'campos'>

export interface Borrador {
  id: string
  codigo: string
  base_id: string
  contenido: ContenidoPlantilla
  /** Cómo quedaría. Es lo que dibuja la vista previa y lo que se publica. */
  plantilla: PlantillaArmada
  regresa_a: string | null
  actualizado_en: string
}

export interface CentroDeRutina {
  id: string
  codigo: string
  nombre: string
  archivado_en: string | null
}

export interface DatosRutinas {
  /** Todas las versiones de todas las rutinas. */
  todas: PlantillaRutinaFila[]
  borradores: Borrador[]
  centros: CentroDeRutina[]
}

/** La base todavía no tiene el editor (0050). */
const SIN_EDITOR = ['PGRST202', 'PGRST205', '42P01', '42883']
const COLUMNAS_BORRADOR = 'id, codigo, base_id, contenido, plantilla, regresa_a, actualizado_en'

/** Las rutinas con sus borradores, o `falta` si la base todavía no tiene el editor. */
export async function leerRutinas(cliente: SupabaseClient): Promise<DatosRutinas | 'falta'> {
  const [plantillas, borradores, centros] = await Promise.all([
    cliente.from('plantillas_rutina').select('*').order('codigo').order('version'),
    cliente.from('ediciones_plantilla').select(COLUMNAS_BORRADOR).eq('estado', 'borrador'),
    cliente.from('centros').select('id, codigo, nombre, archivado_en').order('nombre'),
  ])
  if (borradores.error && SIN_EDITOR.includes(borradores.error.code)) return 'falta'
  const error = plantillas.error ?? borradores.error ?? centros.error
  if (error) throw error
  return {
    todas: (plantillas.data ?? []) as PlantillaRutinaFila[],
    borradores: (borradores.data ?? []) as unknown as Borrador[],
    centros: (centros.data ?? []) as CentroDeRutina[],
  }
}

/** Una fila como la entiende `cambiosPlantilla`. */
export const comoVersion = (p: PlantillaArmada): VersionEditable => ({ ...p, campos: p.campos as unknown as Campo[] })

/** «12 de marzo»; con el año, si no es de este. */
export function diaYMes(fecha: string): string {
  const completa = fechaConAnio(fecha)
  return fecha.slice(0, 4) === fechaHoyMexico().slice(0, 4) ? completa.replace(/ de \d{4}$/, '') : completa
}

/** «hoy» o «mañana, 13 de marzo». */
export function cuandoEntra(desde: string): string {
  const hoy = fechaHoyMexico()
  if (desde <= hoy) return 'hoy'
  return desde === sumarDiasFecha(hoy, 1) ? `mañana, ${diaYMes(desde)}` : `el ${diaYMes(desde)}`
}

export const SIN_SENAL_AL_GUARDAR = 'Necesitas señal para guardar. Lo que escribiste sigue aquí.'

/** Los rechazos del editor (22023) ya vienen de la base en palabras simples. */
export function mensajeDeRutina(error: unknown): string {
  const e = error as { code?: string; message?: string }
  if (e.code === '22023' && e.message) return e.message
  return esErrorDeRed(error) ? SIN_SENAL_AL_GUARDAR : mensajeErrorCatalogo(error)
}

/** Alguien más la cambió: hay que volver a leerla. */
export const esDeOtraPersona = (mensaje: string | null): boolean => mensaje?.startsWith('Otra persona') ?? false

/** Texto para comparar lo que se mandó con lo que guardó la base, que acomoda las llaves a su modo. */
const enOrden = (x: unknown): string =>
  JSON.stringify(x, (_, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v))

/** Cuánto se espera después de la última letra. */
const ESPERA_MS = 800

/**
 * El borrador de una rutina, que se guarda solo. Va uno a la vez; si falla, lo escrito se queda en la pantalla y se
 * vuelve a mandar con el siguiente cambio, al volver la señal o con `guardar`.
 */
export function useBorrador(cliente: SupabaseClient, base: PlantillaRutinaFila, inicial: Borrador | null, alGuardar: (b: Borrador) => void) {
  const [contenido, setContenido] = useState<ContenidoPlantilla>(() => inicial?.contenido ?? contenidoDe(comoVersion(base)))
  const [borrador, setBorrador] = useState(inicial)
  const [guardando, setGuardando] = useState(false)
  const [sinGuardar, setSinGuardar] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const guardado = useRef(inicial)
  const pendiente = useRef<{ contenido: ContenidoPlantilla; regresa_a: string | null } | null>(null)
  /** Lo último que se mandó sin saber si llegó. */
  const enDuda = useRef<ContenidoPlantilla | null>(null)
  const cola = useRef<Promise<unknown>>(Promise.resolve())
  const reloj = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const avisar = useRef(alGuardar)
  useEffect(() => {
    avisar.current = alGuardar
  })
  useSinGuardar(sinGuardar)

  /** Manda un cambio y regresa el borrador como quedó en la base. */
  const mandar = useCallback(
    async (p: { contenido: ContenidoPlantilla; regresa_a: string | null }): Promise<Borrador> => {
      if (enDuda.current) {
        // La respuesta se perdió: si sí había llegado, se sigue desde ahí y no parece que lo cambió otra persona.
        const { data, error: e } = await cliente.from('ediciones_plantilla').select(COLUMNAS_BORRADOR).eq('codigo', base.codigo).eq('estado', 'borrador').maybeSingle()
        if (e) throw e
        const enBase = data as unknown as Borrador | null
        if (enBase && enOrden(enBase.contenido) === enOrden(enDuda.current)) guardado.current = enBase
      }
      enDuda.current = p.contenido
      const { data, error: e } = await cliente.rpc('guardar_borrador_plantilla', {
        p_codigo: base.codigo, p_base: base.id, p_contenido: p.contenido, p_visto: guardado.current?.actualizado_en ?? null, p_regresa_a: p.regresa_a,
      })
      if (!e || !esErrorDeRed(e)) enDuda.current = null
      if (e) throw e
      return { ...(data as Pick<Borrador, 'id' | 'actualizado_en' | 'plantilla'>), codigo: base.codigo, base_id: base.id, ...p }
    },
    [cliente, base],
  )

  /** Verdadero si ya no queda nada por guardar. */
  const guardar = useCallback((): Promise<boolean> => {
    clearTimeout(reloj.current)
    const turno = cola.current.then(async () => {
      try {
        while (pendiente.current) {
          setGuardando(true)
          const p = pendiente.current
          const nuevo = await mandar(p)
          guardado.current = nuevo
          setBorrador(nuevo)
          setError(null)
          avisar.current(nuevo)
          if (pendiente.current === p) pendiente.current = null
        }
        setSinGuardar(false)
        return true
      } catch (e) {
        setError(mensajeDeRutina(e))
        return false
      } finally {
        setGuardando(false)
      }
    })
    cola.current = turno
    return turno
  }, [mandar])

  const cambiar = useCallback(
    (nuevo: ContenidoPlantilla, regresa_a: string | null = null) => {
      setContenido(nuevo)
      setSinGuardar(true)
      pendiente.current = { contenido: nuevo, regresa_a }
      clearTimeout(reloj.current)
      reloj.current = setTimeout(() => void guardar(), ESPERA_MS)
    },
    [guardar],
  )

  useEffect(() => {
    const alVolver = () => void guardar()
    window.addEventListener('online', alVolver)
    return () => {
      window.removeEventListener('online', alVolver)
      // Al salir de la pantalla se guarda lo último, sin esperar.
      void guardar()
    }
  }, [guardar])

  /** Deja de guardar, porque se va a descartar o ya se publicó. Regresa el borrador que quedó en la base. */
  const soltar = useCallback(async (): Promise<Borrador | null> => {
    clearTimeout(reloj.current)
    pendiente.current = null
    setSinGuardar(false)
    await cola.current
    return guardado.current
  }, [])

  return { contenido, borrador, guardando, sinGuardar, error, cambiar, guardar, soltar }
}

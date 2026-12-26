import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { borrarLocales } from '../../lib/borrarLocales'
import { PREFIJO_PORTAL } from '../../lib/supabase/sesion'
import { claveReporte } from './borradorReporte'
import { borrarGuardados, revisarGuardados } from './guardados'
import type { InicioPortal } from './tiposPortal'

/** Lo que se guarda por persona para abrir el portal sin señal. Solo mientras esté abierto. */
interface Guardado {
  inicio: InicioPortal
  /** Organización que eligió la última vez. */
  elegida: string | null
}

function leerGuardado(uid: string): Guardado | null {
  try {
    const guardado = JSON.parse(localStorage.getItem(PREFIJO_PORTAL + uid) ?? 'null') as Guardado | null
    return guardado && esInicio(guardado.inicio) ? guardado : null
  } catch {
    return null
  }
}

function guardar(uid: string, valor: Guardado | null): void {
  try {
    if (valor) localStorage.setItem(PREFIJO_PORTAL + uid, JSON.stringify(valor))
    else localStorage.removeItem(PREFIJO_PORTAL + uid)
  } catch {
    // Almacenamiento lleno o bloqueado: el portal funciona igual con señal.
  }
}

/** Según lo último que se supo en este celular, esa organización tiene abierto el portal. */
export const estaAbierta = (uid: string, org: string) => leerGuardado(uid)?.inicio.organizaciones.some((o) => o.id === org) ?? false

/** Desde fuera del portal: al volver a abrirlo, enseña esa organización. */
export function dejarElegida(uid: string, org: string): void {
  const guardado = leerGuardado(uid)
  if (guardado) guardar(uid, { ...guardado, elegida: org })
}

function esInicio(valor: unknown): valor is InicioPortal {
  const v = valor as Partial<InicioPortal> | null | undefined
  if (!Array.isArray(v?.organizaciones)) return false
  return v.estado === 'cerrado' || v.estado === 'aviso' || (v.estado === 'abierto' && v.organizaciones.length > 0)
}

/**
 * Pregunta a la base si la persona puede entrar al portal: al abrirlo, al volver a la app y al regresar la
 * señal. Mientras contesta, o sin señal, usa lo guardado; la respuesta nueva siempre manda.
 */
export function useInicioPortal(cliente: SupabaseClient, uid: string) {
  const [guardado] = useState(() => leerGuardado(uid))
  const [inicio, setInicio] = useState<InicioPortal | null>(guardado?.inicio ?? null)
  const [elegida, setElegida] = useState<string | null>(guardado?.elegida ?? null)
  const [fallo, setFallo] = useState(false)
  const montado = useRef(false)
  const pedida = useRef(0)
  const respondida = useRef(0)

  const revisar = useCallback(async (): Promise<boolean> => {
    const numero = ++pedida.current
    try {
      const { data, error } = await cliente.rpc('portal_inicio')
      if (error) throw error
      if (!esInicio(data)) throw new Error('La base no dijo cómo está el portal.')
      // Tarde: ya salió del portal o ya contestó una pregunta más nueva.
      if (!montado.current || numero < respondida.current) return true
      respondida.current = numero
      guardar(uid, data.estado === 'abierto' ? { inicio: data, elegida: leerGuardado(uid)?.elegida ?? null } : null)
      // Lo demás guardado en el celular sigue lo que diga la base. Con un aviso por aceptar, espera.
      if (data.estado === 'abierto') void revisarGuardados(cliente, uid, data.organizaciones.map((o) => o.id))
      else if (data.estado === 'cerrado') void borrarGuardados(uid)
      // Un reporte sin enviar se queda aunque se cierre el portal: solo se borra el de una organización que ya no es suya.
      if (data.suyas) borrarLocales([claveReporte(uid, '')], data.suyas.map((org) => claveReporte(uid, org)))
      setInicio(data)
      setFallo(false)
      return true
    } catch {
      if (montado.current) setFallo(true)
      return false
    }
  }, [cliente, uid])

  useEffect(() => {
    montado.current = true
    const alVolver = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) void revisar()
    }
    void Promise.resolve().then(revisar)
    document.addEventListener('visibilitychange', alVolver)
    window.addEventListener('online', alVolver)
    return () => {
      montado.current = false
      document.removeEventListener('visibilitychange', alVolver)
      window.removeEventListener('online', alVolver)
    }
  }, [revisar])

  const elegir = useCallback(
    (id: string) => {
      setElegida(id)
      if (inicio) guardar(uid, { inicio, elegida: id })
    },
    [uid, inicio],
  )

  return { inicio, fallo, elegida, elegir, revisar }
}

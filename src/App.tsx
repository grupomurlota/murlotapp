import { useState } from 'react'
import { RouterProvider } from 'react-router/dom'
import type { SupabaseClient } from '@supabase/supabase-js'
import { PantallaFaltaConfiguracion } from './features/acceso/PantallaFaltaConfiguracion'
import { supabase } from './lib/supabase/cliente'
import { SesionProvider } from './lib/supabase/sesion'
import { crearRouter, type RouterApp } from './router'

interface Props {
  /** Para pruebas: cliente falso o `null` (sin configuración). */
  cliente?: SupabaseClient | null
  /** Para pruebas: un router en memoria. */
  router?: RouterApp
}

export function App({ cliente = supabase, router }: Props) {
  const [routerApp] = useState(() => router ?? (cliente ? crearRouter() : null))
  if (!cliente || !routerApp) return <PantallaFaltaConfiguracion />
  return (
    <SesionProvider cliente={cliente}>
      <RouterProvider router={routerApp} />
    </SesionProvider>
  )
}

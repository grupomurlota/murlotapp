import { useState } from 'react'
import { RouterProvider } from 'react-router/dom'
import type { SupabaseClient } from '@supabase/supabase-js'
import { PantallaFaltaConfiguracion } from './features/acceso/PantallaFaltaConfiguracion'
import { ContextoModoDemo } from './features/demo/contextoDemo'
import { ContextoRecorridoSolo } from './features/recorrido/contexto'
import { modoDemo as modoDemoGlobal, supabase } from './lib/supabase/cliente'
import { SesionProvider } from './lib/supabase/sesion'
import { crearRouter, type RouterApp } from './router'

interface Props {
  /** Para pruebas: cliente falso o `null` (sin configuración). */
  cliente?: SupabaseClient | null
  /** Para pruebas: un router en memoria. */
  router?: RouterApp
  /**
   * Modo demostración (aviso, entrada por persona, reinicio). Por omisión, el de `lib/supabase/cliente`
   * solo si se usa el cliente de la app: con un cliente inyectado (pruebas) no hay modo demostración
   * salvo que se pida con este valor.
   */
  modoDemo?: boolean
  /** El recorrido inicial empieza sin pedirlo. Por omisión, solo con el cliente de la app (también en la demostración). */
  recorridoSolo?: boolean
}

export function App({
  cliente = supabase,
  router,
  modoDemo = cliente === supabase && modoDemoGlobal,
  recorridoSolo = cliente === supabase,
}: Props) {
  const [routerApp] = useState(() => router ?? (cliente ? crearRouter() : null))
  if (!cliente || !routerApp) return <PantallaFaltaConfiguracion />
  return (
    <ContextoModoDemo value={modoDemo}>
      <ContextoRecorridoSolo value={recorridoSolo}>
        <SesionProvider cliente={cliente}>
          <RouterProvider router={routerApp} />
        </SesionProvider>
      </ContextoRecorridoSolo>
    </ContextoModoDemo>
  )
}

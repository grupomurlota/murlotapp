import { render } from '@testing-library/react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter } from 'react-router'
import { App } from '../../src/App'
import { rutas, type RouterApp } from '../../src/router'

interface Opciones {
  /** El recorrido inicial empieza sin pedirlo (por omisión no, como con cualquier cliente inyectado). */
  recorridoSolo?: boolean
}

/** Monta la app completa con un cliente falso y un router en memoria. */
export function montarApp(cliente: SupabaseClient | null, ruta = '/', { recorridoSolo }: Opciones = {}) {
  const router = createMemoryRouter(rutas, { initialEntries: [ruta] }) as unknown as RouterApp
  return { ...render(<App cliente={cliente} router={router} recorridoSolo={recorridoSolo} />), router }
}

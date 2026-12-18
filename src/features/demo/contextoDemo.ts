import { createContext, useContext } from 'react'

/**
 * ¿La app corre en modo demostración (base local con datos inventados)? Lo da `App` a partir de
 * `modoDemo` de `lib/supabase/cliente`. Fuera de `App` (pruebas de un solo componente) es false.
 */
export const ContextoModoDemo = createContext(false)

export function useModoDemo(): boolean {
  return useContext(ContextoModoDemo)
}

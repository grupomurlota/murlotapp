import { useEffect } from 'react'
import { Cargando } from '../../components/Cargando'
import { useSesion } from '../../lib/supabase/sesionContexto'

/** Cierra la sesión en este celular; al quedar sin sesión, la guarda lleva a /entrar. */
export function Salir() {
  const { salir } = useSesion()
  useEffect(() => {
    void salir()
  }, [salir])
  return <Cargando texto="Saliendo…" pantallaCompleta />
}

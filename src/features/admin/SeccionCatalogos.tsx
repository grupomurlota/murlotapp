import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { DetalleCentro } from './DetalleCentro'
import { LineasGeneticas } from './LineasGeneticas'
import { ListaCentros } from './ListaCentros'

/**
 * Catálogos de la red (RF-ADM-01): centros (con módulos, áreas y plan semanal) y líneas genéticas.
 * La vista vive en la dirección (`?catalogo=lineas`, `?centro=<id>`) para que el botón Atrás funcione;
 * las pestañas las pone `PaginaAdministracion`.
 * Quién puede cambiar qué lo decide la base (permisos por fila); si rechaza, se avisa en pantalla.
 */
export function SeccionCatalogos({ cliente, puedeSocio }: { cliente: SupabaseClient; puedeSocio?: boolean }) {
  const [parametros] = useSearchParams()
  const centroId = parametros.get('centro')
  const vista = useRef<HTMLDivElement>(null)
  const anterior = useRef(centroId)

  // Al abrir un centro o volver a la lista, el enlace que se tocó desaparece: el foco pasa a lo nuevo.
  useEffect(() => {
    if (anterior.current === centroId) return
    anterior.current = centroId
    if (document.activeElement === document.body) vista.current?.focus({ preventScroll: true })
  }, [centroId])

  if (parametros.get('catalogo') === 'lineas') return <LineasGeneticas cliente={cliente} />
  return (
    <div ref={vista} tabIndex={-1} className="focus:outline-none">
      {centroId ? <DetalleCentro key={centroId} cliente={cliente} centroId={centroId} puedeSocio={puedeSocio} /> : <ListaCentros cliente={cliente} />}
    </div>
  )
}

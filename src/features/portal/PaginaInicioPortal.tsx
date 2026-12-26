import { FilaLista, ListaFilas } from '../../components/FilaLista'
import type { NombreIcono } from '../../components/Icono'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { usePortal } from './contextoPortal'
import { MiGranja } from './MiGranja'

/** Las partes ya publicadas, para quien no tiene una pantalla propia de su tipo de cliente. */
const PARTES: { a: string; icono: NombreIcono; titulo: string; detalle: string }[] = [
  { a: '/portal/cuenta', icono: 'cuenta', titulo: 'Cuenta', detalle: 'Contraseña y aviso de privacidad' },
]

/** Inicio del portal, según el tipo de cliente. Cada una dibuja su propio h1. */
export function PaginaInicioPortal() {
  const { persona } = useSesion()
  const { organizacion } = usePortal()
  if (organizacion.tipo === 'productor') return <MiGranja key={organizacion.id} />
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-[1.75rem] wrap-anywhere">{persona?.nombre ? `Hola, ${persona.nombre}` : 'Hola'}</h1>
        <p className="mt-2 text-lg leading-snug">Le damos la bienvenida al portal de Grupo Murlota. Aquí irán apareciendo más partes.</p>
      </div>
      <ListaFilas fuerte>
        {PARTES.map((p) => (
          <FilaLista key={p.a} {...p} />
        ))}
      </ListaFilas>
    </div>
  )
}

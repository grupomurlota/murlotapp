import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { rutinasPorEvento } from './rutinasCentro'
import { useCatalogoActivo } from './useCatalogoActivo'

/**
 * Capturar: rutinas por evento del centro (incubación, movimientos, vehículos, entregas, acopio,
 * caja chica, pedidos…), agrupadas por módulo, con un botón grande para cada una.
 */
export function PaginaCapturar() {
  const { centro, catalogo, aviso } = useCatalogoActivo()
  const { roles } = useSesion()
  if (aviso || !catalogo || !centro) return <>{aviso}</>

  const grupos = rutinasPorEvento(catalogo, centro, roles)
  if (grupos.length === 0) {
    return (
      <EstadoVacio
        nota="Tu centro no tiene rutinas por evento"
        detalle="Las rutinas diarias y semanales están en Hoy."
      />
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-lg">Elige lo que pasó. Se guarda en tu celular aunque no haya señal.</p>
      {grupos.map((grupo) => (
        <section key={grupo.modulo} aria-labelledby={`modulo-${grupo.clave}`} className="flex flex-col gap-3">
          <h2 id={`modulo-${grupo.clave}`} className="font-titulo text-2xl font-semibold">
            {grupo.modulo}
          </h2>
          <ul className="flex flex-col gap-3">
            {grupo.plantillas.map((p) => (
              <li key={p.codigo}>
                <EnlaceBoton
                  to={`/centros/capturar/nueva/${encodeURIComponent(p.codigo)}`}
                  tamano="captura"
                  ancho
                  className="justify-start text-left"
                >
                  <Icono nombre="capturar" className="size-6 shrink-0" />
                  <span className="flex-1">{p.nombre}</span>
                  <span className="text-base font-normal opacity-90">{p.codigo}</span>
                </EnlaceBoton>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

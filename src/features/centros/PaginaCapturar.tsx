import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import type { NombreIcono } from '../../components/Icono'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { rutinasPorEvento } from './rutinasCentro'
import { useCatalogoActivo } from './useCatalogoActivo'

/** Dibujo de cada rutina por evento; las que no estén aquí llevan el de capturar. */
const ICONOS: Record<string, NombreIcono> = {
  'R-04': 'incubadora',
  'R-05': 'jeringa',
  'R-07': 'gallina',
  'R-08': 'inventario',
  'R-14': 'abasto',
  'R-15': 'enviado',
  'R-16': 'parvadas',
  'R-17': 'efectivo',
  'R-24': 'reportes',
}

/**
 * Capturar: rutinas por evento del centro (incubación, movimientos, vehículos, entregas, acopio,
 * caja chica, pedidos…), un renglón para cada una, en el orden de sus módulos. Debajo del nombre, cuándo
 * se captura; si la rutina no lo dice, su módulo.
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
    <div className="flex flex-col gap-4">
      <p className="text-lg leading-snug">Elige lo que pasó. Se guarda en tu celular aunque no haya señal.</p>
      <ListaFilas fuerte aria-label="Qué puedes capturar">
        {grupos.flatMap((grupo) =>
          grupo.plantillas.map((p) => (
            <FilaLista
              key={p.codigo}
              a={`/centros/capturar/nueva/${encodeURIComponent(p.codigo)}`}
              icono={ICONOS[p.codigo] ?? 'capturar'}
              titulo={p.nombre}
              detalle={p.frecuencia?.momento || grupo.modulo}
            />
          )),
        )}
      </ListaFilas>
    </div>
  )
}

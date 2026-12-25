import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import type { NombreIcono } from '../../components/Icono'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { rutinasPorEvento, rutinasSiempreALaMano } from './rutinasCentro'
import { useCapturasDelDia } from './useCapturasDelDia'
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
 * se captura; si la rutina no lo dice, su módulo. Al final, la limpieza, que está a la mano todos los días.
 */
export function PaginaCapturar() {
  const { centro, catalogo, aviso } = useCatalogoActivo()
  const { roles } = useSesion()
  const hoy = fechaHoyMexico()
  const locales = useCapturasDelDia(centro?.id ?? null, hoy)
  if (aviso || !catalogo || !centro) return <>{aviso}</>

  const grupos = rutinasPorEvento(catalogo, centro, roles)
  const capturadas = new Set((locales ?? []).flatMap(({ captura: c }) => (c.tareaId && c.estado !== 'borrador' ? [c.tareaId] : [])))
  const siempre = rutinasSiempreALaMano(catalogo, centro, hoy, roles, capturadas)
  if (grupos.length === 0 && siempre.length === 0) {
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
          grupo.plantillas.flatMap((p) => [
            <FilaLista
              key={p.codigo}
              a={`/centros/capturar/nueva/${encodeURIComponent(p.codigo)}`}
              icono={ICONOS[p.codigo] ?? 'capturar'}
              titulo={p.nombre}
              // El conteo va en su propio renglón.
              detalle={p.codigo === 'R-08' ? 'Entradas y salidas al momento' : p.frecuencia?.momento || grupo.modulo}
            />,
            ...(p.codigo === 'R-08'
              ? [<FilaLista key="conteo" a="/centros/inventario/conteo" icono="inventario" titulo="Conteo de la bodega" detalle="Todos los productos en una pantalla" />]
              : []),
          ]),
        )}
        {siempre.map(({ plantilla, a }) => (
          <FilaLista
            key={plantilla.codigo}
            a={a}
            icono={ICONOS[plantilla.codigo] ?? 'capturar'}
            titulo={plantilla.nombre}
            detalle="Cualquier día, una por cada área"
          />
        ))}
      </ListaFilas>
    </div>
  )
}

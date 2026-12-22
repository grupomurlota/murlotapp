import { useSesion } from '../../lib/supabase/sesionContexto'

/**
 * Centro con el que se trabaja. Solo ofrece los centros activos donde la persona tiene un rol
 * de centro (no todos los que ve por un rol de red). Si tiene más de uno, puede elegirlo;
 * la elección se guarda en el celular (localStorage).
 */
export function SelectorCentro() {
  const { centrosDeTrabajo: centros, centroActivo, elegirCentro } = useSesion()
  if (centros.length === 0) return null
  if (centros.length === 1) {
    return (
      <p className="border-b border-pulpa bg-costal px-4 py-2 text-base text-tinta">
        Centro: <span className="font-semibold">{centros[0].nombre}</span>
      </p>
    )
  }
  return (
    <div className="flex items-center gap-3 border-b border-pulpa bg-costal px-4 py-2">
      <label htmlFor="centro-activo" className="text-base font-semibold text-tinta">
        Centro
      </label>
      <select
        id="centro-activo"
        value={centroActivo?.id ?? ''}
        onChange={(e) => elegirCentro(e.target.value)}
        className="min-h-12 min-w-0 flex-1 rounded-xl border-2 border-tinta-2 bg-white px-3 text-base text-tinta focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-boton"
      >
        {centros.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nombre}
          </option>
        ))}
      </select>
    </div>
  )
}

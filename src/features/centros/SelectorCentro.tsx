import type { ReactNode } from 'react'
import { Icono } from '../../components/Icono'
import { nombreCentro } from '../../lib/nombreCentro'
import { useSesion } from '../../lib/supabase/sesionContexto'

const NOMBRE = 'min-w-0 font-titulo text-[1.1875rem] leading-[1.1] font-extrabold text-noche'

/**
 * Centro con el que se trabaja, en la barra de arriba. Solo ofrece los centros activos donde la
 * persona tiene un rol de centro (no todos los que ve por un rol de red). Si tiene más de uno, puede
 * elegirlo; la elección se guarda en el celular (localStorage).
 *
 * En las pantallas interiores va el `titulo` y, solo si hay varios centros, el nombre debajo.
 */
export function SelectorCentro({ titulo }: { titulo?: ReactNode }) {
  const { centrosDeTrabajo: centros, centroActivo, elegirCentro } = useSesion()
  if (centros.length < 2) {
    const nombre = centros[0] ? nombreCentro(centros[0].nombre) : 'MurlotApp'
    if (!titulo) return <p className={`${NOMBRE} line-clamp-2`}>{nombre}</p>
    // En una pantalla interior el centro solo se oye: a la vista ya no hay lugar y no hay de dónde elegir.
    return (
      <>
        {titulo}
        <p className="sr-only">{nombre}</p>
      </>
    )
  }
  return (
    // El nombre se dibuja aparte y la lista va encima, transparente: así cabe en dos renglones en un
    // celular angosto, donde la lista del sistema lo cortaría.
    <div className="relative -mx-1 flex min-h-12 min-w-0 flex-col justify-center rounded-md px-1 has-focus-visible:outline-3 has-focus-visible:outline-tinta">
      {titulo}
      {/* SUPUESTO: bajo un título va el nombre corto («Veranda»); con «CIIDENNA» no cabe a 320 px. */}
      <span aria-hidden="true" className={titulo ? 'truncate text-base leading-tight font-semibold text-noche' : `${NOMBRE} line-clamp-2`}>
        {centroActivo ? (titulo ? centroActivo.nombre : nombreCentro(centroActivo.nombre)) : 'Elige un centro'}
        {'\u00a0'}
        <Icono nombre="cambiar" className="inline size-5 align-text-bottom" />
      </span>
      <select
        aria-label="Centro"
        value={centroActivo?.id ?? ''}
        onChange={(e) => elegirCentro(e.target.value)}
        className="absolute inset-0 size-full cursor-pointer text-base opacity-0"
      >
        {centros.map((c) => (
          <option key={c.id} value={c.id}>
            {nombreCentro(c.nombre)}
          </option>
        ))}
      </select>
    </div>
  )
}

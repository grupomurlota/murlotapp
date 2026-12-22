import { Link } from 'react-router'
import { Icono } from './Icono'

interface Props {
  codigo: string
  /** Nombre de la línea genética (o nulo si no se registró). */
  linea: string | null
  /** Nombre del área actual (o nulo si no tiene). */
  area: string | null
  /** Etapa en palabras ("Crecimiento"). */
  etapa: string
  /** Edad en palabras ("12 semanas y 3 días"). */
  edad: string
  hembras: number
  machos: number
  /** Aves actuales (iniciales − mortalidad − salidas), si ya se calcularon. */
  hembrasActuales?: number | null
  machosActuales?: number | null
  /** A dónde lleva al tocarla (detalle de la parvada). */
  a: string
}

const numero = new Intl.NumberFormat('es-MX')

/** Tarjeta de parvada (docs/05 §9): toda la tarjeta es un enlace de al menos 48 px. */
export function TarjetaParvada({ codigo, linea, area, etapa, edad, hembras, machos, hembrasActuales, machosActuales, a }: Props) {
  const conActuales = hembrasActuales !== undefined && hembrasActuales !== null
  return (
    <Link
      to={a}
      className="block min-h-12 rounded-2xl bg-pulpa p-4 text-tinta no-underline hover:bg-[#cdc7bb] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-boton"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-titulo text-xl font-semibold leading-tight break-words">{codigo}</h3>
          <p className="text-base text-tinta-2">
            {[linea ?? 'Sin línea', area ?? 'Sin área'].join(' · ')}
          </p>
        </div>
        <Icono nombre="parvadas" className="size-6 shrink-0 text-tinta-2" />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-base">
        <div>
          <dt className="text-tinta-2">Etapa</dt>
          <dd className="font-semibold">{etapa}</dd>
        </div>
        <div>
          <dt className="text-tinta-2">Edad</dt>
          <dd className="font-semibold">{edad}</dd>
        </div>
        <div>
          <dt className="text-tinta-2">{conActuales ? 'Hembras' : 'Hembras iniciales'}</dt>
          <dd className="font-titulo text-lg font-semibold">
            {numero.format(conActuales ? hembrasActuales : hembras)}
            {conActuales ? <span className="block font-sans text-base font-normal text-tinta-2">de {numero.format(hembras)}</span> : null}
          </dd>
        </div>
        <div>
          <dt className="text-tinta-2">{conActuales ? 'Machos' : 'Machos iniciales'}</dt>
          <dd className="font-titulo text-lg font-semibold">
            {numero.format(conActuales ? (machosActuales ?? machos) : machos)}
            {conActuales && machos > 0 ? <span className="block font-sans text-base font-normal text-tinta-2">de {numero.format(machos)}</span> : null}
          </dd>
        </div>
      </dl>
    </Link>
  )
}

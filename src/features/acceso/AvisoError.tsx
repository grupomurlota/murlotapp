import { Icono } from '../../components/Icono'

/** Mensaje de error anunciado al lector de pantalla. */
export function AvisoError({ mensaje }: { mensaje: string | null }) {
  return (
    <div role="alert" aria-live="assertive">
      {mensaje ? (
        <p className="flex items-start gap-2 rounded-xl border-2 border-granate bg-white p-3 text-base font-semibold text-granate">
          <Icono nombre="alertas" className="mt-0.5 size-5 shrink-0" />
          <span>{mensaje}</span>
        </p>
      ) : null}
    </div>
  )
}

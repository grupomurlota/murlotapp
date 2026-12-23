import { Aviso } from '../../components/Aviso'

/** Mensaje de error anunciado al lector de pantalla. En pantallas nuevas usa `Aviso`. */
export function AvisoError({ mensaje }: { mensaje: string | null }) {
  return (
    <div role="alert" aria-live="assertive">
      {mensaje ? (
        <Aviso tipo="error" anunciar={false}>
          {mensaje}
        </Aviso>
      ) : null}
    </div>
  )
}

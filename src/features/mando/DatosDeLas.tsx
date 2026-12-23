import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { Icono } from '../../components/Icono'
import { cuandoFue } from '../centros/formatoHora'

interface Props {
  /** Cuándo se leyeron los datos (marca ISO). */
  leido: string
  actualizando: boolean
  /** La última vez no se pudo: siguen los datos anteriores. */
  fallo: boolean
  alActualizar: () => void
}

/** De qué hora son los datos y el botón para leerlos otra vez: una pantalla abierta parece al día sin estarlo. */
export function DatosDeLas({ leido, actualizando, fallo, alActualizar }: Props) {
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex flex-wrap items-center gap-x-4 text-base text-tinta-2">
        <p role="status">{actualizando ? 'Leyendo los datos otra vez…' : `Datos leídos ${cuandoFue(leido)}`}</p>
        <Boton variante="enlace" onClick={alActualizar} ocupado={actualizando} textoOcupado="Actualizando…">
          <Icono nombre="reintentar" className="size-5" />
          Actualizar
        </Boton>
      </div>
      {fallo && !actualizando ? (
        <Aviso tipo="error" titulo="No se pudo actualizar">
          Revisa tu conexión. Lo que ves es de {cuandoFue(leido)}.
        </Aviso>
      ) : null}
    </div>
  )
}

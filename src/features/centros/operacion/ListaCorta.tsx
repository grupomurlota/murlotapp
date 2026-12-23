import { useState, type ReactNode } from 'react'
import { Boton } from '../../../components/Boton'
import { ListaFilas } from '../../../components/FilaLista'

interface Props {
  /** Los renglones (`FilaLista`), del más reciente al más viejo. */
  filas: ReactNode[]
  /** Qué son, en plural, para el lector de pantalla («movimientos»). */
  nombre: string
  /** Cuántos se ven al abrir. */
  visibles?: number
}

/** Lista que empieza con lo más reciente y un botón para ver el resto. */
export function ListaCorta({ filas, nombre, visibles = 5 }: Props) {
  const [todas, setTodas] = useState(false)
  // Por uno o dos renglones no vale la pena un botón.
  const ocultas = filas.length - visibles > 2 ? filas.length - visibles : 0
  return (
    <div>
      <ListaFilas>{todas || ocultas === 0 ? filas : filas.slice(0, visibles)}</ListaFilas>
      {ocultas > 0 ? (
        <div className="border-t-2 border-linea pt-1">
          <Boton variante="enlace" aria-expanded={todas} onClick={() => setTodas(!todas)}>
            {/* El espacio va fuera del texto oculto: adentro se pierde al leerlo. */}
            {todas ? 'Ver menos' : `Ver ${ocultas} más`}{' '}
            <span className="sr-only">{nombre}</span>
          </Boton>
        </div>
      ) : null}
    </div>
  )
}

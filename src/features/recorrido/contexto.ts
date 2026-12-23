import { createContext } from 'react'

/** Si el recorrido puede empezar sin que nadie lo pida. Con un cliente inyectado se queda en falso. */
export const ContextoRecorridoSolo = createContext(false)

/** `state` de la ruta para repetir el recorrido al llegar a su pantalla. */
export const ESTADO_REPETIR = { recorrido: 'repetir' } as const

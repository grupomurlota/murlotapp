import { Link } from 'react-router'
import { EnlaceConexion } from '../../components/BarraConexion'
import { Icono } from '../../components/Icono'
import type { EstadoCola } from '../../lib/offline/useEstadoCola'
import type { DatosPantalla } from '../../lib/usePantalla'
import type { Regreso } from '../../lib/useRegreso'
import { SelectorCentro } from './SelectorCentro'

interface Props {
  titulo: string
  /** Pantalla interior: flecha y título. Sin esto, sello y centro. */
  regreso: Regreso | null
  cola: Pick<EstadoCola, 'porEnviar' | 'conError' | 'enviando'>
  /** Estado que pone la pantalla («Guardado») en el lugar de la conexión. */
  estado?: DatosPantalla['estado']
  tono?: DatosPantalla['tono']
}

const COLOR = { neutro: 'text-tinta-2', exito: 'text-exito', error: 'text-error' }

/**
 * La única barra de arriba en Centros, de 56 px (docs/05 §4).
 * SUPUESTO: cuando la pantalla pone su estado («Guardado»), ocupa el lugar de «En línea»; sin señal
 * se sigue viendo la franja de abajo.
 */
export function BarraSuperior({ titulo, regreso, cola, estado, tono = 'neutro' }: Props) {
  return (
    <header data-recorrido="barra" className="border-b-2 border-noche bg-costal">
      <div className={`mx-auto flex h-[3.375rem] max-w-xl items-center pr-4 ${regreso ? 'gap-1 pl-1' : 'gap-2.5 pl-4'}`}>
        {regreso ? (
          <Link
            to={regreso.a}
            onClick={regreso.onClick}
            aria-label={`Volver a ${regreso.nombre}`}
            className="inline-flex size-12 shrink-0 items-center justify-center text-noche focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-tinta"
          >
            <Icono nombre="atras" className="size-6" />
          </Link>
        ) : (
          <img src="/marca/sello.png" alt="Grupo Murlota" width={36} height={36} className="size-9 shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <SelectorCentro
            titulo={regreso ? <h1 className="line-clamp-2 text-[1.1875rem] leading-[1.1] break-words">{titulo}</h1> : undefined}
          />
        </div>
        {regreso ? (
          <p role="status" className={`flex shrink-0 items-center text-base font-semibold ${COLOR[tono]}`}>
            {estado ? (
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                {tono === 'neutro' ? null : <Icono nombre={tono === 'exito' ? 'completo' : 'error'} className="size-5 shrink-0" />}
                {estado}
              </span>
            ) : null}
          </p>
        ) : null}
        {regreso && estado ? null : (
          <EnlaceConexion porEnviar={cola.porEnviar} conError={cola.conError} enviando={cola.enviando} a="/centros/pendientes" />
        )}
      </div>
    </header>
  )
}

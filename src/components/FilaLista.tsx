import type { HTMLAttributes, ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router'
import { Huevo, type EstadoDibujo } from './Huevo'
import { Icono, type NombreIcono } from './Icono'
import { SinCortar } from './SinCortar'

interface PropsLista extends HTMLAttributes<HTMLUListElement> {
  /** Línea noche de 4 px arriba, cuando la lista no va dentro de una `Seccion`. */
  fuerte?: boolean
  children: ReactNode
}

/** Lista de renglones separados por líneas (docs/05 §3: no tarjetas iguales una tras otra). */
export function ListaFilas({ fuerte = false, className = '', children, ...resto }: PropsLista) {
  return (
    // `role` explícito: Safari deja de anunciar la lista cuando no tiene viñetas.
    <ul role="list" className={`${fuerte ? 'border-t-4 border-noche [&>:first-child]:border-t-0' : ''} ${className}`.trim()} {...resto}>
      {children}
    </ul>
  )
}

interface Props {
  /** A dónde lleva: todo el renglón es un enlace. */
  a?: LinkProps['to']
  /** `state` del enlace. */
  estadoEnlace?: LinkProps['state']
  /** Todo el renglón es un botón. */
  alTocar?: () => void
  /** Con `alTocar`: el renglón despliega algo. `children` se ve debajo cuando es `true`. */
  abierta?: boolean
  children?: ReactNode

  /** Al inicio: un huevo o un ícono. */
  huevo?: EstadoDibujo
  icono?: NombreIcono

  titulo: ReactNode
  /** El título es un encabezado de este nivel (solo en renglones que no son botón). */
  nivel?: 2 | 3 | 4
  detalle?: ReactNode
  /** Segundo renglón de detalle. */
  masDetalle?: ReactNode
  /** Título e ícono en rojo («1 vacuna vencida»). */
  tono?: 'normal' | 'error'

  /** Cifra o dato a la derecha. */
  valor?: ReactNode
  /** Palabra subrayada a la derecha, en lugar de la flecha («Registrar»). */
  textoAccion?: string
  /** Botón o enlace propio a la derecha (solo si el renglón no es enlace ni botón). */
  accion?: ReactNode
  /** Qué pasa al tocarlo, para el lector de pantalla: «Capturar», «Atender». Va antes del título. */
  verbo?: string

  /** Por omisión, `li` (dentro de `ListaFilas`). */
  como?: 'li' | 'article' | 'div'
  /** Sin línea arriba: un renglón suelto o el primero de una lista que ya trae la suya. */
  sinLinea?: boolean
  className?: string
}

/**
 * Renglón de lista: algo al inicio, título con detalle, dato a la derecha y flecha si se puede tocar.
 * Con `a` es un enlace, con `alTocar` un botón, y sin ninguno solo se lee. Mide al menos 64 px. El
 * texto baja de renglón, pero las claves (REP-DOMI-01) no se parten.
 */
export function FilaLista({
  a,
  estadoEnlace,
  alTocar,
  abierta,
  children,
  huevo,
  icono,
  titulo,
  nivel,
  detalle,
  masDetalle,
  tono = 'normal',
  valor,
  textoAccion,
  accion,
  verbo,
  como: Marco = 'li',
  sinLinea = false,
  className = '',
}: Props) {
  const tocable = a !== undefined || alTocar !== undefined
  const Titulo = nivel ? (`h${nivel}` as 'h2' | 'h3' | 'h4') : 'span'
  const color = tono === 'error' ? 'text-error' : 'text-tinta'
  const subrayado = tono === 'error' && tocable ? 'underline-offset-4 group-hover:underline group-active:underline' : ''

  const contenido = (
    <>
      {huevo ? <Huevo estado={huevo} /> : null}
      {icono ? <Icono nombre={icono} className={`size-6 shrink-0 ${tono === 'error' ? 'text-error' : 'text-noche'}`} /> : null}
      {/* Si al texto le quedarían menos de unas 8 letras de ancho, la cifra o la acción bajan de renglón. */}
      <span className="flex min-w-0 flex-[1_1_8ch] flex-col gap-0.5 wrap-anywhere @max-3xs:hyphens-auto @max-3xs:[hyphenate-limit-chars:9_4_3]">
        <Titulo className={`font-sans text-lg font-bold leading-tight text-pretty ${subrayado} ${color}`}>
          {/* El espacio va fuera del texto oculto: adentro se pierde y se oiría «AtenderMortalidad». */}
          {verbo ? <span className="sr-only">{verbo}</span> : null}
          {verbo ? ' ' : null}
          <SinCortar>{titulo}</SinCortar>
        </Titulo>
        {detalle ? (
          <span className="text-base leading-snug text-tinta-2">
            <SinCortar>{detalle}</SinCortar>
          </span>
        ) : null}
        {masDetalle ? (
          <span className="text-base leading-snug text-tinta-2">
            <SinCortar>{masDetalle}</SinCortar>
          </span>
        ) : null}
      </span>
      {valor !== undefined && valor !== null ? (
        // `min-w-min`: la mitad del renglón, pero nunca menos que su palabra más larga («nacimiento» con letra grande).
        <span className="ml-auto max-w-[50%] min-w-min shrink-0 text-right font-titulo text-xl font-extrabold leading-tight tabular-nums text-noche">{valor}</span>
      ) : null}
      {textoAccion ? (
        <span className={`ml-auto shrink-0 text-base font-bold underline underline-offset-4 ${tono === 'error' ? 'text-error' : 'text-enlace'}`}>{textoAccion}</span>
      ) : null}
      {accion ? <span className="ml-auto max-w-full shrink-0">{accion}</span> : null}
      {tocable && !textoAccion ? (
        <Icono nombre="flecha" className={`ml-auto size-5 shrink-0 text-noche transition-transform ${abierta ? 'rotate-90' : ''}`} />
      ) : null}
    </>
  )

  const base = 'flex min-h-16 w-full flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-left'
  // El rojo no llega a 4.5:1 sobre el tinte pulpa (4.3:1 al pasar, 4.0:1 al tocar; docs/05 §3): un
  // renglón en rojo responde con fondo blanco y el título subrayado.
  const toque =
    `group text-tinta no-underline focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-tinta ${
      tono === 'error' ? 'hover:bg-white active:bg-white' : 'hover:bg-pulpa/40 active:bg-pulpa/60'
    }`

  return (
    <Marco className={`@container ${sinLinea ? '' : 'border-t-2 border-linea'} ${className}`.trim()}>
      {a !== undefined ? (
        <Link to={a} state={estadoEnlace} className={`${base} ${toque}`}>
          {contenido}
        </Link>
      ) : alTocar ? (
        <button type="button" onClick={alTocar} aria-expanded={abierta} className={`${base} ${toque}`}>
          {contenido}
        </button>
      ) : (
        <div className={base}>{contenido}</div>
      )}
      {children && abierta !== false ? <div className="pb-4">{children}</div> : null}
    </Marco>
  )
}

import type { ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router'
import { Icono } from '../../components/Icono'
import { SinCortar } from '../../components/SinCortar'

interface Props {
  /** id del enlace o botón, para regresarle el foco. */
  id?: string
  /** Lleva a otra pantalla. */
  a?: LinkProps['to']
  /** Despliega `children` debajo. */
  alTocar?: () => void
  abierta?: boolean
  /** Para el lector de pantalla, antes del título: «Atender», «Ver». */
  verbo: string
  titulo: string
  detalle: string
  masDetalle?: string
  /** Estado aparte del texto («Atendida», «Sin guardar»). */
  estado?: ReactNode
  valor: string
  /** «límite 1 %», debajo o junto a la cifra. */
  limite?: string | null
  /** Palabra subrayada en lugar de la flecha. */
  textoAccion?: string
  children?: ReactNode
}

/**
 * Renglón de alerta: qué, dónde y cuánto. En celular va en tres líneas con la cifra a la derecha; en
 * computadora, en columnas, para comparar de arriba a abajo (`FilaLista` no tiene columnas).
 * Con letra muy grande en celular la cifra baja debajo del texto, para que las palabras no se partan.
 */
export function FilaAlerta({ id, a, alTocar, abierta, verbo, titulo, detalle, masDetalle, estado, valor, limite, textoAccion, children }: Props) {
  const contenido = (
    <>
      <span className="col-start-1 text-lg leading-tight font-bold wrap-anywhere lg:text-base">
        <span className="sr-only">{verbo}</span> <SinCortar>{titulo}</SinCortar>
      </span>
      <span className="col-start-1 flex flex-col text-base leading-snug text-tinta-2 lg:col-start-2 lg:row-start-1">
        <SinCortar>{detalle}</SinCortar>
        {estado ? <span className="py-0.5">{estado}</span> : null}
      </span>
      {masDetalle ? (
        <span className="col-start-1 text-base leading-snug text-tinta-2 lg:col-start-3 lg:row-start-1">{masDetalle}</span>
      ) : null}
      <span className="col-start-2 row-start-1 row-end-4 flex flex-col items-end text-right @max-3xs:col-start-1 @max-3xs:row-auto @max-3xs:items-start @max-3xs:pt-1 lg:col-start-4 lg:row-end-2 lg:flex-row lg:flex-wrap lg:items-baseline lg:justify-end lg:gap-2">
        <span className="font-titulo text-2xl leading-none font-extrabold whitespace-nowrap text-noche tabular-nums">{valor}</span>
        {limite ? <span className="text-base whitespace-nowrap text-tinta-2">{limite}</span> : null}
      </span>
      <span className="col-start-3 row-start-1 row-end-4 flex justify-end lg:col-start-5 lg:row-end-2">
        {textoAccion ? (
          <span aria-hidden="true" className="hidden font-bold text-enlace underline underline-offset-4 lg:inline">
            {textoAccion}
          </span>
        ) : null}
        <Icono nombre="flecha" className={`size-5 text-noche transition-transform ${textoAccion ? 'lg:hidden' : ''} ${abierta ? 'rotate-90' : ''}`} />
      </span>
    </>
  )
  const clases =
    'grid min-h-16 w-full scroll-mt-2 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 @max-3xs:gap-x-1 py-3 text-left text-tinta no-underline ' +
    'hover:bg-pulpa/40 active:bg-pulpa/60 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-tinta ' +
    'lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)_minmax(0,1.15fr)_12rem_4rem] lg:gap-x-6'
  return (
    <li className="@container border-t-2 border-linea first:border-t-0">
      {a !== undefined ? (
        <Link id={id} to={a} className={clases}>
          {contenido}
        </Link>
      ) : (
        <button id={id} type="button" onClick={alTocar} aria-expanded={abierta} className={clases}>
          {contenido}
        </button>
      )}
      {abierta ? <div className="pb-5">{children}</div> : null}
    </li>
  )
}

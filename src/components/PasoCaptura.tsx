import type { ReactNode, Ref } from 'react'
import { Boton } from './Boton'
import { Icono } from './Icono'

interface Props {
  /** Desde 1. */
  numero: number
  total: number
  titulo: string
  /** Referencia al título: recibe el foco al cambiar de paso (lector de pantalla y teclado). */
  refTitulo?: Ref<HTMLHeadingElement>
  children: ReactNode
  /** Botón principal (Siguiente o Enviar). */
  accion: ReactNode
  /** Si se indica, aparece el botón Atrás. */
  onAtras?: () => void
}

/**
 * Un paso de la captura (docs/05 §9 «Paso de captura»): barra de avance «Paso 2 de 5», título del
 * bloque, sus campos y botones grandes Atrás / Siguiente (56 px).
 */
export function PasoCaptura({ numero, total, titulo, refTitulo, children, accion, onAtras }: Props) {
  const avance = Math.round((numero / total) * 100)
  return (
    <section aria-labelledby="titulo-paso" className="flex flex-col gap-5 text-lg">
      <div className="flex flex-col gap-2">
        <p className="text-lg font-semibold text-tinta-2">
          Paso {numero} de {total}
        </p>
        <div aria-hidden="true" className="h-3 w-full overflow-hidden rounded-full bg-pulpa">
          <div className="h-full rounded-full bg-boton" style={{ width: `${avance}%` }} />
        </div>
        <h2
          id="titulo-paso"
          ref={refTitulo}
          tabIndex={-1}
          className="scroll-mt-36 font-titulo text-3xl font-extrabold leading-tight focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta"
        >
          <span className="sr-only">
            Paso {numero} de {total}:{' '}
          </span>
          {titulo}
        </h2>
      </div>
      <div className="flex flex-col gap-6">{children}</div>
      <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row">
        {onAtras ? (
          <Boton variante="secundario" tamano="captura" onClick={onAtras} className="sm:flex-1">
            <Icono nombre="atras" className="size-6" />
            Atrás
          </Boton>
        ) : null}
        <div className="flex flex-col sm:flex-[2]">{accion}</div>
      </div>
    </section>
  )
}

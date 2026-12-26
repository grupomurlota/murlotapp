import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { t } from '../lib/idioma/idioma'
import { PARTE_MAXIMA } from '../lib/useMargenBarra'
import { Boton } from './Boton'
import { Huevo } from './Huevo'
import { Icono } from './Icono'

interface Props {
  /** Desde 1. */
  numero: number
  total: number
  titulo: string
  /** Referencia al título: recibe el foco al cambiar de paso (lector de pantalla y teclado). */
  refTitulo?: Ref<HTMLHeadingElement>
  /** Entre el título y los campos: borrador retomado, error al guardar… */
  avisos?: ReactNode
  children: ReactNode
  /** Botón principal (Siguiente o Enviar). */
  accion: ReactNode
  /** Si se indica, aparece el botón Atrás. */
  onAtras?: () => void
}

/** Alto del pie mientras no se ha medido: 56 px del botón, 12 + 16 de aire y la línea. */
const ALTO_PIE = 86

/**
 * Un paso de la captura (docs/05 §9): avance en huevos sobre pulpa, título, «Paso 2 de 7», sus campos y
 * un pie fijo con Atrás y Siguiente (56 px). La ruta no lleva barra inferior (`sinBarra`): el pie ocupa
 * su lugar.
 *
 * El contenido reserva el alto real del pie (crece si la letra es grande o el botón ocupa dos renglones)
 * y la página lo respeta al llevar el foco a un campo, para que nunca quede tapado. Con letra tan grande
 * que taparía lo que se revisa, el pie se suelta y va al final del paso.
 */
export function PasoCaptura({ numero, total, titulo, refTitulo, avisos, children, accion, onAtras }: Props) {
  const pie = useRef<HTMLDivElement>(null)
  const [altoPie, setAltoPie] = useState(ALTO_PIE)
  const [suelto, setSuelto] = useState(false)

  useLayoutEffect(() => {
    const elemento = pie.current
    if (!elemento) return
    const raiz = document.documentElement
    const anterior = raiz.style.scrollPaddingBottom
    const medir = () => {
      const alto = elemento.offsetHeight || ALTO_PIE
      const tapa = alto > window.innerHeight * PARTE_MAXIMA
      setAltoPie(alto)
      setSuelto(tapa)
      raiz.style.scrollPaddingBottom = `${(tapa ? 0 : alto) + 16}px`
    }
    medir()
    const observador = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(medir)
    observador?.observe(elemento)
    window.addEventListener('resize', medir)
    return () => {
      observador?.disconnect()
      window.removeEventListener('resize', medir)
      raiz.style.scrollPaddingBottom = anterior
    }
  }, [])

  return (
    <section aria-labelledby="titulo-paso" className="flex flex-col gap-5 text-lg" style={{ paddingBottom: suelto ? 0 : altoPie }}>
      <div className="flex flex-col gap-4">
        {/* De orilla a orilla en el celular (el contenido lleva 16 px de margen). Lo dice el texto de abajo. */}
        <div aria-hidden="true" className="-mx-4 flex justify-between gap-1 bg-pulpa px-4 py-2.5">
          {Array.from({ length: total }, (_, i) => (
            <Huevo
              key={i}
              sobre="pulpa"
              estado={i + 1 < numero ? 'enviado' : i + 1 === numero ? 'a_medias' : 'vacio'}
              className="aspect-square w-8.5 min-w-0 shrink!"
            />
          ))}
        </div>
        <div className="flex flex-col gap-0.5">
          <h2
            id="titulo-paso"
            ref={refTitulo}
            tabIndex={-1}
            className="scroll-mt-2 text-[min(1.75rem,12vw)] leading-[1.1] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta"
          >
            <span className="sr-only">
              {t('Paso {numero} de {total}:', { numero, total })}
            </span>{' '}
            {titulo}
          </h2>
          <p className="text-lg text-tinta-2">
            {t('Paso {numero} de {total}', { numero, total })}
          </p>
        </div>
      </div>
      {avisos}
      <div className="flex flex-col gap-6">{children}</div>
      <div
        ref={pie}
        data-pie-captura
        className={`border-t-2 border-linea bg-costal pb-[env(safe-area-inset-bottom)] ${suelto ? '-mx-4' : 'fixed inset-x-0 bottom-0 z-20'}`}
      >
        {/*
          Lado a lado mientras quepan las palabras completas del botón principal; con letra grande o
          pantalla angosta se apilan (Atrás arriba) y el pie crece. El texto nunca se sale de su botón.
          Poco aire a los lados: a 320 px con letra de 115 % todavía caben juntos.
        */}
        <div className="mx-auto flex max-w-xl flex-wrap gap-x-2 gap-y-3 px-4 pt-3 pb-4">
          {onAtras ? (
            <Boton variante="secundario" tamano="captura" onClick={onAtras} className="max-w-full shrink-0 px-3!">
              <Icono nombre="atras" className="size-6" />
              {t('Atrás')}
            </Boton>
          ) : null}
          <div data-accion-paso className="flex min-w-0 grow basis-[min-content] flex-col [&>*]:px-1">
            {accion}
          </div>
        </div>
      </div>
    </section>
  )
}

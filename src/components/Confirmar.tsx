import { useEffect, useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { esDobleToque } from '../lib/dobleToque'
import { t } from '../lib/idioma/idioma'
import { Boton } from './Boton'
import { Icono } from './Icono'
import { MensajeCampo } from './MensajeCampo'
import { SinCortar } from './SinCortar'
import type { TamanoBoton } from './estilosBoton'

interface Props {
  /** La pregunta, con el nombre: «¿Desactivar a Rosa Prueba?» */
  pregunta: string
  /** La consecuencia: «Ya no podrá entrar. Lo que capturó se queda.» */
  children?: ReactNode
  /** Dice lo que hace: «Sí, desactivar». Nunca solo «Sí» o «Aceptar». */
  textoConfirmar: string
  textoCancelar?: string
  /** `false` si no borra ni quita nada: el botón va en amarillo y no en rojo. */
  peligro?: boolean
  ocupado?: boolean
  textoOcupado?: string
  /** Si falló, se dice aquí mismo y se puede volver a intentar. */
  error?: string | null
  tamano?: TamanoBoton
  alConfirmar: () => void
  alCancelar: () => void
  /**
   * El botón que la abrió: recibe el foco al cerrarse. Hace falta si ese botón desaparece mientras se
   * pregunta (y en Safari, que no enfoca los botones al tocarlos).
   */
  disparador?: RefObject<HTMLElement | null>
}

/** Se lee al cerrar, no al abrir: el botón que la abrió pudo volver a dibujarse. */
const leer = (ref?: RefObject<HTMLElement | null>) => ref?.current ?? null

/**
 * Confirmación en la misma pantalla antes de algo importante. Al aparecer recibe el foco (la pregunta,
 * no el botón: un Enter de más no confirma); Escape cancela; al cerrarse, el foco regresa a donde estaba.
 *
 * Puede quedar justo donde estaba el botón que la abrió: el segundo toque de un doble toque no confirma
 * (src/lib/dobleToque.ts). Cancelar sí responde de inmediato: no cambia nada.
 */
export function Confirmar({
  pregunta,
  children,
  textoConfirmar,
  textoCancelar = t('Cancelar'),
  peligro = true,
  ocupado = false,
  textoOcupado = t('Guardando…'),
  error,
  tamano = 'normal',
  alConfirmar,
  alCancelar,
  disparador,
}: Props) {
  const id = useId()
  const caja = useRef<HTMLDivElement>(null)
  const antes = useRef<HTMLElement | null>(null)
  const desde = useRef(-Infinity)
  useLayoutEffect(() => {
    desde.current = performance.now()
  }, [])

  useEffect(() => {
    const elemento = caja.current
    const activo = document.activeElement
    if (activo instanceof HTMLElement && activo !== document.body && activo !== elemento) antes.current = activo
    elemento?.focus()
    return () => {
      // Solo si el foco se quedó sin lugar: la pantalla pudo llevarlo ya a otra parte.
      if (document.activeElement && document.activeElement !== document.body) return
      const destino = leer(disparador) ?? antes.current
      if (destino?.isConnected) destino.focus()
    }
  }, [disparador])

  return (
    <div
      ref={caja}
      role="alertdialog"
      aria-modal="false"
      aria-labelledby={`${id}-pregunta`}
      aria-describedby={children ? `${id}-consecuencia` : undefined}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || ocupado) return
        e.stopPropagation()
        alCancelar()
      }}
      className={`flex scroll-mt-2 scroll-mb-2 flex-col gap-3 border-2 bg-costal p-4 leading-snug text-tinta focus:outline-3 focus:outline-offset-2 focus:outline-tinta ${
        tamano === 'captura' ? 'text-lg' : 'text-base'
      } ${peligro ? 'border-error' : 'border-noche'}`}
    >
      <p id={`${id}-pregunta`} className="flex items-start gap-2 text-lg font-bold leading-tight">
        <Icono nombre={peligro ? 'alertas' : 'informacion'} className={`size-6 shrink-0 ${peligro ? 'text-error' : 'text-noche'}`} />
        <span className="min-w-0">
          <SinCortar>{pregunta}</SinCortar>
        </span>
      </p>
      {children ? <div id={`${id}-consecuencia`}>{children}</div> : null}
      {/* Lado a lado solo si caben en la caja, no en la pantalla: el menú del Mando mide 240 px. */}
      <div className="@container">
        <div className="flex flex-col gap-2 @sm:flex-row @sm:flex-wrap">
          <Boton variante={peligro ? 'peligroSolido' : 'primario'} tamano={tamano} ocupado={ocupado}
            textoOcupado={textoOcupado}
            onClick={() => {
              // Ese toque era para el botón que había antes aquí, no una respuesta a la pregunta.
              if (!esDobleToque(desde.current)) alConfirmar()
            }}
          >
            {textoConfirmar}
          </Boton>
          <Boton variante="secundario" tamano={tamano} disabled={ocupado} onClick={alCancelar}>
            {textoCancelar}
          </Boton>
        </div>
      </div>
      <MensajeCampo id={`${id}-error`} tipo="error" mensajes={error ? [error] : []} tamano={tamano} />
    </div>
  )
}

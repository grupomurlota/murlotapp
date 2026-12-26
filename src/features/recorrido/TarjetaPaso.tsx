import { useId, type Ref } from 'react'
import { Boton } from '../../components/Boton'
import type { TamanoBoton } from '../../components/estilosBoton'
import { Huevo } from '../../components/Huevo'
import { Icono } from '../../components/Icono'
import { t } from '../../lib/idioma/idioma'
import type { Colocacion } from './colocar'
import { DibujoFoto } from './dibujos'

interface Props {
  titulo: string
  texto: string
  dibujo?: 'foto'
  numero: number
  total: number
  tamano: TamanoBoton
  /** Falso cuando lo señalado es el botón amarillo de la pantalla: el de la tarjeta va `secundario`. */
  principal: boolean
  lugar: Colocacion['lugar']
  /** En px; la tarjeta se desplaza por dentro si su contenido mide más. */
  altoMaximo: number
  alSeguir: () => void
  alVolver: () => void
  alSaltar: () => void
  ref?: Ref<HTMLDivElement>
}

// Los 12 px son la `SEPARACION` de colocar.ts: en px, para que la cuenta salga con letra grande.
const ARRIBA = 'top-[calc(12px+env(safe-area-inset-top))]'
const ABAJO = 'bottom-[calc(12px+env(safe-area-inset-bottom))]'
const LUGARES: Record<Colocacion['lugar'], string> = {
  arriba: ARRIBA,
  abajo: ABAJO,
  centro: `${ARRIBA} ${ABAJO} my-auto h-fit`,
}

/** La tarjeta de un paso del recorrido. Al aparecer recibe el foco: se lee el título, y después «Paso N de M» y el texto. */
export function TarjetaPaso({
  titulo,
  texto,
  dibujo,
  numero,
  total,
  tamano,
  principal,
  lugar,
  altoMaximo,
  alSeguir,
  alVolver,
  alSaltar,
  ref,
}: Props) {
  const id = useId()
  const ultimo = numero === total
  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-titulo`}
      aria-describedby={`${id}-avance ${id}-texto`}
      tabIndex={-1}
      data-lugar={lugar}
      style={{ maxHeight: altoMaximo }}
      className={`fixed right-[calc(12px+env(safe-area-inset-right))] left-[calc(12px+env(safe-area-inset-left))] z-50 mx-auto flex max-w-md flex-col gap-3 overflow-y-auto overscroll-contain bg-costal px-4 pt-[18px] pb-3 text-tinta focus:outline-none ${LUGARES[lugar]}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="flex gap-1.5">
          {Array.from({ length: total }, (_, i) => (
            <Huevo key={i} estado={i < numero ? 'enviado' : 'vacio'} className="size-[30px]" />
          ))}
        </div>
        <p id={`${id}-avance`} className="text-base text-tinta-2">
          {t('Paso {numero} de {total}', { numero, total })}
        </p>
      </div>
      <h2 id={`${id}-titulo`} className="text-[1.625rem] leading-[1.1]">
        {titulo}
      </h2>
      {dibujo === 'foto' ? <DibujoFoto /> : null}
      <p id={`${id}-texto`} className="text-lg leading-[1.4]">
        {texto}
      </p>
      <Boton variante={principal ? 'primario' : 'secundario'} tamano={tamano} ancho onClick={alSeguir}>
        {ultimo ? t('Terminar') : t('Siguiente')}
        <Icono nombre={ultimo ? 'palomita' : 'siguiente'} />
      </Boton>
      {numero > 1 || !ultimo ? (
        <div className="flex flex-wrap justify-center gap-x-8">
          {numero > 1 ? (
            <Boton variante="enlace" onClick={alVolver}>
              {t('Atrás')}
            </Boton>
          ) : null}
          {ultimo ? null : (
            <Boton variante="enlace" onClick={alSaltar}>
              {t('Saltar recorrido')}
            </Boton>
          )}
        </div>
      ) : null}
    </div>
  )
}

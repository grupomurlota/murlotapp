import { t } from '../lib/idioma/idioma'
import { Icono } from './Icono'
import { MensajeCampo } from './MensajeCampo'
import { SinCortar } from './SinCortar'
import { describirCon } from './describirCon'

export interface OpcionEleccion {
  valor: string
  etiqueta: string
  /** Texto pequeño debajo de la etiqueta (por ejemplo, el área de una parvada). */
  detalle?: string
}

interface Props {
  /** id del primer control (el foco va aquí si hay un error). */
  id: string
  etiqueta: string
  opciones: OpcionEleccion[]
  /** `una`: botones tipo segmento (radio). `varias`: casillas. */
  modo: 'una' | 'varias'
  valor: string | string[] | null | undefined
  onCambio: (valor: string | string[]) => void
  ayuda?: string
  obligatorio?: boolean
  errores?: string[]
  avisos?: string[]
  /** Pide dos columnas (Sí / No). Solo se usan si todas las opciones son cortas; si no, van en una. */
  enLinea?: boolean
}

/** A 360 px, media columna alcanza para unas 9 letras de 18 px en negritas («Mantenimiento» se salía). */
const LETRAS_EN_MEDIA_COLUMNA = 9

/**
 * Elegir una opción (botones grandes tipo segmento) o varias (casillas), con controles nativos
 * (`radio` y `checkbox`) para que el teclado y el lector de pantalla funcionen sin trucos.
 * Zonas táctiles de 56 px, texto de 18 px y foco visible; la opción elegida va en noche y con palomita.
 */
export function CampoEleccion({
  id,
  etiqueta,
  opciones,
  modo,
  valor,
  onCambio,
  ayuda,
  obligatorio,
  errores = [],
  avisos = [],
  enLinea = false,
}: Props) {
  const elegidas = new Set(Array.isArray(valor) ? valor : typeof valor === 'string' && valor !== '' ? [valor] : [])
  const idAyuda = ayuda ? `${id}-ayuda` : null
  const idError = errores.length > 0 ? `${id}-error` : null
  const idAviso = avisos.length > 0 ? `${id}-aviso` : null
  const nombre = `${id}-grupo`
  const conError = errores.length > 0
  const masLarga = Math.max(0, ...opciones.map((o) => (o.detalle ? Infinity : o.etiqueta.length)))
  const dosColumnas = enLinea && masLarga <= LETRAS_EN_MEDIA_COLUMNA
  // A 320 px las de 8 o 9 letras tampoco caben en media columna, ni las cortas con letra muy grande: la cuadrícula baja sola a una.
  const columnas =
    masLarga <= 7
      ? 'grid-cols-[repeat(auto-fit,minmax(max(50%_-_0.25rem,7.25rem),1fr))]'
      : 'grid-cols-[repeat(auto-fit,minmax(max(50%_-_0.25rem,9.5rem),1fr))]'

  const cambiar = (opcion: string, marcada: boolean) => {
    if (modo === 'una') {
      onCambio(opcion)
      return
    }
    const nuevas = new Set(elegidas)
    if (marcada) nuevas.add(opcion)
    else nuevas.delete(opcion)
    // Se guarda en el orden de la plantilla.
    onCambio(opciones.map((o) => o.valor).filter((v) => nuevas.has(v)))
  }

  return (
    // min-w-0: un fieldset no se encoge por debajo de su palabra más larga y, con letra grande, se salía.
    <fieldset className="flex min-w-0 flex-col gap-2" aria-describedby={describirCon(idAyuda, idError, idAviso)}>
      <legend className="mb-2 text-lg font-bold leading-snug">
        {etiqueta}
        {obligatorio ? null : <span className="font-normal text-tinta-2">{` ${t('(opcional)')}`}</span>}
        {modo === 'varias' ? <span className="block font-normal text-tinta-2">{t('Puedes marcar varias.')}</span> : null}
      </legend>
      {ayuda ? (
        <p id={idAyuda ?? undefined} className="text-lg leading-snug text-tinta-2">
          {ayuda}
        </p>
      ) : null}
      <div className={dosColumnas ? `grid ${columnas} gap-2` : 'flex flex-col gap-2'}>
        {opciones.map((o, i) => {
          const marcada = elegidas.has(o.valor)
          return (
            <label
              key={o.valor}
              className={`relative flex min-h-14 cursor-pointer items-center gap-2.5 rounded-md border-2 px-2.5 py-2 text-lg leading-snug has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-tinta ${
                marcada
                  ? 'border-noche bg-noche font-bold text-white'
                  : `${conError ? 'border-error' : 'border-tinta-2'} bg-white text-tinta hover:bg-pulpa`
              }`}
            >
              <input
                id={i === 0 ? id : undefined}
                type={modo === 'una' ? 'radio' : 'checkbox'}
                name={nombre}
                value={o.valor}
                checked={marcada}
                onChange={(e) => cambiar(o.valor, e.target.checked)}
                aria-invalid={conError || undefined}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`inline-flex size-7 shrink-0 items-center justify-center border-2 ${modo === 'una' ? 'rounded-full' : 'rounded-sm'} ${
                  marcada ? 'border-white bg-white text-noche' : 'border-tinta-2 bg-white'
                }`}
              >
                {marcada ? <Icono nombre="palomita" className="size-5" /> : null}
              </span>
              {/* Una palabra más ancha que la opción («Mantenimiento» con letra grande) se parte, no se sale. */}
              <span className="flex min-w-0 flex-col wrap-anywhere hyphens-auto">
                <span>
                  <SinCortar>{o.etiqueta}</SinCortar>
                </span>
                {o.detalle ? <span className={`font-normal ${marcada ? 'text-white' : 'text-tinta-2'}`}>{o.detalle}</span> : null}
              </span>
            </label>
          )
        })}
      </div>
      <MensajeCampo id={`${id}-error`} tipo="error" mensajes={errores} />
      <MensajeCampo id={`${id}-aviso`} tipo="aviso" mensajes={avisos} />
    </fieldset>
  )
}

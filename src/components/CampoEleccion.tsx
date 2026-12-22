import { Icono } from './Icono'
import { MensajeCampo } from './MensajeCampo'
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
  /** En columnas de dos (opciones cortas como Sí / No). */
  enLinea?: boolean
}

/**
 * Elegir una opción (botones grandes tipo segmento) o varias (casillas), con controles nativos
 * (`radio` y `checkbox`) para que el teclado y el lector de pantalla funcionen sin trucos.
 * Zonas táctiles de 56 px, texto de 18 px y foco visible; la opción elegida lleva palomita, no solo color.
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
    <fieldset className="flex flex-col gap-2" aria-describedby={describirCon(idAyuda, idError, idAviso)}>
      <legend className="mb-2 text-xl font-semibold">
        {etiqueta}
        {obligatorio ? null : <span className="font-normal text-tinta-2"> (opcional)</span>}
        {modo === 'varias' ? <span className="block text-lg font-normal text-tinta-2">Puedes marcar varias.</span> : null}
      </legend>
      {ayuda ? (
        <p id={idAyuda ?? undefined} className="text-lg text-tinta-2">
          {ayuda}
        </p>
      ) : null}
      <div className={enLinea ? 'grid grid-cols-2 gap-2' : 'flex flex-col gap-2'}>
        {opciones.map((o, i) => {
          const marcada = elegidas.has(o.valor)
          return (
            <label
              key={o.valor}
              className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-2 text-lg has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-tinta ${
                marcada
                  ? 'border-boton bg-boton font-semibold text-white'
                  : `${errores.length > 0 ? 'border-granate' : 'border-tinta-2'} bg-costal text-tinta hover:bg-pulpa`
              }`}
            >
              <input
                id={i === 0 ? id : undefined}
                type={modo === 'una' ? 'radio' : 'checkbox'}
                name={nombre}
                value={o.valor}
                checked={marcada}
                onChange={(e) => cambiar(o.valor, e.target.checked)}
                aria-invalid={errores.length > 0 || undefined}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`inline-flex size-7 shrink-0 items-center justify-center border-2 ${modo === 'una' ? 'rounded-full' : 'rounded-md'} ${
                  marcada ? 'border-white bg-white text-boton' : 'border-tinta-2 bg-white'
                }`}
              >
                {marcada ? <Icono nombre="completo" className="size-6" /> : null}
              </span>
              <span className="flex min-w-0 flex-col">
                <span>{o.etiqueta}</span>
                {o.detalle ? <span className={`text-lg ${marcada ? 'text-white' : 'text-tinta-2'}`}>{o.detalle}</span> : null}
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

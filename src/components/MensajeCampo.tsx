import { Icono } from './Icono'

interface Props {
  /** id del elemento (para `aria-describedby` del control). */
  id: string
  tipo: 'error' | 'aviso'
  mensajes: string[]
}

/**
 * Mensaje junto a un campo de captura. El color nunca va solo: ícono y palabra.
 * - Error (granate, `role="alert"`): impide avanzar o enviar.
 * - Aviso (yema): pide revisar, pero deja seguir.
 */
export function MensajeCampo({ id, tipo, mensajes }: Props) {
  if (mensajes.length === 0) return null
  if (tipo === 'error') {
    return (
      <div id={id} role="alert" className="flex items-start gap-2 rounded-xl border-2 border-granate bg-costal p-3 text-lg text-granate">
        <Icono nombre="error" className="mt-0.5 size-6 shrink-0" />
        <div>
          <span className="sr-only">Error: </span>
          {mensajes.map((m) => (
            <p key={m} className="font-semibold">
              {m}
            </p>
          ))}
        </div>
      </div>
    )
  }
  return (
    <div id={id} className="flex items-start gap-2 rounded-xl bg-yema p-3 text-lg text-yema-texto">
      <Icono nombre="alertas" className="mt-0.5 size-6 shrink-0" />
      <div>
        <span className="font-semibold">Revisa: </span>
        {mensajes.map((m) => (
          <p key={m}>{m}</p>
        ))}
      </div>
    </div>
  )
}

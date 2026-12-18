import { useState } from 'react'
import { Boton } from '../../../components/Boton'
import { Icono } from '../../../components/Icono'
import { descartarBorrador, descartarConError } from '../../../lib/offline/cola'
import type { CapturaLocal } from '../../../lib/offline/db'

interface Props {
  captura: Pick<CapturaLocal, 'id' | 'estado'>
  /** Nombre de la rutina, para el lector de pantalla. */
  nombre: string
  /** Después de descartar (por ejemplo, volver a Pendientes). */
  alDescartar?: () => void
}

/**
 * «Descartar» con confirmación para un borrador o una captura que el servidor rechazó. Borra la
 * captura y sus fotos del celular: no se envía. Las que están en la cola o enviadas no se descartan
 * (no se pierde nada que ya va en camino).
 */
export function DescartarCaptura({ captura, nombre, alDescartar }: Props) {
  const [confirmando, setConfirmando] = useState(false)
  const [descartando, setDescartando] = useState(false)
  const [fallo, setFallo] = useState(false)
  if (captura.estado !== 'borrador' && captura.estado !== 'error') return null

  const descartar = async () => {
    if (descartando) return
    setDescartando(true)
    setFallo(false)
    try {
      if (captura.estado === 'borrador') await descartarBorrador(captura.id)
      else await descartarConError(captura.id)
      alDescartar?.()
    } catch {
      setFallo(true)
      setDescartando(false)
    }
  }

  if (!confirmando) {
    return (
      <Boton variante="secundario" tamano="captura" ancho onClick={() => setConfirmando(true)}>
        <Icono nombre="cerrar" className="size-6" />
        Descartar
        <span className="sr-only">{` ${nombre}`}</span>
      </Boton>
    )
  }

  return (
    <div role="group" aria-label={`Descartar ${nombre}`} className="flex flex-col gap-2 rounded-xl border-2 border-granate bg-costal p-3">
      <p className="flex items-start gap-2 text-lg font-semibold text-granate">
        <Icono nombre="alertas" className="mt-0.5 size-6 shrink-0" />
        <span>¿Seguro? Se borra de tu celular con sus fotos y no se envía. No se puede deshacer.</span>
      </p>
      <Boton variante="peligro" tamano="captura" ancho disabled={descartando} onClick={descartar}>
        {descartando ? 'Descartando…' : 'Sí, descartar'}
      </Boton>
      <Boton variante="secundario" tamano="captura" ancho disabled={descartando} onClick={() => setConfirmando(false)}>
        No, conservarla
      </Boton>
      {fallo ? (
        <p role="alert" className="text-lg font-semibold text-granate">
          No pudimos descartarla. Inténtalo otra vez.
        </p>
      ) : null}
    </div>
  )
}

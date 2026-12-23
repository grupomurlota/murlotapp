import { useEffect, useId, useState } from 'react'
import { Boton } from '../../components/Boton'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { fechaConAnio } from '../../lib/dominio/fechas'
import type { EnvioCola, PayloadCajaLocal } from '../../lib/offline/db'
import { liberarUrlFoto, urlLocalFoto } from '../../lib/offline/fotos'
import { cuandoFue } from './formatoHora'

/** Foto del comprobante guardada en el celular. */
function Comprobante({ fotoId, concepto }: { fotoId: string; concepto: string }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    let activo = true
    urlLocalFoto(fotoId)
      .catch(() => null)
      .then((u) => {
        if (activo) setUrl(u)
      })
    return () => {
      activo = false
      liberarUrlFoto(fotoId)
    }
  }, [fotoId])
  if (url) return <img src={url} alt={`Comprobante de ${concepto}`} className="max-h-96 w-full rounded-xl border-2 border-tinta-2 object-contain" />
  return <p role="status">{url === null ? 'La foto del comprobante ya no está en este celular.' : 'Abriendo la foto…'}</p>
}

/**
 * Movimiento de caja chica que falta por enviar, de cualquier centro. No muestra el monto (solo se ve en
 * Caja chica). Un movimiento rechazado no se puede corregir ni descartar en el celular: se puede ver su
 * comprobante y se dice a quién pedir ayuda.
 */
export function MovimientoSinEnviar({ envio, centro }: { envio: EnvioCola; centro: string }) {
  const { movimiento, fotoId } = envio.payload as PayloadCajaLocal
  const [verFoto, setVerFoto] = useState(false)
  const idFoto = useId()
  const conError = envio.estado === 'error'
  return (
    <article className="flex flex-col gap-2 rounded-2xl bg-pulpa p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-titulo text-xl leading-tight font-semibold">{movimiento.concepto}</h3>
          <p className="text-base text-tinta-2">
            {centro} · {fechaConAnio(movimiento.fecha)}
          </p>
        </div>
        <Insignia estado={conError ? 'alerta' : 'pendiente'} texto={conError ? 'Con error' : envio.estado === 'enviando' ? 'Enviando…' : 'Pendiente'} />
      </div>
      <p>
        <span className="text-tinta-2">Guardado </span>
        {cuandoFue(envio.creadoEn)}
      </p>
      {conError ? (
        <>
          <p role="note" className="flex items-start gap-2 rounded-xl border-2 border-granate bg-costal p-3 text-granate">
            <Icono nombre="error" className="mt-0.5 size-6 shrink-0" />
            <span className="font-semibold">{envio.ultimoError ?? 'No se pudo enviar.'}</span>
          </p>
          <p>Sigue guardado. Enséñale este aviso y el comprobante a tu responsable o a Administración.</p>
          <Boton variante="secundario" tamano="captura" ancho aria-expanded={verFoto} aria-controls={idFoto} onClick={() => setVerFoto(!verFoto)}>
            <Icono nombre="camara" className="size-6" />
            {verFoto ? 'Ocultar comprobante' : 'Ver comprobante'}
            <span className="sr-only">{` de ${movimiento.concepto}`}</span>
          </Boton>
          <div id={idFoto}>{verFoto ? <Comprobante fotoId={fotoId} concepto={movimiento.concepto} /> : null}</div>
        </>
      ) : envio.ultimoError ? (
        <p className="text-tinta-2">{envio.ultimoError}</p>
      ) : null}
    </article>
  )
}

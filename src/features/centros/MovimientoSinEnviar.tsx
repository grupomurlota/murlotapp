import { useEffect, useId, useState } from 'react'
import { Boton } from '../../components/Boton'
import { FilaLista } from '../../components/FilaLista'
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
  if (url) return <img src={url} alt={`Comprobante de ${concepto}`} className="max-h-96 w-full bg-pulpa object-contain" />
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
    <FilaLista
      como="article"
      icono="efectivo"
      titulo={movimiento.concepto}
      nivel={3}
      detalle={`${centro} · ${fechaConAnio(movimiento.fecha)}`}
      masDetalle={
        <>
          {conError ? (
            <Insignia estado="alerta" icono="error" texto="Con error" />
          ) : (
            <span className="text-tinta">{envio.estado === 'enviando' ? 'Enviando…' : 'Por enviar'}</span>
          )}
          <span className="block">Guardado {cuandoFue(envio.creadoEn)}</span>
          {!conError && envio.ultimoError ? <span className="block">{envio.ultimoError}</span> : null}
        </>
      }
    >
      {conError ? (
        <div className="flex flex-col gap-3 text-lg leading-snug">
          <p className="font-semibold text-error">{envio.ultimoError ?? 'No se pudo enviar.'}</p>
          <p>Sigue guardado. Enséñale este aviso y el comprobante a tu responsable o a Administración.</p>
          <Boton variante="secundario" tamano="captura" ancho aria-expanded={verFoto} aria-controls={idFoto} onClick={() => setVerFoto(!verFoto)}>
            <Icono nombre="camara" className="size-6" />
            {verFoto ? 'Ocultar comprobante' : 'Ver comprobante'}
            <span className="sr-only">{` de ${movimiento.concepto}`}</span>
          </Boton>
          <div id={idFoto}>{verFoto ? <Comprobante fotoId={fotoId} concepto={movimiento.concepto} /> : null}</div>
        </div>
      ) : null}
    </FilaLista>
  )
}

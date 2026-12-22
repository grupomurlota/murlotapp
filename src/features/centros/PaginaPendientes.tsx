import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Insignia, type EstadoInsignia } from '../../components/Insignia'
import { plural } from '../../components/trenteraConteo'
import type { CatalogoCentro } from '../../lib/offline/cache'
import { esDe, listarBorradores, listarPendientes, reintentarAhora } from '../../lib/offline/cola'
import type { CapturaLocal, EstadoCaptura } from '../../lib/offline/db'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { cuandoFue } from './formatoHora'
import { useCatalogoCentro } from '../../lib/offline/useCatalogoCentro'
import { DescartarCaptura } from './captura/DescartarCaptura'
import { useCajaLocal } from '../../lib/offline/cajaChica'

interface Listas {
  pendientes: CapturaLocal[]
  borradores: CapturaLocal[]
  /** De otra persona que usó este celular: se envían cuando vuelva a entrar; aquí no se tocan. */
  deOtraPersona: CapturaLocal[]
}

/** Lo que falta por enviar, separando lo de quien tiene la sesión de lo de otras personas. */
function useCapturasSinEnviar(personaId: string | null): Listas | null {
  const [listas, setListas] = useState<Listas | null>(null)
  useEffect(() => {
    const quien = personaId ?? undefined
    const suscripcion = liveQuery(async () => {
      const pendientes = await listarPendientes()
      const borradores = await listarBorradores()
      return {
        pendientes: pendientes.filter((c) => esDe(c, quien)),
        borradores: borradores.filter((c) => esDe(c, quien)),
        deOtraPersona: [...pendientes, ...borradores].filter((c) => !esDe(c, quien)),
      }
    }).subscribe({
      next: setListas,
      error: () => setListas({ pendientes: [], borradores: [], deOtraPersona: [] }),
    })
    return () => suscripcion.unsubscribe()
  }, [personaId])
  return listas
}

/** Nombre de la rutina y lugar en palabras, con lo guardado en el celular (o el código si no está). */
function describir(c: CapturaLocal, catalogo: CatalogoCentro | null): { nombre: string; lugar: string | null } {
  const plantilla = catalogo?.plantillas.find((p) => p.id === c.plantillaId) ?? catalogo?.plantillas.find((p) => p.codigo === c.plantillaCodigo)
  const parvada = c.parvadaId ? catalogo?.parvadas.find((p) => p.id === c.parvadaId) : undefined
  const idArea = c.areaId ?? parvada?.area_id ?? null
  const area = idArea ? catalogo?.areas.find((a) => a.id === idArea) : undefined
  const lugar = [parvada?.codigo, area?.nombre].filter(Boolean).join(' · ')
  return { nombre: plantilla?.nombre ?? c.plantillaCodigo, lugar: lugar || null }
}

const INSIGNIA: Record<Exclude<EstadoCaptura, 'borrador' | 'enviada'>, { estado: EstadoInsignia; texto: string }> = {
  pendiente: { estado: 'pendiente', texto: 'Pendiente' },
  enviando: { estado: 'pendiente', texto: 'Enviando…' },
  error: { estado: 'alerta', texto: 'Con error' },
}

/** A dónde se va para seguir o corregir una captura: se abre con sus propios datos, de cualquier día. */
function rutaDe(c: CapturaLocal): string {
  return `/centros/capturas/${encodeURIComponent(c.id)}`
}

/**
 * Pendientes por enviar (RF-CEN-04, docs/05 «Confianza sin señal»): lo guardado en el celular que
 * aún no llega al servidor, con su estado, último intento y el botón «Reintentar». Los borradores
 * van aparte (no se envían hasta que los termines).
 */
export function PaginaPendientes() {
  const { centroActivo, sesion } = useSesion()
  const { catalogo } = useCatalogoCentro(centroActivo?.id ?? null)
  const listas = useCapturasSinEnviar(sesion?.user?.id ?? null)
  const enLinea = useEnLinea()
  const [reintentando, setReintentando] = useState(false)
  const caja = useCajaLocal(centroActivo?.id ?? null, sesion?.user?.id ?? null).filter((e) => e.estado !== 'enviado')

  if (!listas) return <Cargando texto="Leyendo lo guardado en tu celular…" />
  const { pendientes, borradores, deOtraPersona } = listas

  const reintentar = async () => {
    if (reintentando) return
    setReintentando(true)
    try {
      await reintentarAhora()
    } finally {
      setReintentando(false)
    }
  }

  return (
    <div className="flex flex-col gap-6 text-lg">
      {caja.length > 0 ? (
        <p className="flex flex-wrap items-center gap-3 rounded-xl bg-yema p-3 font-semibold text-yema-texto">
          <Icono nombre="pendiente" className="size-6 shrink-0" />
          <span className="flex-1">
            {plural(caja.length, 'movimiento de caja chica por enviar', 'movimientos de caja chica por enviar')}
            {caja.some((e) => e.estado === 'error') ? ' (alguno con error)' : ''}
          </span>
          <EnlaceBoton to="/centros/caja" variante="secundario">
            Ver caja chica
          </EnlaceBoton>
        </p>
      ) : null}
      {pendientes.length === 0 ? (
        <EstadoVacio nota="¡Todo enviado!" detalle="No tienes capturas esperando señal en este celular." />
      ) : (
        <section aria-labelledby="titulo-por-enviar" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="titulo-por-enviar" className="font-titulo text-2xl font-semibold">
              {plural(pendientes.length, 'captura por enviar', 'capturas por enviar')}
            </h2>
            <p className="text-tinta-2">
              {enLinea
                ? 'Se envían solas. Si alguna tiene error, revísala o toca Reintentar.'
                : 'No hay señal. Están guardadas en tu celular y se enviarán solas cuando vuelva.'}
            </p>
          </div>
          <Boton tamano="captura" ancho onClick={reintentar} disabled={reintentando}>
            <Icono nombre="reintentar" className="size-6" />
            {reintentando ? 'Reintentando…' : 'Reintentar'}
          </Boton>
          <ul className="flex flex-col gap-3">
            {pendientes.map((c) => {
              const { nombre, lugar } = describir(c, catalogo)
              const insignia = INSIGNIA[c.estado as keyof typeof INSIGNIA] ?? INSIGNIA.pendiente
              return (
                <li key={c.id}>
                  <article className="flex flex-col gap-2 rounded-2xl bg-pulpa p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h3 className="font-titulo text-xl font-semibold leading-tight">{nombre}</h3>
                        <p className="text-base text-tinta-2">{[c.plantillaCodigo, lugar].filter(Boolean).join(' · ')}</p>
                      </div>
                      <Insignia estado={insignia.estado} texto={insignia.texto} />
                    </div>
                    <p>
                      <span className="text-tinta-2">Capturada </span>
                      {cuandoFue(c.capturadoEn)}
                    </p>
                    {c.ultimoIntento ? (
                      <p>
                        <span className="text-tinta-2">Último intento: </span>
                        {cuandoFue(c.ultimoIntento)}
                      </p>
                    ) : (
                      <p className="text-tinta-2">Aún no se intenta enviar.</p>
                    )}
                    {c.estado === 'error' ? (
                      <>
                        <p role="note" className="flex items-start gap-2 rounded-xl border-2 border-granate bg-costal p-3 text-granate">
                          <Icono nombre="error" className="mt-0.5 size-6 shrink-0" />
                          <span className="font-semibold">{c.ultimoError ?? 'No se pudo enviar.'}</span>
                        </p>
                        <EnlaceBoton to={rutaDe(c)} variante="secundario" tamano="captura" ancho>
                          Abrir y revisar
                          <span className="sr-only">{` ${nombre}`}</span>
                        </EnlaceBoton>
                        <DescartarCaptura captura={c} nombre={nombre} />
                      </>
                    ) : c.ultimoError ? (
                      <p className="text-tinta-2">{c.ultimoError}</p>
                    ) : null}
                  </article>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {borradores.length > 0 ? (
        <section aria-labelledby="titulo-borradores" className="flex flex-col gap-3">
          <h2 id="titulo-borradores" className="font-titulo text-2xl font-semibold">
            En borrador
          </h2>
          <p className="text-tinta-2">Están guardados en tu celular, pero no se envían hasta que los termines.</p>
          <ul className="flex flex-col gap-3">
            {borradores.map((c) => {
              const { nombre, lugar } = describir(c, catalogo)
              return (
                <li key={c.id}>
                  <article className="flex flex-col gap-2 rounded-2xl bg-pulpa p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h3 className="font-titulo text-xl font-semibold leading-tight">{nombre}</h3>
                        <p className="text-base text-tinta-2">{[c.plantillaCodigo, lugar].filter(Boolean).join(' · ')}</p>
                      </div>
                      <Insignia estado="pendiente" texto="En borrador" />
                    </div>
                    <p>
                      <span className="text-tinta-2">Empezada </span>
                      {cuandoFue(c.capturadoEn)}
                    </p>
                    <EnlaceBoton to={rutaDe(c)} tamano="captura" ancho>
                      <Icono nombre="capturar" className="size-6" />
                      Seguir capturando
                      <span className="sr-only">{` ${nombre}`}</span>
                    </EnlaceBoton>
                    <DescartarCaptura captura={c} nombre={nombre} />
                  </article>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      {deOtraPersona.length > 0 ? (
        <section aria-labelledby="titulo-otra-persona" className="flex flex-col gap-3">
          <h2 id="titulo-otra-persona" className="font-titulo text-2xl font-semibold">
            De otra persona en este celular
          </h2>
          <p className="flex items-start gap-2 rounded-xl bg-pulpa p-3">
            <Icono nombre="pendiente" className="mt-0.5 size-6 shrink-0" />
            <span>
              {plural(deOtraPersona.length, 'captura espera', 'capturas esperan')} a que vuelva a entrar en este celular quien{' '}
              {deOtraPersona.length === 1 ? 'la capturó' : 'las capturó'}. Se envían con su sesión, no con la tuya.
            </span>
          </p>
          <ul className="flex flex-col gap-2">
            {deOtraPersona.map((c) => {
              const { nombre, lugar } = describir(c, catalogo)
              return (
                <li key={c.id} className="rounded-2xl bg-pulpa p-4">
                  <p className="font-semibold">{nombre}</p>
                  <p className="text-tinta-2">{[c.plantillaCodigo, lugar, `capturada ${cuandoFue(c.capturadoEn)}`].filter(Boolean).join(' · ')}</p>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

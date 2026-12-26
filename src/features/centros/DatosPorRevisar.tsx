import { useEffect, useRef, useState } from 'react'
import { liveQuery } from 'dexie'
import { Aviso } from '../../components/Aviso'
import { EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { ListaFilas } from '../../components/FilaLista'
import { diaYMes, type DatoPorRevisar } from '../../lib/dominio/datosPorRevisar'
import { encolarDatoRevisado, useDatosPorRevisar } from '../../lib/offline/datosRevisados'
import { db, esDe } from '../../lib/offline/db'
import type { EstadoOperacion, Operacion } from '../../lib/offline/operacion'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { FilaPorRevisar } from './FilaPorRevisar'
import { cuandoFue } from './formatoHora'

const SIN_DATOS: readonly DatoPorRevisar[] = []

/** De esas capturas, las que esta persona puede abrir en este celular. */
function useEnEsteCelular(datos: readonly DatoPorRevisar[], personaId: string | undefined): Set<string> {
  const ids = [...new Set(datos.map((d) => d.captura_id))].sort().join()
  const [hay, setHay] = useState<Set<string>>(new Set())
  useEffect(() => {
    const s = liveQuery(() => db.capturas.bulkGet(ids.split(','))).subscribe({
      next: (capturas) => setHay(new Set(capturas.flatMap((c) => (c && esDe(c, personaId) ? [c.id] : [])))),
      error: () => setHay(new Set()),
    })
    return () => s.unsubscribe()
  }, [ids, personaId])
  return hay
}

/**
 * Números que se repiten o que no cuadran en los últimos 14 días (RF-CEN-07). Se ve y se aclara sin señal. Corregir es
 * abrir la captura en el celular que la tiene; aquí no hay otra forma. Sin nada que revisar lo dice sin celebrar: abajo, en
 * «Datos distintos», puede haber algo.
 */
export function DatosPorRevisar({ operacion, descarga }: { operacion: Operacion | null; descarga: Pick<EstadoOperacion, 'sincronizando' | 'error'> }) {
  const { sesion, persona } = useSesion()
  const personaId = sesion?.user?.id ?? persona?.id
  const enLinea = useEnLinea()
  const datos = operacion?.porRevisar ?? SIN_DATOS
  const grupos = useDatosPorRevisar(datos)
  const enCelular = useEnEsteCelular(datos, personaId)
  const [abierta, setAbierta] = useState<string | null>(null)
  const [listo, setListo] = useState<{ sinSenal: boolean } | null>(null)
  const aviso = useRef<HTMLDivElement>(null)
  // El renglón desaparece al guardar: el foco pasa a la confirmación.
  useEffect(() => aviso.current?.focus(), [listo])
  if (!operacion || !grupos) return <Cargando texto="Leyendo lo guardado en tu celular…" />

  return (
    <div className="flex flex-col gap-4">
      {listo ? (
        <div ref={aviso} tabIndex={-1} className="scroll-mt-2 focus:outline-none">
          <Aviso tipo="exito" tamano="captura" titulo={listo.sinSenal ? 'Listo. Se envía sola al volver la señal.' : 'Listo. Ya no vuelve a salir.'} onCerrar={() => setListo(null)} />
        </div>
      ) : null}
      {grupos.length > 0 ? (
        <>
          <p className="text-lg leading-snug">Pueden estar bien. Solo échales un ojo.</p>
          <ListaFilas fuerte aria-label="Datos por revisar">
            {grupos.map((g) => {
              const clave = g[0].clave
              const suyas = g.filter((d) => enCelular.has(d.captura_id))
              return (
                <FilaPorRevisar
                  key={clave}
                  grupo={g}
                  nivel={2}
                  abierta={abierta === clave}
                  alAbrir={() => {
                    setAbierta(clave)
                    setListo(null)
                  }}
                  alCancelar={() => setAbierta(null)}
                  alGuardar={async (motivo) => {
                    try {
                      await encolarDatoRevisado(g, motivo, personaId ?? null)
                    } catch {
                      return 'No se pudo guardar en tu celular. Inténtalo de nuevo.'
                    }
                    setAbierta(null)
                    setListo({ sinSenal: !enLinea })
                    return null
                  }}
                >
                  {suyas.map((d) => (
                    <EnlaceBoton key={d.clave} to={`/centros/capturas/${d.captura_id}`} variante="enlace" tamano="captura">
                      {g.length === 1 ? 'Abrir captura' : `Abrir la del ${diaYMes(d.hasta)}`}
                    </EnlaceBoton>
                  ))}
                  {suyas.length < g.length ? <p className="text-base leading-snug">Si hay que corregirlo, hazlo en el celular donde se capturó.</p> : null}
                </FilaPorRevisar>
              )
            })}
          </ListaFilas>
        </>
      ) : descarga.sincronizando ? (
        <Cargando texto="Buscando números por revisar…" />
      ) : (
        <p className="text-lg leading-snug">
          {operacion.porRevisar === null
            ? enLinea
              ? 'No se pudo leer si hay números por revisar. Vuelve a abrir esta pantalla más tarde.'
              : 'Con señal verás si hay números por revisar.'
            : !enLinea || descarga.error
              ? `Ningún número por revisar en lo guardado en tu celular, ${cuandoFue(operacion.sincronizadoEn)}. Con señal se actualiza.`
              : 'Ningún número se repite ni deja de cuadrar.'}
        </p>
      )}
    </div>
  )
}

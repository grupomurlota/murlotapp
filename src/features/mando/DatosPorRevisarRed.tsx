import { useEffect, useRef, useState } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Insignia } from '../../components/Insignia'
import { describirPorRevisar } from '../../lib/dominio/datosPorRevisar'
import { fechaCorta } from '../../lib/dominio/fechas'
import { filaDeRevision } from '../../lib/offline/datosRevisados'
import { DIAS_CONSERVAR_ENVIADAS } from '../../lib/offline/sincronizar'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { FilaPorRevisar } from '../centros/FilaPorRevisar'
import { Plegable } from './Plegable'
import type { DatosPorRevisarDeLaRed } from './useDatosPorRevisarRed'

/**
 * Datos por revisar de la red (RF-CEN-07), al final de Alertas. No son alertas: no suman en su cuenta y aquí nada es
 * amarillo. Se aclaran con señal.
 */
export function DatosPorRevisarRed({ revision, centros }: { revision: DatosPorRevisarDeLaRed; centros: ReadonlyMap<string, string> }) {
  const { cliente } = useSesion()
  const { pendientes, aclarados, nombres } = revision
  const [abierta, setAbierta] = useState<string | null>(null)
  const [verAclarados, setVerAclarados] = useState(false)
  /** Lo recién aclarado. `quedo`: el motivo que ya estaba guardado, si no es el último que se escribió. */
  const [listo, setListo] = useState<{ quedo?: string } | null>(null)
  const aviso = useRef<HTMLDivElement>(null)
  useEffect(() => aviso.current?.focus(), [listo])
  // El id de cada «Está bien así» que no se ha confirmado: si se perdió la respuesta, al reintentar no se guarda dos veces
  // y vale el primer motivo que llegó; si no es el que se acaba de escribir, se dice cuál quedó.
  const intentos = useRef(new Map<string, string>())
  if (!revision.hay) return null
  const centroDe = (id: string) => centros.get(id) ?? 'Un centro'

  return (
    <Plegable
      titulo="Datos por revisar"
      resumen="Números que se repiten o que no cuadran. No son alertas."
      insignia={pendientes.length > 0 ? <Insignia estado="pendiente" texto={`${pendientes.length} por revisar`} /> : undefined}
    >
      <div className="flex flex-col items-start gap-4 pb-4">
        {listo ? (
          <div ref={aviso} tabIndex={-1} className="w-full scroll-mt-2 focus:outline-none">
            <Aviso tipo="exito" titulo="Listo. Ya no vuelve a salir." onCerrar={() => setListo(null)}>
              {listo.quedo ? `Tu primer intento sí se había guardado. Quedó este motivo: «${listo.quedo}».` : null}
            </Aviso>
          </div>
        ) : null}
        {revision.fallo ? (
          <Aviso
            tipo="atencion"
            titulo="No se pudieron leer los datos por revisar"
            accion={
              <Boton variante="enlace" onClick={revision.recargar} ocupado={revision.actualizando} textoOcupado="Leyendo…">
                Reintentar
              </Boton>
            }
          />
        ) : (
          <p className="text-base text-tinta-2">
            {pendientes.length > 0 ? 'Números que se repiten o que no cuadran. No son alertas y pueden estar bien.' : 'Todo en orden: ningún número se repite ni deja de cuadrar.'}
          </p>
        )}
        {pendientes.length > 0 ? (
          <p className="max-w-prose text-base">
            Si un número está mal, avisa al responsable del centro: lo corrige quien lo capturó, en el mismo celular y hasta {DIAS_CONSERVAR_ENVIADAS} días después de enviarlo. Al
            corregirlo se quita de aquí. Si está bien, di por qué.
          </p>
        ) : null}
        {pendientes.length > 0 ? (
          <ListaFilas aria-label="Datos por revisar" className="w-full">
            {pendientes.map((g) => {
              const clave = g[0].clave
              return (
                <FilaPorRevisar
                  key={clave}
                  grupo={g}
                  centro={centroDe(g[0].centro_id)}
                  nivel={3}
                  enMando
                  abierta={abierta === clave}
                  alAbrir={() => {
                    setAbierta(clave)
                    setListo(null)
                  }}
                  alCancelar={() => setAbierta(null)}
                  alGuardar={async (motivo) => {
                    const claves = g.map((d) => d.clave)
                    const anterior = intentos.current.get(claves.join())
                    const fila = filaDeRevision(g, motivo, anterior)
                    intentos.current.set(claves.join(), fila.id)
                    const tabla = () => cliente!.from('datos_revisados')
                    let { error } = await tabla().upsert(fila, { onConflict: 'id', ignoreDuplicates: true })
                    let quedo = fila.motivo
                    if (!error && anterior) {
                      const guardada = await tabla().select('motivo').eq('id', fila.id).maybeSingle()
                      error = guardada.error
                      quedo = (guardada.data as { motivo: string } | null)?.motivo ?? quedo
                    }
                    if (error) return error.code === '42501' ? 'No tienes permiso para revisar este dato.' : 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.'
                    intentos.current.delete(claves.join())
                    setAbierta(null)
                    setListo(quedo === fila.motivo ? {} : { quedo })
                    revision.aclarar(claves)
                    return null
                  }}
                />
              )
            })}
          </ListaFilas>
        ) : null}
        {aclarados.length > 0 ? (
          <>
            <Boton variante="enlace" aria-expanded={verAclarados} onClick={() => setVerAclarados((v) => !v)}>
              {verAclarados ? 'Ocultar los aclarados' : 'Ver los aclarados'}
            </Boton>
            {verAclarados ? (
              <ListaFilas aria-label="Aclarados" className="w-full">
                {aclarados.map((g) => {
                  const [d] = g
                  const quien = d.revisado_por ? nombres.get(d.revisado_por) : undefined
                  return (
                    <FilaLista
                      key={d.clave}
                      nivel={3}
                      titulo={`${centroDe(d.centro_id)}. ${describirPorRevisar(g).titulo}`}
                      detalle={d.motivo}
                      masDetalle={`${quien ? `Lo revisó ${quien}` : 'Se revisó'} el ${fechaCorta(fechaHoyMexico(new Date(d.revisado_en!)))}`}
                    />
                  )
                })}
              </ListaFilas>
            ) : null}
          </>
        ) : null}
      </div>
    </Plegable>
  )
}

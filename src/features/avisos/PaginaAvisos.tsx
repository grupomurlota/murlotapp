import { useEffect, useEffectEvent, useState } from 'react'
import { Navigate } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import type { NombreIcono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { esNuevo, type AvisoApp } from '../../lib/dominio/avisos'
import { nombreCentro } from '../../lib/nombreCentro'
import { useAvisos } from '../../lib/offline/avisos'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import type { Espacio } from '../../lib/supabase/roles'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { cuandoFue } from '../centros/formatoHora'
import { DatosDeLas } from '../mando/DatosDeLas'
import { haceDias } from '../mando/gruposAlertas'

const ICONOS: Record<string, NombreIcono> = {
  alerta: 'alertas',
  alerta_critica: 'alertas',
  informe_por_firmar: 'reportes',
  informe_firmado: 'reportes',
  informe_sin_firmar: 'reportes',
  datos_distintos: 'cambiar',
  nombres_por_ligar: 'inventario',
}

/** Avisos (RF-AVI-01), en Centros y en Mando: lo nuevo, lo anterior y a dónde ir. Al verla se marcan como vistos. */
export function PaginaAvisos({ espacio }: { espacio: Espacio }) {
  const { de, bandeja, cargando, disponible, error, actualizar, actualizando } = useAvisos()
  const enLinea = useEnLinea()
  if (!disponible) return <Navigate to={espacio === 'centros' ? '/centros/hoy' : '/mando/red'} replace />
  if (cargando) return <Cargando texto="Abriendo tus avisos…" />
  if (bandeja) return <Lista key={de} espacio={espacio} />
  return enLinea && error ? (
    <EstadoVacio
      nota="No pudimos leer tus avisos"
      detalle="Revisa tu conexión e inténtalo de nuevo."
      accion={
        <Boton tamano={espacio === 'centros' ? 'captura' : 'normal'} onClick={actualizar} ocupado={actualizando} textoOcupado="Leyendo…">
          Reintentar
        </Boton>
      }
    />
  ) : (
    <EstadoVacio nota="Necesitas señal una vez para ver tus avisos" detalle="Después los puedes ver sin señal." />
  )
}

function Lista({ espacio }: { espacio: Espacio }) {
  const { bandeja, visto, nuevos, descargadoEn, actualizando, error, actualizar, marcarVistos } = useAvisos()
  const enLinea = useEnLinea()
  // Lo que era nuevo al abrir se queda en «Nuevos» mientras la página siga abierta, aunque ya cuente como visto.
  const [vistoAlAbrir] = useState(visto)
  const alAbrir = useEffectEvent(() => {
    if (enLinea && !actualizando) actualizar()
  })
  useEffect(() => alAbrir(), [])
  const hayNuevos = nuevos.length > 0
  const calculado = bandeja?.calculado_en
  const marcar = useEffectEvent(marcarVistos)
  useEffect(() => {
    if (hayNuevos) marcar()
  }, [hayNuevos, calculado])
  if (!bandeja || !descargadoEn) return null

  const lista = bandeja.avisos.filter((a) => esNuevo(a, vistoAlAbrir))
  const anteriores = bandeja.avisos.filter((a) => !esNuevo(a, vistoAlAbrir))
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <div className="flex flex-col gap-3 empty:hidden">
        {espacio === 'mando' ? (
          <DatosDeLas leido={descargadoEn} actualizando={actualizando} fallo={error} alActualizar={actualizar} />
        ) : !enLinea ? (
          <Aviso tipo="info" icono="sinSenal" titulo={`Esta lista es de ${cuandoFue(descargadoEn)}`} tamano="captura">
            Al volver la señal se actualiza sola.
          </Aviso>
        ) : error ? (
          <Aviso
            tipo="error"
            titulo="No se pudo actualizar"
            tamano="captura"
            accion={
              <Boton variante="enlace" onClick={actualizar}>
                Reintentar
              </Boton>
            }
          >
            Esta lista es de {cuandoFue(descargadoEn)}.
          </Aviso>
        ) : null}
        {bandeja.faltaron.length > 0 ? (
          <Aviso tipo="atencion" titulo="Puede faltar algún aviso">
            Una parte de la lista no se pudo leer. Lo demás está completo.
          </Aviso>
        ) : null}
      </div>
      {bandeja.avisos.length === 0 ? (
        <EstadoVacio vacia nota="No hay avisos" detalle="Aquí aparece lo que pasó en los últimos 14 días." />
      ) : (
        <>
          <Seccion titulo="Nuevos">
            {lista.length > 0 ? <Renglones avisos={lista} espacio={espacio} /> : <p className="text-lg text-tinta-2">No hay avisos nuevos.</p>}
          </Seccion>
          {anteriores.length > 0 ? (
            <Seccion titulo="Anteriores" detalle="De los últimos 14 días">
              <Renglones avisos={anteriores} espacio={espacio} />
            </Seccion>
          ) : null}
        </>
      )}
    </div>
  )
}

function Renglones({ avisos, espacio }: { avisos: AvisoApp[]; espacio: Espacio }) {
  const hoy = fechaHoyMexico()
  return (
    <ListaFilas>
      {avisos.map((a) => {
        const cuando = haceDias(fechaHoyMexico(new Date(a.fecha)), hoy)
        // En Centros todo es del mismo centro.
        const donde = espacio === 'mando' && a.centro ? `${nombreCentro(a.centro)}, ${cuando}` : cuando.charAt(0).toUpperCase() + cuando.slice(1)
        return (
          <FilaLista
            key={a.id}
            a={a.ruta}
            icono={ICONOS[a.tipo] ?? 'lista'}
            titulo={a.titulo}
            detalle={a.detalle.replace(/ %/g, '\u00a0%')}
            masDetalle={donde}
            tono={a.critico ? 'error' : 'normal'}
          />
        )
      })}
    </ListaFilas>
  )
}

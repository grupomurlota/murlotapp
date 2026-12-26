import { useCallback, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { ListaFilas } from '../../components/FilaLista'
import { DIAS_VISITAS, type VisitaCentro } from '../../lib/dominio/visitasCentro'
import { sumarDiasFecha } from '../../lib/dominio/fechas'
import { siExiste } from '../../lib/offline/operacion'
import { COLUMNAS_VISITA, leerDiasOtraGranja } from '../../lib/offline/visitasCentro'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { FilaVisita } from '../centros/FilaVisita'
import { Plegable } from './Plegable'
import { useLectura } from './useDatosMando'

/** Las más antiguas llegan de a tantas. */
const PAGINA = 50

const ordenadas = (cliente: SupabaseClient, centroId: string) =>
  cliente.from('v_visitas_centro').select(COLUMNAS_VISITA).eq('centro_id', centroId).order('entro_en', { ascending: false }).order('id')

async function recientes(cliente: SupabaseClient, centroId: string, corte: string): Promise<VisitaCentro[]> {
  const { data, error } = await ordenadas(cliente, centroId).gte('entro_en', corte)
  if (error) throw error
  return data as unknown as VisitaCentro[]
}

/** Visitas a un centro (RF-CEN-19), para el MVZ y Dirección. Solo se leen, con señal. Con `key` por centro. */
export function VisitasDeCentro({ centroId, hoy }: { centroId: string; hoy: string }) {
  const { cliente } = useSesion()
  const corte = `${sumarDiasFecha(hoy, -DIAS_VISITAS)}T06:00:00Z`
  const cargar = useCallback(
    async (c: SupabaseClient) => {
      const [visitas, pide] = await Promise.all([siExiste<VisitaCentro[] | null>(recientes(c, centroId, corte), null), siExiste(leerDiasOtraGranja(c), null)])
      return visitas && { visitas, pide }
    },
    [centroId, corte],
  )
  const { carga, recargar, actualizando } = useLectura(cargar)
  const [antiguas, setAntiguas] = useState<VisitaCentro[]>([])
  const [hayMas, setHayMas] = useState(true)
  const [leyendo, setLeyendo] = useState(false)
  const [error, setError] = useState(false)
  if (carga.estado === 'cargando' || (carga.estado === 'listo' && !carga.datos)) return null

  const verMas = async () => {
    setLeyendo(true)
    setError(false)
    const { data, error: fallo } = await ordenadas(cliente!, centroId)
      .lt('entro_en', corte)
      .range(antiguas.length, antiguas.length + PAGINA - 1)
    setLeyendo(false)
    if (fallo) return setError(true)
    setAntiguas((a) => [...a, ...(data as unknown as VisitaCentro[])])
    setHayMas(data.length === PAGINA)
  }

  const datos = carga.estado === 'listo' ? carga.datos : null
  const todas = [...(datos?.visitas ?? []), ...antiguas]
  return (
    <Plegable titulo="Visitas al centro" resumen="Quién entró y si se desinfectó.">
      <div className="flex flex-col items-start gap-3 pb-4">
        {datos ? (
          <>
            <p className="text-base text-tinta-2">{datos.visitas.length > 0 ? `Últimos ${DIAS_VISITAS} días.` : `Sin visitas registradas en los últimos ${DIAS_VISITAS} días.`}</p>
            {todas.length > 0 ? (
              <ListaFilas aria-label="Visitas" className="w-full">
                {todas.map((v) => (
                  <FilaVisita key={v.id} visita={v} hoy={hoy} pide={datos.pide} />
                ))}
              </ListaFilas>
            ) : null}
            {hayMas ? (
              <Boton variante="enlace" ocupado={leyendo} textoOcupado="Leyendo…" onClick={() => void verMas()}>
                Ver más antiguas
              </Boton>
            ) : null}
            <p role="status" className="text-base empty:hidden">
              {error ? 'No se pudieron leer. Inténtalo de nuevo.' : hayMas ? '' : 'No hay más antiguas.'}
            </p>
          </>
        ) : (
          <>
            <p className="text-base">No se pudieron leer las visitas.</p>
            <Boton variante="enlace" ocupado={actualizando} textoOcupado="Leyendo…" onClick={recargar}>
              Reintentar
            </Boton>
          </>
        )}
      </div>
    </Plegable>
  )
}

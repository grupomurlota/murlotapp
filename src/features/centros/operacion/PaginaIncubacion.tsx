import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Boton, EnlaceBoton } from '../../../components/Boton'
import { EstadoVacio } from '../../../components/EstadoVacio'
import { Icono } from '../../../components/Icono'
import { Insignia } from '../../../components/Insignia'
import { Tarjeta } from '../../../components/Tarjeta'
import { diasEntreFechas, fechaCorta } from '../../../lib/dominio/fechas'
import { guardarBorrador, leerCapturaLocal } from '../../../lib/offline/cola'
import type { LoteIncubacion } from '../../../lib/offline/operacion'
import { tieneAlgunRol } from '../../../lib/supabase/roles'
import { useSesion } from '../../../lib/supabase/sesionContexto'
import { urlCaptura } from '../captura/logica'
import { numero, numero1 } from './formato'
import { useOperacionActiva } from './useOperacionActiva'

const ROLES_INCUBACION = ['responsable_centro', 'campo'] as const

const ESTADO: Record<LoteIncubacion['estado'], string> = {
  cargado: 'En incubadora',
  en_nacedora: 'En nacedora',
  eclosionado: 'Eclosionado',
}

/**
 * Lotes de incubación (RF-CEN-11). Cada lote es una sola captura de R-04 que se completa en tres
 * momentos: carga, paso a nacedora y eclosión. «Pasar a nacedora» y «Registrar eclosión» abren esa
 * misma captura (mismo id): el servidor la junta por campo, nunca crea otro lote.
 */
export function PaginaIncubacion() {
  const { catalogo, centro, aviso, operacion, hoy } = useOperacionActiva()
  const { roles, sesion } = useSesion()
  const navegar = useNavigate()
  const [abriendo, setAbriendo] = useState<string | null>(null)
  if (aviso || !catalogo || !centro) return <>{aviso}</>
  const tieneIncubacion = catalogo.modulos.some((m) => m.tipo === 'incubacion' && m.activo)
  if (!tieneIncubacion) return <EstadoVacio nota="Este centro no tiene incubación" />
  const captura = tieneAlgunRol(roles, ROLES_INCUBACION)
  const plantilla = catalogo.plantillas.find((p) => p.codigo === 'R-04')
  const areas = new Map(catalogo.areas.map((a) => [a.id, a.nombre]))
  const lotes = operacion?.lotes ?? []
  const activos = lotes.filter((l) => l.estado !== 'eclosionado')
  const cerrados = lotes.filter((l) => l.estado === 'eclosionado').slice(0, 12)

  /** Abre el lote para completarlo: lo pone como borrador en el celular con lo que ya tiene el servidor. */
  const continuar = async (lote: LoteIncubacion) => {
    if (!plantilla) return
    setAbriendo(lote.id)
    try {
      const local = await leerCapturaLocal(lote.id)
      // Si en este celular hay una versión sin enviar del lote, se retoma esa.
      if (!local || (local.estado !== 'borrador' && local.estado !== 'error' && local.estado !== 'pendiente')) {
        await guardarBorrador({
          id: lote.id,
          tareaId: null,
          centroId: centro.id,
          plantillaId: plantilla.id,
          plantillaVersion: plantilla.version,
          plantillaCodigo: 'R-04',
          fecha: lote.fecha,
          areaId: null,
          parvadaId: null,
          datos: lote.datos,
          // Sin marcas: solo viaja lo que cambies ahora; lo demás se queda como está en el servidor.
          camposActualizadosEn: {},
          fotoIds: [],
          autorId: sesion?.user?.id ?? null,
          capturadoEn: new Date().toISOString(),
        })
      }
      navegar(`/centros/capturas/${lote.id}`)
    } finally {
      setAbriendo(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {captura ? (
        <EnlaceBoton to={urlCaptura('R-04')} tamano="captura" ancho>
          <Icono nombre="sumar" className="size-6" />
          Nueva carga
        </EnlaceBoton>
      ) : null}
      <Tarjeta titulo="Lotes en proceso">
        {activos.length === 0 ? (
          <p className="text-base text-tinta-2">No hay lotes en incubadora ni en nacedora.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-costal">
            {activos.map((l) => {
              const dias = l.fecha_ingreso ? diasEntreFechas(l.fecha_ingreso, hoy) : null
              return (
                <li key={l.id} className="flex flex-col gap-2 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-titulo text-lg font-semibold">Carga del {fechaCorta(l.fecha_ingreso ?? l.fecha)}</p>
                      <p className="text-base text-tinta-2">
                        {numero(l.huevos_ingresados)} huevos · {l.estado === 'en_nacedora' ? (areas.get(l.nacedora_area_id ?? '') ?? 'Nacedora') : (areas.get(l.incubadora_area_id ?? '') ?? 'Incubadora')}
                        {dias !== null ? ` · día ${dias}` : ''}
                      </p>
                    </div>
                    <Insignia estado="pendiente" texto={ESTADO[l.estado]} />
                  </div>
                  {captura ? (
                    <Boton variante="secundario" tamano="captura" ancho disabled={abriendo === l.id} onClick={() => void continuar(l)}>
                      <Icono nombre="siguiente" className="size-5" />
                      {l.estado === 'cargado' ? 'Pasar a nacedora' : 'Registrar eclosión'}
                    </Boton>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </Tarjeta>
      <Tarjeta titulo="Lotes eclosionados">
        {cerrados.length === 0 ? (
          <p className="text-base text-tinta-2">Aún no hay lotes eclosionados.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-costal">
            {cerrados.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-base">
                <span>
                  <span className="font-semibold">Carga del {fechaCorta(l.fecha_ingreso ?? l.fecha)}</span> · {numero(l.nacidos_vivos)} vivos de {numero(l.huevos_ingresados)}
                </span>
                <span className="font-titulo text-lg font-semibold">{numero1(l.porcentaje_nacimiento)} %</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-base text-tinta-2">% de nacimiento sobre huevos ingresados.</p>
      </Tarjeta>
    </div>
  )
}

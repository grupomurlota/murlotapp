import { useEffect, useState } from 'react'
import { FotoEvidencia } from '../../components/FotoEvidencia'
import { SinCortar } from '../../components/SinCortar'
import { fechaCorta } from '../../lib/dominio/fechas'
import { nombreEstado, type CambioIncidencia, type Incidencia } from '../../lib/dominio/incidencias'
import { NOMBRE_LE_TOCA } from '../../lib/dominio/textosIncidencias'
import { siExiste } from '../../lib/offline/operacion'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { cargarHistoria, type CambioConNombre } from './usePendientesRed'

interface Props {
  pendiente: Incidencia
  area: string | undefined
  /** El renglón recorta los textos largos: aquí va completo. */
  textoCompleto: boolean
  /** Lo recién guardado, mientras no llega en la historia. */
  recientes: CambioIncidencia[]
  /** Cambia con cada lectura de la página: la historia se lee otra vez. */
  version: string
}

/** Lo que se sabe de un pendiente: sus datos, la foto y lo que se ha hecho. */
export function DetallePendiente({ pendiente: p, area, textoCompleto, recientes, version }: Props) {
  const { cliente } = useSesion()
  const [historia, setHistoria] = useState<CambioConNombre[] | null>(null)
  const [fallo, setFallo] = useState(false)
  useEffect(() => {
    if (!cliente) return
    let vigente = true
    siExiste(cargarHistoria(cliente, p.id), []).then(
      (h) => {
        if (!vigente) return
        setHistoria(h)
        setFallo(false)
      },
      () => {
        if (vigente) setFallo(true)
      },
    )
    return () => {
      vigente = false
    }
  }, [cliente, p.id, version])

  const leidos = new Set((historia ?? []).map((c) => c.id))
  const cambios: CambioConNombre[] = [
    ...recientes.filter((c) => c.incidencia_id === p.id && !leidos.has(c.id)).map((c) => ({ ...c, nombre: null })).reverse(),
    ...(historia ?? []),
  ]
  const datos = [
    ['Cantidad', p.cantidad],
    ['Área', area],
    ['Para cuándo', p.para_el ? fechaCorta(p.para_el) : null],
    ['Se anotó', fechaCorta(p.abierta_el)],
    ['Se cerró', p.cerrada_el ? fechaCorta(p.cerrada_el) : null],
  ].filter((d): d is [string, string] => Boolean(d[1]))

  return (
    <div className="flex max-w-2xl flex-col gap-3 text-base">
      {textoCompleto ? <p className="wrap-anywhere whitespace-pre-line">{p.texto}</p> : null}
      <dl className="flex flex-wrap gap-x-6 gap-y-1">
        {datos.map(([nombre, valor]) => (
          <div key={nombre} className="flex flex-wrap gap-x-1.5">
            <dt className="text-tinta-2">{nombre}:</dt>
            <dd className="font-bold wrap-anywhere">{valor}</dd>
          </div>
        ))}
      </dl>
      {p.foto_ruta ? <FotoEvidencia ruta={p.foto_ruta} alt={`Foto de ${p.texto}`} cargar /> : null}
      {cambios.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h3 className="font-sans text-base font-bold text-tinta">Lo que se ha hecho</h3>
          <ul role="list" className="flex flex-col gap-2">
            {cambios.map((c) => (
              <li key={c.id} className="border-l-4 border-linea pl-3 wrap-anywhere">
                <span className="font-bold">{fechaCorta(fechaHoyMexico(new Date(c.hecho_en)))}</span>: <SinCortar>{resumenCambio(p, c)}</SinCortar>
                {c.nombre ? <span className="text-tinta-2"> ({c.nombre})</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {fallo ? <p className="text-tinta-2">No se pudo leer lo que se ha hecho. Toca «Actualizar» para intentarlo otra vez.</p> : null}
    </div>
  )
}

/** «En camino. Le toca a: Logística. Sale el lunes». */
function resumenCambio(p: Incidencia, c: CambioIncidencia): string {
  return [
    c.estado ? nombreEstado(p.categoria, c.estado) : null,
    c.prioridad ? (c.prioridad === 'urgente' ? 'Urgente' : 'Ya no es urgente') : null,
    c.le_toca_a ? `Le toca a: ${NOMBRE_LE_TOCA[c.le_toca_a]}` : null,
    c.nota?.replace(/\.$/, '') ?? null,
  ]
    .filter(Boolean)
    .join('. ')
    .concat('.')
}

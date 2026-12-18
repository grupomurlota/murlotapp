import { useParams } from 'react-router'
import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Tarjeta } from '../../components/Tarjeta'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { buscarPlantilla, buscarRutinaDeHoy, ETIQUETA_TIPO_CAMPO, type PlantillaVista } from './rutinasCentro'
import { useCatalogoActivo } from './useCatalogoActivo'

const TEXTO_FOTO: Record<PlantillaVista['foto'], string> = {
  no: 'Sin foto',
  opcional: 'Foto opcional',
  obligatoria: 'Foto obligatoria',
}

/**
 * Vista previa de solo lectura de una plantilla: qué campos pedirá la captura.
 * SUPUESTO: la captura real (formulario, cola sin señal, fotos) la pone el bloque 2 en estas mismas rutas.
 */
function VistaPrevia({ plantilla, lugar, volverA, volverTexto }: {
  plantilla: PlantillaVista
  lugar?: string | null
  volverA: string
  volverTexto: string
}) {
  return (
    <div className="flex flex-col gap-4 text-lg">
      <div>
        <h2 className="font-titulo text-3xl font-extrabold leading-tight">{plantilla.nombre}</h2>
        <p className="text-base text-tinta-2">
          {[plantilla.codigo, `versión ${plantilla.version}`, lugar].filter(Boolean).join(' · ')}
        </p>
      </div>

      <div
        role="note"
        className="flex items-start gap-2 rounded-xl border-2 border-yema bg-costal p-3 text-lg text-tinta"
      >
        <Icono nombre="pendiente" className="mt-0.5 size-6 shrink-0" />
        <p>La captura llega en la siguiente versión. Por ahora puedes ver qué te pedirá.</p>
      </div>

      <Tarjeta titulo="Lo que vas a capturar">
        {plantilla.campos.length === 0 ? (
          <p className="text-lg text-tinta-2">Esta rutina aún no tiene campos definidos.</p>
        ) : (
          <ol className="flex flex-col divide-y divide-costal">
            {plantilla.campos.map((c) => (
              <li key={c.id} className="flex flex-col gap-0.5 py-2">
                <span className="font-semibold">
                  {c.etiqueta}
                  {c.obligatorio ? <span className="font-normal text-tinta-2"> (obligatorio)</span> : null}
                </span>
                <span className="text-base text-tinta-2">
                  {[ETIQUETA_TIPO_CAMPO[c.tipo] ?? c.tipo, c.unidad, c.opciones?.length ? c.opciones.map((o) => (typeof o === 'string' ? o : o.etiqueta)).join(', ') : null]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {c.ayuda ? <span className="text-base text-tinta-2">{c.ayuda}</span> : null}
              </li>
            ))}
          </ol>
        )}
      </Tarjeta>

      <dl className="grid grid-cols-1 gap-2 text-base">
        <div className="flex gap-2">
          <dt className="text-tinta-2">Evidencia:</dt>
          <dd className="font-semibold">{TEXTO_FOTO[plantilla.foto]}</dd>
        </div>
        {plantilla.sop ? (
          <div className="flex gap-2">
            <dt className="text-tinta-2">Procedimiento:</dt>
            <dd className="font-semibold">{plantilla.sop}</dd>
          </div>
        ) : null}
      </dl>

      <EnlaceBoton to={volverA} variante="secundario" tamano="captura" ancho>
        {volverTexto}
      </EnlaceBoton>
    </div>
  )
}

/** /centros/capturar/:tareaId — una rutina de hoy. */
export function PaginaCapturaTarea() {
  const { tareaId } = useParams()
  const { centro, catalogo, aviso } = useCatalogoActivo()
  const { roles } = useSesion()
  if (aviso || !catalogo || !centro) return <>{aviso}</>
  const rutina = tareaId ? buscarRutinaDeHoy(catalogo, centro, fechaHoyMexico(), tareaId, roles) : null
  if (!rutina) {
    return (
      <EstadoVacio
        nota="Esta rutina ya no está en tu lista de hoy"
        accion={
          <EnlaceBoton to="/centros/hoy" tamano="captura">
            Volver a Hoy
          </EnlaceBoton>
        }
      />
    )
  }
  return <VistaPrevia plantilla={rutina.plantilla} lugar={rutina.lugar} volverA="/centros/hoy" volverTexto="Volver a Hoy" />
}

/** /centros/capturar/nueva/:codigo — una rutina por evento. */
export function PaginaCapturaNueva() {
  const { codigo } = useParams()
  const { centro, catalogo, aviso } = useCatalogoActivo()
  if (aviso || !catalogo || !centro) return <>{aviso}</>
  const plantilla = codigo ? buscarPlantilla(catalogo, centro, codigo) : null
  if (!plantilla) {
    return (
      <EstadoVacio
        nota="No encontramos esta rutina para tu centro"
        accion={
          <EnlaceBoton to="/centros/capturar" tamano="captura">
            Volver a Capturar
          </EnlaceBoton>
        }
      />
    )
  }
  return <VistaPrevia plantilla={plantilla} volverA="/centros/capturar" volverTexto="Volver a Capturar" />
}

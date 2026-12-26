import { useEffect, useMemo, useRef } from 'react'
import { Boton } from '../../components/Boton'
import type { CatalogoCentro } from '../../lib/offline/cache'
import { fechaHoyMexico, type CentroResumen, type PlantillaRutinaFila } from '../../lib/supabase/tipos'
import { FormularioCaptura } from '../centros/captura/FormularioCaptura'

/* Nada de esto existe: la vista previa no lee ningún centro. */
const CENTRO: CentroResumen = { id: 'prueba', codigo: 'PRUEBA', nombre: 'Centro de prueba', activo: true }
const CATALOGO = {
  centroId: CENTRO.id, centro: CENTRO, modulos: [], lineas: [], planSemanal: [], plantillas: [], plantillasAnteriores: [], tareas: [], sincronizadoEn: null,
  areas: [{ id: 'area', centro_id: CENTRO.id, modulo_id: null, nombre: 'Caseta de prueba', tipo_area: 'caseta', capacidad: null, activa: true }],
  parvadas: [
    { id: 'parvada', centro_id: CENTRO.id, codigo: 'PRUEBA-01', area_id: 'area', activa: true },
    { id: 'parvada-2', centro_id: CENTRO.id, codigo: 'PRUEBA-02', area_id: 'area', activa: true },
  ],
} as unknown as CatalogoCentro

interface Props {
  /** La rutina como quedaría. */
  fila: PlantillaRutinaFila
  alSalir: () => void
  /** Sin esto (Dirección) solo se mira. */
  alPublicar?: () => void
}

/** El formulario de los celulares, tal cual, con datos de prueba. No guarda ni envía nada. */
export function VistaPreviaRutina({ fila, alSalir, alPublicar }: Props) {
  const titulo = useRef<HTMLHeadingElement>(null)
  useEffect(() => titulo.current?.focus(), [])
  const lugar = useMemo(() => ({ areaId: fila.por === 'centro' ? null : 'area', parvadaId: fila.por === 'parvada' ? 'parvada' : null }), [fila.por])
  const textoLugar = fila.por === 'parvada' ? 'PRUEBA-01, Caseta de prueba' : fila.por === 'area' ? 'Caseta de prueba' : null
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-y-2 border-noche bg-costal py-1">
        <h2 ref={titulo} tabIndex={-1} className="font-sans text-lg font-bold leading-tight text-tinta focus:outline-none">
          Vista previa. No se guarda ni se envía nada.
        </h2>
        <Boton variante="enlace" onClick={alSalir}>
          Salir <span className="sr-only">de la vista previa</span>
        </Boton>
      </div>
      {/* `contain-layout`: el pie fijo de la captura se queda dentro de este ancho y no tapa la pantalla del Mando. */}
      <div className="max-w-[375px] border-y-2 border-linea px-4 pt-4 contain-layout max-sm:-mx-4 sm:mx-auto sm:w-full sm:border-x-2">
        <p className="pb-4 font-titulo text-xl font-extrabold text-noche wrap-anywhere">{textoLugar?.split(',')[0] ?? fila.nombre}</p>
        <FormularioCaptura
          fila={fila}
          centro={CENTRO}
          catalogo={CATALOGO}
          tareaId={null}
          fecha={fechaHoyMexico()}
          lugar={lugar}
          textoLugar={textoLugar}
          volverA="/"
          volverTexto=""
          vistaPrevia={<Terminada alSalir={alSalir} alPublicar={alPublicar} />}
        />
      </div>
    </div>
  )
}

function Terminada({ alSalir, alPublicar }: Pick<Props, 'alSalir' | 'alPublicar'>) {
  const titulo = useRef<HTMLHeadingElement>(null)
  useEffect(() => titulo.current?.focus(), [])
  return (
    <div className="flex flex-col items-start gap-4 pb-6">
      <h3 ref={titulo} tabIndex={-1} className="text-2xl focus:outline-none">
        Así queda.
      </h3>
      <Boton variante={alPublicar ? 'primario' : 'secundario'} onClick={alPublicar ?? alSalir}>
        {alPublicar ? 'Revisar y publicar' : 'Volver a la rutina'}
      </Boton>
    </div>
  )
}

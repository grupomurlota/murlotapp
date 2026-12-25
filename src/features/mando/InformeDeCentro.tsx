import { useMemo } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { faltantesDeLaSemana, type InformeSemanal } from '../../lib/mando/informe'
import { nombreCentro } from '../../lib/nombreCentro'
import type { CentroResumen } from '../../lib/supabase/tipos'
import { VistaInforme } from '../informe/VistaInforme'
import type { DatosReportes } from './useDatosMando'
import { useInformeCentro } from './useInformeCentro'

interface Props {
  datos: DatosReportes
  centro: CentroResumen
  /** El sábado en que se entrega. */
  corte: string
}

/** El informe semanal de un centro, como lo ve la dirección: con sus fotos y las rutinas que faltaron. */
export function InformeDeCentro({ datos, centro, corte }: Props) {
  // Con cada lectura nueva de la red también se pide otra vez el informe.
  const { lectura, reintentar } = useInformeCentro(centro.id, corte, datos)
  const reintento = (
    <Boton variante="enlace" onClick={reintentar}>
      Volver a intentar
    </Boton>
  )
  if (lectura.estado === 'cargando') return <Cargando texto="Abriendo el informe…" />
  if (lectura.estado === 'no_existe') return <EstadoVacio nota="Todavía no está listo" detalle="El informe semanal aparecerá aquí cuando la base lo pueda armar." />
  if (lectura.estado === 'error') {
    return (
      <Aviso tipo="error" titulo="No se pudo leer el informe" accion={reintento}>
        Revisa tu conexión e inténtalo de nuevo.
      </Aviso>
    )
  }
  return (
    <>
      {lectura.fallo ? (
        <Aviso tipo="error" titulo="No se pudo actualizar el informe" className="print:hidden" accion={reintento}>
          Lo que ves es de antes.
        </Aviso>
      ) : null}
      <Informe datos={datos} centro={centro} corte={corte} informe={lectura.informe} />
    </>
  )
}

function Informe({ datos, centro, corte, informe }: Props & { informe: InformeSemanal }) {
  const faltantes = useMemo(() => faltantesDeLaSemana(datos.catalogo, centro, corte, informe.tareas, informe.arranque), [datos.catalogo, centro, corte, informe])
  const { arranque, firma } = informe
  // Antes de arrancar todo serían ceros y huecos. Si aun así se firmó, se enseña lo firmado.
  if (!firma && (arranque === null || arranque > informe.actual.hasta)) {
    const empezo = arranque !== null && arranque <= datos.hoy
    return (
      <EstadoVacio
        nota={empezo ? `${nombreCentro(centro.nombre)} no usaba la app esa semana` : `${nombreCentro(centro.nombre)} todavía no usa la app`}
        detalle={empezo ? `Empezó el ${fechaConAnio(arranque)}.` : 'Su informe aparecerá aquí cuando empiece a capturar.'}
      />
    )
  }
  return <VistaInforme informe={informe} faltantes={faltantes} fotos="automaticas" />
}

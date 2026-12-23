import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Aviso } from '../../../components/Aviso'
import { Boton, EnlaceBoton } from '../../../components/Boton'
import { EstadoVacio } from '../../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../../components/FilaLista'
import { Icono } from '../../../components/Icono'
import { Seccion } from '../../../components/Seccion'
import { diasEntreFechas } from '../../../lib/dominio/fechas'
import { etiquetaLinea, pasoSiguiente, plantillaDelLote, type PasoLote } from '../../../lib/dominio/incubacion'
import { guardarBorrador, leerCapturaLocal } from '../../../lib/offline/cola'
import type { LoteIncubacion } from '../../../lib/offline/operacion'
import { tieneAlgunRol } from '../../../lib/supabase/roles'
import { useSesion } from '../../../lib/supabase/sesionContexto'
import { urlCaptura } from '../captura/logica'
import { ROLES_INCUBACION } from '../permisosCentros'
import { Cifra } from './Cifra'
import { numero, porciento } from './formato'
import { ListaCorta } from './ListaCorta'
import { fechaCorta, textoPasoLote, unir } from './textos'
import { useOperacionActiva } from './useOperacionActiva'

/** Primero el que lleva más días: es el siguiente que hay que mover. */
const masViejoPrimero = (lotes: LoteIncubacion[]) => [...lotes].sort((a, b) => (a.fecha_ingreso ?? a.fecha).localeCompare(b.fecha_ingreso ?? b.fecha))

/**
 * Lotes de incubación (RF-CEN-11). Cada lote es una sola captura de R-04 que se completa en tres
 * momentos: carga, paso a nacedora y eclosión. «Pasar a nacedora» y «Registrar eclosión» abren esa
 * misma captura (mismo id): el servidor la junta por campo, nunca crea otro lote.
 */
export function PaginaIncubacion() {
  const { catalogo, centro, aviso, avisoOperacion, operacion, hoy } = useOperacionActiva()
  const { roles, sesion } = useSesion()
  const navegar = useNavigate()
  const [abriendo, setAbriendo] = useState<string | null>(null)
  const [fallo, setFallo] = useState<'version' | 'celular' | null>(null)
  if (aviso || !catalogo || !centro) return <>{aviso}</>
  const tieneIncubacion = catalogo.modulos.some((m) => m.tipo === 'incubacion' && m.activo)
  if (!tieneIncubacion) return <EstadoVacio nota="Este centro no tiene incubación" />
  const captura = tieneAlgunRol(roles, ROLES_INCUBACION)
  const areas = new Map(catalogo.areas.map((a) => [a.id, a.nombre]))
  const lotes = operacion?.lotes ?? []
  const grupos = [
    { titulo: 'En nacedora', lotes: masViejoPrimero(lotes.filter((l) => l.estado === 'en_nacedora')) },
    { titulo: 'En incubadora', lotes: masViejoPrimero(lotes.filter((l) => l.estado === 'cargado')) },
  ].filter((g) => g.lotes.length > 0)
  const cerrados = lotes.filter((l) => l.estado === 'eclosionado').slice(0, 12)

  /** Abre el lote para completarlo: lo pone como borrador en el celular con lo que ya tiene el servidor. */
  const continuar = async (lote: LoteIncubacion) => {
    setAbriendo(lote.id)
    setFallo(null)
    try {
      const local = await leerCapturaLocal(lote.id)
      // Si en este celular hay una versión sin enviar del lote, se retoma esa.
      if (!local || (local.estado !== 'borrador' && local.estado !== 'error' && local.estado !== 'pendiente')) {
        const plantilla = plantillaDelLote(catalogo, lote)
        if (!plantilla) {
          setFallo('version')
          return
        }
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
    } catch {
      setFallo('celular')
    } finally {
      setAbriendo(null)
    }
  }

  const nuevaCarga = (
    <EnlaceBoton to={urlCaptura('R-04')} tamano="captura" ancho={lotes.length > 0}>
      <Icono nombre="sumar" className="size-6" />
      Nueva carga
    </EnlaceBoton>
  )

  // Sin la operación guardada no se sabe qué lotes hay, pero una carga nueva sí se puede capturar.
  if (avisoOperacion && lotes.length === 0) {
    return (
      <div className="flex flex-col items-start gap-4">
        {avisoOperacion}
        {captura ? nuevaCarga : null}
      </div>
    )
  }
  if (lotes.length === 0) {
    return (
      <EstadoVacio
        vacia
        nota="Aún no hay lotes"
        detalle={captura ? 'Registra la primera carga de la incubadora.' : 'Los registran el responsable del centro y campo.'}
        accion={captura ? nuevaCarga : undefined}
      />
    )
  }

  const filaEnProceso = (l: LoteIncubacion) => {
    const dias = l.fecha_ingreso ? diasEntreFechas(l.fecha_ingreso, hoy) : null
    const area = areas.get((l.estado === 'en_nacedora' ? l.nacedora_area_id : l.incubadora_area_id) ?? '')
    const carga = fechaCorta(l.fecha_ingreso ?? l.fecha)
    const paso = pasoSiguiente(l, hoy)
    return (
      <FilaLista
        key={l.id}
        titulo={`Carga del ${carga}`}
        detalle={`${unir(etiquetaLinea(catalogo, l), l.huevos_ingresados === null ? 'huevos sin dato' : `${numero(l.huevos_ingresados)} huevos`)}${area ? ` en ${area}` : ''}`}
        masDetalle={paso ? <TextoPaso paso={paso} /> : undefined}
        valor={dias !== null ? `Día ${dias}` : undefined}
      >
        {captura ? (
          <Boton variante="enlace" tamano="captura" ocupado={abriendo === l.id} textoOcupado="Abriendo…" onClick={() => void continuar(l)} className="-my-2">
            {l.estado === 'cargado' ? 'Pasar a nacedora' : 'Registrar eclosión'}{' '}
            <span className="sr-only">{l.estado === 'cargado' ? `la carga del ${carga}` : `de la carga del ${carga}`}</span>
          </Boton>
        ) : null}
      </FilaLista>
    )
  }

  return (
    <div className="flex flex-col gap-8">
      {captura ? nuevaCarga : null}
      {fallo === 'version' ? (
        <Aviso tipo="error" titulo="Falta la rutina de este lote en tu celular" onCerrar={() => setFallo(null)}>
          Conéctate a internet para descargar la rutina de este lote y vuelve a abrirlo.
        </Aviso>
      ) : fallo === 'celular' ? (
        <Aviso tipo="error" titulo="No pudimos abrir el lote en tu celular" onCerrar={() => setFallo(null)}>
          Inténtalo de nuevo.
        </Aviso>
      ) : null}
      {grupos.length === 0 ? <p className="text-base text-tinta-2">No hay lotes en incubadora ni en nacedora.</p> : null}
      {grupos.map((g) => (
        <Seccion key={g.titulo} titulo={g.titulo}>
          <ListaFilas>{g.lotes.map(filaEnProceso)}</ListaFilas>
        </Seccion>
      ))}
      {cerrados.length > 0 ? (
        <Seccion titulo="Lotes eclosionados" detalle="Porcentaje de nacimiento sobre los huevos que entraron.">
          <ListaCorta
            nombre="lotes"
            filas={cerrados.map((l) => (
              <FilaLista
                key={l.id}
                titulo={`Carga del ${fechaCorta(l.fecha_ingreso ?? l.fecha)}`}
                detalle={unir(etiquetaLinea(catalogo, l), `${numero(l.nacidos_vivos)} vivos de ${numero(l.huevos_ingresados)} huevos`)}
                valor={<Cifra numero={porciento(l.porcentaje_nacimiento)} unidad="nacimiento" />}
              />
            ))}
          />
        </Seccion>
      ) : null}
    </div>
  )
}

/** Cuándo toca lo que sigue. Si ya pasó, con ícono y en negritas; no en rojo, porque los días son un supuesto. */
function TextoPaso({ paso }: { paso: PasoLote }) {
  if (paso.faltan >= 0) return textoPasoLote(paso)
  return (
    <span className="flex items-start gap-1.5 font-bold text-tinta">
      <Icono nombre="alertas" className="size-5 shrink-0" />
      {textoPasoLote(paso)}
    </span>
  )
}

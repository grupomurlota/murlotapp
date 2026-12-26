import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { plantillaPorId } from '../../lib/offline/cache'
import { leerCapturaLocal, listarCapturasDeTarea, reintentarAhora } from '../../lib/offline/cola'
import type { CapturaLocal } from '../../lib/offline/db'
import { nombreCentro } from '../../lib/nombreCentro'
import { fechaHoyMexico, type PlantillaRutinaFila } from '../../lib/supabase/tipos'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { Cargando } from '../../components/Cargando'
import { DescartarCaptura } from './captura/DescartarCaptura'
import { FormularioCaptura } from './captura/FormularioCaptura'
import { aPlantillaMotor, capturaPorTerminar, eligeLugar, vaAFinanzas, valoresDeBusqueda, type Lugar } from './captura/logica'
import { esAnulacion, porQueNoSeAnulo } from './operacion/anulacion'
import { DIAS_ATRAS, buscarRutinaReciente } from './diasAnteriores'
import { RUTINA_INFORME, esFirmaDeCorte, rutaFirmar, rutaInforme } from './firmaInforme'
import { buscarPlantilla, rutinasDeHoy, tareaDondeSeElige } from './rutinasCentro'
import { useCatalogoActivo } from './useCatalogoActivo'

const SIN_LUGAR: Lugar = { areaId: null, parvadaId: null }

/**
 * `?otra=1`, `?otra=2`…: cuántas veces se ha tocado «Registrar otra área». Solo vale si la persona elige el
 * área o la parvada; en las demás rutinas es 0. El número cambia la dirección en cada área: si fuera fijo,
 * de la segunda en adelante quedaría en pantalla el formulario ya enviado.
 */
function numeroDeOtra(busqueda: URLSearchParams, fila: PlantillaRutinaFila, lugar: Lugar): number {
  const texto = busqueda.get('otra') ?? ''
  return /^[1-9]\d{0,5}$/.test(texto) && eligeLugar(aPlantillaMotor(fila), lugar) ? Number(texto) : 0
}

/**
 * Botón «Registrar otra área» al terminar. SUPUESTO: solo en rutinas programadas en las que se elige el
 * área (hoy, la limpieza). Las que pasan por evento se vuelven a abrir desde Capturar.
 */
function botonOtraArea(fila: PlantillaRutinaFila, lugar: Lugar, ruta: string, numero: number): { a: string; texto: string } | undefined {
  const motor = aPlantillaMotor(fila)
  if (fila.frecuencia?.tipo === 'por_evento' || !eligeLugar(motor, lugar) || !motor.campos.some((c) => c.tipo === 'area')) return undefined
  return { a: `${ruta}?otra=${numero + 1}`, texto: 'Registrar otra área' }
}

/**
 * Captura del celular de una tarea que ya no se puede empezar (borrador o con error).
 * `undefined` mientras lee; nulo si no hay ninguna.
 */
function useCapturaDeTarea(tareaId: string | null): CapturaLocal | null | undefined {
  const [lectura, setLectura] = useState<{ de: string; captura: CapturaLocal | null } | null>(null)
  useEffect(() => {
    if (!tareaId) return
    let activo = true
    const leer = async () => {
      const propia = await leerCapturaLocal(tareaId)
      const lista = propia ? [propia] : await listarCapturasDeTarea(tareaId)
      return capturaPorTerminar(lista)
    }
    leer()
      .catch(() => null)
      .then((captura) => {
        if (activo) setLectura({ de: tareaId, captura })
      })
    return () => {
      activo = false
    }
  }, [tareaId])
  if (!tareaId) return null
  return lectura?.de === tareaId ? lectura.captura : undefined
}

/**
 * El día de la captura en pantalla. Se fija al abrirla (a las 00:00 no cambia a la mitad) y se vuelve a leer
 * si cambia `clave`: «Registrar otra área» no cierra la página, y se puede tocar otro día.
 */
function useDiaDeCaptura(clave: string): string {
  const [dia, setDia] = useState(() => ({ clave, fecha: fechaHoyMexico() }))
  if (dia.clave === clave) return dia.fecha
  const fecha = fechaHoyMexico()
  setDia({ clave, fecha })
  return fecha
}

/** /centros/capturar/:tareaId — una rutina de hoy o de los últimos días (la tarea que calcula Hoy). Con `?otra=N`, otra área. */
export function PaginaCapturaTarea() {
  const { tareaId } = useParams()
  return <CapturaDeTarea key={tareaId} tareaId={tareaId} />
}

function CapturaDeTarea({ tareaId }: { tareaId: string | undefined }) {
  const [busqueda] = useSearchParams()
  const { centro, catalogo, aviso } = useCatalogoActivo()
  const { roles } = useSesion()
  // El día de la tarea se fija al abrir: a las 00:00 el formulario no se cierra a la mitad de la captura.
  const [hoy] = useState(fechaHoyMexico)
  const diaDeCaptura = useDiaDeCaptura(busqueda.get('otra') ?? '')
  const reciente = useMemo(
    () => (catalogo && centro && tareaId ? buscarRutinaReciente(catalogo, centro, hoy, tareaId, roles) : null),
    [catalogo, centro, tareaId, hoy, roles],
  )
  const rutina = reciente?.rutina ?? null
  const fecha = reciente?.fecha ?? hoy
  const lugar = useMemo<Lugar>(
    () => (rutina ? { areaId: rutina.areaId, parvadaId: rutina.parvadaId } : SIN_LUGAR),
    [rutina],
  )
  const guardada = useCapturaDeTarea(rutina ? null : (tareaId ?? null))
  if (aviso || !catalogo || !centro) return <>{aviso}</>
  if (!rutina) {
    // Ya no está en la lista, pero quedó guardada en el celular (borrador o con error): se abre con sus datos.
    if (guardada === undefined) return <Cargando texto="Abriendo la rutina…" />
    if (guardada) return <Navigate to={`/centros/capturas/${guardada.id}`} replace />
    return (
      <EstadoVacio
        nota="Esta rutina ya no está en tu lista de hoy"
        detalle={`Solo se pueden capturar las de hoy y las de los últimos ${DIAS_ATRAS} días.`}
        accion={
          <EnlaceBoton to="/centros/hoy" tamano="captura">
            Volver a Hoy
          </EnlaceBoton>
        }
      />
    )
  }
  if (vaAFinanzas(rutina.plantilla)) return <Navigate to="/centros/caja" replace />
  // El informe se revisa antes de firmarlo.
  if (rutina.codigo === RUTINA_INFORME) return <Navigate to={rutaInforme(fecha)} replace />
  const otra = numeroDeOtra(busqueda, rutina.plantilla, lugar)
  // Otra área de un día anterior sigue siendo de ese día.
  if (otra > 0 && fecha === hoy && diaDeCaptura !== hoy) {
    // La página se quedó abierta y ya es otro día: la nueva va a la tarea de ese día o, si no toca, sin tarea.
    const deEseDia = tareaDondeSeElige(rutinasDeHoy(catalogo, centro, diaDeCaptura, roles), rutina.codigo)
    return <Navigate to={`/centros/capturar/${deEseDia?.id ?? `nueva/${encodeURIComponent(rutina.codigo)}`}?otra=1`} replace />
  }
  return (
    <FormularioCaptura
      key={otra}
      otraArea={otra > 0}
      otra={botonOtraArea(rutina.plantilla, lugar, `/centros/capturar/${rutina.id}`, otra)}
      fila={rutina.plantilla}
      centro={centro}
      catalogo={catalogo}
      tareaId={rutina.id}
      estadoServidor={rutina.estado}
      fecha={fecha}
      lugar={lugar}
      textoLugar={rutina.lugar}
      volverA={fecha === hoy ? '/centros/hoy' : '/centros/dias-anteriores'}
      volverTexto={fecha === hoy ? 'Volver a Hoy' : 'Volver a Días anteriores'}
    />
  )
}

/**
 * La bodega se cuenta completa en su pantalla: aquí ya no se ofrece «Conteo físico» de un solo producto. Solo en una
 * captura nueva; lo que quedó a medias se retoma con la rutina guardada, que sí lo tiene.
 */
function sinConteo(fila: PlantillaRutinaFila): PlantillaRutinaFila {
  if (fila.codigo !== 'R-08') return fila
  return { ...fila, campos: fila.campos.map((c) => (c.id === 'tipo_movimiento' ? { ...c, opciones: c.opciones?.filter((o) => (typeof o === 'string' ? o : o.valor) !== 'conteo') } : c)) }
}

/** Marca en la dirección: empezar una de hoy aunque haya otra a medias de otro día. */
const DE_HOY = 'hoy'

/** /centros/capturar/nueva/:codigo — una rutina por evento (pide área o parvada si hace falta). */
export function PaginaCapturaNueva() {
  const { codigo } = useParams()
  const [busqueda] = useSearchParams()
  const valoresIniciales = useMemo(() => valoresDeBusqueda(busqueda), [busqueda])
  const { centro, catalogo, aviso } = useCatalogoActivo()
  const { roles } = useSesion()
  const [alAbrir] = useState(fechaHoyMexico)
  const diaDeCaptura = useDiaDeCaptura(`${codigo}?${busqueda}`)
  if (aviso || !catalogo || !centro) return <>{aviso}</>
  const plantilla = codigo ? buscarPlantilla(catalogo, centro, codigo, diaDeCaptura) : null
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
  if (vaAFinanzas(plantilla)) return <Navigate to="/centros/caja" replace />
  if (plantilla.codigo === RUTINA_INFORME) return <Navigate to="/centros/informe" replace />
  if (plantilla.codigo === 'R-08' && valoresIniciales.tipo_movimiento === 'conteo' && !busqueda.get('captura')) return <Navigate to="/centros/inventario/conteo" replace />
  const otra = numeroDeOtra(busqueda, plantilla, SIN_LUGAR)
  if (otra > 0 && diaDeCaptura !== alAbrir) {
    // La página se quedó abierta y ya es otro día: si ese día toca, la nueva cuenta para su tarea.
    const deEseDia = tareaDondeSeElige(rutinasDeHoy(catalogo, centro, diaDeCaptura, roles), plantilla.codigo)
    if (deEseDia) return <Navigate to={`/centros/capturar/${deEseDia.id}?otra=1`} replace />
  }
  const plantillaNueva = sinConteo(plantilla)
  // Si se retoma algo de otro día, desde ahí se puede empezar una de hoy: en su tarea, si hoy toca.
  const tareaDeHoy = tareaDondeSeElige(rutinasDeHoy(catalogo, centro, diaDeCaptura, roles), plantilla.codigo)
  const conMarca = new URLSearchParams(busqueda)
  conMarca.set(DE_HOY, '1')
  const empezarDeHoy = tareaDeHoy ? `/centros/capturar/${tareaDeHoy.id}` : `/centros/capturar/nueva/${encodeURIComponent(plantilla.codigo)}?${conMarca}`
  return (
    <FormularioCaptura
      key={busqueda.toString()}
      otraArea={otra > 0}
      otra={botonOtraArea(plantilla, SIN_LUGAR, `/centros/capturar/nueva/${plantilla.codigo}`, otra)}
      fila={plantillaNueva}
      centro={centro}
      catalogo={catalogo}
      tareaId={null}
      capturaExistenteId={busqueda.get('captura')}
      valoresIniciales={valoresIniciales}
      soloDeHoy={busqueda.get(DE_HOY) === '1'}
      empezarDeHoy={empezarDeHoy}
      fecha={diaDeCaptura}
      lugar={SIN_LUGAR}
      textoLugar={null}
      volverA="/centros/hoy"
      volverTexto="Volver a Hoy"
    />
  )
}

/** Área o parvada de una captura en palabras, con lo guardado en el celular. */
function textoLugarDe(c: CapturaLocal, catalogo: { parvadas: { id: string; codigo: string; area_id: string | null }[]; areas: { id: string; nombre: string }[] }): string | null {
  const parvada = c.parvadaId ? catalogo.parvadas.find((p) => p.id === c.parvadaId) : undefined
  const idArea = c.areaId ?? parvada?.area_id ?? null
  const area = idArea ? catalogo.areas.find((a) => a.id === idArea) : undefined
  return [parvada?.codigo, area?.nombre].filter(Boolean).join(', ') || null
}

/**
 * /centros/capturas/:capturaId — una captura guardada en el celular (borrador o con error), de
 * cualquier día: se abre con sus propios datos (fecha, tarea, lugar y rutina), sin depender de la
 * lista de hoy. Así una captura de ayer que regresó con error se puede corregir o descartar.
 */
export function PaginaCapturaGuardada() {
  const { capturaId } = useParams()
  const navegar = useNavigate()
  const { centro, catalogo, aviso } = useCatalogoActivo()
  const { centrosDeTrabajo, sesion } = useSesion()
  const [lectura, setLectura] = useState<{ de: string; captura: CapturaLocal | null } | null>(null)

  useEffect(() => {
    if (!capturaId) return
    let activo = true
    leerCapturaLocal(capturaId)
      .then((c) => {
        if (activo) setLectura({ de: capturaId, captura: c ?? null })
      })
      .catch(() => {
        if (activo) setLectura({ de: capturaId, captura: null })
      })
    return () => {
      activo = false
    }
  }, [capturaId])

  const volver = (
    <EnlaceBoton to="/centros/pendientes" tamano="captura">
      Volver a Por enviar
    </EnlaceBoton>
  )
  if (aviso || !catalogo || !centro) return <>{aviso}</>
  if (!capturaId || lectura?.de !== capturaId) return <Cargando texto="Abriendo la captura…" />
  const captura = lectura.captura
  if (!captura) return <EstadoVacio nota="Esta captura ya no está en tu celular" accion={volver} />

  const personaId = sesion?.user?.id ?? null
  if (captura.autorId && personaId && captura.autorId !== personaId) {
    return (
      <EstadoVacio
        nota="Esta captura es de otra persona"
        detalle="Se enviará cuando esa persona vuelva a entrar en este celular."
        accion={volver}
      />
    )
  }
  if (captura.centroId !== centro.id) {
    const otro = centrosDeTrabajo.find((c) => c.id === captura.centroId)
    return (
      <EstadoVacio
        nota="Esta captura es de otro centro"
        detalle={otro ? `Elige ${nombreCentro(otro.nombre)} arriba para abrirla.` : 'Ya no tienes ese centro asignado.'}
        accion={volver}
      />
    )
  }
  // Con error se abre la firma, que dice qué pasó; lo que quedó a medias empieza por revisar el informe.
  if (esFirmaDeCorte(captura)) return <Navigate to={captura.estado === 'error' ? rutaFirmar(captura.fecha) : rutaInforme(captura.fecha)} replace />
  if (esAnulacion(captura) && captura.estado === 'error') {
    // El formulario la guardaría sin la marca de anulada, como si fuera el movimiento.
    const reintentar = () => {
      void reintentarAhora()
      void navegar('/centros/pendientes')
    }
    return (
      <div className="flex flex-col gap-2">
        <EstadoVacio
          nota="No se pudo anular el movimiento"
          detalle={porQueNoSeAnulo(captura)}
          accion={
            <Boton tamano="captura" onClick={reintentar}>
              Reintentar
            </Boton>
          }
        />
        <DescartarCaptura captura={captura} nombre="la anulación" alDescartar={() => navegar('/centros/pendientes')} />
      </div>
    )
  }
  // Si la rutina cambió de versión, la captura se termina con la suya.
  const fila = plantillaPorId(catalogo, captura.plantillaId)
  if (!fila) {
    return (
      <div className="flex flex-col gap-2">
        <EstadoVacio
          nota="Esta rutina ya no está en tu celular"
          detalle="No se puede abrir para corregirla. Si ya no la necesitas, descártala."
          accion={volver}
        />
        <DescartarCaptura captura={captura} nombre="esta captura" alDescartar={() => navegar('/centros/pendientes')} />
      </div>
    )
  }
  if (vaAFinanzas(fila)) return <Navigate to="/centros/caja" replace />
  // Una tarea por área o por parvada fija su lugar; si la persona lo eligió, se recupera en el formulario.
  const lugar: Lugar =
    captura.tareaId && fila.por === 'area'
      ? { areaId: captura.areaId, parvadaId: null }
      : captura.tareaId && fila.por === 'parvada'
        ? { areaId: null, parvadaId: captura.parvadaId }
        : SIN_LUGAR
  return (
    <FormularioCaptura
      fila={fila}
      centro={centro}
      catalogo={catalogo}
      tareaId={captura.tareaId}
      capturaExistenteId={captura.id}
      fecha={captura.fecha}
      lugar={lugar}
      textoLugar={textoLugarDe(captura, catalogo)}
      volverA="/centros/pendientes"
      volverTexto="Volver a Por enviar"
    />
  )
}

import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { leerCapturaLocal, listarCapturasDeTarea } from '../../lib/offline/cola'
import type { CapturaLocal } from '../../lib/offline/db'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { Cargando } from '../../components/Cargando'
import { DescartarCaptura } from './captura/DescartarCaptura'
import { FormularioCaptura } from './captura/FormularioCaptura'
import { vaAFinanzas, type Lugar } from './captura/logica'
import { buscarPlantilla, buscarRutinaDeHoy } from './rutinasCentro'
import { useCatalogoActivo } from './useCatalogoActivo'

const SIN_LUGAR: Lugar = { areaId: null, parvadaId: null }

function CajaChicaAparte({ volverA, volverTexto }: { volverA: string; volverTexto: string }) {
  // SUPUESTO: caja chica guarda montos en el esquema finanzas (bloque 3, RF-CEN-14); nunca en la captura general.
  return (
    <EstadoVacio
      nota="Caja chica se captura aparte muy pronto"
      detalle="Sus montos van en un lugar protegido que solo ven Administración, Dirección y tú."
      accion={
        <EnlaceBoton to={volverA} tamano="captura">
          {volverTexto}
        </EnlaceBoton>
      }
    />
  )
}

/**
 * Captura del celular de una tarea que ya no está en la lista de hoy (borrador o con error).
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
      return lista.find((c) => c.estado === 'borrador' || c.estado === 'error') ?? null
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

/** /centros/capturar/:tareaId — una rutina de hoy (la tarea que calcula Hoy). */
export function PaginaCapturaTarea() {
  const { tareaId } = useParams()
  const { centro, catalogo, aviso } = useCatalogoActivo()
  const { roles } = useSesion()
  // El día se fija al abrir: a las 00:00 el formulario no se cierra a la mitad de la captura.
  const [hoy] = useState(fechaHoyMexico)
  const rutina = useMemo(
    () => (catalogo && centro && tareaId ? buscarRutinaDeHoy(catalogo, centro, hoy, tareaId, roles) : null),
    [catalogo, centro, tareaId, hoy, roles],
  )
  const lugar = useMemo<Lugar>(
    () => (rutina ? { areaId: rutina.areaId, parvadaId: rutina.parvadaId } : SIN_LUGAR),
    [rutina],
  )
  const guardada = useCapturaDeTarea(rutina ? null : (tareaId ?? null))
  if (aviso || !catalogo || !centro) return <>{aviso}</>
  if (!rutina) {
    // Ya no es de hoy, pero quedó guardada en el celular (borrador o con error): se abre con sus datos.
    if (guardada === undefined) return <Cargando texto="Abriendo la rutina…" />
    if (guardada) return <Navigate to={`/centros/capturas/${guardada.id}`} replace />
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
  if (vaAFinanzas(rutina.plantilla)) return <CajaChicaAparte volverA="/centros/hoy" volverTexto="Volver a Hoy" />
  return (
    <FormularioCaptura
      fila={rutina.plantilla}
      centro={centro}
      catalogo={catalogo}
      tareaId={rutina.id}
      estadoServidor={rutina.estado}
      fecha={hoy}
      lugar={lugar}
      textoLugar={rutina.lugar}
      volverA="/centros/hoy"
      volverTexto="Volver a Hoy"
    />
  )
}

/** /centros/capturar/nueva/:codigo — una rutina por evento (pide área o parvada si hace falta). */
export function PaginaCapturaNueva() {
  const { codigo } = useParams()
  const [busqueda] = useSearchParams()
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
  if (vaAFinanzas(plantilla)) return <CajaChicaAparte volverA="/centros/capturar" volverTexto="Volver a Capturar" />
  return (
    <FormularioCaptura
      fila={plantilla}
      centro={centro}
      catalogo={catalogo}
      tareaId={null}
      capturaExistenteId={busqueda.get('captura')}
      fecha={fechaHoyMexico()}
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
  return [parvada?.codigo, area?.nombre].filter(Boolean).join(' · ') || null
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
        detalle={otro ? `Elige ${otro.nombre} arriba para abrirla.` : 'Ya no tienes ese centro asignado.'}
        accion={volver}
      />
    )
  }
  // SUPUESTO: si la rutina cambió de versión, se abre con la versión guardada en el celular (la
  // vigente); la captura se vuelve a validar con ella al enviar.
  const fila = catalogo.plantillas.find((p) => p.id === captura.plantillaId) ?? null
  if (!fila) {
    return (
      <div className="flex flex-col gap-4">
        <EstadoVacio
          nota="Esta rutina ya no está en tu celular"
          detalle="No se puede abrir para corregirla. Si ya no la necesitas, descártala."
          accion={volver}
        />
        <DescartarCaptura captura={captura} nombre={captura.plantillaCodigo} alDescartar={() => navegar('/centros/pendientes')} />
      </div>
    )
  }
  if (vaAFinanzas(fila)) return <CajaChicaAparte volverA="/centros/pendientes" volverTexto="Volver a Por enviar" />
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

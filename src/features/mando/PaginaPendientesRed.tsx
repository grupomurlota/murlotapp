import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { Seccion } from '../../components/Seccion'
import { SeccionPlegada } from '../../components/SeccionPlegada'
import { plural } from '../../components/trenteraConteo'
import { fechaCorta } from '../../lib/dominio/fechas'
import { combinarIncidencias, diasAbierta, estaCerrada, nombreEstado, ordenarIncidencias, type CambioIncidencia, type CategoriaIncidencia, type Incidencia } from '../../lib/dominio/incidencias'
import { CATEGORIAS, LARGO_TITULO, LES_TOCA, NOMBRE_CATEGORIA, NOMBRE_LE_TOCA, titular } from '../../lib/dominio/textosIncidencias'
import { nombreCentro } from '../../lib/nombreCentro'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { ROLES_CAMBIAN_PENDIENTES_RED, tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { CampoOpciones } from '../admin/Campos'
import { AgregarPendiente, type BorradorPendiente } from './AgregarPendiente'
import { AtenderPendiente } from './AtenderPendiente'
import { SIN_BORRADOR, SIN_ENVIO, hayCambios, type BorradorCambio, type EnvioPendiente } from './borradorPendiente'
import { DatosDeLas } from './DatosDeLas'
import { DetallePendiente } from './DetallePendiente'
import { FilaAlerta } from './FilaAlerta'
import { DIAS_CERRADOS, usePendientesRed, type DatosPendientesRed, type NuevoCambio, type NuevoPendiente } from './usePendientesRed'

const TODOS = 'todos'
/** Lo que se abre además de los renglones: el formulario para agregar. */
const AGREGAR = 'agregar'

type Filtros = Record<'centro' | 'tipo' | 'toca', string>

const sin = <T,>(porId: Record<string, T>, id: string): Record<string, T> => Object.fromEntries(Object.entries(porId).filter(([i]) => i !== id))

/**
 * Mando → Pendientes (RF-CEN-16): lo que falta, lo que hay que enviar y lo que hay que arreglar en todos los
 * centros, lo urgente primero. `?centro=VER&tipo=abasto&toca=compras`.
 */
export function PaginaPendientesRed() {
  const { carga, recargar, actualizando, fallo } = usePendientesRed()
  if (carga.estado === 'cargando') return <Cargando texto="Cargando pendientes…" />
  if (carga.estado === 'error') {
    return (
      <Aviso
        tipo="error"
        titulo="No se pudieron leer los pendientes"
        accion={
          <Boton variante="enlace" onClick={recargar} ocupado={actualizando} textoOcupado="Leyendo…">
            Reintentar
          </Boton>
        }
      >
        {carga.mensaje}
      </Aviso>
    )
  }
  return (
    <div className="flex flex-col gap-8">
      {carga.datos.disponible ? (
        <Pendientes datos={carga.datos} recargar={recargar} />
      ) : (
        <EstadoVacio nota="Todavía no está listo" detalle="Aquí vas a ver lo que les falta a los centros, lo que hay que enviar y lo que hay que arreglar." />
      )}
      <DatosDeLas leido={carga.datos.leido} actualizando={actualizando} fallo={fallo} alActualizar={recargar} />
    </div>
  )
}

function Pendientes({ datos, recargar }: { datos: DatosPendientesRed; recargar: () => void }) {
  const { roles } = useSesion()
  const enLinea = useEnLinea()
  const base = useId()
  const [parametros, setParametros] = useSearchParams()
  const [verFiltros, setVerFiltros] = useState(false)
  /** El renglón abierto (id del pendiente) o el formulario para agregar. Uno a la vez: así hay un solo botón amarillo. */
  const [abierto, setAbierto] = useState<string | null>(null)
  // Lo escrito y lo que se está guardando siguen aquí aunque se cierre el renglón o cambien los filtros.
  const [borradores, setBorradores] = useState<Record<string, BorradorCambio>>({})
  const [envios, setEnvios] = useState<Record<string, EnvioPendiente>>({})
  const [nuevo, setNuevo] = useState<BorradorPendiente | null>(null)
  const [guardado, setGuardado] = useState<string | null>(null)
  // Lo recién guardado se ve desde ya; al llegar datos nuevos mandan esos.
  const [recientes, setRecientes] = useState<{ de: DatosPendientesRed; altas: Incidencia[]; cambios: CambioIncidencia[] }>({ de: datos, altas: [], cambios: [] })
  const enfocar = useRef<string | null>(null)
  /** Hora del último cambio de cada pendiente, leído o guardado aquí. */
  const ultimos = useRef(new Map<string, string>())
  const anotarUltimo = (id: string, hechoEn: string) => {
    const previo = ultimos.current.get(id)
    if (!previo || Date.parse(hechoEn) > Date.parse(previo)) ultimos.current.set(id, hechoEn)
  }
  // Un guardado termina cuando termina: para entonces la pantalla pudo cambiar.
  const ahora = useRef({ datos, abierto })
  useLayoutEffect(() => {
    ahora.current = { datos, abierto }
  })

  const puedeCambiar = tieneAlgunRol(roles, ROLES_CAMBIAN_PENDIENTES_RED)
  // Compras entra viendo lo suyo; quien además ve la red por otro rol, todo.
  const tocaInicial = roles.includes('compras') && !tieneAlgunRol(roles, ['direccion', 'mvz', 'admin_app']) ? 'compras' : TODOS
  const elegido = (nombre: keyof Filtros, validos: readonly string[], inicial = TODOS) => {
    const valor = parametros.get(nombre)
    return valor !== null && [TODOS, ...validos].includes(valor) ? valor : inicial
  }
  const filtros: Filtros = {
    centro: elegido('centro', datos.centros.map((c) => c.codigo)),
    tipo: elegido('tipo', CATEGORIAS),
    toca: elegido('toca', LES_TOCA, tocaInicial),
  }
  const filtrar = (cambio: Partial<Filtros>) => setParametros({ ...filtros, ...cambio }, { replace: true, preventScrollReset: true })
  const quitarFiltros = () => filtrar({ centro: TODOS, tipo: TODOS, toca: TODOS })
  const conFiltros = Object.values(filtros).some((f) => f !== TODOS)

  const { altas, cambios } = recientes.de === datos ? recientes : { altas: [], cambios: [] }
  const todos = combinarIncidencias(datos.pendientes, altas, cambios)
  const centroElegido = datos.centros.find((c) => c.codigo === filtros.centro)
  const visibles = todos
    .filter((p) => !centroElegido || p.centro_id === centroElegido.id)
    .filter((p) => filtros.tipo === TODOS || p.categoria === filtros.tipo)
    .filter((p) => filtros.toca === TODOS || p.le_toca_a === filtros.toca)
  const abiertos = ordenarIncidencias(visibles, datos.hoy)
  const urgentes = abiertos.filter((p) => p.prioridad === 'urgente').length
  const cerrados = visibles.filter((p) => estaCerrada(p.estado)).sort((a, b) => (b.cerrada_el ?? '').localeCompare(a.cerrada_el ?? ''))
  const grupos = datos.centros.map((centro) => ({ centro, lista: abiertos.filter((p) => p.centro_id === centro.id) })).filter((g) => g.lista.length > 0)
  const nombres = new Map(datos.centros.map((c) => [c.id, nombreCentro(c.nombre)]))
  const areas = new Map(datos.areas.map((a) => [a.id, a.nombre]))
  const activos = datos.centros.filter((c) => c.activo !== false)

  const porGuardar = todos.some((p) => hayCambios(borradores[p.id], p)) || Boolean(nuevo && (nuevo.texto.trim() || nuevo.cantidad.trim()))
  useSinGuardar(porGuardar)

  // El control que se tocó desaparece al abrir, guardar o cancelar: el foco pasa a lo que lo reemplaza.
  useEffect(() => {
    if (!enfocar.current) return
    const elemento = document.getElementById(enfocar.current)
    enfocar.current = null
    elemento?.focus()
  })
  const idFila = (id: string) => `${base}-fila-${id}`
  const idAviso = `${base}-guardado`
  const idAgregar = `${base}-agregar`

  const alternar = (id: string) => {
    setAbierto(abierto === id ? null : id)
    setGuardado(null)
  }
  const abrirNuevo = () => {
    const tipo = filtros.tipo === TODOS ? 'otra' : (filtros.tipo as CategoriaIncidencia)
    const centro_id = centroElegido?.id ?? (activos.length === 1 ? activos[0]!.id : '')
    setNuevo((n) => n ?? { centro_id, texto: '', categoria: tipo, le_toca_a: null, urgente: false, cantidad: '', area_id: '', para_el: '' })
    setAbierto(AGREGAR)
    setGuardado(null)
    enfocar.current = centro_id || nuevo ? `${idAgregar}-texto` : `${idAgregar}-centro`
  }

  /** Lo guardado se suma a lo que se ve, se avisa y se leen los datos otra vez. */
  const terminar = (id: string, mensaje: string, alta: Incidencia | null, cambio: CambioIncidencia | null) => {
    const { datos: vigentes, abierto: abiertoAhora } = ahora.current
    setRecientes((r) => {
      const previos = r.de === vigentes ? r : { altas: [], cambios: [] }
      return { de: vigentes, altas: alta ? [...previos.altas, alta] : previos.altas, cambios: cambio ? [...previos.cambios, cambio] : previos.cambios }
    })
    setEnvios((e) => sin(e, id))
    setGuardado(mensaje)
    // Si mientras tanto se abrió otra cosa, no se le cierra ni se le quita el foco: el aviso se lee solo.
    if (abiertoAhora === id) {
      setAbierto(null)
      enfocar.current = idAviso
    }
    recargar()
  }
  const alCambiar = (p: Incidencia, c: NuevoCambio) => {
    setBorradores((b) => sin(b, p.id))
    terminar(p.id, `${titular(p.texto)}: ${c.estado ? nombreEstado(p.categoria, c.estado).toLowerCase() : 'cambios guardados'}.`, null, { ...c, creado_por: null })
  }
  const alAgregar = (p: NuevoPendiente) => {
    setNuevo(null)
    const mensaje = `Se agregó a ${nombres.get(p.centro_id) ?? 'su centro'}. Le toca a: ${NOMBRE_LE_TOCA[p.le_toca_a]}.`
    terminar(AGREGAR, mensaje, { ...p, estado: 'abierta', foto_ruta: null, cerrada_el: null, creado_por: null }, null)
  }

  const fallosOcultos = [...todos.filter((p) => p.id !== abierto && envios[p.id]?.error).map((p) => titular(p.texto)), ...(abierto !== AGREGAR && envios[AGREGAR]?.error ? ['el pendiente nuevo'] : [])]

  const estadoRenglon = (p: Incidencia) => {
    const cerrado = estaCerrada(p.estado)
    const oculto = abierto !== p.id
    const marcas = [
      p.prioridad === 'urgente' && !cerrado ? <Insignia key="urgente" estado="alerta" texto="Urgente" /> : null,
      p.para_el && p.para_el < datos.hoy && !cerrado ? <Insignia key="fecha" estado="aviso" icono="hoy" texto={`Era para el ${fechaCorta(p.para_el)}`} /> : null,
      oculto && envios[p.id]?.error ? (
        <Insignia key="envio" estado="alerta" icono="error" texto="No se guardó" />
      ) : oculto && envios[p.id]?.guardando ? (
        <Insignia key="envio" estado="pendiente" texto="Guardando…" />
      ) : oculto && hayCambios(borradores[p.id], p) ? (
        <Insignia key="envio" estado="pendiente" icono="lapiz" texto="Cambios sin guardar" />
      ) : null,
    ].filter(Boolean)
    return marcas.length > 0 ? <span className="flex flex-wrap gap-x-4 gap-y-1">{marcas}</span> : null
  }

  const renglon = (p: Incidencia) => {
    const cerrado = estaCerrada(p.estado)
    const dias = diasAbierta(p.abierta_el, p.cerrada_el, datos.hoy)
    return (
      <FilaAlerta
        key={p.id}
        id={idFila(p.id)}
        alTocar={() => alternar(p.id)}
        abierta={abierto === p.id}
        verbo={puedeCambiar && !cerrado ? 'Atender' : 'Ver'}
        titulo={titular(p.texto)}
        detalle={[NOMBRE_CATEGORIA[p.categoria], nombreEstado(p.categoria, p.estado)].join(': ')}
        masDetalle={cerrado ? (nombres.get(p.centro_id) ?? 'Centro') : `Le toca a: ${NOMBRE_LE_TOCA[p.le_toca_a]}`}
        estado={estadoRenglon(p)}
        valor={dias === 0 && !cerrado ? 'Hoy' : String(dias)}
        limite={dias === 0 && !cerrado ? null : dias === 1 ? 'día' : 'días'}
      >
        <div className="flex flex-col gap-5">
          <DetallePendiente pendiente={p} area={p.area_id ? areas.get(p.area_id) : undefined} textoCompleto={p.texto.length > LARGO_TITULO} recientes={cambios} version={datos.leido} alLeerUltimo={(h) => anotarUltimo(p.id, h)} />
          {puedeCambiar ? (
            <AtenderPendiente
              id={`${base}-nota-${p.id}`}
              pendiente={p}
              borrador={borradores[p.id] ?? SIN_BORRADOR}
              onBorrador={(b) => setBorradores((previos) => ({ ...previos, [p.id]: b }))}
              envio={envios[p.id] ?? SIN_ENVIO}
              onEnvio={(envio) => setEnvios((e) => ({ ...e, [p.id]: envio }))}
              alLlegarElAnterior={recargar}
              ultimoCambio={() => ultimos.current.get(p.id) ?? null}
              alGuardar={(c) => {
                anotarUltimo(p.id, c.hecho_en)
                alCambiar(p, c)
              }}
            />
          ) : null}
        </div>
      </FilaAlerta>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {abiertos.length > 0 ? (
        <p className="-mt-3 text-base text-tinta-2">
          {plural(abiertos.length, 'abierto', 'abiertos')}
          {urgentes > 0 ? `, ${plural(urgentes, 'urgente', 'urgentes')}` : ''}. Los días se cuentan desde que se anotó.
        </p>
      ) : null}

      {enLinea ? null : (
        <Aviso tipo="atencion" icono="sinSenal" titulo="Sin conexión" anunciar>
          Aquí se guarda solo con conexión. Lo que escribas se queda en la pantalla hasta que vuelva.
        </Aviso>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-5">
          <Boton variante="enlace" className="lg:hidden" onClick={() => setVerFiltros((v) => !v)} aria-expanded={verFiltros}>
            {verFiltros ? 'Ocultar filtros' : 'Filtrar'}
          </Boton>
          {conFiltros ? (
            <Boton variante="enlace" onClick={quitarFiltros}>
              Quitar filtros
            </Boton>
          ) : null}
        </div>
        <div className={`${verFiltros ? 'grid' : 'hidden lg:grid'} max-w-4xl gap-4 sm:grid-cols-3`}>
          {datos.centros.length > 1 ? (
            <CampoOpciones id={`${base}-centro`} etiqueta="Centro" obligatorio value={filtros.centro} onChange={(e) => filtrar({ centro: e.target.value })}>
              <option value={TODOS}>Toda la red</option>
              {datos.centros.map((c) => (
                <option key={c.id} value={c.codigo}>
                  {nombreCentro(c.nombre)}
                </option>
              ))}
            </CampoOpciones>
          ) : null}
          <CampoOpciones id={`${base}-tipo`} etiqueta="Tipo" obligatorio value={filtros.tipo} onChange={(e) => filtrar({ tipo: e.target.value })}>
            <option value={TODOS}>Todos</option>
            {CATEGORIAS.map((c) => (
              <option key={c} value={c}>
                {NOMBRE_CATEGORIA[c]}
              </option>
            ))}
          </CampoOpciones>
          <CampoOpciones id={`${base}-toca`} etiqueta="Le toca a" obligatorio value={filtros.toca} onChange={(e) => filtrar({ toca: e.target.value })}>
            <option value={TODOS}>Todos</option>
            {LES_TOCA.map((l) => (
              <option key={l} value={l}>
                {NOMBRE_LE_TOCA[l]}
              </option>
            ))}
          </CampoOpciones>
        </div>
        {conFiltros && !verFiltros ? (
          <p className="text-base text-tinta lg:hidden">
            {[
              centroElegido ? nombreCentro(centroElegido.nombre) : null,
              filtros.tipo === TODOS ? null : NOMBRE_CATEGORIA[filtros.tipo as CategoriaIncidencia],
              filtros.toca === TODOS ? null : `Le toca a: ${NOMBRE_LE_TOCA[filtros.toca as keyof typeof NOMBRE_LE_TOCA]}`,
            ]
              .filter(Boolean)
              .join('. ')}
            .
          </p>
        ) : null}
      </div>

      {fallosOcultos.length > 0 ? (
        <p role="alert" className="sr-only">
          {`No se pudo guardar: ${fallosOcultos.join('; ')}. Lo que escribiste sigue ahí.`}
        </p>
      ) : null}

      {guardado ? (
        <div id={idAviso} tabIndex={-1} className="scroll-mt-2 focus:outline-none">
          <Aviso tipo="exito" titulo={guardado} onCerrar={() => setGuardado(null)} />
        </div>
      ) : null}

      {!puedeCambiar || activos.length === 0 ? null : abierto === AGREGAR && nuevo ? (
        <AgregarPendiente
          id={idAgregar}
          centros={activos}
          areas={datos.areas}
          borrador={nuevo}
          onBorrador={setNuevo}
          envio={envios[AGREGAR] ?? SIN_ENVIO}
          onEnvio={(envio) => setEnvios((e) => ({ ...e, [AGREGAR]: envio }))}
          alLlegarElAnterior={recargar}
          alGuardar={alAgregar}
          alCancelar={() => {
            setNuevo(null)
            setEnvios((e) => sin(e, AGREGAR))
            setAbierto(null)
            enfocar.current = idAgregar
          }}
        />
      ) : (
        <div className="flex flex-col items-start gap-1.5">
          {/* Con un renglón abierto, el amarillo es del siguiente paso de ese pendiente. */}
          <Boton id={idAgregar} variante={abierto ? 'secundario' : 'primario'} onClick={abrirNuevo}>
            <Icono nombre="sumar" className="size-5" />
            {nuevo ? 'Seguir con el pendiente nuevo' : 'Agregar pendiente'}
          </Boton>
          {envios[AGREGAR]?.error ? <Insignia estado="alerta" icono="error" texto="El pendiente nuevo no se guardó" /> : null}
        </div>
      )}

      {abiertos.length === 0 ? (
        conFiltros ? (
          <EstadoVacio
            nota="No hay pendientes abiertos con estos filtros"
            accion={
              <Boton variante="secundario" onClick={quitarFiltros}>
                Ver todos
              </Boton>
            }
          />
        ) : (
          <EstadoVacio vacia nota="Nada pendiente" detalle="Aquí aparece lo que anotan los centros: lo que falta, lo que hay que enviar y lo que hay que arreglar." />
        )
      ) : null}

      {grupos.map(({ centro, lista }) => (
        <Seccion key={centro.id} titulo={nombreCentro(centro.nombre)} className="gap-0" accion={<span className="text-base text-tinta-2">{plural(lista.length, 'abierto', 'abiertos')}</span>}>
          <ul role="list">{lista.map(renglon)}</ul>
        </Seccion>
      ))}

      {cerrados.length > 0 ? (
        <SeccionPlegada titulo="Cerrados" detalle={`${plural(cerrados.length, 'pendiente', 'pendientes')} en los últimos ${DIAS_CERRADOS} días.`}>
          <ul role="list">{cerrados.map(renglon)}</ul>
        </SeccionPlegada>
      ) : null}
    </div>
  )
}

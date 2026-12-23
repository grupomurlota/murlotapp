import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { Seccion } from '../../components/Seccion'
import { Selector } from '../../components/Selector'
import { SinCortar } from '../../components/SinCortar'
import { plural } from '../../components/trenteraConteo'
import { fechaCorta } from '../../lib/dominio/fechas'
import { nombreCentro } from '../../lib/nombreCentro'
import { ROLES_ADMINISTRACION, tieneAlgunRol, type RolApp } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { usePantalla } from '../../lib/usePantalla'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { ROLES_ATIENDEN } from './atencion'
import { AtenderAlerta, type EstadoAtencion } from './AtenderAlerta'
import { DatosDeLas } from './DatosDeLas'
import { FilaAlerta } from './FilaAlerta'
import { textoMedicion } from './formatoAlertas'
import { agruparAlertas, antiguedadGrupo, asuntoDe, cifraGrupo, cuentaAlertas, detalleGrupo, fraseAlertas, type GrupoAlertas } from './gruposAlertas'
import { useDatosMando, type Alerta, type DatosMando } from './useDatosMando'

type Filtro = 'abiertas' | 'atendidas' | 'todas'
const TODOS = 'todos'

/** Lo escrito en «Qué se hizo». Sigue en la pantalla aunque se cierre el renglón o cambie el filtro. */
interface Borrador {
  texto: string
  /** Se tocó Cancelar: se conserva por si vuelve, pero ya no detiene una versión nueva de la app. */
  cancelado?: boolean
}

const sin = (borradores: Record<string, Borrador>, clave: string) => Object.fromEntries(Object.entries(borradores).filter(([c]) => c !== clave))

/**
 * Mando → Alertas (RF-MAN-04): lo crítico primero, un renglón por parvada e indicador aunque pase
 * varios días; al abrirlo se atiende cada alerta. «Solo las que me tocan» filtra por el rol que la recibe.
 */
export function PaginaAlertas() {
  const { carga, recargar, actualizando, fallo } = useDatosMando()
  if (carga.estado === 'cargando') return <Cargando texto="Cargando alertas…" />
  if (carga.estado === 'error') {
    return (
      <Aviso
        tipo="error"
        titulo="No se pudieron leer las alertas"
        accion={
          <Boton variante="enlace" onClick={recargar} ocupado={actualizando} textoOcupado="Leyendo…">
            Volver a intentar
          </Boton>
        }
      >
        {carga.mensaje}
      </Aviso>
    )
  }
  return (
    <div className="flex flex-col gap-8">
      <Alertas datos={carga.datos} recargar={recargar} />
      <DatosDeLas leido={carga.datos.leido} actualizando={actualizando} fallo={fallo} alActualizar={recargar} />
    </div>
  )
}

function Alertas({ datos, recargar }: { datos: DatosMando; recargar: () => void }) {
  const { roles } = useSesion()
  const [parametros] = useSearchParams()
  const base = useId()
  const [filtro, setFiltro] = useState<Filtro>('abiertas')
  const [soloMias, setSoloMias] = useState(false)
  // Red abre esta pantalla ya filtrada por centro, o con una alerta abierta.
  const [centro, setCentro] = useState(() => datos.centros.find((c) => c.centro.codigo === parametros.get('centro'))?.centro.id ?? TODOS)
  const [verFiltros, setVerFiltros] = useState(false)
  const [verAvisos, setVerAvisos] = useState(false)
  const [grupoAbierto, setGrupoAbierto] = useState<string | null>(null)
  const [atendiendo, setAtendiendo] = useState<string | null>(null)
  const [borradores, setBorradores] = useState<Record<string, Borrador>>({})
  const [guardada, setGuardada] = useState<string | null>(null)
  // Lo recién guardado se ve desde ya; al llegar datos nuevos mandan esos.
  const [recientes, setRecientes] = useState<{ de: DatosMando; cambios: Record<string, Partial<Alerta>> }>({ de: datos, cambios: {} })
  const enfocar = useRef<string | null>(null)

  const cambios = recientes.de === datos ? recientes.cambios : {}
  const alertas = datos.alertas.map((a) => (cambios[a.clave] ? { ...a, ...cambios[a.clave] } : a))
  const nombres = new Map(datos.centros.map((c) => [c.centro.id, c.centro.nombre]))
  const atiende = tieneAlgunRol(roles, ROLES_ATIENDEN)

  const mias = alertas
    .filter((a) => centro === TODOS || a.centro_id === centro)
    .filter((a) => !soloMias || a.roles_aviso.some((r) => roles.includes(r as RolApp)))
  const abiertas = mias.filter((a) => a.estado === 'abierta')
  const visibles = filtro === 'abiertas' ? abiertas : filtro === 'atendidas' ? mias.filter((a) => a.estado !== 'abierta') : mias
  const criticas = visibles.filter((a) => a.severidad === 'critica')
  const avisos = visibles.filter((a) => a.severidad === 'aviso')
  const gruposCriticos = agruparAlertas(criticas)
  const gruposAvisos = agruparAlertas(avisos)

  const titulo =
    filtro === 'atendidas' ? 'Alertas atendidas' : filtro === 'todas' ? 'Todas las alertas' : abiertas.length > 0 ? fraseAlertas(abiertas, nombres) : undefined
  usePantalla({ titulo })

  const haySinGuardar = Object.values(borradores).some((b) => !b.cancelado)
  useSinGuardar(haySinGuardar)

  // El control que se tocó desaparece al abrir, guardar o cancelar: el foco pasa a lo que lo reemplaza.
  useEffect(() => {
    if (!enfocar.current) return
    const elemento = document.getElementById(enfocar.current)
    enfocar.current = null
    elemento?.focus()
  })

  const idFila = (g: string) => `${base}-fila-${g}`
  const idCampo = (clave: string) => `${base}-accion-${clave}`
  const idBoton = (clave: string) => `${base}-atender-${clave}`
  const idAviso = `${base}-guardada`

  /** `clave`: la alerta que se quiere atender ya; sin ella, se abre el formulario solo si no hay que escoger día. */
  const abrir = (g: GrupoAlertas, clave?: string) => {
    setGrupoAbierto(g.id)
    const unica = g.alertas.length === 1 && g.alertas[0]!.estado === 'abierta' ? g.alertas[0]!.clave : null
    // Con varios días se abre el que ya tenía algo escrito.
    const conTexto = g.alertas.find((a) => a.estado !== 'cerrada' && borradores[a.clave] && !borradores[a.clave]!.cancelado)?.clave
    setAtendiendo(atiende ? (clave ?? conTexto ?? unica) : null)
    setGuardada(null)
  }
  const alternar = (g: GrupoAlertas) => {
    if (grupoAbierto !== g.id) return abrir(g)
    setGrupoAbierto(null)
    setAtendiendo(null)
  }

  const pedida = useRef(parametros.get('alerta'))
  useEffect(() => {
    const g = pedida.current ? [...gruposCriticos, ...gruposAvisos].find((x) => x.id === pedida.current) : undefined
    pedida.current = null
    if (!g) return
    if (g.severidad === 'aviso') setVerAvisos(true)
    abrir(g)
    enfocar.current = idFila(g.id)
    // Solo al abrir la pantalla desde Red.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const alGuardar = (a: Alerta, estado: EstadoAtencion, accion: string) => {
    setRecientes({ de: datos, cambios: { ...cambios, [a.clave]: { estado, accion, atendida_por: null, atendio: null, atendida_en: new Date().toISOString() } } })
    setBorradores((b) => sin(b, a.clave))
    setAtendiendo(null)
    const [g] = agruparAlertas([a])
    setGuardada(`${asuntoDe(g!)}, ${fechaCorta(a.fecha)}: ${estado === 'cerrada' ? 'alerta cerrada' : 'alerta atendida'}.`)
    enfocar.current = idAviso
    recargar()
  }

  const masAntigua = gruposCriticos
    .flatMap((grupo) => grupo.alertas.filter((a) => a.estado === 'abierta').map((alerta) => ({ grupo, alerta })))
    .reduce<{ grupo: GrupoAlertas; alerta: Alerta } | null>((x, y) => (!x || y.alerta.fecha < x.alerta.fecha ? y : x), null)

  const pintar = (grupos: GrupoAlertas[]) => (
    <ul role="list">
      {grupos.map((g) => {
        const abierta = grupoAbierto === g.id
        const cifra = cifraGrupo(g)
        const sinGuardar = g.alertas.some((a) => borradores[a.clave] && !borradores[a.clave]!.cancelado)
        return (
          <FilaAlerta
            key={g.id}
            id={idFila(g.id)}
            alTocar={() => alternar(g)}
            abierta={abierta}
            verbo={atiende && g.alertas.some((a) => a.estado === 'abierta') ? 'Atender' : 'Ver'}
            titulo={asuntoDe(g)}
            detalle={detalleGrupo(g, datos.hoy)}
            masDetalle={antiguedadGrupo(g, nombres.get(g.centro_id) ?? 'Centro', datos.hoy)}
            estado={sinGuardar && !abierta ? <Insignia estado="pendiente" texto="Texto sin guardar" icono="lapiz" /> : estadoGrupo(g.alertas)}
            {...cifra}
          >
            <ul role="list" className="flex flex-col gap-4">
              {g.alertas.map((a) => (
                <DetalleAlerta
                  key={a.clave}
                  alerta={a}
                  asunto={asuntoDe(g)}
                  provisional={a.por_definir && !todasProvisionales}
                  atiende={atiende}
                  idBoton={idBoton(a.clave)}
                  alAtender={() => {
                    setAtendiendo(a.clave)
                    setGuardada(null)
                    enfocar.current = idCampo(a.clave)
                  }}
                >
                  {atendiendo === a.clave ? (
                    <AtenderAlerta
                      id={idCampo(a.clave)}
                      alerta={a}
                      texto={borradores[a.clave]?.texto ?? a.accion ?? ''}
                      onTexto={(texto) =>
                        setBorradores((b) => (texto === (a.accion ?? '') ? sin(b, a.clave) : { ...b, [a.clave]: { texto } }))
                      }
                      alGuardar={(estado, accion) => alGuardar(a, estado, accion)}
                      alCancelar={() => {
                        setBorradores((b) => (b[a.clave] ? { ...b, [a.clave]: { texto: b[a.clave]!.texto, cancelado: true } } : b))
                        setAtendiendo(null)
                        if (g.alertas.length === 1) setGrupoAbierto(null)
                        enfocar.current = g.alertas.length === 1 ? idFila(g.id) : idBoton(a.clave)
                      }}
                    />
                  ) : null}
                </DetalleAlerta>
              ))}
            </ul>
          </FilaAlerta>
        )
      })}
    </ul>
  )

  const provisionales = visibles.filter((a) => a.por_definir).length
  const todasProvisionales = provisionales > 0 && provisionales === visibles.length
  const conFiltros = filtro !== 'abiertas' || soloMias || centro !== TODOS
  const quitarFiltros = () => {
    setFiltro('abiertas')
    setSoloMias(false)
    setCentro(TODOS)
  }
  // Con críticas a la vista, los avisos esperan a que se pidan.
  const avisosVisibles = verAvisos || criticas.length === 0 || filtro !== 'abiertas'

  return (
    <div className="flex flex-col gap-5">
      <div className="-mt-3 flex flex-col text-base text-tinta-2">
        {visibles.length > 0 ? <p>{`${cuentaAlertas(visibles)}${filtro === 'abiertas' ? ' por atender' : ''}.`}</p> : null}
        {todasProvisionales ? (
          <p>
            Los límites son provisionales hasta que el MVZ los confirme.
            {tieneAlgunRol(roles, ROLES_ADMINISTRACION) ? (
              <>
                {' '}
                <Link
                  to="/mando/administracion/umbrales"
                  className="font-semibold text-enlace underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta"
                >
                  Ver los límites
                </Link>
              </>
            ) : null}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-5 lg:hidden">
          <Boton variante="enlace" onClick={() => setVerFiltros((v) => !v)} aria-expanded={verFiltros}>
            {verFiltros ? 'Ocultar filtros' : 'Filtrar'}
          </Boton>
          {conFiltros ? (
            <Boton variante="enlace" onClick={quitarFiltros}>
              Quitar filtros
            </Boton>
          ) : null}
        </div>
        <div className={`${verFiltros ? 'flex' : 'hidden lg:flex'} flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-6`}>
          <Selector
            etiqueta="Qué alertas ver"
            valor={filtro}
            onCambio={setFiltro}
            opciones={[
              { valor: 'abiertas', etiqueta: 'Abiertas', cuenta: abiertas.length },
              { valor: 'atendidas', etiqueta: 'Atendidas' },
              { valor: 'todas', etiqueta: 'Todas' },
            ]}
          />
          {datos.centros.length > 1 ? (
            <Selector
              etiqueta="De qué centro"
              valor={centro}
              onCambio={setCentro}
              opciones={[{ valor: TODOS, etiqueta: 'Toda la red' }, ...datos.centros.map((c) => ({ valor: c.centro.id, etiqueta: c.centro.nombre }))]}
            />
          ) : null}
          <label className="inline-flex min-h-12 cursor-pointer items-center gap-2.5 self-start text-base lg:self-auto">
            <input
              type="checkbox"
              checked={soloMias}
              onChange={(e) => setSoloMias(e.target.checked)}
              className="size-6 accent-noche focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta"
            />
            Solo las que me tocan
          </label>
        </div>
        {conFiltros && !verFiltros ? (
          <p className="text-base text-tinta lg:hidden">
            Se ven {filtro === 'todas' ? 'todas las alertas' : `las ${filtro}`}
            {centro === TODOS ? '' : ` de ${nombreCentro(nombres.get(centro) ?? '')}`}
            {soloMias ? ', solo las que te tocan' : ''}.
          </p>
        ) : null}
      </div>

      {guardada ? (
        <div id={idAviso} tabIndex={-1} className="scroll-mt-24 focus:outline-none">
          <Aviso tipo="exito" titulo={guardada} onCerrar={() => setGuardada(null)} />
        </div>
      ) : null}

      {visibles.length === 0 ? (
        conFiltros ? (
          <EstadoVacio
            nota="No hay alertas con estos filtros"
            accion={
              <Boton variante="secundario" onClick={quitarFiltros}>
                Ver todas las abiertas
              </Boton>
            }
          />
        ) : (
          <EstadoVacio vacia nota="Nada por atender" detalle="No hay alertas abiertas. Aquí aparecen cuando algo se sale de su límite." />
        )
      ) : null}

      {gruposCriticos.length > 0 ? (
        <Seccion titulo="Críticas" className="gap-0" accion={<Insignia estado="alerta" texto={plural(criticas.length, 'alerta', 'alertas')} />}>
          {pintar(gruposCriticos)}
        </Seccion>
      ) : null}
      {masAntigua && atiende ? (
        <div>
          {/* Con una alerta abierta para atender, el amarillo es de «Marcar atendida». */}
          <Boton
            variante={atendiendo ? 'secundario' : 'primario'}
            tamano="captura"
            className="w-full sm:w-auto sm:px-8"
            onClick={() => {
              abrir(masAntigua.grupo, masAntigua.alerta.clave)
              enfocar.current = idFila(masAntigua.grupo.id)
            }}
          >
            Atender la más antigua
            <Icono nombre="siguiente" className="size-5" />
          </Boton>
        </div>
      ) : null}
      {gruposAvisos.length > 0 ? (
        avisosVisibles ? (
          <Seccion titulo="Avisos" className="mt-3 gap-0" accion={<Insignia estado="aviso" texto={plural(avisos.length, 'aviso', 'avisos')} />}>
            {pintar(gruposAvisos)}
          </Seccion>
        ) : (
          <Boton
            variante="enlace"
            className="self-start"
            onClick={() => {
              setVerAvisos(true)
              enfocar.current = idFila(gruposAvisos[0]!.id)
            }}
          >
            {avisos.length === 1 ? 'Ver el aviso' : `Ver los ${avisos.length} avisos`}
          </Boton>
        )
      ) : null}
      <p className="text-base text-tinta-2">Se revisan los últimos 14 días; en rutinas sin capturar, los últimos 7.</p>
    </div>
  )
}

/** Si ya se atendió, en una palabra. Lo que sigue abierto no lleva nada: es lo normal en la lista. */
function estadoGrupo(alertas: Alerta[]): ReactNode {
  const abiertas = alertas.filter((a) => a.estado === 'abierta').length
  if (abiertas === alertas.length) return null
  if (abiertas > 0) return <Insignia estado="pendiente" texto={`${abiertas} por atender`} />
  const varias = alertas.length > 1
  return <Insignia estado="completo" texto={`${alertas.every((a) => a.estado === 'cerrada') ? 'Cerrada' : 'Atendida'}${varias ? 's' : ''}`} />
}

interface PropsDetalle {
  alerta: Alerta
  asunto: string
  /** Solo si unas alertas tienen el límite confirmado y otras no; si son todas, se dice una vez arriba. */
  provisional: boolean
  atiende: boolean
  idBoton: string
  alAtender: () => void
  /** El formulario, si se está atendiendo. */
  children: ReactNode
}

function DetalleAlerta({ alerta: a, asunto, provisional, atiende, idBoton, alAtender, children }: PropsDetalle) {
  const atendida = a.estado !== 'abierta'
  const boton =
    atiende && a.estado !== 'cerrada' && !children ? (
      <Boton id={idBoton} variante="enlace" className="self-start" onClick={alAtender}>
        {/* Un solo renglón de texto: si no, `gap` separa las palabras. */}
        <span>
          {atendida ? 'Actualizar o cerrar' : 'Atender'} <span className="sr-only">{`${asunto}, ${fechaCorta(a.fecha)}`}</span>
        </span>
      </Boton>
    ) : null
  return (
    <li className="flex flex-col gap-2 border-l-4 border-pulpa pl-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <p className="text-base">
          <span className="font-bold">{fechaCorta(a.fecha)}</span>: {textoMedicion(a)}
          {provisional ? <span className="text-tinta-2"> (límite provisional)</span> : null}
        </p>
        {atendida ? <Insignia estado="completo" texto={a.estado === 'cerrada' ? 'Cerrada' : 'Atendida'} /> : null}
        {atendida ? null : boton}
      </div>
      {a.accion && !children ? (
        <p className="max-w-prose text-base wrap-anywhere">
          <span className="font-bold">Qué se hizo:</span> <SinCortar>{a.accion}</SinCortar>
          {a.atendida_en ? (
            <span className="text-tinta-2">
              {' '}
              ({a.atendio ? `atendió ${a.atendio}, ` : ''}
              {fechaCorta(fechaHoyMexico(new Date(a.atendida_en)))})
            </span>
          ) : null}
        </p>
      ) : null}
      {atendida ? boton : null}
      {children}
    </li>
  )
}

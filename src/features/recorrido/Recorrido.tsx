import { useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { t } from '../../lib/idioma/idioma'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import {
  guardarPaso,
  leerMemoria,
  marcarVisto,
  sincronizarRecorridos,
  soltarPaso,
  yaVisto,
  type MemoriaRecorrido,
} from '../../lib/recorrido/memoria'
import type { Espacio } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import type { TipoCliente } from '../../lib/supabase/tipos'
import { DE_LA_PERSONA } from '../../lib/useVolverAlLugar'
import { colocar, type Colocacion } from './colocar'
import { ContextoRecorridoSolo, ESTADO_REPETIR } from './contexto'
import { decidir } from './decidir'
import { ANCLAS_AMARILLAS, recorridoDe, recorridoPortal, textoDe, type DefRecorrido, type PasoRecorrido } from './pasos'
import { Resaltado } from './Resaltado'
import { TarjetaPaso } from './TarjetaPaso'

/** Con señal, cuánto se espera a que la cuenta diga si ya lo vio antes de empezar solo. */
export const ESPERA_CUENTA_MS = 4_000

type Props = { espacio: Espacio } | { espacio: 'portal'; tipo: TipoCliente }

/**
 * Recorrido inicial sobre la pantalla real, según el rol o, en el portal, el tipo de cliente. Va como último hijo del
 * marco: mientras está abierto, sus hermanos quedan inertes. No guarda capturas ni cambia de pantalla.
 */
export function Recorrido(props: Props) {
  const { sesion, roles } = useSesion()
  const uid = sesion?.user?.id
  const def = props.espacio === 'portal' ? recorridoPortal(props.tipo) : recorridoDe(props.espacio, roles)
  // Con `key`, quien entra después en el mismo celular empieza con lo suyo.
  return uid ? <RecorridoDePersona key={uid} uid={uid} def={def} /> : null
}

const contenido = () => document.getElementById('contenido')
const hayLista = () => contenido()?.querySelector('[data-recorrido-lista]') != null

function vigilarLista(avisar: () => void): () => void {
  const elemento = contenido()
  if (!elemento) return () => {}
  const observador = new MutationObserver(avisar)
  observador.observe(elemento, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-recorrido-lista'] })
  return () => observador.disconnect()
}

/** Lo visto nunca se olvida mientras la app está abierta, aunque el celular no deje guardar. */
function conLoVisto(nueva: MemoriaRecorrido, antes: MemoriaRecorrido): MemoriaRecorrido {
  const vistos = { ...nueva.vistos }
  for (const [clave, version] of Object.entries(antes.vistos)) vistos[clave] = Math.max(vistos[clave] ?? 0, version)
  return { ...nueva, vistos }
}

function RecorridoDePersona({ uid, def }: { uid: string; def: DefRecorrido | null }) {
  const { cliente, destinoAcceso, sesionSinConexion } = useSesion()
  const { pathname, search, key, state } = useLocation()
  const navegar = useNavigate()
  const enLinea = useEnLinea()
  const solo = useContext(ContextoRecorridoSolo)
  const lista = useSyncExternalStore(vigilarLista, hayLista)

  const [memoria, setMemoria] = useState(() => leerMemoria(uid))
  const poner = (nueva: MemoriaRecorrido) => setMemoria((antes) => conLoVisto(nueva, antes))
  const [respuesta, setRespuesta] = useState<'esperando' | 'contesto' | 'vencio'>('esperando')
  // Lo pidió la persona: aunque la cuenta diga que ya lo vio, no se cierra.
  const pedido = useRef(false)
  // Cada visita a la pantalla empieza sin tocar.
  const [visita, setVisita] = useState({ key, tocada: false })
  if (visita.key !== key) setVisita({ key, tocada: false })

  const decision = decidir({
    def,
    pathname,
    memoria,
    lista,
    repetir: (state as Partial<typeof ESTADO_REPETIR> | null)?.recorrido === ESTADO_REPETIR.recorrido,
    solo,
    destino: destinoAcceso,
    cuenta: enLinea ? respuesta : 'sin_senal',
    tocada: visita.key === key && visita.tocada,
  })
  const { tipo } = decision
  const motivo = decision.tipo === 'empezar' ? decision.motivo : null

  // En pausa la base contesta vacío, y con la sesión sin renovar no contesta: se espera a que se pueda.
  const activa = destinoAcceso === null
  const puedeSincronizar = enLinea && activa && !sesionSinConexion

  const sincronizar = async () => {
    if (!cliente || !puedeSincronizar) return
    const loHabiaVisto = def !== null && yaVisto(leerMemoria(uid), def.clave, def.version)
    const contesto = await sincronizarRecorridos(cliente, uid)
    if (contesto) setRespuesta('contesto')
    const leida = leerMemoria(uid)
    // Empezó solo, sigue en el primer paso y ya lo vio en otro celular: se cierra sin avisar.
    const sobra =
      def !== null &&
      !pedido.current &&
      !loHabiaVisto &&
      yaVisto(leida, def.clave, def.version) &&
      leida.enCurso?.clave === def.clave &&
      leida.enCurso.paso === 0
    if (sobra) poner(soltarPaso(uid))
    else setMemoria((antes) => ({ ...conLoVisto(leida, antes), enCurso: antes.enCurso }))
  }

  const alPoderSincronizar = useEffectEvent(() => void sincronizar())
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- el estado cambia cuando contesta la base, no aquí
    if (puedeSincronizar) alPoderSincronizar()
  }, [puedeSincronizar])

  const esperaCuenta = enLinea && activa && respuesta === 'esperando'
  useEffect(() => {
    if (!esperaCuenta) return
    const reloj = setTimeout(() => setRespuesta((r) => (r === 'esperando' ? 'vencio' : r)), ESPERA_CUENTA_MS)
    return () => clearTimeout(reloj)
  }, [esperaCuenta])

  // Quien ya empezó a usar la pantalla no se interrumpe.
  useEffect(() => {
    if (tipo !== 'esperar') return
    const tocar = () => setVisita({ key, tocada: true })
    const opciones = { passive: true, capture: true }
    for (const evento of DE_LA_PERSONA) window.addEventListener(evento, tocar, opciones)
    return () => {
      for (const evento of DE_LA_PERSONA) window.removeEventListener(evento, tocar, opciones)
    }
  }, [tipo, key])

  const alDecidir = useEffectEvent(() => {
    if (tipo === 'descartar') poner(soltarPaso(uid))
    if (!motivo || !def) return
    pedido.current = motivo === 'repetir'
    poner(guardarPaso(uid, def.clave, def.version, 0))
    if (motivo === 'repetir') {
      void navegar({ pathname, search }, { replace: true, state: null, preventScrollReset: true })
    }
  })
  // oxlint-disable-next-line react/set-state-in-effect -- lo decidido se guarda en el celular, y de ahí sale el estado
  useEffect(() => alDecidir(), [tipo, motivo])

  if (decision.tipo !== 'mostrar' || !def) return null
  const terminar = () => {
    poner(marcarVisto(uid, def.clave, def.version))
    void sincronizar()
  }
  return (
    <Abierto
      def={def}
      paso={decision.paso}
      alIr={(paso) => poner(guardarPaso(uid, def.clave, def.version, paso))}
      alTerminar={terminar}
    />
  )
}

interface PropsAbierto {
  def: DefRecorrido
  /** Desde 0. */
  paso: number
  alIr: (paso: number) => void
  /** Terminarlo y saltarlo se recuerdan igual. */
  alTerminar: () => void
}

function Abierto({ def, paso, alIr, alTerminar }: PropsAbierto) {
  const raiz = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const propia = raiz.current
    const hermanos = [...(propia?.parentElement?.children ?? [])].filter((e) => e !== propia && e.tagName !== 'TITLE')
    for (const hermano of hermanos) hermano.setAttribute('inert', '')
    return () => {
      for (const hermano of hermanos) hermano.removeAttribute('inert')
      contenido()?.focus({ preventScroll: true })
    }
  }, [])

  const alPresionar = useEffectEvent((evento: KeyboardEvent) => {
    if (evento.key === 'Escape') alTerminar()
  })
  useEffect(() => {
    const escuchar = (evento: KeyboardEvent) => alPresionar(evento)
    window.addEventListener('keydown', escuchar)
    return () => window.removeEventListener('keydown', escuchar)
  }, [])

  const actual = def.pasos[paso]
  if (!actual) return null
  const total = def.pasos.length
  return (
    <div ref={raiz}>
      {/* Con `key`, cada paso es un diálogo nuevo: recibe el foco y se lee completo. */}
      <PasoSobrePantalla
        key={paso}
        paso={actual}
        numero={paso + 1}
        total={total}
        grande={def.espacio !== 'mando'}
        alSeguir={() => (paso + 1 < total ? alIr(paso + 1) : alTerminar())}
        alVolver={() => alIr(paso - 1)}
        alSaltar={alTerminar}
      />
    </div>
  )
}

interface PropsPaso {
  paso: PasoRecorrido
  numero: number
  total: number
  /** Botones de captura: Centros y el portal se usan en el celular. */
  grande: boolean
  alSeguir: () => void
  alVolver: () => void
  alSaltar: () => void
}

interface Vista {
  /** Ancla que se encontró en la pantalla. Sin definir: todavía no se busca. */
  ancla: string | null | undefined
  rect: DOMRect | null
  /** Nula mientras no se mide: se mide con el texto de su ancla ya puesto. */
  colocacion: Colocacion | null
}

/** Sin límite de alto, para saber cuánto mide completa. */
const SIN_MEDIR: Colocacion = { lugar: 'centro', altoMaximo: 10_000, mover: false, conHueco: false }

/** La primera ancla con un elemento a la vista. Puede haber dos con el mismo nombre (menú del celular y lateral). */
function buscarAncla(anclas: readonly string[]): { ancla: string; elemento: Element } | null {
  for (const ancla of anclas) {
    for (const elemento of document.querySelectorAll(`[data-recorrido="${ancla}"]`)) {
      const { width, height } = elemento.getBoundingClientRect()
      if (width > 0 && height > 0) return { ancla, elemento }
    }
  }
  return null
}

function mismaVista(a: Vista, b: Vista): boolean {
  const medidas = ({ ancla, rect, colocacion: c }: Vista) =>
    [ancla, rect?.top, rect?.left, rect?.width, rect?.height, c?.lugar, c?.altoMaximo, c?.conHueco]
  const deB = medidas(b)
  return medidas(a).every((valor, i) => valor === deB[i])
}

function PasoSobrePantalla({ paso, numero, total, grande, alSeguir, alVolver, alSaltar }: PropsPaso) {
  const tarjeta = useRef<HTMLDivElement>(null)
  const orillas = useRef<HTMLDivElement>(null)
  // Alto con el texto que señala: sin hueco se lee otro texto y su alto no dice si ahora sí cabría.
  const altoTarjeta = useRef(0)
  const [vista, setVista] = useState<Vista>({ ancla: undefined, rect: null, colocacion: null })
  const { ancla = null, colocacion } = vista
  const sinHueco = colocacion !== null && !colocacion.conHueco
  const senalada = sinHueco ? null : ancla

  /** `puedeMover`: si no cabe, sube lo señalado. Al desplazarse la página no, para no pelear con ella. */
  const medir = useEffectEvent((puedeMover: boolean) => {
    if (!tarjeta.current || !orillas.current) return
    const hallada = buscarAncla(paso.anclas)
    if (vista.ancla !== (hallada?.ancla ?? null)) {
      // Primero se pone su texto; con él se mide.
      setVista({ ancla: hallada?.ancla ?? null, rect: null, colocacion: null })
      return
    }
    if (!sinHueco || !hallada) altoTarjeta.current = tarjeta.current.scrollHeight

    const zonas = getComputedStyle(orillas.current)
    const arriba = parseFloat(zonas.paddingTop) || 0
    const abajo = parseFloat(zonas.paddingBottom) || 0
    const altoVentana = (window.visualViewport?.height ?? window.innerHeight) - arriba - abajo
    const preguntar = (yaMovida: boolean) => {
      const rect = hallada?.elemento.getBoundingClientRect() ?? null
      const enZona = rect && { top: rect.top - arriba, bottom: rect.bottom - arriba }
      return { rect, colocacion: colocar({ rect: enZona, altoVentana, altoTarjeta: altoTarjeta.current, yaMovida }) }
    }

    if (puedeMover) hallada?.elemento.scrollIntoView?.({ block: 'nearest', behavior: 'instant' })
    let puesta = preguntar(!puedeMover)
    if (puesta.colocacion.mover) {
      hallada?.elemento.scrollIntoView?.({ block: 'start', behavior: 'instant' })
      puesta = preguntar(true)
    }
    const nueva: Vista = {
      ancla: hallada?.ancla ?? null,
      rect: puesta.colocacion.conHueco ? puesta.rect : null,
      colocacion: puesta.colocacion,
    }
    setVista((antes) => (mismaVista(antes, nueva) ? antes : nueva))
  })

  // Antes de que se vea: al aparecer y cada vez que cambia lo señalado o el texto.
  // oxlint-disable-next-line react/set-state-in-effect -- solo se sabe dónde va al medirla en la pantalla
  useLayoutEffect(() => medir(true), [vista.ancla])
  // oxlint-disable-next-line react/set-state-in-effect -- igual que arriba
  useLayoutEffect(() => medir(false), [senalada])

  useEffect(() => {
    const acomodar = () => medir(true)
    const seguir = () => medir(false)
    const elemento = contenido()
    const cambia = new MutationObserver(acomodar)
    if (elemento) {
      cambia.observe(elemento, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-recorrido'] })
    }
    // También las barras: «Sin señal» puede aparecer a medio recorrido y bajar lo señalado.
    const crece = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(acomodar)
    if (elemento) crece?.observe(elemento)
    for (const inerte of document.querySelectorAll('[inert]')) crece?.observe(inerte)
    window.addEventListener('resize', acomodar)
    window.visualViewport?.addEventListener('resize', acomodar)
    window.addEventListener('scroll', seguir, { passive: true, capture: true })
    return () => {
      cambia.disconnect()
      crece?.disconnect()
      window.removeEventListener('resize', acomodar)
      window.visualViewport?.removeEventListener('resize', acomodar)
      window.removeEventListener('scroll', seguir, { capture: true })
    }
  }, [])

  // El foco llega cuando el texto ya es el definitivo: es lo que lee el lector de pantalla.
  const medida = colocacion !== null
  useEffect(() => {
    if (medida) tarjeta.current?.focus({ preventScroll: true })
  }, [medida])

  const { lugar, altoMaximo } = colocacion ?? SIN_MEDIR
  const { titulo, texto } = textoDe(paso, senalada)
  return (
    <>
      <div ref={orillas} hidden className="pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]" />
      <Resaltado ancla={senalada} rect={vista.rect} alTocarHueco={alSeguir} />
      <TarjetaPaso
        ref={tarjeta}
        titulo={t(titulo)}
        texto={t(texto)}
        dibujo={paso.dibujo}
        numero={numero}
        total={total}
        tamano={grande ? 'captura' : 'normal'}
        principal={senalada === null || !ANCLAS_AMARILLAS.includes(senalada)}
        lugar={lugar}
        altoMaximo={altoMaximo}
        alSeguir={alSeguir}
        alVolver={alVolver}
        alSaltar={alSaltar}
      />
    </>
  )
}

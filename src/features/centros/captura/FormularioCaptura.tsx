import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Aviso } from '../../../components/Aviso'
import { Boton, EnlaceBoton } from '../../../components/Boton'
import { Cargando } from '../../../components/Cargando'
import type { OpcionEleccion } from '../../../components/CampoEleccion'
import { FilaLista, ListaFilas } from '../../../components/FilaLista'
import { Icono } from '../../../components/Icono'
import { PasoCaptura } from '../../../components/PasoCaptura'
import { SinCortar } from '../../../components/SinCortar'
import { retenerActualizacion } from '../../../lib/actualizacion'
import { esDobleToque } from '../../../lib/dobleToque'
import { aplicarEventos, eventosDeCaptura } from '../../../lib/dominio/aves'
import { esCapturaTardia } from '../../../lib/dominio/capturaTardia'
import { fechaConAnio, fechaLarga } from '../../../lib/dominio/fechas'
import { buscarInsumo } from '../../../lib/dominio/insumos'
import { incubadoraFija, PASO_DE_CARGA_NUEVA, pasoPedido, type PasoPedido } from '../../../lib/dominio/incubacion'
import { plantillaPorId, type CatalogoCentro } from '../../../lib/offline/cache'
import {
  capturaAnterior,
  dependientesDe,
  encolarCaptura,
  guardarBorrador,
  leerCapturaLocal,
  listarBorradores,
  listarCapturasDeTarea,
} from '../../../lib/offline/cola'
import type { CapturaLocal } from '../../../lib/offline/db'
import type { Campo, Plantilla, Problema, ValorCampo, ValoresCaptura } from '../../../lib/routines/tipos'
import { modulosDePlantilla } from '../../../lib/routines/catalogo'
import { validarCaptura } from '../../../lib/routines/validar'
import { leerConCapas, leerOperacion, referenciasDeCaptura, useOperacionCentro, type Operacion } from '../../../lib/offline/operacion'
import { useSesion } from '../../../lib/supabase/sesionContexto'
import { fechaHoyMexico, type CentroResumen, type EstadoTareaRutina, type PlantillaRutinaFila } from '../../../lib/supabase/tipos'
import { usePantalla, type DatosPantalla } from '../../../lib/usePantalla'
import { compararCapturas } from '../estadoHoy'
import { puedeContarYCerrar } from '../rutinasCentro'
import { CampoCaptura } from './CampoCaptura'
import { ConfirmacionEnvio, EstadoCapturaGuardada } from './ConfirmacionEnvio'
import {
  CAMPO_LUGAR_AREA,
  CAMPO_LUGAR_PARVADA,
  aPlantillaMotor,
  atajoTodas,
  avisoAlCerrar,
  calcularPasos,
  camposQueIdentifican,
  cambiosDeProducto,
  cambiosSinEnviar,
  campoParvada,
  capturaPorTerminar,
  conAvesCalculadas,
  conPasoLugar,
  conPasoPedido,
  conUnidadesDelProducto,
  datosParaGuardar,
  eligeLugar,
  fotosDe,
  idControl,
  indicacionPaso,
  mensajeFaltaFoto,
  nuevoId,
  opcionesRecordadas,
  pasoEnEspera,
  pasoPorTerminar,
  preguntaPaso,
  sinMedir,
  textoNumero,
  urlCaptura,
  valoresDeLaApp,
  valoresDesdeDatos,
  valoresFijos,
  verboEnviar,
  type Lugar,
  type ProductosBodega,
} from './logica'

export interface PropsFormularioCaptura {
  /** Versión vigente de la rutina. Si se retoma algo ya capturado, manda la versión de esa captura. */
  fila: PlantillaRutinaFila
  centro: CentroResumen
  catalogo: CatalogoCentro
  /** Rutina programada de su día (UUID v5) o nulo si es por evento. */
  tareaId: string | null
  /** Estado de la tarea en el servidor (caché), si ya existe. */
  estadoServidor?: EstadoTareaRutina | null
  /** `AAAA-MM-DD` (México), para una captura nueva. Si se retoma algo ya capturado, manda su fecha. */
  fecha: string
  /** Área o parvada que fija la tarea. */
  lugar: Lugar
  /** El lugar en palabras («REP-01, Caseta 1»). */
  textoLugar: string | null
  volverA: string
  volverTexto: string
  /** Abrir una captura guardada en el celular (borrador o con error) por su id, de cualquier día. */
  capturaExistenteId?: string | null
  /**
   * Valores con los que arranca una captura nueva (por ejemplo, la parvada y la vacuna que tocan,
   * desde el calendario). No se usan si se retoma un borrador.
   */
  valoresIniciales?: ValoresCaptura
  /**
   * Lo que la app ya sabe de los campos con `llenaLaApp`: manda sobre el borrador y no se pregunta. Se toma al abrir;
   * lo que llegue después no cambia lo que la persona está firmando. La versión de la rutina que no los tenga lo ignora.
   */
  valoresApp?: ValoresCaptura
  /**
   * Abre lo que ya se envió (o está por enviarse) para corregirlo, y vuelve a preguntar estos campos: lo que decían no
   * vale, como un «No» en la firma. Se guarda con el mismo id.
   */
  volverAPedir?: readonly string[]
  /**
   * Otra área de la misma rutina: retoma lo que quedó a medias y, si no hay nada, empieza una captura nueva.
   * Lo que tiene error no se abre aquí (se convertiría en la otra área): se revisa desde Hoy o Por enviar.
   * Nunca muestra «Ya se envió». Para la siguiente área, la página cambia la `key`.
   */
  otraArea?: boolean
  /** Botón secundario al terminar («Registrar otra área»). */
  otra?: { a: string; texto: string }
  /** En una captura sin tarea, retoma solo lo que se empezó en `fecha`. */
  soloDeHoy?: boolean
  /** En una captura sin tarea, a dónde ir para empezar una de hoy si lo retomado es de otro día. */
  empezarDeHoy?: string
  /**
   * Vista previa de una rutina (RF-ADM-02): no lee, guarda ni envía nada, no toma fotos y se puede seguir sin llenar.
   * Es lo que se ve al terminar, en lugar de «Enviada».
   */
  vistaPrevia?: ReactNode
}

/** Lo que va en la barra de arriba. Va suelto para que cada momento de la captura ponga el suyo. */
function EnLaBarra(datos: DatosPantalla) {
  usePantalla(datos)
  return null
}

/** La barra dice de qué parvada o área es («REP-01»); si es de todo el centro, qué rutina. */
function tituloBarra(textoLugar: string | null, lugar: Lugar, nombre: string): string {
  return partesLugar(textoLugar, lugar)[0] || nombre
}

/** Parvada y área por separado. El nombre de un área puede llevar coma: solo se parte si hay parvada. */
function partesLugar(textoLugar: string | null, lugar: Lugar): [string, string] {
  const corte = lugar.parvadaId && textoLugar ? textoLugar.indexOf(', ') : -1
  return textoLugar && corte > 0 ? [textoLugar.slice(0, corte), textoLugar.slice(corte + 2)] : [textoLugar ?? '', '']
}

type Carga =
  | { estado: 'cargando' }
  /** `fila` se fija al abrir: aunque llegue una versión nueva, la captura se termina con la que empezó. */
  | { estado: 'listo'; fila: PlantillaRutinaFila; previa: CapturaLocal | null; ayer: ValoresCaptura | null; pedido: PasoPedido | null; incubadora: string | null; conDependientes: boolean }
  | { estado: 'guardada'; fila: PlantillaRutinaFila; captura: CapturaLocal }
  | { estado: 'yaEnviada' }

/**
 * Captura de una rutina (RF-CEN-04 a 07): carga el borrador si existe y la captura de ayer, y
 * después muestra el formulario por pasos.
 */
export function FormularioCaptura(props: PropsFormularioCaptura) {
  const { fila, centro, tareaId } = props
  const [carga, setCarga] = useState<{ de: string; valor: Carga } | null>(null)
  const clave = `${tareaId ?? `nueva:${fila.codigo}:${props.capturaExistenteId ?? ''}`}|${centro.id}`
  // Se lee una sola vez por rutina: si el catálogo se refresca mientras capturas, no se reinicia.
  const entrada = useRef(props)
  useLayoutEffect(() => {
    entrada.current = props
  })

  useEffect(() => {
    let activo = true
    const { fila: f, centro: c, catalogo, tareaId: t, estadoServidor, fecha, lugar, capturaExistenteId, valoresIniciales, otraArea, soloDeHoy, volverAPedir, vistaPrevia } = entrada.current
    const cargar = async (): Promise<Carga> => {
      if (vistaPrevia) return { estado: 'listo', fila: f, previa: null, ayer: null, pedido: f.codigo === 'R-04' ? PASO_DE_CARGA_NUEVA : null, incubadora: null, conDependientes: false }
      let previa: CapturaLocal | null = null
      const operacion = f.codigo === 'R-04' ? await leerOperacion(c.id).catch(() => null) : null
      try {
        if (capturaExistenteId) {
          const guardada = await leerCapturaLocal(capturaExistenteId)
          previa = guardada && guardada.plantillaCodigo === f.codigo && guardada.centroId === c.id ? guardada : null
        } else if (t) {
          // La captura de la tarea: con el id de la tarea o, si la rutina pide elegir área o parvada,
          // con su propio id (se retoma la que siga con error o en borrador; si no, la misma que cuenta en Hoy).
          const propia = await leerCapturaLocal(t)
          const deLaTarea = propia ? [propia] : await listarCapturasDeTarea(t)
          previa = otraArea
            ? (deLaTarea.find((x) => x.estado === 'borrador') ?? null)
            : (capturaPorTerminar(deLaTarea) ?? [...deLaTarea].sort(compararCapturas)[0] ?? null)
        } else {
          // SUPUESTO: una rutina por evento retoma su último borrador sin enviar, si lo hay.
          const lista = await listarBorradores(c.id)
          // Si se llegó con datos en la liga (por ejemplo, «Registrar vacuna» de una parvada), solo se
          // retoma un borrador con esos mismos datos; si no, se empieza uno nuevo.
          const fijos = Object.entries(valoresIniciales ?? {})
          previa =
            lista.find((x) => {
              if (x.tareaId !== null || x.plantillaCodigo !== f.codigo) return false
              if (soloDeHoy && x.fecha !== fecha) return false
              // Un lote que ya existe y quedó a medias no es una carga nueva: se sigue desde Incubación o Por enviar.
              if (x.enviadaEn || operacion?.lotes.some((l) => l.id === x.id)) return false
              const datos = valoresDesdeDatos(x.datos)
              return fijos.every(([k, v]) => String(datos[k] ?? '') === String(v ?? ''))
            }) ?? null
        }
      } catch {
        previa = null
      }
      const suFila = (previa && plantillaPorId(catalogo, previa.plantillaId)) ?? f
      const pedido = operacion && previa && previa.estado !== 'enviada' ? pasoPedido(operacion, previa, fechaHoyMexico()) : null
      // Un borrador se retoma; una captura que el servidor rechazó (error) también se abre para corregirla. Un lote
      // con una corrección por enviar se abre para agregarle su paso: se vuelve borrador hasta que algo cambia.
      if (previa && previa.estado !== 'borrador' && previa.estado !== 'error' && !pedido && !volverAPedir) return { estado: 'guardada', fila: suFila, captura: previa }
      // SUPUESTO: una rutina que el servidor ya tiene enviada o revisada no se vuelve a capturar aquí.
      if (!previa && !otraArea && (estadoServidor === 'enviada' || estadoServidor === 'revisada')) return { estado: 'yaEnviada' }
      let ayer: ValoresCaptura | null = null
      try {
        const anterior = await capturaAnterior({
          plantillaId: suFila.id,
          plantillaCodigo: f.codigo,
          areaId: lugar.areaId,
          parvadaId: lugar.parvadaId,
          fecha: previa?.fecha ?? fecha,
        })
        ayer = anterior ? valoresDesdeDatos(anterior) : null
      } catch {
        ayer = null
      }
      // Aquí llega sin paso pedido lo que no es un lote por atender: una carga nueva o uno que ya nació.
      const suPedido = pedido ?? (f.codigo === 'R-04' ? PASO_DE_CARGA_NUEVA : null)
      const conDependientes = f.codigo === 'R-07' && previa !== null && (await dependientesDe(previa.id).catch(() => [])).length > 0
      return { estado: 'listo', fila: suFila, previa, ayer, pedido: suPedido, incubadora: operacion && previa ? incubadoraFija(operacion, previa) : null, conDependientes }
    }
    cargar().then((valor) => {
      if (activo) setCarga({ de: clave, valor })
    })
    return () => {
      activo = false
    }
  }, [clave])

  const actual = carga?.de === clave ? carga.valor : { estado: 'cargando' as const }
  const barra = props.vistaPrevia ? null : <EnLaBarra titulo={tituloBarra(props.textoLugar, props.lugar, fila.nombre)} />
  switch (actual.estado) {
    case 'cargando':
      return (
        <>
          {barra}
          <Cargando texto="Abriendo la rutina…" />
        </>
      )
    case 'guardada':
    case 'yaEnviada':
      return (
        <>
          {barra}
          <EstadoCapturaGuardada
            captura={actual.estado === 'guardada' ? actual.captura : null}
            nombre={actual.estado === 'guardada' ? actual.fila.nombre : fila.nombre}
            volverA={props.volverA}
            volverTexto={props.volverTexto}
            otra={props.otra}
          />
        </>
      )
    case 'listo':
      return <Formulario key={clave} {...props} fila={actual.fila} previa={actual.previa} ayer={actual.ayer} pedido={actual.pedido} incubadora={actual.incubadora} conDependientes={actual.conDependientes} />
  }
}

interface PropsFormulario extends PropsFormularioCaptura {
  previa: CapturaLocal | null
  ayer: ValoresCaptura | null
  /** En un lote que ya existe, el paso que toca registrar. */
  pedido: PasoPedido | null
  /** En un lote que el servidor ya tiene, su incubadora: ya no se puede cambiar. */
  incubadora: string | null
  /** Es una separación que no ha llegado y en el celular ya hay capturas de la parvada nueva. */
  conDependientes: boolean
}

/** El campo de R-04 que es el lugar de la captura. */
const CAMPO_INCUBADORA = 'incubadora'

/** Movimientos de parvada (R-07) que fijan cuántas aves hay. */
const FIJAN_AVES = ['conteo', 'sexado', 'cierre']

function agrupar(problemas: Problema[]): Map<string, string[]> {
  const m = new Map<string, string[]>()
  for (const p of problemas) {
    const lista = m.get(p.campo) ?? []
    if (!lista.includes(p.mensaje)) lista.push(p.mensaje)
    m.set(p.campo, lista)
  }
  return m
}

function vacio(v: ValorCampo): boolean {
  return v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0)
}

function Formulario({ fila, centro, catalogo, tareaId, fecha: fechaNueva, lugar, textoLugar, volverA, volverTexto, previa, ayer, pedido, incubadora, conDependientes, valoresIniciales, valoresApp, volverAPedir, otraArea, otra, empezarDeHoy, vistaPrevia }: PropsFormulario) {
  const { persona, sesion } = useSesion()
  // Un borrador de otro día se queda en su día, aunque se retome hoy desde Capturar.
  const fechaInicial = previa?.fecha ?? fechaNueva
  const [hoyAlAbrir] = useState(fechaHoyMexico)
  // Si el servidor ya la tiene, corregirla no cambia cuándo se capturó. Sin tarea no cuenta en el cumplimiento.
  const [despues] = useState(() => tareaId !== null && !previa?.resultado && esCapturaTardia(fechaInicial, new Date().toISOString()))
  const plantillaBase: Plantilla = useMemo(() => conPasoLugar(aPlantillaMotor(fila), lugar), [fila, lugar])
  const fijos = useMemo(() => valoresFijos(plantillaBase, lugar), [plantillaBase, lugar])
  const [deLaApp] = useState<ValoresCaptura>(() => valoresDeLaApp(plantillaBase, valoresApp))
  const idsFijos = useMemo(() => new Set([...Object.keys(fijos), ...Object.keys(deLaApp)]), [fijos, deLaApp])

  // SUPUESTO: la captura de una rutina de hoy usa el mismo UUID que su tarea cuando la tarea fija el
  // lugar (o la rutina no pide área ni parvada). Así, si dos celulares capturan la misma tarea sin
  // señal, el servidor las junta por campo (RF-CEN-05) y nunca duplica. Si la rutina pide elegir el
  // área o la parvada (R-10 limpieza por centro), cada captura lleva su propio UUID y apunta a la
  // tarea con `tarea_id`: dos celulares en áreas distintas no chocan.
  const [capturaId] = useState(() => {
    if (previa) return previa.id
    return tareaId && !eligeLugar(plantillaBase, lugar) ? tareaId : nuevoId()
  })
  // Aves presentes, último kilometraje y existencias guardados en el celular (RF-CEN-07, sin señal), con lo que falta
  // por enviar y sin esta misma captura: al corregirla no se compara contra lo que ella ya restó.
  const { operacion } = useOperacionCentro(vistaPrevia ? null : centro.id, hoyAlAbrir, { sinCaptura: capturaId })
  const [creadaEn] = useState(() => previa?.capturadoEn ?? new Date().toISOString())
  // Quién captura: el motor solo la envía con la sesión de esta persona (celular compartido).
  const autorId = sesion?.user?.id ?? persona?.id ?? null
  // Lo que ya viene puesto en una captura nueva.
  const [deInicio] = useState<ValoresCaptura>(() => (previa ? {} : { ...opcionesRecordadas(plantillaBase, ayer), ...valoresIniciales }))
  const [valores, setValores] = useState<ValoresCaptura>(() => {
    const inicial: ValoresCaptura = { ...deInicio, ...valoresDesdeDatos(previa?.datos), ...fijos, ...deLaApp }
    // El lugar elegido en el paso «Lugar» viaja en areaId/parvadaId (no en datos): se recupera al retomar.
    if (previa?.areaId && plantillaBase.campos.some((c) => c.id === CAMPO_LUGAR_AREA)) inicial[CAMPO_LUGAR_AREA] = previa.areaId
    if (previa?.parvadaId && plantillaBase.campos.some((c) => c.id === CAMPO_LUGAR_PARVADA)) inicial[CAMPO_LUGAR_PARVADA] = previa.parvadaId
    if (incubadora) inicial[CAMPO_INCUBADORA] = incubadora
    for (const campo of volverAPedir ?? []) delete inicial[campo]
    return inicial
  })
  // Lo que fija las aves dice cuántas hay al terminarlo: con el día en que se empezó, las muertas de en medio se
  // restarían otra vez. Lo demás que se empezó otro día, como un descarte, sí ocurrió ese día.
  const sinIntentar = fila.codigo === 'R-07' && previa?.estado === 'borrador' && !previa.ultimoIntento && !previa.resultado
  const fechaDe = (v: ValoresCaptura): string => (sinIntentar && FIJAN_AVES.includes(String(v.tipo)) ? hoyAlAbrir : fechaInicial)
  const fecha = fechaDe(valores)
  const [actualizados, setActualizados] = useState<Record<string, string>>(() => {
    // Lo que pone la app es de este momento, aunque el borrador sea de antes.
    const ahora = new Date().toISOString()
    const marcasApp = Object.fromEntries(Object.keys(deLaApp).map((k) => [k, ahora]))
    if (previa) {
      // Un cambio de incubadora que el servidor no acepta se deshace al abrir: su marca tampoco cuenta.
      return { ...Object.fromEntries(Object.entries(previa.camposActualizadosEn).filter(([campo]) => !incubadora || campo !== CAMPO_INCUBADORA)), ...marcasApp }
    }
    // Lo preseleccionado cuenta como capturado al abrir (viaja con su marca de tiempo).
    return { ...Object.fromEntries(Object.keys(deInicio).map((k) => [k, creadaEn])), ...marcasApp }
  })
  // Lo último capturado: una foto que termina de guardarse después de otro cambio no lo deshace.
  const ultimo = useRef({ valores, campos: actualizados })
  const [intentados, setIntentados] = useState<ReadonlySet<number>>(() => new Set())
  const [intentoEnviar, setIntentoEnviar] = useState(false)
  const [fase, setFase] = useState<'llenando' | 'enviando' | 'enviada'>('llenando')
  /** La parvada que se quedó sin aves con este movimiento: al terminar se ofrece cerrarla. */
  const [porCerrar, setPorCerrar] = useState<string | null>(null)
  const [errorBorrador, setErrorBorrador] = useState(false)
  // Para la barra: hay algo en el celular, y si el último cambio está tardando en guardarse.
  const [hayGuardado, setHayGuardado] = useState(previa !== null)
  const [tarda, setTarda] = useState(false)
  const relojTarda = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null)
  const retomado = previa !== null
  // Lo que ya estaba en la cola al abrir no es un cambio de esta visita ni quedó a medias.
  const [cambiosDesde, setCambiosDesde] = useState(() =>
    previa?.estado === 'pendiente' || previa?.estado === 'enviando' ? previa.capturadoEn : previa?.enviadaEn,
  )
  const plantilla = useMemo(
    () => conPasoPedido(plantillaBase, pedido, valores, cambiosSinEnviar({ camposActualizadosEn: actualizados, enviadaEn: cambiosDesde })),
    [plantillaBase, pedido, valores, actualizados, cambiosDesde],
  )

  // Las aves guardadas en el celular son las de hoy: en una captura de otro día darían avisos falsos. El servidor la revisa.
  const conAves = fecha === hoyAlAbrir
  const referencias = useMemo(
    () => referenciasDeCaptura(operacion, fila.codigo, valores, lugar.parvadaId, { conAves }),
    [operacion, fila.codigo, valores, lugar.parvadaId, conAves],
  )
  const resultado = useMemo(() => {
    const r = validarCaptura(plantilla, valores, { ayer: ayer ?? undefined, deOtroDia: !conAves, referencias, fecha })
    return { ...r, avisos: conAvesCalculadas(plantilla.codigo, r.avisos, referencias) }
  }, [plantilla, valores, ayer, conAves, referencias, fecha])
  const pasos = useMemo(() => calcularPasos(plantilla, valores, idsFijos), [plantilla, valores, idsFijos])
  const porId = useMemo(() => new Map(plantilla.campos.map((c) => [c.id, c])), [plantilla])

  // La foto obligatoria que falta se dice con su nombre: «Falta la foto del frasco con el lote».
  const errores = useMemo(() => {
    const lista = resultado.errores.map((e) => {
      const campo = porId.get(e.campo)
      return campo?.tipo === 'foto' && vacio(valores[e.campo]) ? { ...e, mensaje: mensajeFaltaFoto(campo) } : e
    })
    return agrupar(lista)
  }, [resultado.errores, porId, valores])
  // En cada paso, los avisos de rango se ven al momento; «igual que ayer» solo tiene sentido con todo
  // capturado, así que se muestra en el resumen (si no, saltaría con el primer número que coincida).
  const plantillaSinAyer = useMemo(
    () => ({ ...plantilla, validaciones: plantilla.validaciones.filter((v) => v.tipo !== 'repite_ayer') }),
    [plantilla],
  )
  const avisos = useMemo(
    () => agrupar(conAvesCalculadas(plantillaSinAyer.codigo, validarCaptura(plantillaSinAyer, valores, { ayer: ayer ?? undefined, referencias, fecha }).avisos, referencias)),
    [plantillaSinAyer, valores, ayer, referencias, fecha],
  )

  const pasoDeCampo = (campoId: string): number => pasos.findIndex((p) => p.campos.some((c) => c.id === campoId))

  // Al retomar un borrador se abre en el primer paso con algo por corregir; si no hay, en el paso del lote que
  // falta registrar o en el que quedó esperando y, si tampoco, en el resumen. Lo que rechazó el servidor se abre en el resumen, con el motivo,
  // aunque le falte el paso del lote: eso se dice al enviar.
  const [paso, setPaso] = useState(() => {
    if (!retomado) return 0
    const rechazada = previa?.estado === 'error'
    const porCorregir = rechazada ? agrupar(validarCaptura(plantillaBase, valores, { ayer: ayer ?? undefined, referencias, fecha }).errores) : errores
    const primero = pasos.findIndex((p) => p.campos.some((c) => porCorregir.has(c.id)))
    if (primero !== -1) return primero
    if (rechazada) return pasos.length
    const porTerminar = pasoPorTerminar(pasos, pedido, valores)
    if (porTerminar !== -1) return porTerminar
    const enEspera = pasoEnEspera(fila.codigo, pasos, valores)
    return enEspera === -1 ? pasos.length : enEspera
  })
  const total = pasos.length + 1
  const pasoActual = Math.min(paso, pasos.length)
  const enResumen = pasoActual === pasos.length

  // El aviso de «seguiste donde te quedaste» solo hace falta al abrir: al cambiar de paso se quita.
  const [pasoInicial, setPasoInicial] = useState<number | null>(pasoActual)
  // Un lote abierto para completarlo es un borrador, pero si nadie le ha cambiado nada no quedó a medias.
  const [quedoAMedias] = useState(
    () => previa !== null && cambiosSinEnviar({ camposActualizadosEn: previa.camposActualizadosEn, enviadaEn: cambiosDesde }).length > 0,
  )

  const refTitulo = useRef<HTMLHeadingElement>(null)
  const refErrores = useRef<HTMLHeadingElement>(null)
  // Otra área reemplaza a la pantalla de «Enviada» sin cambiar de dirección: su título también recibe el foco.
  const cambioDePaso = useRef(otraArea === true)
  // Cuándo apareció este paso: «Siguiente» y «Enviar» ocupan el mismo lugar de la pantalla.
  const pasoDesde = useRef(-Infinity)
  useLayoutEffect(() => {
    if (cambioDePaso.current) pasoDesde.current = performance.now()
  }, [pasoActual])
  useEffect(() => {
    if (cambioDePaso.current) {
      // Cada paso empieza desde arriba, con sus huevos a la vista.
      window.scrollTo(0, 0)
      refTitulo.current?.focus({ preventScroll: true })
    }
    cambioDePaso.current = false
  }, [pasoActual])

  const guardando = useRef<Promise<void>>(Promise.resolve())
  const cerrado = useRef(false)
  const enviandoRef = useRef(false)
  // Lo último que se cambió y todavía no queda en el celular (guardándose, o no se pudo): mientras tanto
  // una versión nueva de la app no recarga la página.
  const sinGuardar = useRef<{ captura: CapturaLocal; soltar: () => void } | null>(null)
  const soltarSinGuardar = () => {
    sinGuardar.current?.soltar()
    sinGuardar.current = null
  }
  useEffect(
    () => () => {
      soltarSinGuardar()
      clearTimeout(relojTarda.current)
    },
    [],
  )

  // Áreas y parvadas de los módulos de la rutina (la incubadora de R-04 entre las áreas de incubación).
  // SUPUESTO: si la rutina es general o el filtro deja la lista vacía, se ofrecen todas las del centro.
  const opcionesLugar = useMemo(() => {
    const modulos = new Set<string>(modulosDePlantilla({ modulo: fila.modulo ?? '' }))
    const tipoModulo = new Map(catalogo.modulos.map((m) => [m.id, m.tipo as string]))
    const activas = catalogo.areas.filter((a) => a.activa)
    const delModulo = activas.filter((a) => a.modulo_id && modulos.has(tipoModulo.get(a.modulo_id) ?? ''))
    const areasRutina = modulos.size > 0 && delModulo.length > 0 ? delModulo : activas
    const nombreArea = new Map(catalogo.areas.map((a) => [a.id, a.nombre]))
    const idsAreas = new Set(delModulo.map((a) => a.id))
    const vivas = catalogo.parvadas.filter((p) => p.activa)
    const parvadasModulo = vivas.filter((p) => p.area_id && idsAreas.has(p.area_id))
    const parvadasRutina = modulos.size > 0 && parvadasModulo.length > 0 ? parvadasModulo : vivas
    return {
      areas: areasRutina.map((a): OpcionEleccion => ({ valor: a.id, etiqueta: a.nombre })),
      parvadas: parvadasRutina.map(
        (p): OpcionEleccion => ({ valor: p.id, etiqueta: p.codigo, detalle: p.area_id ? nombreArea.get(p.area_id) : undefined }),
      ),
    }
  }, [catalogo, fila.modulo])
  const { areas, parvadas } = opcionesLugar
  const centros = useMemo(
    () => (vistaPrevia ? [{ id: 'otro', nombre: 'Centro de prueba' }] : (operacion?.centrosRed ?? [])).filter((c) => c.id !== centro.id).map((c): OpcionEleccion => ({ valor: c.id, etiqueta: c.nombre })),
    [vistaPrevia, operacion?.centrosRed, centro.id],
  )

  const productos = useMemo((): ProductosBodega => {
    const { insumos = [], insumosNombres: nombres = [], existencias = [] } = operacion ?? {}
    const recientes = existencias.flatMap((e) => buscarInsumo(e.producto, insumos, nombres)?.id ?? [])
    return { insumos, nombres, recientes }
  }, [operacion])

  /** Las parvadas activas y la que ya estaba elegida en ese campo, aunque se haya cerrado mientras tanto. */
  const parvadasPara = (campo: Campo): OpcionEleccion[] => {
    const elegida = campo.tipo === 'parvada' ? catalogo.parvadas.find((p) => p.id === valores[campo.id]) : undefined
    if (!elegida || parvadas.some((p) => p.valor === elegida.id)) return parvadas
    return [...parvadas, { valor: elegida.id, etiqueta: elegida.codigo, detalle: elegida.activa ? undefined : 'Cerrada' }]
  }

  /** Área y parvada de la captura: las de la tarea, o las que eligió la persona. */
  const lugarDe = (v: ValoresCaptura): Lugar => {
    const elegida = (tipo: 'area' | 'parvada'): string | null => {
      const sintetico = v[tipo === 'area' ? CAMPO_LUGAR_AREA : CAMPO_LUGAR_PARVADA]
      if (typeof sintetico === 'string' && sintetico) return sintetico
      const campo = plantilla.campos.find((c) => c.tipo === tipo)
      const valor = campo ? v[campo.id] : null
      return typeof valor === 'string' && valor ? valor : null
    }
    return { areaId: lugar.areaId ?? elegida('area'), parvadaId: lugar.parvadaId ?? elegida('parvada') }
  }

  // Un movimiento de aves o de bodega que ya se quiso enviar y el servidor no tiene conserva su hora al corregirlo: de ella depende si va
  // antes o después de un conteo (si el servidor ya lo tiene, él guarda la primera).
  // SUPUESTO: un borrador que nunca se envió cuenta desde que se termina.
  const conservaHora = ['R-07', 'R-08'].includes(fila.codigo) && !!previa && !previa.resultado && (previa.estado === 'error' || !!previa.ultimoIntento)

  const armarCaptura = (v: ValoresCaptura, campos: Record<string, string>, estado: CapturaLocal['estado']): CapturaLocal => {
    const l = lugarDe(v)
    return {
      id: capturaId,
      tareaId,
      centroId: centro.id,
      plantillaId: fila.id,
      plantillaVersion: fila.version,
      plantillaCodigo: fila.codigo,
      fecha: fechaDe(v),
      areaId: l.areaId,
      parvadaId: l.parvadaId,
      datos: datosParaGuardar(plantilla, v),
      camposActualizadosEn: campos,
      fotoIds: fotosDe(plantilla, v),
      // SUPUESTO: si otra persona retoma un borrador o una captura con error en este celular, pasa a
      // ser suya (la envía con su sesión).
      autorId,
      capturadoEn: estado === 'borrador' || conservaHora ? creadaEn : new Date().toISOString(),
      estado,
      intentos: 0,
    }
  }

  /** La parvada, si este movimiento la deja en 0 aves. Se calcula al enviar: después la descarga ya lo trae contado. */
  const parvadaSinAves = async (c: CapturaLocal): Promise<string | null> => {
    if (c.plantillaCodigo !== 'R-07' || c.datos.tipo === 'cierre' || !puedeContarYCerrar(catalogo, centro)) return null
    // Quien envía muy rápido puede ganarle a la lectura de las aves guardadas. Si no se pueden leer, solo no se ofrece.
    const leida: Operacion | null = operacion ?? (await leerConCapas(centro.id, autorId, { sinCaptura: capturaId, hoy: hoyAlAbrir }).then((l) => l.operacion, () => null))
    const aves = leida?.aves.find((a) => a.parvada_id === c.parvadaId)
    if (!aves || !catalogo.parvadas.some((p) => p.id === c.parvadaId && p.activa)) return null
    const queda = aplicarEventos(aves, eventosDeCaptura({ id: c.id, codigo: 'R-07', fecha: c.fecha, capturadoEn: c.capturadoEn, parvadaId: c.parvadaId, datos: c.datos }))
    return !queda.aproximado && queda.hembras_actuales + queda.machos_actuales === 0 ? c.parvadaId : null
  }

  /** Lo que ya no se puede cambiar, con su valor en palabras y el porqué. */
  const fijoDe = (campo: Campo): { texto: string; motivo: string } | undefined => {
    if (incubadora && campo.id === CAMPO_INCUBADORA) {
      return {
        texto: catalogo.areas.find((a) => a.id === incubadora)?.nombre ?? 'La misma de la carga',
        motivo: 'Ya no se puede cambiar: el lote se envió con esta incubadora.',
      }
    }
    // Con otro tipo o de otra parvada, las capturas de la parvada nueva se quedarían sin la suya.
    if (!conDependientes) return undefined
    const motivo = 'Ya no se puede cambiar: en este celular hay capturas de la parvada nueva.'
    const valor = valores[campo.id]
    if (campo.id === 'tipo') return { texto: campo.opciones?.find((o) => o.valor === valor)?.etiqueta ?? 'El mismo movimiento', motivo }
    if (campo.id === campoParvada(plantilla)?.id) return { texto: catalogo.parvadas.find((p) => p.id === valor)?.codigo ?? 'La misma parvada', motivo }
    return undefined
  }

  const cambiar = (campoId: string, valor: ValorCampo) => {
    if (cerrado.current) return
    const v = ultimo.current.valores
    const cambios: Record<string, ValorCampo> = { [campoId]: valor }
    // Si la parvada de la captura pasa a ser la que estaba de destino, el destino se vuelve a preguntar.
    if (campoId === campoParvada(plantilla)?.id) {
      for (const c of plantilla.campos) if (c.tipo === 'parvada' && c.id !== campoId && v[c.id] === valor) cambios[c.id] = null
      // «De corral» sigue a la parvada, salvo que la persona haya puesto otro corral.
      const corralDe = (id: ValorCampo | undefined) => catalogo.parvadas.find((p) => p.id === id)?.area_id ?? null
      const corral = corralDe(valor)
      if (corral && plantilla.campos.some((c) => c.id === 'de_corral') && (!v.de_corral || v.de_corral === corralDe(v[campoId]))) cambios.de_corral = corral
    }
    cambiarVarios(cambios)
  }

  /** Varios campos en un solo cambio, con la misma hora. */
  const cambiarVarios = (cambios: Record<string, ValorCampo>) => {
    if (cerrado.current) return
    const { valores: v, campos } = ultimo.current
    const ahora = new Date().toISOString()
    aplicar({ ...v, ...cambios }, { ...campos, ...Object.fromEntries(Object.keys(cambios).map((id) => [id, ahora])) })
  }

  const ponerProducto = (campoId: string, nombre: string) => cambiarVarios(cambiosDeProducto(plantilla, campoId, nombre, ultimo.current.valores, productos))

  const aplicar = (nuevos: ValoresCaptura, campos: Record<string, string>) => {
    ultimo.current = { valores: nuevos, campos }
    setValores(nuevos)
    setActualizados(campos)
    if (vistaPrevia) return
    // Borrador automático en cada cambio (sin señal también). Se guardan en orden.
    const captura = armarCaptura(nuevos, campos, 'borrador')
    sinGuardar.current = { captura, soltar: sinGuardar.current?.soltar ?? retenerActualizacion() }
    // Guardar tarda milisegundos: solo si pasa de medio segundo se dice «Guardando», para no parpadear.
    clearTimeout(relojTarda.current)
    relojTarda.current = setTimeout(() => setTarda(true), 500)
    guardando.current = guardando.current
      .then(async () => {
        if (cerrado.current) return
        await guardarBorrador(captura)
        if (sinGuardar.current?.captura === captura) {
          soltarSinGuardar()
          clearTimeout(relojTarda.current)
          setTarda(false)
          setHayGuardado(true)
        }
      })
      .then(() => setErrorBorrador(false))
      .catch(() => {
        clearTimeout(relojTarda.current)
        setTarda(false)
        setErrorBorrador(true)
      })
  }

  /**
   * Deshace lo que se tocó por error en un paso que todavía no toca: una opción elegida no se puede desmarcar. La
   * corrección que esperaba señal vuelve a contar, para que se pueda enviar sola.
   */
  const quitarPaso = (campos: readonly Campo[]) => {
    if (cerrado.current) return
    // Lo que el servidor ya tiene se queda: quitarlo solo de la pantalla no lo borraría de allá. Lo que se cambió
    // encima, como una foto repetida, regresa a lo que él tiene.
    const sinEnviar = cambiosSinEnviar({ camposActualizadosEn: ultimo.current.campos, enviadaEn: previa?.enviadaEn })
    const ids = new Set(campos.filter((c) => c.tipo === 'calculado' || sinEnviar.includes(c.id)).map((c) => c.id))
    const sinPaso = <T,>(x: Record<string, T>) => Object.fromEntries(Object.entries(x).filter(([id]) => !ids.has(id)))
    const deAntes = previa ? cambiosSinEnviar(previa) : []
    const enServidor = valoresDesdeDatos({ ...operacion?.lotes.find((l) => l.id === capturaId)?.datos, ...previa?.datos })
    const regresan = previa ? [...ids].filter((id) => !deAntes.includes(id) && enServidor[id] !== undefined) : []
    aplicar(
      { ...sinPaso(ultimo.current.valores), ...Object.fromEntries(regresan.map((id) => [id, enServidor[id]])) },
      { ...sinPaso(ultimo.current.campos), ...Object.fromEntries(regresan.flatMap((id) => (previa?.camposActualizadosEn[id] ? [[id, previa.camposActualizadosEn[id]]] : []))) },
    )
    setCambiosDesde(previa?.enviadaEn)
    setIntentados((prev) => new Set([...prev].filter((n) => n !== pasoActual)))
    refTitulo.current?.focus()
  }

  const irAPaso = (n: number) => {
    cambioDePaso.current = true
    setPasoInicial(null)
    setPaso(n)
  }

  const enfocar = (campoId: string) => {
    const el = document.getElementById(idControl(campoId))
    el?.focus()
  }

  const siguiente = (e?: FormEvent) => {
    e?.preventDefault()
    if (esDobleToque(pasoDesde.current)) return
    const actualPaso = pasos[pasoActual]
    if (!actualPaso) return
    setIntentados((prev) => new Set(prev).add(pasoActual))
    const conError = actualPaso.campos.find((c) => errores.has(c.id))
    // En la vista previa, el segundo toque sigue sin llenar.
    if (conError && !(vistaPrevia && intentados.has(pasoActual))) {
      enfocar(conError.id)
      return
    }
    irAPaso(pasoActual + 1)
  }

  const atras = () => irAPaso(Math.max(0, pasoActual - 1))

  const enviar = async (e?: FormEvent) => {
    e?.preventDefault()
    // El segundo toque de «Siguiente» no envía: antes hay que ver el resumen con sus avisos.
    if (esDobleToque(pasoDesde.current)) return
    // Protección contra doble toque: solo el primero cuenta.
    if (enviandoRef.current || fase !== 'llenando') return
    if (errores.size > 0 && !(vistaPrevia && intentoEnviar)) {
      setIntentoEnviar(true)
      setIntentados(new Set(pasos.map((_, i) => i)))
      // La lista de lo que falta puede quedar fuera de la pantalla.
      requestAnimationFrame(() => refErrores.current?.focus())
      return
    }
    if (vistaPrevia) {
      setFase('enviada')
      return
    }
    enviandoRef.current = true
    setFase('enviando')
    setErrorEnvio(null)
    try {
      // Que ningún borrador pendiente pise la captura ya encolada.
      cerrado.current = true
      await guardando.current
      const captura = armarCaptura(valores, actualizados, 'pendiente')
      setPorCerrar(await parvadaSinAves(captura))
      await encolarCaptura(captura)
      soltarSinGuardar()
      setFase('enviada')
    } catch {
      cerrado.current = false
      enviandoRef.current = false
      setFase('llenando')
      setErrorEnvio('No pudimos guardar tu captura en el celular. Inténtalo de nuevo.')
    }
  }

  const titulo = tituloBarra(textoLugar, lugar, fila.nombre)
  if (fase === 'enviada' && vistaPrevia) return <>{vistaPrevia}</>
  if (fase === 'enviada') {
    const cerrar = porCerrar ? { a: urlCaptura('R-07', { parvada: porCerrar, tipo: 'cierre' }), texto: 'Cerrar parvada' } : undefined
    return (
      <>
        <EnLaBarra titulo={titulo} />
        <ConfirmacionEnvio capturaId={capturaId} nombre={fila.nombre} volverA={volverA} volverTexto={volverTexto} otra={otra ?? cerrar} />
      </>
    )
  }

  // «Guardado» quiere decir en el celular; antes de escribir algo, la barra sigue mostrando la conexión.
  const enLaBarra = vistaPrevia ? null : errorBorrador ? (
    <EnLaBarra titulo={titulo} estado="Sin guardar" tono="error" />
  ) : tarda ? (
    <EnLaBarra titulo={titulo} estado="Guardando" />
  ) : hayGuardado ? (
    <EnLaBarra titulo={titulo} estado="Guardado" tono="exito" />
  ) : (
    <EnLaBarra titulo={titulo} />
  )

  // Qué rutina es, si la barra dice el lugar; y de qué día, si no es de hoy.
  const area = partesLugar(textoLugar, lugar)[1]
  const deOtroDia = fecha !== fechaHoyMexico()
  const contexto = [textoLugar ? fila.nombre : null, area || null, deOtroDia ? `del ${fechaLarga(fecha)}` : null].filter(Boolean)

  const textoDespues = `Esta captura es del ${fechaLarga(fecha)}. Quedará como capturada después.`
  const retomadaDeOtroDia = empezarDeHoy !== undefined && fecha !== hoyAlAbrir

  const avisosDelPaso = (
    <>
      {contexto.length > 0 && (enResumen || pasoActual === 0 || pasoActual === pasoInicial || deOtroDia) ? (
        <p className="-mt-3 text-base leading-snug text-tinta-2">
          <SinCortar>{contexto.join(', ')}</SinCortar>
        </p>
      ) : null}
      {vistaPrevia && (enResumen ? intentoEnviar && errores.size > 0 : intentados.has(pasoActual) && pasos[pasoActual]?.campos.some((c) => errores.has(c.id))) ? (
        <p className="text-base text-tinta-2">En el celular hay que corregirlo. Aquí puedes seguir sin llenar: toca otra vez el botón.</p>
      ) : null}
      {errorBorrador ? (
        <Aviso id="error-borrador" tipo="error" tamano="captura" titulo="No pudimos guardar lo que llevas en tu celular.">
          Revisa que tengas espacio libre.
        </Aviso>
      ) : null}
      {previa?.estado === 'error' ? (
        pasoActual === pasoInicial || enResumen ? (
          <Aviso id="error-previo" tipo="error" tamano="captura" titulo={previa.ultimoError ?? 'No se pudo enviar esta captura.'}>
            {/* El motivo ya trae qué hacer (corregir, otra foto, pedir ayuda): no se contradice. */}
            {previa.ultimoError ? 'Tus datos siguen guardados aquí.' : 'Corrígela y vuelve a enviarla.'}
          </Aviso>
        ) : null
      ) : quedoAMedias && pasoActual === pasoInicial ? (
        <Aviso
          tipo="info"
          anunciar
          tamano="captura"
          titulo="Seguiste donde te quedaste."
          accion={
            retomadaDeOtroDia ? (
              <EnlaceBoton to={empezarDeHoy} replace variante="enlace" tamano="captura">
                Empezar una de hoy
              </EnlaceBoton>
            ) : undefined
          }
        >
          {retomadaDeOtroDia ? 'La empezaste otro día y se guarda con esa fecha.' : 'Lo que habías capturado sigue aquí.'}
          {despues ? ` ${textoDespues}` : null}
        </Aviso>
      ) : despues && pasoActual === pasoInicial ? (
        <Aviso tipo="info" tamano="captura" titulo={textoDespues} />
      ) : null}
    </>
  )

  if (!enResumen) {
    const p = pasos[pasoActual]
    const mostrarErrores = intentados.has(pasoActual)
    const indicacion = indicacionPaso(fila.codigo, p, valores)
    // Solo si hay algo que quitar: lo que ya tiene el servidor se queda.
    const porQuitar = cambiosSinEnviar({ camposActualizadosEn: actualizados, enviadaEn: previa?.enviadaEn })
    const sePuedeQuitar =
      pedido !== null && !pedido.toca && p.campos.some((c) => pedido.campos.includes(c.id)) && p.campos.some((c) => porQuitar.includes(c.id) && !vacio(valores[c.id]))
    return (
      // Sin margen arriba: la franja de huevos va pegada a la barra.
      <form noValidate onSubmit={siguiente} className="-mt-4">
        {enLaBarra}
        <PasoCaptura
          numero={pasoActual + 1}
          total={total}
          titulo={preguntaPaso(p.nombre, fila.codigo, valores)}
          refTitulo={refTitulo}
          avisos={avisosDelPaso}
          onAtras={pasoActual > 0 ? atras : undefined}
          accion={
            <Boton type="submit" tamano="captura" ancho>
              Siguiente
              <Icono nombre="siguiente" className="size-6" />
            </Boton>
          }
        >
          {indicacion ? <p className="text-lg leading-snug">{indicacion}</p> : null}
          {p.campos.map((campo) => (
            <CampoCaptura
              key={campo.id}
              plantilla={plantilla}
              campo={conUnidadesDelProducto(plantilla, campo, valores, productos)}
              valores={valores}
              calculados={resultado.calculados}
              // En la bodega, el movimiento anterior suele ser de otro producto: su cantidad no se sugiere.
              ayer={fila.codigo === 'R-08' ? null : ayer}
              deOtroDia={!conAves}
              errores={mostrarErrores ? (errores.get(campo.id) ?? []) : []}
              avisos={avisos.get(campo.id) ?? []}
              onCambio={cambiar}
              parvadas={parvadasPara(campo)}
              areas={areas}
              centros={centros}
              atajo={atajoTodas(fila.codigo, campo.id, valores, referencias)}
              fijo={fijoDe(campo)}
              datosFoto={vistaPrevia ? null : { centroId: centro.id, tomadaPor: autorId }}
              productos={productos}
              onProducto={ponerProducto}
            />
          ))}
          {sePuedeQuitar ? (
            <Boton variante="secundario" tamano="captura" ancho onClick={() => quitarPaso(p.campos)}>
              Quitar lo de este paso
            </Boton>
          ) : null}
        </PasoCaptura>
      </form>
    )
  }

  // Resumen final: calculados, avisos y, si quedó algo pendiente, los errores con su paso.
  const calculados = plantilla.campos.filter((c) => c.tipo === 'calculado' && pasos.some((p) => p.campos.includes(c)))
  // El mismo aviso en dos campos (hembras y machos) se lee una sola vez.
  const alCerrar = avisoAlCerrar(fila.codigo, valores, referencias)
  const listaAvisos = [...resultado.avisos, ...(alCerrar ? [{ campo: 'tipo', mensaje: alCerrar }] : [])].filter(
    (a, i, todos) => todos.findIndex((b) => b.mensaje === a.mensaje) === i,
  )
  const listaErrores = [...errores.entries()]
  const identifican = camposQueIdentifican(plantilla, valores)
  const enPalabras = (c: Campo): string => {
    const valor = valores[c.id]
    if (c.tipo === 'parvada') return catalogo.parvadas.find((p) => p.id === valor)?.codigo ?? 'Sin dato'
    if (c.tipo === 'area') return catalogo.areas.find((a) => a.id === valor)?.nombre ?? 'Sin dato'
    if (c.tipo === 'centro') return centros.find((x) => x.valor === valor)?.etiqueta ?? 'Sin dato'
    if (c.tipo === 'fecha' && !errores.has(c.id)) return fechaConAnio(String(valor))
    return c.opciones?.find((o) => o.valor === valor)?.etiqueta ?? String(valor)
  }
  const fotos = fotosDe(plantilla, valores).length

  return (
    <form noValidate onSubmit={enviar} className="-mt-4">
      {enLaBarra}
      <PasoCaptura
        numero={total}
        total={total}
        titulo="Revisa y envía"
        refTitulo={refTitulo}
        avisos={avisosDelPaso}
        onAtras={pasos.length > 0 ? atras : undefined}
        accion={
          <Boton type="submit" tamano="captura" ancho ocupado={fase === 'enviando'} textoOcupado="Guardando…">
            {verboEnviar(fila.nombre)}
          </Boton>
        }
      >
        {errorEnvio ? (
          <Aviso id="error-envio" tipo="error" tamano="captura" titulo={errorEnvio}>
            Lo que capturaste sigue aquí.
          </Aviso>
        ) : null}

        {intentoEnviar && listaErrores.length > 0 ? (
          <section aria-labelledby="titulo-errores" className="flex flex-col gap-2">
            <h3
              id="titulo-errores"
              ref={refErrores}
              tabIndex={-1}
              className="scroll-mt-2 text-xl focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta"
            >
              Falta corregir
            </h3>
            <ListaFilas fuerte>
              {listaErrores.map(([campoId, mensajes]) => {
                const n = pasoDeCampo(campoId)
                const etiqueta = porId.get(campoId)?.etiqueta ?? 'Un dato'
                return (
                  <FilaLista
                    key={campoId}
                    icono="error"
                    tono="error"
                    verbo="Corregir"
                    titulo={etiqueta}
                    detalle={mensajes.join(' ')}
                    alTocar={n === -1 ? undefined : () => irAPaso(n)}
                  />
                )
              })}
            </ListaFilas>
          </section>
        ) : null}

        {identifican.length > 0 ? (
          <dl className="border-t-4 border-noche">
            {identifican.map((c) => (
              <div key={c.id} className="flex flex-wrap items-baseline justify-between gap-x-4 border-t-2 border-linea py-2 text-lg leading-snug first:border-t-0">
                <dt className="text-tinta-2">{c.etiqueta}</dt>
                <dd className="grow basis-[min-content] text-right font-bold break-words">{enPalabras(c)}</dd>
              </div>
            ))}
          </dl>
        ) : null}

        {listaAvisos.length > 0 ? (
          <Aviso tipo="atencion" tamano="captura" titulo="Revisa antes de enviar">
            {listaAvisos.map((a) => (
              <p key={`${a.campo}-${a.mensaje}`}>{a.mensaje}</p>
            ))}
            <p className="mt-1">Si está bien, puedes enviar así.</p>
          </Aviso>
        ) : listaErrores.length === 0 ? (
          <p className="flex items-center gap-2 text-lg font-bold text-exito">
            <Icono nombre="completo" className="size-6 shrink-0" />
            Todo se ve bien.
          </p>
        ) : null}

        {calculados.length > 0 ? (
          <section aria-labelledby="titulo-calculados" className="flex flex-col gap-2">
            <h3 id="titulo-calculados" className="text-xl">
              Lo que calculó la app
            </h3>
            <dl className="border-t-4 border-noche">
              {calculados.map((c) => (
                <div key={c.id} className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 border-t-2 border-linea py-2 first:border-t-0">
                  <dt className="min-w-0 grow basis-[min-content] text-lg leading-snug">{c.etiqueta}</dt>
                  <dd className="ml-auto max-w-full font-titulo text-2xl font-extrabold tabular-nums text-noche">
                    {textoNumero(resultado.calculados[c.id], c.unidad)}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        {sinMedir(plantilla, valores).map((c) => (
          <p key={c.id} className="text-lg">
            {c.etiqueta}: sin medir
          </p>
        ))}

        {fila.foto !== 'no' ? (
          <p className="flex items-center gap-2 text-lg">
            <Icono nombre="camara" className="size-6 shrink-0 text-tinta-2" />
            {fotos === 0 ? 'Sin fotos' : fotos === 1 ? '1 foto guardada' : `${fotos} fotos guardadas`}
          </p>
        ) : null}

        <p className="text-lg leading-snug text-tinta-2">Se guarda en tu celular y se envía en cuanto haya señal.</p>
      </PasoCaptura>
    </form>
  )
}

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Boton } from '../../../components/Boton'
import { Cargando } from '../../../components/Cargando'
import type { OpcionEleccion } from '../../../components/CampoEleccion'
import { Icono } from '../../../components/Icono'
import { MensajeCampo } from '../../../components/MensajeCampo'
import { PasoCaptura } from '../../../components/PasoCaptura'
import { retenerActualizacion } from '../../../lib/actualizacion'
import type { CatalogoCentro } from '../../../lib/offline/cache'
import {
  capturaAnterior,
  encolarCaptura,
  guardarBorrador,
  leerCapturaLocal,
  listarBorradores,
  listarCapturasDeTarea,
} from '../../../lib/offline/cola'
import type { CapturaLocal } from '../../../lib/offline/db'
import type { Plantilla, Problema, ValorCampo, ValoresCaptura } from '../../../lib/routines/tipos'
import { modulosDePlantilla } from '../../../lib/routines/catalogo'
import { validarCaptura } from '../../../lib/routines/validar'
import { referenciasDeCaptura, useOperacionCentro } from '../../../lib/offline/operacion'
import { useSesion } from '../../../lib/supabase/sesionContexto'
import type { CentroResumen, EstadoTareaRutina, PlantillaRutinaFila } from '../../../lib/supabase/tipos'
import { CampoCaptura } from './CampoCaptura'
import { ConfirmacionEnvio, EstadoCapturaGuardada } from './ConfirmacionEnvio'
import {
  CAMPO_LUGAR_AREA,
  CAMPO_LUGAR_PARVADA,
  aPlantillaMotor,
  calcularPasos,
  conPasoLugar,
  datosParaGuardar,
  fotosDe,
  idControl,
  mensajeFaltaFoto,
  nuevoId,
  textoNumero,
  valoresDesdeDatos,
  valoresFijos,
  verboEnviar,
  type Lugar,
} from './logica'

export interface PropsFormularioCaptura {
  fila: PlantillaRutinaFila
  centro: CentroResumen
  catalogo: CatalogoCentro
  /** Rutina de hoy (UUID v5) o nulo si es por evento. */
  tareaId: string | null
  /** Estado de la tarea en el servidor (caché), si ya existe. */
  estadoServidor?: EstadoTareaRutina | null
  /** `AAAA-MM-DD` (México). */
  fecha: string
  /** Área o parvada que fija la tarea. */
  lugar: Lugar
  /** El lugar en palabras («REP-01 · Caseta 1»). */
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
}

type Carga =
  | { estado: 'cargando' }
  | { estado: 'listo'; previa: CapturaLocal | null; ayer: ValoresCaptura | null }
  | { estado: 'guardada'; captura: CapturaLocal }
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
    const { fila: f, centro: c, tareaId: t, estadoServidor, fecha, lugar, capturaExistenteId, valoresIniciales } = entrada.current
    const cargar = async (): Promise<Carga> => {
      let previa: CapturaLocal | null = null
      try {
        if (capturaExistenteId) {
          const guardada = await leerCapturaLocal(capturaExistenteId)
          previa = guardada && guardada.plantillaCodigo === f.codigo && guardada.centroId === c.id ? guardada : null
        } else if (t) {
          // La captura de la tarea: con el id de la tarea o, si la rutina pide elegir área o parvada,
          // con su propio id (se retoma la que siga en borrador o con error; si no, la más nueva).
          const propia = await leerCapturaLocal(t)
          const deLaTarea = propia ? [propia] : await listarCapturasDeTarea(t)
          previa = deLaTarea.find((x) => x.estado === 'borrador' || x.estado === 'error') ?? deLaTarea[0] ?? null
        } else {
          // SUPUESTO: una rutina por evento retoma su último borrador sin enviar, si lo hay.
          const lista = await listarBorradores(c.id)
          // Si se llegó con datos en la liga (por ejemplo, «Registrar vacuna» de una parvada), solo se
          // retoma un borrador con esos mismos datos; si no, se empieza uno nuevo.
          const fijos = Object.entries(valoresIniciales ?? {})
          previa =
            lista.find((x) => {
              if (x.tareaId !== null || x.plantillaCodigo !== f.codigo) return false
              const datos = valoresDesdeDatos(x.datos)
              return fijos.every(([k, v]) => String(datos[k] ?? '') === String(v ?? ''))
            }) ?? null
        }
      } catch {
        previa = null
      }
      // Un borrador se retoma; una captura que el servidor rechazó (error) también se abre para corregirla.
      if (previa && previa.estado !== 'borrador' && previa.estado !== 'error') return { estado: 'guardada', captura: previa }
      // SUPUESTO: una rutina que el servidor ya tiene enviada o revisada no se vuelve a capturar aquí.
      if (!previa && (estadoServidor === 'enviada' || estadoServidor === 'revisada')) return { estado: 'yaEnviada' }
      let ayer: ValoresCaptura | null = null
      try {
        const anterior = await capturaAnterior({
          plantillaId: f.id,
          plantillaCodigo: f.codigo,
          areaId: lugar.areaId,
          parvadaId: lugar.parvadaId,
          fecha,
        })
        ayer = anterior ? valoresDesdeDatos(anterior) : null
      } catch {
        ayer = null
      }
      return { estado: 'listo', previa, ayer }
    }
    cargar().then((valor) => {
      if (activo) setCarga({ de: clave, valor })
    })
    return () => {
      activo = false
    }
  }, [clave])

  const actual = carga?.de === clave ? carga.valor : { estado: 'cargando' as const }
  switch (actual.estado) {
    case 'cargando':
      return <Cargando texto="Abriendo la rutina…" />
    case 'guardada':
      return <EstadoCapturaGuardada captura={actual.captura} nombre={fila.nombre} volverA={props.volverA} volverTexto={props.volverTexto} />
    case 'yaEnviada':
      return (
        <EstadoCapturaGuardada captura={null} nombre={fila.nombre} volverA={props.volverA} volverTexto={props.volverTexto} />
      )
    case 'listo':
      return <Formulario key={clave} {...props} previa={actual.previa} ayer={actual.ayer} />
  }
}

interface PropsFormulario extends PropsFormularioCaptura {
  previa: CapturaLocal | null
  ayer: ValoresCaptura | null
}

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

function Formulario({ fila, centro, catalogo, tareaId, fecha, lugar, textoLugar, volverA, volverTexto, previa, ayer, valoresIniciales }: PropsFormulario) {
  const { persona, sesion } = useSesion()
  // Aves presentes, último kilometraje y existencias guardados en el celular (RF-CEN-07, sin señal).
  const { operacion } = useOperacionCentro(centro.id, fecha)
  const plantilla: Plantilla = useMemo(() => conPasoLugar(aPlantillaMotor(fila), lugar), [fila, lugar])
  const fijos = useMemo(() => valoresFijos(plantilla, lugar), [plantilla, lugar])
  const idsFijos = useMemo(() => new Set(Object.keys(fijos)), [fijos])

  // SUPUESTO: la captura de una rutina de hoy usa el mismo UUID que su tarea cuando la tarea fija el
  // lugar (o la rutina no pide área ni parvada). Así, si dos celulares capturan la misma tarea sin
  // señal, el servidor las junta por campo (RF-CEN-05) y nunca duplica. Si la rutina pide elegir el
  // área o la parvada (R-10 limpieza por centro), cada captura lleva su propio UUID y apunta a la
  // tarea con `tarea_id`: dos celulares en áreas distintas no chocan.
  const [capturaId] = useState(() => {
    if (previa) return previa.id
    const eligeLugar = !lugar.areaId && !lugar.parvadaId && plantilla.campos.some((c) => c.tipo === 'area' || c.tipo === 'parvada')
    return tareaId && !eligeLugar ? tareaId : nuevoId()
  })
  const [creadaEn] = useState(() => previa?.capturadoEn ?? new Date().toISOString())
  // Quién captura: el motor solo la envía con la sesión de esta persona (celular compartido).
  const autorId = sesion?.user?.id ?? persona?.id ?? null
  const [valores, setValores] = useState<ValoresCaptura>(() => {
    const deInicio = previa ? {} : (valoresIniciales ?? {})
    const inicial: ValoresCaptura = { ...deInicio, ...valoresDesdeDatos(previa?.datos), ...fijos }
    // El lugar elegido en el paso «Lugar» viaja en areaId/parvadaId (no en datos): se recupera al retomar.
    if (previa?.areaId && plantilla.campos.some((c) => c.id === CAMPO_LUGAR_AREA)) inicial[CAMPO_LUGAR_AREA] = previa.areaId
    if (previa?.parvadaId && plantilla.campos.some((c) => c.id === CAMPO_LUGAR_PARVADA)) inicial[CAMPO_LUGAR_PARVADA] = previa.parvadaId
    return inicial
  })
  const [actualizados, setActualizados] = useState<Record<string, string>>(() => {
    if (previa) return { ...previa.camposActualizadosEn }
    // Lo preseleccionado cuenta como capturado al abrir (viaja con su marca de tiempo).
    return Object.fromEntries(Object.keys(valoresIniciales ?? {}).map((k) => [k, creadaEn]))
  })
  const [intentados, setIntentados] = useState<ReadonlySet<number>>(() => new Set())
  const [intentoEnviar, setIntentoEnviar] = useState(false)
  const [fase, setFase] = useState<'llenando' | 'enviando' | 'enviada'>('llenando')
  const [errorBorrador, setErrorBorrador] = useState(false)
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null)
  const retomado = previa !== null

  const referencias = useMemo(
    () => referenciasDeCaptura(operacion, fila.codigo, valores, lugar.parvadaId),
    [operacion, fila.codigo, valores, lugar.parvadaId],
  )
  const resultado = useMemo(
    () => validarCaptura(plantilla, valores, { ayer: ayer ?? undefined, referencias }),
    [plantilla, valores, ayer, referencias],
  )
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
    () => agrupar(validarCaptura(plantillaSinAyer, valores, { ayer: ayer ?? undefined, referencias }).avisos),
    [plantillaSinAyer, valores, ayer, referencias],
  )

  const pasoDeCampo = (campoId: string): number => pasos.findIndex((p) => p.campos.some((c) => c.id === campoId))

  // Al retomar un borrador se abre en el primer paso que falta (o en el resumen).
  const [paso, setPaso] = useState(() => {
    if (!retomado) return 0
    const primero = pasos.findIndex((p) => p.campos.some((c) => errores.has(c.id)))
    return primero === -1 ? pasos.length : primero
  })
  const total = pasos.length + 1
  const pasoActual = Math.min(paso, pasos.length)
  const enResumen = pasoActual === pasos.length

  const refTitulo = useRef<HTMLHeadingElement>(null)
  const cambioDePaso = useRef(false)
  useEffect(() => {
    if (cambioDePaso.current) refTitulo.current?.focus()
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
  useEffect(() => soltarSinGuardar, [])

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

  const armarCaptura = (v: ValoresCaptura, campos: Record<string, string>, estado: CapturaLocal['estado']): CapturaLocal => {
    const l = lugarDe(v)
    return {
      id: capturaId,
      tareaId,
      centroId: centro.id,
      plantillaId: fila.id,
      plantillaVersion: fila.version,
      plantillaCodigo: fila.codigo,
      fecha,
      areaId: l.areaId,
      parvadaId: l.parvadaId,
      datos: datosParaGuardar(plantilla, v),
      camposActualizadosEn: campos,
      fotoIds: fotosDe(plantilla, v),
      // SUPUESTO: si otra persona retoma un borrador o una captura con error en este celular, pasa a
      // ser suya (la envía con su sesión).
      autorId,
      capturadoEn: estado === 'borrador' ? creadaEn : new Date().toISOString(),
      estado,
      intentos: 0,
    }
  }

  const cambiar = (campoId: string, valor: ValorCampo) => {
    if (cerrado.current) return
    const nuevos = { ...valores, [campoId]: valor }
    const campos = { ...actualizados, [campoId]: new Date().toISOString() }
    setValores(nuevos)
    setActualizados(campos)
    // Borrador automático en cada cambio (sin señal también). Se guardan en orden.
    const captura = armarCaptura(nuevos, campos, 'borrador')
    sinGuardar.current = { captura, soltar: sinGuardar.current?.soltar ?? retenerActualizacion() }
    guardando.current = guardando.current
      .then(async () => {
        if (cerrado.current) return
        await guardarBorrador(captura)
        if (sinGuardar.current?.captura === captura) soltarSinGuardar()
      })
      .then(() => setErrorBorrador(false))
      .catch(() => setErrorBorrador(true))
  }

  const irAPaso = (n: number) => {
    cambioDePaso.current = true
    setPaso(n)
  }

  const enfocar = (campoId: string) => {
    const el = document.getElementById(idControl(campoId))
    el?.focus()
  }

  const siguiente = (e?: FormEvent) => {
    e?.preventDefault()
    const actualPaso = pasos[pasoActual]
    if (!actualPaso) return
    setIntentados((prev) => new Set(prev).add(pasoActual))
    const conError = actualPaso.campos.find((c) => errores.has(c.id))
    if (conError) {
      enfocar(conError.id)
      return
    }
    irAPaso(pasoActual + 1)
  }

  const atras = () => irAPaso(Math.max(0, pasoActual - 1))

  const enviar = async (e?: FormEvent) => {
    e?.preventDefault()
    // Protección contra doble toque: solo el primero cuenta.
    if (enviandoRef.current || fase !== 'llenando') return
    if (errores.size > 0) {
      setIntentoEnviar(true)
      setIntentados(new Set(pasos.map((_, i) => i)))
      return
    }
    enviandoRef.current = true
    setFase('enviando')
    setErrorEnvio(null)
    try {
      // Que ningún borrador pendiente pise la captura ya encolada.
      cerrado.current = true
      await guardando.current
      await encolarCaptura(armarCaptura(valores, actualizados, 'pendiente'))
      soltarSinGuardar()
      setFase('enviada')
    } catch {
      cerrado.current = false
      enviandoRef.current = false
      setFase('llenando')
      setErrorEnvio('No pudimos guardar tu captura en el celular. Inténtalo otra vez.')
    }
  }

  if (fase === 'enviada') {
    return <ConfirmacionEnvio capturaId={capturaId} nombre={fila.nombre} volverA={volverA} volverTexto={volverTexto} />
  }

  const encabezado = (
    <div className="flex flex-col gap-1">
      <p className="font-titulo text-2xl font-extrabold leading-tight">{fila.nombre}</p>
      <p className="text-lg text-tinta-2">{[fila.codigo, textoLugar].filter(Boolean).join(' · ')}</p>
    </div>
  )

  const avisoRetomado = previa?.estado === 'error' ? (
    <MensajeCampo
      id="error-previo"
      tipo="error"
      mensajes={[previa.ultimoError ?? 'El servidor no aceptó esta captura.', 'Corrígela y vuelve a enviarla.']}
    />
  ) : retomado ? (
    <p role="status" className="flex items-start gap-2 rounded-xl bg-verde-huevo p-3 text-lg text-tinta">
      <Icono nombre="completo" className="mt-0.5 size-6 shrink-0" />
      <span>
        <span className="font-semibold">Seguiste donde te quedaste.</span> Lo que habías capturado sigue aquí.
      </span>
    </p>
  ) : null

  const avisoBorrador = errorBorrador ? (
    <MensajeCampo
      id="error-borrador"
      tipo="aviso"
      mensajes={['No pudimos guardar el borrador en tu celular. Revisa que tengas espacio libre.']}
    />
  ) : null

  if (!enResumen) {
    const p = pasos[pasoActual]
    const mostrarErrores = intentados.has(pasoActual)
    return (
      <form noValidate onSubmit={siguiente} className="flex flex-col gap-5">
        {encabezado}
        {avisoRetomado}
        {avisoBorrador}
        <PasoCaptura
          numero={pasoActual + 1}
          total={total}
          titulo={p.nombre}
          refTitulo={refTitulo}
          onAtras={pasoActual > 0 ? atras : undefined}
          accion={
            <Boton type="submit" tamano="captura" ancho>
              Siguiente
              <Icono nombre="siguiente" className="size-6" />
            </Boton>
          }
        >
          {p.campos.map((campo) => (
            <CampoCaptura
              key={campo.id}
              plantilla={plantilla}
              campo={campo}
              valores={valores}
              calculados={resultado.calculados}
              ayer={ayer}
              errores={mostrarErrores ? (errores.get(campo.id) ?? []) : []}
              avisos={avisos.get(campo.id) ?? []}
              onCambio={cambiar}
              parvadas={parvadas}
              areas={areas}
              datosFoto={{ centroId: centro.id, tomadaPor: autorId }}
            />
          ))}
        </PasoCaptura>
      </form>
    )
  }

  // Resumen final: calculados, avisos y, si quedó algo pendiente, los errores con su paso.
  const calculados = plantilla.campos.filter((c) => c.tipo === 'calculado' && pasos.some((p) => p.campos.includes(c)))
  const listaAvisos = resultado.avisos
  const listaErrores = [...errores.entries()]
  const fotos = fotosDe(plantilla, valores).length
  const verbo = verboEnviar(fila.nombre)

  return (
    <form noValidate onSubmit={enviar} className="flex flex-col gap-5">
      {encabezado}
      {avisoRetomado}
      {avisoBorrador}
      <PasoCaptura
        numero={total}
        total={total}
        titulo="Revisa y envía"
        refTitulo={refTitulo}
        onAtras={pasos.length > 0 ? atras : undefined}
        accion={
          <Boton type="submit" tamano="captura" ancho disabled={fase === 'enviando'}>
            <Icono nombre="enviado" className="size-6" />
            {fase === 'enviando' ? 'Guardando…' : verbo}
          </Boton>
        }
      >
        {calculados.length > 0 ? (
          <section aria-labelledby="titulo-calculados" className="flex flex-col gap-2">
            <h3 id="titulo-calculados" className="font-titulo text-xl font-semibold">
              Lo que calculó la app
            </h3>
            <dl className="flex flex-col divide-y divide-costal rounded-xl bg-pulpa px-3">
              {calculados.map((c) => (
                <div key={c.id} className="flex items-baseline justify-between gap-3 py-2">
                  <dt className="text-lg">{c.etiqueta}</dt>
                  <dd className="font-titulo text-2xl font-semibold">{textoNumero(resultado.calculados[c.id], c.unidad)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        {fila.foto !== 'no' ? (
          <p className="inline-flex items-center gap-2 text-lg">
            <Icono nombre="camara" className="size-6 shrink-0" />
            {fotos === 0 ? 'Sin fotos' : fotos === 1 ? '1 foto guardada' : `${fotos} fotos guardadas`}
          </p>
        ) : null}

        {listaAvisos.length > 0 ? (
          <section aria-labelledby="titulo-avisos" className="flex flex-col gap-2">
            <h3 id="titulo-avisos" className="font-titulo text-xl font-semibold">
              Revisa antes de enviar
            </h3>
            <MensajeCampo id="avisos-resumen" tipo="aviso" mensajes={listaAvisos.map((a) => a.mensaje)} />
            <p className="text-lg text-tinta-2">Si está bien, puedes enviar así.</p>
          </section>
        ) : (
          <p className="inline-flex items-center gap-2 text-lg text-verde-texto">
            <Icono nombre="completo" className="size-6 shrink-0" />
            <span className="font-semibold">Todo se ve bien.</span>
          </p>
        )}

        {intentoEnviar && listaErrores.length > 0 ? (
          <section aria-labelledby="titulo-errores" className="flex flex-col gap-2">
            <h3 id="titulo-errores" className="font-titulo text-xl font-semibold text-granate">
              Falta corregir
            </h3>
            <MensajeCampo id="errores-resumen" tipo="error" mensajes={listaErrores.flatMap(([, m]) => m)} />
            <ul className="flex flex-col gap-2">
              {listaErrores.map(([campoId]) => {
                const n = pasoDeCampo(campoId)
                if (n === -1) return null
                return (
                  <li key={campoId}>
                    <Boton variante="secundario" tamano="captura" ancho onClick={() => irAPaso(n)}>
                      Corregir «{porId.get(campoId)?.etiqueta ?? campoId}»
                    </Boton>
                  </li>
                )
              })}
            </ul>
          </section>
        ) : null}

        {errorEnvio ? <MensajeCampo id="error-envio" tipo="error" mensajes={[errorEnvio]} /> : null}
        <p className="text-lg text-tinta-2">Se guarda en tu celular y se envía en cuanto haya señal.</p>
      </PasoCaptura>
    </form>
  )
}

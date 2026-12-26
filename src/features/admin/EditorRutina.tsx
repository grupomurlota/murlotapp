import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Cargando } from '../../components/Cargando'
import { Confirmar } from '../../components/Confirmar'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Seccion } from '../../components/Seccion'
import { SeccionPlegada } from '../../components/SeccionPlegada'
import {
  contenidoParaRegresar, DIAS_EN_ORDEN, esNueva, MAXIMO_NUEVAS, moverPregunta, pasosParaNuevas, siguienteExtra, textoDias,
  type ContenidoPlantilla, type Libertades, type PreguntaEditable,
} from '../../lib/routines/cambiosPlantilla'
import type { Campo } from '../../lib/routines/tipos'
import { nombreCentro } from '../../lib/nombreCentro'
import { useMargenBarra } from '../../lib/useMargenBarra'
import { fechaHoyMexico, type PlantillaRutinaFila } from '../../lib/supabase/tipos'
import { ErrorCarga } from './Avisos'
import { CampoCasilla } from './Campos'
import { AgregarPregunta, EditarPregunta } from './EditarPregunta'
import { HistorialRutina } from './HistorialRutina'
import { PublicarRutina } from './PublicarRutina'
import { RespuestasNuevas } from './RespuestasNuevas'
import { useCarga } from './useCarga'
import { comoVersion, cuandoEntra, diaYMes, esDeOtraPersona, mensajeDeRutina, useBorrador, type Borrador, type DatosRutinas } from './usePlantillas'
import { VistaPreviaRutina } from './VistaPreviaRutina'

const NOMBRE_DIA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

/** Lo que se dice cuando el editor vuelve a empezar. */
export type Mensaje = { exito?: string; error?: string }

interface Props {
  cliente: SupabaseClient
  datos: DatosRutinas
  /** La versión vigente. */
  base: PlantillaRutinaFila
  puedeEditar: boolean
  alGuardar: (b: Borrador) => void
  empezarDeNuevo: (mensaje: Mensaje) => Promise<boolean>
}

/** Qué se puede cambiar de la rutina lo dice la base. */
export function EditorRutina(props: Props) {
  const { cliente, base } = props
  const cargar = useCallback(async (): Promise<Libertades | null> => {
    const { data, error } = await cliente.rpc('libertades_de_plantilla', { p_codigo: base.codigo })
    if (error) throw error
    return data as Libertades | null
  }, [cliente, base.codigo])
  const { datos: libertades, cargando, error, recargar } = useCarga(cargar)
  if (error) return <ErrorCarga mensaje={error} ocupado={cargando} alReintentar={recargar} />
  if (cargando) return <Cargando texto="Abriendo la rutina…" />
  if (!libertades) return <p className="text-lg">Esta rutina no se cambia aquí.</p>
  return <Editor {...props} libertades={libertades} />
}

function estadoDeLaVersion(p: PlantillaRutinaFila): string {
  if (!p.vigente_desde) return 'Así la ven los centros.'
  return p.vigente_desde > fechaHoyMexico()
    ? `Entra ${cuandoEntra(p.vigente_desde)}. Hoy los centros usan la anterior.`
    : `Así la ven los centros desde el ${diaYMes(p.vigente_desde)}.`
}

function comoEsLaPregunta(p: PreguntaEditable, definicion: Campo): string {
  if (definicion.tipo === 'calculado') return 'La calcula la app'
  const obligatoria = p.obligatorio ? 'Obligatoria' : 'Opcional'
  return esNueva(p.id) ? `Nueva, ${obligatoria.toLowerCase()}` : obligatoria
}

function Editor({ cliente, datos, base, puedeEditar, alGuardar, empezarDeNuevo, libertades: l }: Props & { libertades: Libertades }) {
  const [parametros, setParametros] = useSearchParams()
  const inicial = datos.borradores.find((b) => b.codigo === base.codigo) ?? null
  const { contenido, borrador, guardando, sinGuardar, error, cambiar, guardar, soltar } = useBorrador(cliente, base, inicial, alGuardar)
  const [abierta, setAbierta] = useState<string | null>(null)
  const [agregando, setAgregando] = useState(false)
  const [descartando, setDescartando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [errorAccion, setErrorAccion] = useState<string | null>(null)
  const [anuncio, setAnuncio] = useState('')
  const titulo = useRef<HTMLHeadingElement>(null)
  const barra = useRef<HTMLDivElement>(null)
  const botonAgregar = useRef<HTMLButtonElement>(null)
  /** Id de lo que recibe el foco cuando ya se dibujó. */
  const porEnfocar = useRef<string | null>(null)

  const versiones = datos.todas.filter((p) => p.codigo === base.codigo)
  const origen = [...versiones].reverse().find((p) => p.version <= 100) ?? base
  const vieja = borrador !== null && borrador.base_id !== base.id
  const edita = puedeEditar && !vieja
  const paso = borrador && !vieja ? parametros.get('paso') : null
  const conBarra = edita && paso === null && (borrador !== null || sinGuardar)
  useMargenBarra(barra, 'abajo', conBarra)

  // Al abrir la rutina o volver de otro paso, el foco va a su título.
  useEffect(() => {
    if (paso === null) titulo.current?.focus()
  }, [paso])
  useEffect(() => {
    if (!porEnfocar.current) return
    const el = document.getElementById(porEnfocar.current)
    porEnfocar.current = null
    ;(el as HTMLButtonElement | null)?.focus()
  })

  const irA = (nuevo: 'vista' | 'publicar' | null) => setParametros(nuevo ? { rutina: base.codigo, paso: nuevo } : { rutina: base.codigo })
  /** A la vista previa o a publicar solo se pasa con todo guardado. */
  const seguir = async (nuevo: 'vista' | 'publicar') => {
    setOcupado(true)
    if (await guardar()) irA(nuevo)
    setOcupado(false)
  }
  const regresar = async (elegida: PlantillaRutinaFila) => {
    const campos = contenidoParaRegresar(comoVersion(base), { ...comoVersion(elegida), version: elegida.version }, comoVersion(origen), l)
    cambiar(campos, elegida.id)
    await seguir('publicar')
  }
  const descartar = async () => {
    setOcupado(true)
    setErrorAccion(null)
    const actual = await soltar()
    let mensaje: Mensaje = { exito: 'Borrador descartado.' }
    if (actual) {
      const { error: e } = await cliente.rpc('descartar_borrador_plantilla', { p_edicion: actual.id, p_visto: actual.actualizado_en })
      const fallo = e ? mensajeDeRutina(e) : null
      if (fallo && !esDeOtraPersona(fallo)) {
        setErrorAccion(fallo)
        setOcupado(false)
        return
      }
      if (fallo) mensaje = { error: fallo }
    }
    if (!(await empezarDeNuevo(mensaje))) setErrorAccion('Se descartó, pero no pudimos volver a cargar la rutina. Abre otra vez la pestaña.')
    setOcupado(false)
  }

  if (paso === 'vista' && borrador) {
    return <VistaPreviaRutina fila={{ ...base, ...borrador.plantilla }} alSalir={() => irA(null)} alPublicar={puedeEditar ? () => irA('publicar') : undefined} />
  }
  if (paso === 'publicar' && borrador && puedeEditar) {
    const alTerminar = async (mensaje: Mensaje) => {
      if (!(await empezarDeNuevo(mensaje))) return false
      irA(null)
      return true
    }
    return <PublicarRutina cliente={cliente} datos={datos} base={base} borrador={borrador} alVolver={() => irA(null)} alTerminar={alTerminar} />
  }

  const cambio = (parte: Partial<ContenidoPlantilla>) => {
    setAnuncio('')
    cambiar({ ...contenido, ...parte })
  }
  /** La definición completa de cada pregunta: la de hoy, la original o, si es nueva, lo que se escribió. */
  const definiciones = [...(base.campos as unknown as Campo[]), ...(origen.campos as unknown as Campo[])]
  const definicionDe = (p: PreguntaEditable): Campo => definiciones.find((c) => c.id === p.id) ?? ({ ...p, tipo: p.tipo ?? 'texto' } as Campo)
  const pasoDe = (p: PreguntaEditable) => p.paso ?? definicionDe(p).paso ?? ''
  const pasos = [...new Set([...(origen.campos as unknown as Campo[]).map((c) => c.paso ?? ''), ...contenido.campos.map(pasoDe)])].filter((x) => contenido.campos.some((c) => pasoDe(c) === x))
  const nuevas = contenido.campos.filter((c) => esNueva(c.id)).length
  /** Las que se quitaron y pueden volver. */
  const ocultas = definiciones.filter((c, i) => !contenido.campos.some((x) => x.id === c.id) && (esNueva(c.id) || l.quitar.includes(c.id)) && definiciones.findIndex((x) => x.id === c.id) === i)

  const ponerPregunta = (nueva: PreguntaEditable, despuesDe: number) => {
    const campos = [...contenido.campos]
    campos.splice(despuesDe + 1, 0, nueva)
    cambio({ campos })
  }
  const volverAMostrar = (c: Campo) => {
    const lista = (base.campos as unknown as Campo[]).some((x) => x.id === c.id) ? base.campos : origen.campos
    const antes = lista.slice(0, lista.findIndex((x) => x.id === c.id)).reverse().find((x) => contenido.campos.some((y) => y.id === x.id))
    const { id, etiqueta, ayuda = '', opciones, tipo, unidad, paso: suPaso } = c
    ponerPregunta(
      { id, etiqueta, ayuda, obligatorio: c.obligatorio === true, ...(opciones ? { opciones } : {}), ...(esNueva(id) ? { tipo, paso: suPaso, ...(unidad ? { unidad } : {}) } : {}) },
      contenido.campos.findIndex((x) => x.id === antes?.id),
    )
    porEnfocar.current = 'titulo-preguntas'
  }
  const mover = (id: string, hacia: -1 | 1) => {
    const campos = moverPregunta(contenido.campos, id, hacia, definiciones, l.orden)
    if (!campos) return
    cambio({ campos })
    const delPaso = campos.filter((c) => pasoDe(c) === pasoDe(campos.find((x) => x.id === id)!))
    setAnuncio(`Quedó en el lugar ${delPaso.findIndex((c) => c.id === id) + 1} de ${delPaso.length}.`)
    // Mover el renglón le quita el foco al botón; si ya no puede seguir para allá, pasa al otro.
    const sigue = moverPregunta(campos, id, hacia, definiciones, l.orden)
    porEnfocar.current = `${hacia === (sigue ? -1 : 1) ? 'subir' : 'bajar'}-${id}`
  }

  const centrosDe = contenido.centros.map((codigo) => datos.centros.find((c) => c.codigo === codigo)?.nombre ?? codigo)
  const frecuencia = { tipo: contenido.dias.length === 7 ? ('diaria' as const) : ('semanal' as const), dias: contenido.dias }
  const hayBorrador = borrador !== null || sinGuardar
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <EnlaceBoton to="?" variante="enlace" className="self-start">
          Todas las rutinas
        </EnlaceBoton>
        <h2 ref={titulo} tabIndex={-1} className="text-2xl wrap-anywhere focus:outline-none">
          {base.nombre}
        </h2>
        {/* Con un borrador, lo de abajo ya no es lo que ven los centros: lo dice la línea siguiente. */}
        {hayBorrador && !(base.vigente_desde && base.vigente_desde > fechaHoyMexico()) ? null : <p className="text-base">{estadoDeLaVersion(base)}</p>}
        {vieja ? (
          <Aviso tipo="atencion" titulo="Otra persona ya publicó un cambio en esta rutina. Descarta tu borrador y empieza de nuevo." />
        ) : hayBorrador ? (
          <p className="text-base font-bold">
            {puedeEditar ? 'Tienes cambios sin publicar. Los centros todavía no los ven.' : 'Hay cambios sin publicar. Los centros todavía no los ven.'}
          </p>
        ) : null}
        {!puedeEditar && borrador && !vieja ? (
          <Boton variante="secundario" className="self-start" onClick={() => irA('vista')}>
            Ver cómo queda
          </Boton>
        ) : null}
        {puedeEditar && hayBorrador ? (
          descartando ? (
            <Confirmar
              pregunta="¿Descartar los cambios?"
              textoConfirmar="Sí, descartar"
              textoOcupado="Descartando…"
              ocupado={ocupado}
              error={errorAccion}
              alConfirmar={() => void descartar()}
              alCancelar={() => setDescartando(false)}
            >
              Los centros siguen con la versión de hoy.
            </Confirmar>
          ) : (
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {vieja ? null : (
                <Boton variante="secundario" disabled={ocupado} onClick={() => void seguir('publicar')}>
                  Publicar
                </Boton>
              )}
              <Boton variante="secundario" disabled={ocupado} onClick={() => setDescartando(true)}>
                Descartar borrador
              </Boton>
            </div>
          )
        ) : null}
      </div>

      <Seccion titulo="Título">
        {edita ? (
          <CampoTexto id="rutina-titulo" etiqueta="Título de la rutina" tamano="normal" obligatorio maxLength={60} valor={contenido.nombre} onCambio={(nombre) => cambio({ nombre })} />
        ) : (
          <p className="text-lg wrap-anywhere">{contenido.nombre}</p>
        )}
      </Seccion>

      <Seccion titulo="Cuándo toca">
        {l.cuando === 'dias' && edita ? (
          <fieldset className="flex min-w-0 flex-col">
            <legend className="text-base font-bold">Días</legend>
            <div className="flex flex-wrap gap-x-6">
              {DIAS_EN_ORDEN.map((d) => (
                <CampoCasilla
                  key={d}
                  etiqueta={NOMBRE_DIA[d]!}
                  checked={contenido.dias.includes(d)}
                  onChange={(e) => cambio({ dias: e.target.checked ? [...contenido.dias, d].sort((a, b) => a - b) : contenido.dias.filter((x) => x !== d) })}
                />
              ))}
            </div>
            {contenido.dias.length === 0 ? <p className="text-base font-bold text-error">Elige al menos un día.</p> : null}
          </fieldset>
        ) : l.cuando ? (
          <p className="text-lg first-letter:uppercase">{textoDias(frecuencia)}</p>
        ) : (
          <p className="text-lg">{base.frecuencia_texto ?? 'Cuando hace falta'}</p>
        )}
        {l.cuando === 'hora' ? <p className="text-base text-tinta-2">Los días no se cambian: los indicadores cuentan esta rutina todos los días.</p> : null}
        {l.cuando === null ? <p className="text-base text-tinta-2">Esto no se cambia aquí: de eso depende cuándo la pide la app.</p> : null}
        {l.cuando && edita ? (
          <CampoTexto id="rutina-momento" etiqueta="Hora o momento" tamano="normal" obligatorio maxLength={60} valor={contenido.momento} onCambio={(momento) => cambio({ momento })} />
        ) : l.cuando ? (
          <p className="text-lg wrap-anywhere">{contenido.momento}</p>
        ) : null}
      </Seccion>

      <Seccion titulo="Centros">
        {l.centros && edita ? (
          <fieldset className="flex min-w-0 flex-col">
            <legend className="sr-only">Centros donde toca</legend>
            <div className="flex flex-wrap gap-x-6">
              {datos.centros
                .filter((c) => !c.archivado_en || contenido.centros.includes(c.codigo))
                .map((c) => (
                  <CampoCasilla
                    key={c.id}
                    etiqueta={nombreCentro(c.nombre)}
                    checked={contenido.centros.includes(c.codigo)}
                    onChange={(e) => cambio({ centros: e.target.checked ? [...contenido.centros, c.codigo] : contenido.centros.filter((x) => x !== c.codigo) })}
                  />
                ))}
            </div>
            {contenido.centros.length === 0 ? <p className="text-base font-bold text-error">Elige al menos un centro.</p> : null}
          </fieldset>
        ) : (
          <>
            <p className="text-lg">{centrosDe.map(nombreCentro).join(', ')}</p>
            {l.centros ? null : <p className="text-base text-tinta-2">Los centros no se cambian: los indicadores y el informe los cuentan así.</p>}
          </>
        )}
      </Seccion>

      <section aria-labelledby="titulo-preguntas" className="flex flex-col gap-4 border-t-4 border-noche pt-3">
        <h2 id="titulo-preguntas" tabIndex={-1} className="text-2xl focus:outline-none">
          Preguntas
        </h2>
        <p role="status" className="sr-only">
          {anuncio}
        </p>
        {pasos.map((nombrePaso) => (
          <div key={nombrePaso} className="flex flex-col gap-1">
            <h3 className="text-xl">{nombrePaso}</h3>
            <ListaFilas aria-label={`Preguntas de ${nombrePaso}`}>
              {contenido.campos
                .filter((p) => pasoDe(p) === nombrePaso)
                .map((p) => {
                  const definicion = definicionDe(p)
                  const abrir = edita ? () => setAbierta(abierta === p.id ? null : p.id) : undefined
                  return (
                    <FilaLista key={p.id} titulo={p.etiqueta || 'Sin texto'} detalle={comoEsLaPregunta(p, definicion)} alTocar={abrir} abierta={edita ? abierta === p.id : undefined}>
                      {edita && abierta === p.id ? (
                        <EditarPregunta
                          codigo={base.codigo}
                          pregunta={p}
                          definicion={definicion}
                          original={(origen.campos as unknown as Campo[]).find((c) => c.id === p.id)}
                          versiones={versiones}
                          libertades={l}
                          alCambiar={(nueva) => cambio({ campos: contenido.campos.map((x) => (x.id === p.id ? nueva : x)) })}
                          alSubir={moverPregunta(contenido.campos, p.id, -1, definiciones, l.orden) ? () => mover(p.id, -1) : null}
                          alBajar={moverPregunta(contenido.campos, p.id, 1, definiciones, l.orden) ? () => mover(p.id, 1) : null}
                          seMueve={l.orden || esNueva(p.id)}
                          alQuitar={
                            esNueva(p.id) || l.quitar.includes(p.id)
                              ? () => {
                                  setAbierta(null)
                                  cambio({ campos: contenido.campos.filter((x) => x.id !== p.id) })
                                  setAnuncio(`Ya no se muestra: ${p.etiqueta}`)
                                  porEnfocar.current = 'titulo-preguntas'
                                }
                              : undefined
                          }
                        />
                      ) : null}
                    </FilaLista>
                  )
                })}
            </ListaFilas>
          </div>
        ))}
        {edita && ocultas.length > 0 ? (
          <div className="flex flex-col gap-1">
            <h3 className="text-xl">No se muestran</h3>
            <ListaFilas aria-label="Preguntas que no se muestran">
              {ocultas.map((c) => (
                <FilaLista
                  key={c.id}
                  titulo={c.etiqueta}
                  accion={
                    <Boton variante="enlace" onClick={() => volverAMostrar(c)}>
                      Mostrar <span className="sr-only">{c.etiqueta}</span>
                    </Boton>
                  }
                />
              ))}
            </ListaFilas>
          </div>
        ) : null}
        {edita && l.nuevas !== 'no' ? (
          nuevas >= MAXIMO_NUEVAS ? (
            <p className="text-base">Ya hay 5 preguntas nuevas. Quita una para agregar otra.</p>
          ) : agregando ? (
            <AgregarPregunta
              id={siguienteExtra([...versiones.flatMap((v) => v.campos.map((c) => c.id)), ...contenido.campos.map((c) => c.id)])}
              pasos={pasosParaNuevas(origen.campos as unknown as Campo[])}
              soloOpcionales={l.nuevas === 'opcionales'}
              disparador={botonAgregar}
              alAgregar={(nueva) => {
                ponerPregunta(nueva, contenido.campos.map(pasoDe).lastIndexOf(nueva.paso ?? ''))
                setAnuncio(`Agregaste: ${nueva.etiqueta}`)
                setAgregando(false)
              }}
              alCancelar={() => setAgregando(false)}
            />
          ) : (
            <Boton ref={botonAgregar} variante="secundario" className="self-start" onClick={() => setAgregando(true)}>
              Agregar pregunta
            </Boton>
          )
        ) : null}
        {l.nuevas === 'no' ? <p className="text-base text-tinta-2">A esta rutina no se le agregan preguntas.</p> : null}
      </section>

      <SeccionPlegada titulo="Historial">
        <HistorialRutina cliente={cliente} versiones={versiones} centros={datos.centros} puedeEditar={edita} hayBorrador={hayBorrador} ocupado={ocupado} alRegresar={(p) => void regresar(p)} />
      </SeccionPlegada>
      {versiones.some((v) => v.campos.some((c) => esNueva(c.id))) ? (
        <SeccionPlegada titulo="Respuestas" detalle="Lo que han contestado en las preguntas nuevas.">
          <RespuestasNuevas cliente={cliente} versiones={versiones} centros={datos.centros} />
        </SeccionPlegada>
      ) : null}

      {conBarra ? (
        <div ref={barra} className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t-2 border-noche bg-costal px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:mx-0 lg:px-0">
          <div role="alert" className="empty:absolute">
            {error ? <p className="text-base font-bold text-error">{error}</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Boton ocupado={ocupado && !descartando} textoOcupado="Guardando…" onClick={() => void seguir('vista')}>
              Ver cómo queda
            </Boton>
            {error && esDeOtraPersona(error) ? (
              <Boton variante="enlace" onClick={() => void soltar().then(() => empezarDeNuevo({}))}>
                Volver a cargar
              </Boton>
            ) : error ? (
              <Boton variante="enlace" ocupado={guardando} textoOcupado="Guardando…" onClick={() => void guardar()}>
                Guardar otra vez
              </Boton>
            ) : null}
            <p role="status" className="text-base text-tinta-2">
              {error ? '' : sinGuardar ? 'Guardando…' : 'Borrador guardado'}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  )
}

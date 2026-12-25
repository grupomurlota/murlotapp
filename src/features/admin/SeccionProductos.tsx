import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type MouseEvent, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { Confirmar } from '../../components/Confirmar'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { plural } from '../../components/trenteraConteo'
import { fechaCorta } from '../../lib/dominio/fechas'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisosGuardado, ErrorCarga } from './Avisos'
import { CampoOpciones } from './Campos'
import {
  CATEGORIAS,
  ETIQUETAS_BASE,
  ETIQUETAS_CATEGORIA,
  ETIQUETAS_ETAPA,
  ETIQUETAS_HABITUAL,
  desligarNombre,
  guardarInsumo,
  leerLiga,
  leerProductos,
  ligarNombre,
  tieneMovimientos,
  type DatosInsumo,
  type InsumoCatalogo,
  type NombreLigado,
  type NombrePorLigar,
} from './datosAlimento'
import { mensajeErrorCatalogo } from './errores'
import { FormularioProducto } from './FormularioProducto'
import { InsigniaActivo } from './InsigniaActivo'
import { RenglonAcciones } from './RenglonAcciones'
import { useCarga } from './useCarga'
import { useFocoAlAbrir } from './useFocoFormulario'

/** Lo que está abierto: una sola cosa a la vez, para no perder lo que se eligió. */
type Modo =
  | { tipo: 'nuevo' }
  | { tipo: 'editar'; insumo: InsumoCatalogo }
  | { tipo: 'ligar'; nombre: NombrePorLigar }
  | { tipo: 'desligar'; nombre: NombreLigado }
  | null

const porCategoria = (a: InsumoCatalogo, b: InsumoCatalogo) =>
  CATEGORIAS.indexOf(a.categoria) - CATEGORIAS.indexOf(b.categoria) || a.nombre.localeCompare(b.nombre, 'es-MX')

function detalleInsumo(i: InsumoCatalogo): string {
  return [
    i.etapa_alimento ? `${ETIQUETAS_CATEGORIA[i.categoria]}, etapa ${ETIQUETAS_ETAPA[i.etapa_alimento].toLowerCase()}` : ETIQUETAS_CATEGORIA[i.categoria],
    `se suma en ${ETIQUETAS_BASE[i.unidad_base].toLowerCase()}`,
    i.unidad_habitual && i.unidad_habitual !== i.unidad_base ? `se captura en ${ETIQUETAS_HABITUAL[i.unidad_habitual].toLowerCase()}` : null,
  ]
    .filter(Boolean)
    .join(', ')
}

/**
 * Productos de la bodega (RF-CEN-10): arriba, los nombres capturados que la app no reconoce, para ligarlos a un
 * producto; abajo, el catálogo con sus otros nombres. Ligar no cambia ninguna captura y se puede deshacer.
 */
export function SeccionProductos({ cliente, puedeEditar }: { cliente: SupabaseClient; puedeEditar: boolean }) {
  const cargar = useCallback(() => leerProductos(cliente), [cliente])
  const { datos, cargando, error: errorCarga, recargar, fijar } = useCarga(cargar)
  const [modo, setModo] = useState<Modo>(null)
  const [guardando, setGuardando] = useState(false)
  const [porConfirmar, setPorConfirmar] = useState(false)
  /** El nombre que se está ligando ya lo ligó otra persona, a otro producto. */
  const [yaLigado, setYaLigado] = useState<NombreLigado | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const disparador = useRef<HTMLElement | null>(null)
  const zona = useRef<HTMLDivElement>(null)
  const quitado = useRef(false)

  // Al ligar o desligar, el renglón desaparece con su botón: el foco pasa a la sección.
  useEffect(() => {
    if (!quitado.current) return
    quitado.current = false
    if (document.activeElement === document.body) zona.current?.focus()
  })

  function abrir(nuevo: Modo, evento?: MouseEvent<HTMLButtonElement>) {
    if (evento) disparador.current = evento.currentTarget
    setModo(nuevo)
    setPorConfirmar(false)
    setYaLigado(null)
    setError(null)
    setExito(null)
  }

  /** Corre el cambio; si la base no lo aplicó, lo dice y deja abierto lo que estaba. */
  async function cambiar(hacer: () => Promise<string | null>) {
    setGuardando(true)
    setError(null)
    try {
      const listo = await hacer()
      if (listo === null) return
      setModo(null)
      setPorConfirmar(false)
      setYaLigado(null)
      setExito(listo)
      // Un cambio mueve otros nombres (el anterior queda ligado, lo desligado vuelve arriba): se lee otra vez.
      recargar()
    } catch (e) {
      setError(mensajeErrorCatalogo(e))
    } finally {
      setGuardando(false)
    }
  }

  const guardar = (datosInsumo: DatosInsumo, confirmado = false) =>
    cambiar(async () => {
      const anterior = modo?.tipo === 'editar' ? modo.insumo : undefined
      if (anterior && !confirmado && anterior.unidad_base !== datosInsumo.unidad_base && (await tieneMovimientos(cliente, anterior.id))) {
        setPorConfirmar(true)
        return null
      }
      const guardado = await guardarInsumo(cliente, datosInsumo, anterior?.id)
      fijar((d) => (d ? { ...d, insumos: [...d.insumos.filter((i) => i.id !== guardado.id), guardado] } : d))
      return anterior ? `Guardamos los cambios de ${guardado.nombre}.` : `Agregamos ${guardado.nombre}.`
    })

  /** El nombre deja de estar por ligar y sale con su producto. */
  function pasarALigados(nombre: NombrePorLigar, ligado: NombreLigado) {
    fijar((d) =>
      d
        ? {
            ...d,
            porLigar: d.porLigar.filter((n) => n.producto_clave !== nombre.producto_clave),
            nombres: [...d.nombres.filter((n) => n.id !== ligado.id), ligado],
          }
        : d,
    )
    quitado.current = true
  }

  const ligar = (nombre: NombrePorLigar, insumo: InsumoCatalogo) =>
    cambiar(async () => {
      const liga = await leerLiga(cliente, nombre.producto_clave)
      // Se pregunta otra vez si es de un producto distinto del que se dijo.
      if (liga && liga.insumo_id !== insumo.id && liga.insumo_id !== yaLigado?.insumo_id) {
        setYaLigado(liga)
        return null
      }
      try {
        pasarALigados(nombre, await ligarNombre(cliente, nombre.producto, insumo.id))
      } catch (e) {
        await revisarRechazo(nombre)
        throw e
      }
      return `«${nombre.producto}» ya cuenta como ${insumo.nombre}.`
    })

  /** Si se rechazó porque el nombre ya se reconoce, su renglón se quita sin recargar; el motivo queda arriba. */
  async function revisarRechazo(nombre: NombrePorLigar) {
    const nuevos = await leerProductos(cliente).catch(() => null)
    if (!nuevos) return
    fijar(() => nuevos)
    if (nuevos.porLigar.some((n) => n.producto_clave === nombre.producto_clave)) return
    setModo(null)
    setYaLigado(null)
    quitado.current = true
  }

  function cancelarLiga(nombre: NombrePorLigar) {
    if (yaLigado) pasarALigados(nombre, yaLigado)
    abrir(null)
  }

  const desligar = (nombre: NombreLigado, insumo: InsumoCatalogo) =>
    cambiar(async () => {
      await desligarNombre(cliente, nombre.id)
      fijar((d) => (d ? { ...d, nombres: d.nombres.filter((n) => n.id !== nombre.id) } : d))
      quitado.current = true
      return `«${nombre.nombre}» ya no cuenta como ${insumo.nombre}.`
    })

  if (cargando && !datos) return <Cargando texto="Cargando productos…" />
  if (!datos) {
    if (errorCarga) return <ErrorCarga mensaje={errorCarga} alReintentar={recargar} />
    return (
      <Aviso tipo="info" titulo="Los productos todavía no se pueden ver aquí">
        Falta actualizar la base de datos; lo hace quien administra la app. Lo que se captura en los centros se sigue guardando.
      </Aviso>
    )
  }

  const { porLigar, nombres } = datos
  const insumos = [...datos.insumos].sort(porCategoria)
  const ocupada = guardando || modo !== null
  const formulario = {
    error,
    guardando,
    porConfirmar,
    alGuardar: (d: DatosInsumo, confirmado?: boolean) => void guardar(d, confirmado),
    alNoConfirmar: () => {
      setPorConfirmar(false)
      setError(null)
    },
    alCancelar: () => abrir(null),
    disparador,
  }

  return (
    <div ref={zona} tabIndex={-1} className="flex flex-col gap-8 focus:outline-none">
      <div className="flex flex-col gap-3">
        {errorCarga ? <ErrorCarga mensaje={errorCarga} ocupado={cargando} alReintentar={recargar} /> : null}
        <AvisosGuardado error={modo === null ? error : null} exito={exito} />
        {puedeEditar ? null : <p className="text-base text-tinta-2">Solo Compras y quien administra la app pueden cambiar los productos.</p>}
        <Seccion titulo={`Nombres por ligar (${porLigar.length})`} detalle="Se capturaron en la bodega, pero no están en el catálogo: todavía no suman con ningún producto.">
          {porLigar.length === 0 ? (
            <p className="text-base">Todos los nombres capturados se reconocen.</p>
          ) : (
            <ul role="list" aria-label="Nombres por ligar">
              {porLigar.map((n) => {
                const ligando = modo?.tipo === 'ligar' && modo.nombre.producto_clave === n.producto_clave
                return (
                  <RenglonAcciones
                    key={n.producto_clave}
                    titulo={n.producto}
                    detalle={`${plural(n.veces, 'captura', 'capturas')} en ${plural(n.centros, 'centro', 'centros')}${n.ultima_fecha ? `, la última el ${fechaCorta(n.ultima_fecha)}` : ''}`}
                    sinAcciones={ligando}
                    acciones={
                      puedeEditar ? (
                        <Boton variante="enlace" disabled={ocupada} onClick={(e) => abrir({ tipo: 'ligar', nombre: n }, e)} aria-label={`Ligar ${n.producto} a…`}>
                          Ligar a…
                        </Boton>
                      ) : null
                    }
                  >
                    {ligando ? (
                      <LigarNombre
                        nombre={n}
                        insumos={insumos}
                        error={error}
                        guardando={guardando}
                        yaEs={yaLigado ? (insumos.find((i) => i.id === yaLigado.insumo_id)?.nombre ?? 'otro producto') : null}
                        alLigar={(i) => void ligar(n, i)}
                        alCancelar={() => cancelarLiga(n)}
                        disparador={disparador}
                      />
                    ) : null}
                  </RenglonAcciones>
                )
              })}
            </ul>
          )}
        </Seccion>
      </div>

      <Seccion
        titulo="Catálogo de productos"
        detalle="Lo que se puede elegir al capturar la bodega. Un producto se desactiva, nunca se borra."
        accion={
          puedeEditar ? (
            <div hidden={modo?.tipo === 'nuevo'}>
              <Boton variante={modo ? 'secundario' : 'primario'} disabled={ocupada} onClick={(e) => abrir({ tipo: 'nuevo' }, e)}>
                <Icono nombre="sumar" className="size-5" />
                Agregar producto
              </Boton>
            </div>
          ) : null
        }
      >
        {modo?.tipo === 'nuevo' ? <FormularioProducto key="nuevo" {...formulario} /> : null}
        {insumos.length === 0 ? (
          <EstadoVacio nota="Aún no hay productos" detalle="Aquí van los alimentos, ingredientes y demás productos de la bodega." />
        ) : (
          <ul role="list" aria-label="Catálogo de productos">
            {insumos.map((i) => {
              const editando = modo?.tipo === 'editar' && modo.insumo.id === i.id
              const suyos = nombres.filter((n) => n.insumo_id === i.id)
              return (
                <RenglonAcciones
                  key={i.id}
                  titulo={i.nombre}
                  detalle={detalleInsumo(i)}
                  estado={i.activo ? null : <InsigniaActivo activo={false} />}
                  sinAcciones={editando}
                  acciones={
                    puedeEditar ? (
                      <Boton variante="enlace" disabled={ocupada} onClick={(e) => abrir({ tipo: 'editar', insumo: i }, e)} aria-label={`Editar ${i.nombre}`}>
                        Editar
                      </Boton>
                    ) : null
                  }
                >
                  {editando ? (
                    <FormularioProducto insumo={i} {...formulario} />
                  ) : suyos.length > 0 ? (
                    <div className="text-base">
                      <p className="text-tinta-2">También se reconoce como:</p>
                      <ul role="list" aria-label={`Otros nombres de ${i.nombre}`}>
                        {suyos.map((n) => {
                          const desligando = modo?.tipo === 'desligar' && modo.nombre.id === n.id
                          return (
                            <li key={n.id}>
                              <div className="flex min-h-12 flex-wrap items-center gap-x-6">
                                <span className="min-w-0 wrap-anywhere">{n.nombre}</span>
                                {puedeEditar ? (
                                  <span hidden={desligando}>
                                    <Boton
                                      variante="enlace"
                                      disabled={ocupada}
                                      onClick={(e) => abrir({ tipo: 'desligar', nombre: n }, e)}
                                      aria-label={`Desligar ${n.nombre} de ${i.nombre}`}
                                    >
                                      Desligar
                                    </Boton>
                                  </span>
                                ) : null}
                              </div>
                              {desligando ? (
                                <Confirmar
                                  pregunta={`¿Desligar «${n.nombre}»?`}
                                  textoConfirmar="Sí, desligar"
                                  ocupado={guardando}
                                  error={error}
                                  alConfirmar={() => void desligar(n, i)}
                                  alCancelar={() => abrir(null)}
                                  disparador={disparador}
                                >
                                  Lo capturado con ese nombre dejará de contar como {i.nombre}. Lo puedes volver a ligar.
                                </Confirmar>
                              ) : null}
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  ) : null}
                </RenglonAcciones>
              )
            })}
          </ul>
        )}
      </Seccion>
    </div>
  )
}

interface PropsLigar {
  nombre: NombrePorLigar
  insumos: InsumoCatalogo[]
  error: string | null
  guardando: boolean
  /** A qué producto lo ligó ya otra persona. */
  yaEs: string | null
  alLigar: (insumo: InsumoCatalogo) => void
  alCancelar: () => void
  disparador: RefObject<HTMLElement | null>
}

/** Elegir a qué producto se liga y confirmar qué va a cambiar. */
function LigarNombre({ nombre, insumos, error, guardando, yaEs, alLigar, alCancelar, disparador }: PropsLigar) {
  const id = useId()
  const formulario = useRef<HTMLFormElement>(null)
  const [insumoId, setInsumoId] = useState('')
  const [falta, setFalta] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  useSinGuardar(insumoId !== '')
  useFocoAlAbrir(formulario, disparador)
  const elegido = insumos.find((i) => i.id === insumoId)

  if (yaEs && elegido) {
    return (
      <Confirmar
        // Es otra pregunta: vuelve a recibir el foco y no la contesta un segundo toque.
        key="ya-ligado"
        pregunta={`«${nombre.producto}» ya está ligado a ${yaEs}. ¿Cambiarlo a ${elegido.nombre}?`}
        textoConfirmar="Sí, cambiarlo"
        textoCancelar="No, dejarlo así"
        ocupado={guardando}
        error={error}
        alConfirmar={() => alLigar(elegido)}
        alCancelar={alCancelar}
        disparador={disparador}
      >
        Lo ligó otra persona después de que abriste esta pantalla. Lo capturado con ese nombre dejará de contar como {yaEs}.
      </Confirmar>
    )
  }
  if (confirmando && elegido) {
    return (
      <Confirmar
        pregunta={`¿Ligar «${nombre.producto}» a ${elegido.nombre}?`}
        textoConfirmar="Sí, ligar"
        // No quita nada y se puede deshacer.
        peligro={false}
        ocupado={guardando}
        error={error}
        alConfirmar={() => alLigar(elegido)}
        alCancelar={alCancelar}
        disparador={disparador}
      >
        {nombre.veces === 1 ? 'La captura con este nombre contará' : `Las ${nombre.veces} capturas con este nombre contarán`} como {elegido.nombre}. Si los dos nombres
        tienen conteo, vale el más reciente: vuelve a contarlo.
      </Confirmar>
    )
  }

  function continuar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    setFalta(!elegido)
    if (elegido) setConfirmando(true)
    else document.getElementById(`${id}-producto`)?.focus()
  }

  return (
    <form ref={formulario} onSubmit={continuar} noValidate aria-label={`Ligar ${nombre.producto}`} className="flex flex-col gap-4 md:max-w-md">
      <CampoOpciones
        id={`${id}-producto`}
        etiqueta="¿Qué producto es?"
        obligatorio
        value={insumoId}
        onChange={(e) => setInsumoId(e.target.value)}
        errores={falta && !elegido ? ['Elige el producto.'] : []}
        ayuda="Si no está en la lista, primero agrégalo al catálogo."
      >
        <option value="">Elige uno</option>
        {CATEGORIAS.map((c) => {
          const suyos = insumos.filter((i) => i.categoria === c)
          return suyos.length === 0 ? null : (
            <optgroup key={c} label={ETIQUETAS_CATEGORIA[c]}>
              {suyos.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.activo ? i.nombre : `${i.nombre} (inactivo)`}
                </option>
              ))}
            </optgroup>
          )
        })}
      </CampoOpciones>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Boton type="submit">Continuar</Boton>
        <Boton variante="secundario" onClick={alCancelar}>
          Cancelar
        </Boton>
      </div>
    </form>
  )
}

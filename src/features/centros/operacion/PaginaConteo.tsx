import { useEffect, useMemo, useRef, useState } from 'react'
import { liveQuery } from 'dexie'
import { Aviso } from '../../../components/Aviso'
import { Boton, EnlaceBoton } from '../../../components/Boton'
import { CampoEleccion } from '../../../components/CampoEleccion'
import { CampoNumero } from '../../../components/CampoNumero'
import { Cargando } from '../../../components/Cargando'
import { EstadoVacio } from '../../../components/EstadoVacio'
import { Icono } from '../../../components/Icono'
import { plural } from '../../../components/trenteraConteo'
import { retenerActualizacion } from '../../../lib/actualizacion'
import { buscarInsumo } from '../../../lib/dominio/insumos'
import type { CatalogoCentro } from '../../../lib/offline/cache'
import { encolarConteo } from '../../../lib/offline/cola'
import { conteoContados, conteoEmpezado, descartarConteo, guardarConteo, leerConteo } from '../../../lib/offline/conteos'
import { db, type CapturaLocal, type ConteoBorrador, type FilaConteo } from '../../../lib/offline/db'
import type { Operacion } from '../../../lib/offline/operacion'
import type { Campo } from '../../../lib/routines/tipos'
import { useSesion } from '../../../lib/supabase/sesionContexto'
import { fechaHoyMexico, type CentroResumen, type PlantillaRutinaFila } from '../../../lib/supabase/tipos'
import { usePantalla } from '../../../lib/usePantalla'
import { CampoProducto } from '../captura/CampoProducto'
import { MarcoMensaje } from '../captura/ConfirmacionEnvio'
import { aPlantillaMotor, type ProductosBodega } from '../captura/logica'
import { diasSinBitacora } from '../diasAnteriores'
import { buscarPlantilla } from '../rutinasCentro'
import { capturasDeConteo, compararFila, filaDeProducto, filaNueva, filasDeConteo, textoComparacion, unidadesDeFila } from './conteo'
import { fechaCorta } from './textos'
import { useOperacionActiva } from './useOperacionActiva'

const INVENTARIO = '/centros/inventario'

/** El control de un renglón: el foco va aquí si le falta algo o si se agrega un producto que ya estaba. */
const idDeFila = (f: Pick<FilaConteo, 'capturaId'>) => `conteo-${f.capturaId}`
const idDeUnidad = (f: Pick<FilaConteo, 'capturaId'>) => `${idDeFila(f)}-unidad`

/** Cuando el renglón o el cuadro ya se dibujó. */
function enfocar(...ids: string[]) {
  requestAnimationFrame(() => ids.map((id) => document.getElementById(id)).find(Boolean)?.focus())
}

/**
 * Conteo de la bodega (RF-CEN-10): todos los productos en una pantalla. Se guarda solo en el celular, se puede dejar a
 * medias y, al enviarlo, sale una captura de R-08 por producto contado. Funciona sin señal.
 */
export function PaginaConteo() {
  const { centro, catalogo, aviso, avisoOperacion, operacion, hoy } = useOperacionActiva()
  const { sesion, persona } = useSesion()
  if (aviso || !catalogo || !centro) return <>{aviso}</>
  if (avisoOperacion || !operacion) return <>{avisoOperacion}</>
  const plantilla = buscarPlantilla(catalogo, centro, 'R-08')
  if (!plantilla) {
    return (
      <EstadoVacio
        nota="No encontramos esta rutina para tu centro"
        accion={
          <EnlaceBoton to={INVENTARIO} tamano="captura">
            Volver a Inventario
          </EnlaceBoton>
        }
      />
    )
  }
  const autorId = sesion?.user?.id ?? persona?.id ?? ''
  return <AbrirConteo key={`${centro.id}|${autorId}`} centro={centro} catalogo={catalogo} autorId={autorId} operacion={operacion} plantilla={plantilla} hoy={hoy} />
}

interface PropsConteo {
  centro: CentroResumen
  catalogo: CatalogoCentro
  /** Vacío si no se sabe. */
  autorId: string
  operacion: Operacion
  plantilla: PlantillaRutinaFila
  hoy: string
}

/** Lee lo que quedó a medias; si es de otro día, pregunta antes de seguirlo. */
function AbrirConteo(props: PropsConteo) {
  const { centro, autorId, hoy } = props
  const centroId = centro.id
  const [previo, setPrevio] = useState<ConteoBorrador | 'error' | null | undefined>(undefined)
  const [fallo, setFallo] = useState(false)
  useEffect(() => {
    let activo = true
    leerConteo(centroId, autorId).then(
      (c) => {
        if (activo) setPrevio(c && conteoEmpezado(c) ? c : null)
      },
      () => {
        if (activo) setPrevio('error')
      },
    )
    return () => {
      activo = false
    }
  }, [centroId, autorId])

  if (previo === undefined) return <Cargando texto="Leyendo lo guardado en tu celular…" />
  if (previo === 'error') {
    // Empezar otro encima borraría el que no se pudo leer.
    return (
      <Aviso tipo="error" tamano="captura" titulo="No pudimos leer lo guardado en tu celular.">
        Cierra la app y vuelve a abrirla.
      </Aviso>
    )
  }
  if (!previo || previo.fecha === hoy || previo.seguidoEl === hoy) return <Conteo {...props} previo={previo} />

  const seguir = async () => {
    const seguido = { ...previo, seguidoEl: hoy }
    // Si no se puede guardar, solo se vuelve a preguntar: lo contado sigue ahí.
    await guardarConteo(seguido).catch(() => undefined)
    setPrevio(seguido)
  }
  const deNuevo = async () => {
    setFallo(false)
    try {
      await descartarConteo(centroId, autorId)
      setPrevio(null)
    } catch {
      setFallo(true)
    }
  }
  const dia = fechaCorta(previo.fecha)
  return (
    <section aria-labelledby="titulo-a-medias" className="flex flex-col gap-4 text-lg leading-snug">
      <h2 id="titulo-a-medias" className="text-2xl">
        Tienes un conteo a medias del {dia}
      </h2>
      <p>
        Lleva {plural(conteoContados(previo), 'producto contado', 'productos contados')}. Si lo sigues, cada uno conserva el día en que lo contaste. Si empiezas de nuevo, se
        borra.
      </p>
      <Boton tamano="captura" ancho onClick={seguir}>
        Seguir con el del {dia}
      </Boton>
      <Boton variante="secundario" tamano="captura" ancho onClick={deNuevo}>
        Empezar de nuevo
      </Boton>
      {fallo ? <Aviso tipo="error" tamano="captura" titulo="No pudimos borrarlo. Inténtalo de nuevo." /> : null}
    </section>
  )
}

/** Lo guardado en el celular que puede faltar en lo que esperaba la app: movimientos y bitácoras. Nulo mientras se lee. */
function useCapturasDeBodega(centroId: string): CapturaLocal[] | null {
  const [capturas, setCapturas] = useState<CapturaLocal[] | null>(null)
  useEffect(() => {
    const suscripcion = liveQuery(() =>
      db.capturas
        .where('plantillaCodigo')
        .anyOf('R-01', 'R-02', 'R-08')
        .filter((c) => c.centroId === centroId)
        .toArray(),
    ).subscribe({ next: setCapturas, error: () => undefined })
    return () => suscripcion.unsubscribe()
  }, [centroId])
  return capturas
}

function Conteo({ centro, catalogo, autorId, operacion, plantilla, hoy, previo }: PropsConteo & { previo: ConteoBorrador | null }) {
  const centroId = centro.id
  const [creadoEn] = useState(() => previo?.creadoEn ?? new Date().toISOString())
  const [filas, setFilas] = useState<FilaConteo[]>(() => previo?.filas ?? [])
  // Lo que se descarga con la pantalla abierta agrega renglones; los que ya están no cambian.
  const [vista, setVista] = useState<Operacion | null>(null)
  if (vista !== operacion) {
    setVista(operacion)
    const faltan = filasDeConteo(operacion, plantilla).filter((n) => !filaDeProducto(filas, n.producto, operacion))
    if (faltan.length > 0) setFilas([...filas, ...faltan])
  }
  const locales = useCapturasDeBodega(centroId)
  const sinBitacora = useMemo(() => (locales ? diasSinBitacora(catalogo, centro, hoy, locales, operacion.sincronizadoEn) : null), [catalogo, centro, hoy, locales, operacion.sincronizadoEn])
  const [guardado, setGuardado] = useState<'si' | 'error' | null>(previo ? 'si' : null)
  const [intento, setIntento] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [errorEnvio, setErrorEnvio] = useState(false)
  const [enviado, setEnviado] = useState<{ ids: string[]; sinContar: number } | null>(null)
  usePantalla(enviado ? {} : guardado === 'error' ? { estado: 'Sin guardar', tono: 'error' } : guardado ? { estado: 'Guardado', tono: 'exito' } : {})

  const borrador: ConteoBorrador = { centroId, autorId, fecha: previo?.fecha ?? fechaHoyMexico(new Date(creadoEn)), creadoEn, seguidoEl: previo?.seguidoEl, filas }
  const { capturas, errores } = capturasDeConteo(borrador, plantilla, operacion)
  const contados = conteoContados({ filas })
  const productos = useMemo((): ProductosBodega => {
    const { insumos, insumosNombres: nombres, existencias } = operacion
    return { insumos, nombres, recientes: existencias.flatMap((e) => buscarInsumo(e.producto, insumos, nombres)?.id ?? []) }
  }, [operacion])
  const cantidad = aPlantillaMotor(plantilla).campos.find((c) => c.id === 'cantidad')

  // Se guarda en cada cambio, en orden. Lo que falta por guardar detiene la recarga de una versión nueva.
  const guardando = useRef<Promise<void>>(Promise.resolve())
  const cerrado = useRef(false)
  const sinGuardar = useRef<{ filas: FilaConteo[]; soltar: () => void } | null>(null)
  const soltar = () => {
    sinGuardar.current?.soltar()
    sinGuardar.current = null
  }
  useEffect(() => soltar, [])

  const aplicar = (nuevas: FilaConteo[]) => {
    if (cerrado.current) return
    setFilas(nuevas)
    sinGuardar.current = { filas: nuevas, soltar: sinGuardar.current?.soltar ?? retenerActualizacion() }
    guardando.current = guardando.current
      .then(async () => {
        await guardarConteo({ ...borrador, filas: nuevas })
        if (sinGuardar.current?.filas === nuevas) soltar()
        setGuardado('si')
      })
      .catch(() => setGuardado('error'))
  }

  /** Lo escrito lleva la hora de este momento; al borrarlo, el producto vuelve a estar sin contar. */
  const cambiar = (capturaId: string, cambio: Partial<Pick<FilaConteo, 'cantidad' | 'unidad'>>) =>
    aplicar(
      filas.map((f) => {
        if (f.capturaId !== capturaId) return f
        const nueva = { ...f, ...cambio }
        return { ...nueva, contadoEn: nueva.cantidad.trim() === '' ? null : new Date().toISOString() }
      }),
    )

  const agregar = (producto: string) => {
    const existente = filaDeProducto(filas, producto, operacion)
    const fila = existente ?? filaNueva(producto, plantilla, operacion)
    if (!existente) aplicar([...filas, fila])
    enfocar(idDeFila(fila))
  }

  const enviar = async () => {
    // Doble toque: solo cuenta el primero.
    if (cerrado.current) return
    setIntento(true)
    setErrorEnvio(false)
    const [primero] = errores
    if (primero) {
      const fila = filas.find((f) => f.capturaId === primero.capturaId)
      if (fila) enfocar(fila.unidad ? idDeFila(fila) : idDeUnidad(fila))
      return
    }
    if (capturas.length === 0) return
    // Desde aquí no se guarda nada más; lo que ya iba en camino termina antes de enviar, por si el envío falla.
    cerrado.current = true
    setEnviando(true)
    try {
      await guardando.current
      await encolarConteo(centroId, capturas)
      soltar()
      setEnviado({ ids: capturas.map((c) => c.id), sinContar: filas.length - contados })
    } catch {
      cerrado.current = false
      setErrorEnvio(true)
    }
    setEnviando(false)
  }

  if (enviado) return <ConteoEnviado {...enviado} />

  return (
    <div className="flex flex-col gap-6 text-lg leading-snug">
      <div className="flex flex-col gap-2">
        <p className="font-bold">Cuenta después de dar de comer.</p>
        <p>Si hay costales completos y sueltos, anota los kilos o usa decimales, como 2.5 costales. Lo que dejes vacío queda sin contar; si no hay nada, anota 0.</p>
      </div>

      {guardado === 'error' ? (
        <Aviso tipo="error" tamano="captura" titulo="No pudimos guardar lo que llevas en tu celular.">
          Revisa que tengas espacio libre.
        </Aviso>
      ) : null}

      {filas.length === 0 ? (
        <p>Agrega los productos que hay en la bodega.</p>
      ) : (
        <ul role="list" className="border-t-4 border-noche">
          {filas.map((f) => {
            const comparacion = locales ? compararFila(f, operacion, locales, hoy, sinBitacora) : null
            return (
              <Renglon
                key={f.capturaId}
                fila={f}
                hoy={hoy}
                unidades={unidadesDeFila(f, plantilla, operacion)}
                cantidad={cantidad}
                comparacion={comparacion ? textoComparacion(comparacion) : null}
                errores={intento ? errores.filter((e) => e.capturaId === f.capturaId).map((e) => e.mensaje) : []}
                onCambio={(cambio) => cambiar(f.capturaId, cambio)}
              />
            )
          })}
        </ul>
      )}

      <AgregarProducto productos={productos} alAgregar={agregar} />

      <div className="flex flex-col gap-3">
        {errorEnvio ? (
          <Aviso tipo="error" tamano="captura" titulo="No pudimos guardar tu conteo en el celular. Inténtalo de nuevo.">
            Lo que contaste sigue aquí.
          </Aviso>
        ) : intento && contados === 0 ? (
          <Aviso tipo="error" tamano="captura" titulo="Anota al menos un producto." />
        ) : null}
        <Boton tamano="captura" ancho ocupado={enviando} textoOcupado="Guardando…" onClick={enviar}>
          {contados === 0 ? 'Enviar conteo' : `Enviar conteo de ${plural(contados, 'producto', 'productos')}`}
        </Boton>
        <p className="text-tinta-2">Se guarda en tu celular y se envía en cuanto haya señal.</p>
      </div>
    </div>
  )
}

interface PropsRenglon {
  fila: FilaConteo
  hoy: string
  unidades: { valor: string; etiqueta: string }[]
  /** El campo de la rutina, por sus límites. */
  cantidad: Campo | undefined
  comparacion: string | null
  errores: string[]
  onCambio: (cambio: Partial<Pick<FilaConteo, 'cantidad' | 'unidad'>>) => void
}

/** Un producto: su cantidad, en qué se cuenta y, ya contado, lo que esperaba la app. */
function Renglon({ fila, hoy, unidades, cantidad, comparacion, errores, onCambio }: PropsRenglon) {
  const [eligeUnidad, setEligeUnidad] = useState(fila.unidad === '')
  // Lo esperado se ve al terminar de escribir: con la primera cifra invita a copiarlo. Su lugar se guarda desde antes:
  // si apareciera al salir del cuadro, bajaría «Enviar conteo» a medio toque y ese toque se perdería.
  const [escribiendo, setEscribiendo] = useState(false)
  const diaContado = fila.contadoEn ? fechaHoyMexico(new Date(fila.contadoEn)) : hoy
  const sinUnidad = fila.unidad === ''
  return (
    <li className="flex flex-col gap-2 border-t-2 border-linea py-4 first:border-t-0">
      <div onFocus={() => setEscribiendo(true)} onBlur={() => setEscribiendo(false)}>
        <CampoNumero
          id={idDeFila(fila)}
          etiqueta={fila.producto}
          sinOpcional
          decimal
          valor={fila.cantidad}
          onCambio={(v) => onCambio({ cantidad: v })}
          unidad={unidades.find((u) => u.valor === fila.unidad)?.etiqueta.toLowerCase()}
          min={cantidad?.min}
          max={cantidad?.max}
          errores={sinUnidad ? [] : errores}
        />
      </div>
      {diaContado !== hoy ? <p className="text-base text-tinta-2">Contado el {fechaCorta(diaContado)}</p> : null}
      {comparacion ? <p style={{ visibility: escribiendo ? 'hidden' : undefined }}>{comparacion}</p> : null}
      {unidades.length > 1 && !sinUnidad ? (
        <Boton variante="enlace" tamano="captura" className="self-start" aria-expanded={eligeUnidad} onClick={() => setEligeUnidad(!eligeUnidad)}>
          <span>
            Cambiar unidad <span className="sr-only">de {fila.producto}</span>
          </span>
        </Boton>
      ) : null}
      {eligeUnidad || sinUnidad ? (
        <CampoEleccion
          id={idDeUnidad(fila)}
          etiqueta={`¿En qué cuentas ${fila.producto}?`}
          modo="una"
          enLinea
          obligatorio
          opciones={unidades}
          valor={fila.unidad}
          onCambio={(v) => onCambio({ unidad: v as string })}
          errores={sinUnidad ? errores : []}
        />
      ) : null}
    </li>
  )
}

/** «Agregar otro producto»: se elige de la lista o se escribe. */
function AgregarProducto({ productos, alAgregar }: { productos: ProductosBodega; alAgregar: (producto: string) => void }) {
  const [abierto, setAbierto] = useState(false)
  const [nombre, setNombre] = useState('')
  const [falta, setFalta] = useState(false)
  const cerrar = () => {
    setAbierto(false)
    setNombre('')
    setFalta(false)
  }
  if (!abierto) {
    return (
      <Boton
        id="conteo-agregar"
        variante="secundario"
        tamano="captura"
        ancho
        onClick={() => {
          setAbierto(true)
          enfocar('conteo-producto-buscar', 'conteo-producto')
        }}
      >
        <Icono nombre="sumar" className="size-6" />
        Agregar otro producto
      </Boton>
    )
  }
  return (
    <section aria-label="Agregar otro producto" className="flex flex-col gap-4 border-t-4 border-noche pt-4">
      <CampoProducto
        id="conteo-producto"
        etiqueta="¿Qué producto?"
        obligatorio
        {...productos}
        valor={nombre}
        onCambio={setNombre}
        errores={falta && nombre.trim() === '' ? ['Elige o escribe el producto.'] : []}
      />
      <div className="flex flex-col gap-2">
        <Boton
          variante="secundario"
          tamano="captura"
          ancho
          onClick={() => {
            if (nombre.trim() === '') return setFalta(true)
            alAgregar(nombre)
            cerrar()
          }}
        >
          Agregar al conteo
        </Boton>
        <Boton
          variante="enlace"
          tamano="captura"
          className="self-start"
          onClick={() => {
            cerrar()
            enfocar('conteo-agregar')
          }}
        >
          No agregar
        </Boton>
      </div>
    </section>
  )
}

/** Al terminar: cuántos se contaron y, solo cuando el servidor los tiene todos, que ya se envió. */
function ConteoEnviado({ ids, sinContar }: { ids: string[]; sinContar: number }) {
  const [estados, setEstados] = useState<CapturaLocal['estado'][]>([])
  useEffect(() => {
    const suscripcion = liveQuery(() => db.capturas.bulkGet(ids)).subscribe({
      next: (capturas) => setEstados(capturas.flatMap((c) => c?.estado ?? [])),
      error: () => undefined,
    })
    return () => suscripcion.unsubscribe()
  }, [ids])
  const llego = estados.length === ids.length && estados.every((e) => e === 'enviada')
  const conError = estados.includes('error')
  const cuenta = `Contaste ${plural(ids.length, 'producto', 'productos')}.${sinContar === 0 ? '' : sinContar === 1 ? ' 1 quedó sin contar.' : ` ${sinContar} quedaron sin contar.`}`
  const sigue = llego ? '' : conError ? ' Algo no se pudo enviar. Ábrelo desde Por enviar para corregirlo.' : ' Se envía solo en cuanto haya señal.'
  return (
    <MarcoMensaje
      titulo={llego ? 'Conteo enviado' : 'Conteo guardado en tu celular'}
      texto={cuenta + sigue}
      huevo={llego ? 'enviado' : conError ? 'alerta' : 'por_enviar'}
      enVivo
      enfocar
    >
      <EnlaceBoton to={INVENTARIO} replace tamano="captura" ancho>
        Volver a Inventario
      </EnlaceBoton>
      {llego ? null : (
        <EnlaceBoton to="/centros/pendientes" replace variante="secundario" tamano="captura" ancho>
          Ver lo que está por enviar
        </EnlaceBoton>
      )}
    </MarcoMensaje>
  )
}

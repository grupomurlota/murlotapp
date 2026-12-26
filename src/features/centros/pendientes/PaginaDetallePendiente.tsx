import { useEffect, useId, useRef, useState } from 'react'
import { liveQuery } from 'dexie'
import { useParams } from 'react-router'
import { Boton, EnlaceBoton } from '../../../components/Boton'
import { CampoEleccion } from '../../../components/CampoEleccion'
import { CampoTexto } from '../../../components/CampoTexto'
import { Cargando } from '../../../components/Cargando'
import { EstadoVacio } from '../../../components/EstadoVacio'
import { FotoEvidencia } from '../../../components/FotoEvidencia'
import { Insignia } from '../../../components/Insignia'
import { MensajeCampo } from '../../../components/MensajeCampo'
import { Seccion } from '../../../components/Seccion'
import { SinCortar } from '../../../components/SinCortar'
import { fechaCorta } from '../../../lib/dominio/fechas'
import { diasAbierta, estaCerrada, nombreEstado, type CambioIncidencia, type EstadoIncidencia, type Incidencia, type LeTocaA } from '../../../lib/dominio/incidencias'
import { LES_TOCA, NOMBRE_CATEGORIA, NOMBRE_LE_TOCA, resumenCambio, siguienteEstado, textoMarcar } from '../../../lib/dominio/textosIncidencias'
import { esDobleToque } from '../../../lib/dobleToque'
import { db, type PayloadRegistro } from '../../../lib/offline/db'
import { urlLocalFoto } from '../../../lib/offline/fotos'
import { encolarCambioIncidencia, usePendientesCentro } from '../../../lib/offline/pendientesCentro'
import { tieneAlgunRol } from '../../../lib/supabase/roles'
import { useSesion } from '../../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../../lib/supabase/tipos'
import { useSinGuardar } from '../../../lib/useSinGuardar'
import { nuevoId } from '../captura/logica'
import { ROLES_CAMBIAN_PENDIENTES, ROLES_CREAN_PENDIENTES } from '../permisosCentros'
import { useCatalogoActivo } from '../useCatalogoActivo'
import { MarcasPendiente } from './MarcasPendiente'
import { diasEnPalabras } from './textos'

/** Un pendiente del centro (RF-CEN-16): sus datos, la foto, lo que se puede hacer y lo que se ha hecho. Sirve sin señal. */
export function PaginaDetallePendiente() {
  const { id = '' } = useParams()
  const { centro, catalogo, aviso } = useCatalogoActivo()
  const { roles, sesion, persona } = useSesion()
  const autorId = sesion?.user?.id ?? persona?.id ?? null
  const hoy = fechaHoyMexico()
  const { incidencias, cambios, sinEnviar, cargando } = usePendientesCentro(centro?.id ?? null, hoy)
  if (aviso || !centro) return <>{aviso}</>
  const p = incidencias.find((i) => i.id === id)
  if (!p) {
    if (cargando) return <Cargando texto="Buscando el pendiente…" />
    return (
      <EstadoVacio
        nota="No encontramos este pendiente"
        detalle="Puede ser de otro centro o haberse cerrado hace tiempo."
        accion={
          <EnlaceBoton to="/centros/pendientes-centro" replace tamano="captura">
            Ver los pendientes
          </EnlaceBoton>
        }
      />
    )
  }

  const historia = cambios.filter((c) => c.incidencia_id === p.id).reverse()
  const datos = (
    [
      ['Tipo', NOMBRE_CATEGORIA[p.categoria]],
      ['Estado', nombreEstado(p.categoria, p.estado)],
      ['Le toca a', NOMBRE_LE_TOCA[p.le_toca_a]],
      [estaCerrada(p.estado) ? 'Estuvo abierto' : 'Abierto desde', estaCerrada(p.estado) ? diasEnPalabras(diasAbierta(p.abierta_el, p.cerrada_el, hoy), true) : desde(p, hoy)],
      ['Cantidad', p.cantidad],
      ['Área', catalogo?.areas.find((a) => a.id === p.area_id)?.nombre],
      ['Para cuándo', p.para_el ? fechaCorta(p.para_el) : null],
      ['Se cerró', p.cerrada_el ? fechaCorta(p.cerrada_el) : null],
    ] as [string, string | null | undefined][]
  ).filter((d): d is [string, string] => Boolean(d[1]))

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <h2 className="text-[min(1.5rem,9.5vw)] leading-tight whitespace-pre-line wrap-anywhere">{p.texto}</h2>
        <MarcasPendiente pendiente={p} hoy={hoy} sinEnviar={sinEnviar.has(p.id)} />
        <dl className="flex flex-col gap-1 text-lg leading-snug">
          {datos.map(([nombre, valor]) => (
            <div key={nombre} className="flex flex-wrap gap-x-1.5">
              <dt className="text-tinta-2">{nombre}:</dt>
              <dd className="font-bold wrap-anywhere">{valor}</dd>
            </div>
          ))}
        </dl>
        <Foto pendiente={p} />
      </div>
      {tieneAlgunRol(roles, ROLES_CREAN_PENDIENTES) ? (
        // `key`: lo escrito para un pendiente nunca pasa a otro.
        <Acciones key={p.id} pendiente={p} ultimo={historia[0]} cambia={tieneAlgunRol(roles, ROLES_CAMBIAN_PENDIENTES)} autorId={autorId} />
      ) : null}
      {historia.length > 0 ? (
        <Seccion titulo="Lo que se ha hecho">
          <ul role="list" className="flex flex-col gap-3 text-lg leading-snug">
            {historia.map((c) => (
              <li key={c.id} className="border-l-4 border-linea pl-3 wrap-anywhere">
                <span className="font-bold">{fechaCorta(fechaHoyMexico(new Date(c.hecho_en)))}</span>: <SinCortar>{resumenCambio(p.categoria, c)}</SinCortar>
                {autorId && c.creado_por === autorId ? <span className="text-tinta-2"> (Tú)</span> : null}
                {sinEnviar.has(c.id) ? (
                  <span className="block">
                    <Insignia estado="pendiente" icono="sinSenal" texto="Por enviar" />
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </Seccion>
      ) : null}
    </div>
  )
}

/** «15 dic (7 días)»; el mismo día, «hoy». */
function desde(p: Incidencia, hoy: string): string {
  const dias = diasAbierta(p.abierta_el, null, hoy)
  return dias === 0 ? 'hoy' : `${fechaCorta(p.abierta_el)} (${diasEnPalabras(dias, false)})`
}

/** La foto: la de este celular si todavía está aquí; si no, la del servidor. */
function Foto({ pendiente: p }: { pendiente: Incidencia }) {
  const [local, setLocal] = useState<{ de: string; url: string | null } | null>(null)
  useEffect(() => {
    const s = liveQuery(async () => {
      const fotoId = ((await db.cola.get(p.id))?.payload as PayloadRegistro | undefined)?.fotoId
      return fotoId ? urlLocalFoto(fotoId) : null
    }).subscribe({ next: (url) => setLocal({ de: p.id, url }), error: () => setLocal({ de: p.id, url: null }) })
    return () => s.unsubscribe()
  }, [p.id])
  if (local?.de !== p.id) return null
  const alt = `Foto de ${p.texto}`
  if (local.url) return <img src={local.url} alt={alt} className="max-h-96 min-h-48 w-full bg-pulpa object-contain" />
  return p.foto_ruta ? <FotoEvidencia ruta={p.foto_ruta} alt={alt} cargar /> : null
}

type Accion = 'nota' | 'toca' | 'cancelar'

interface PropsAcciones {
  pendiente: Incidencia
  /** Su cambio más reciente. */
  ultimo: CambioIncidencia | undefined
  /** Si no, solo agrega notas. */
  cambia: boolean
  autorId: string | null
}

/** Lo que se puede hacer con un pendiente. Cada cosa es un cambio que se guarda en el celular y se envía solo. */
function Acciones({ pendiente: p, ultimo, cambia, autorId }: PropsAcciones) {
  const base = useId()
  const [accion, setAccion] = useState<Accion | null>(null)
  const [nota, setNota] = useState('')
  const [leToca, setLeToca] = useState<LeTocaA | null>(null)
  const [falta, setFalta] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [fallo, setFallo] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const enfocar = useRef<string | null>(null)
  /** Cuándo cambiaron los botones: el segundo toque de un doble toque no marca también el paso que sigue. */
  const cambio = useRef(-Infinity)
  useSinGuardar(nota.trim() !== '' || leToca !== null)

  // El botón que se tocó desaparece: el foco pasa a lo que lo reemplaza.
  useEffect(() => {
    if (!enfocar.current) return
    const elemento = document.getElementById(enfocar.current)
    enfocar.current = null
    elemento?.focus()
  })

  const cerrada = estaCerrada(p.estado)
  const siguiente = cambia ? siguienteEstado(p.estado) : null

  const abrir = (a: Accion) => {
    if (guardando || esDobleToque(cambio.current)) return
    setAccion(a)
    setHecho(null)
    setFallo(false)
    enfocar.current = `${base}-campo`
  }
  const cerrar = (foco: string) => {
    setAccion(null)
    setNota('')
    setLeToca(null)
    setFalta(null)
    setFallo(false)
    cambio.current = performance.now()
    enfocar.current = foco
  }

  const guardar = async (datos: Partial<Pick<CambioIncidencia, 'estado' | 'le_toca_a' | 'nota'>>, mensaje: string) => {
    if (guardando || esDobleToque(cambio.current)) return
    setGuardando(true)
    setFallo(false)
    setHecho(null)
    // Con el reloj del celular atrasado, lo que se hace ahora sigue siendo lo último.
    const hecho_en = new Date(Math.max(Date.now(), ultimo ? Date.parse(ultimo.hecho_en) + 1 : 0)).toISOString()
    try {
      await encolarCambioIncidencia(
        { id: nuevoId(), incidencia_id: p.id, centro_id: p.centro_id, estado: null, prioridad: null, le_toca_a: null, nota: null, ...datos, hecho_en, creado_por: autorId },
        autorId,
      )
      cerrar(`${base}-hecho`)
      setHecho(mensaje)
    } catch {
      setFallo(true)
    } finally {
      setGuardando(false)
    }
  }
  const marcar = (estado: EstadoIncidencia) => void guardar({ estado }, `Guardado: ${nombreEstado(p.categoria, estado).toLowerCase()}.`)
  const pedir = (mensaje: string) => {
    setFalta(mensaje)
    document.getElementById(`${base}-campo`)?.focus()
  }

  const errorAlGuardar = <MensajeCampo id={`${base}-fallo`} tipo="error" mensajes={fallo ? ['No se pudo guardar en tu celular. Inténtalo de nuevo.'] : []} />

  if (accion) {
    const enviar = () => {
      if (accion === 'toca') return leToca ? void guardar({ le_toca_a: leToca }, `Guardado: le toca a ${NOMBRE_LE_TOCA[leToca]}.`) : pedir('Elige a quién le toca ahora.')
      if (accion === 'cancelar') return nota.trim() ? void guardar({ estado: 'cancelada', nota }, 'Guardado: cancelado.') : pedir('Escribe por qué se cancela.')
      return nota.trim() ? void guardar({ nota }, 'Nota guardada.') : pedir('Escribe la nota.')
    }
    return (
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          enviar()
        }}
        className="flex flex-col gap-3 border-t-4 border-noche pt-3"
      >
        {accion === 'toca' ? (
          <CampoEleccion
            id={`${base}-campo`}
            etiqueta="¿A quién le toca ahora?"
            ayuda={`Hoy le toca a: ${NOMBRE_LE_TOCA[p.le_toca_a]}.`}
            modo="una"
            obligatorio
            opciones={LES_TOCA.filter((l) => l !== p.le_toca_a).map((l) => ({ valor: l, etiqueta: NOMBRE_LE_TOCA[l] }))}
            valor={leToca}
            onCambio={(v) => {
              setLeToca(v as LeTocaA)
              setFalta(null)
            }}
            errores={falta ? [falta] : []}
          />
        ) : (
          <CampoTexto
            id={`${base}-campo`}
            etiqueta={accion === 'cancelar' ? '¿Por qué se cancela?' : 'Nota'}
            ayuda="No escribas precios."
            tipo="multilinea"
            renglones={2}
            obligatorio
            maxLength={500}
            valor={nota}
            onCambio={(v) => {
              setNota(v)
              setFalta(null)
            }}
            errores={falta ? [falta] : []}
          />
        )}
        {errorAlGuardar}
        <Boton type="submit" tamano="captura" ancho ocupado={guardando} textoOcupado="Guardando…">
          {accion === 'toca' ? 'Guardar' : accion === 'cancelar' ? 'Sí, cancelar pendiente' : 'Guardar nota'}
        </Boton>
        <Boton variante="secundario" tamano="captura" ancho disabled={guardando} onClick={() => cerrar(`${base}-${accion}`)}>
          Regresar
        </Boton>
      </form>
    )
  }

  const abre = (a: Accion, texto: string, variante: 'secundario' | 'enlace' = 'secundario') => (
    <Boton id={`${base}-${a}`} variante={variante} tamano="captura" ancho={variante === 'secundario'} className={variante === 'enlace' ? 'self-start' : ''} onClick={() => abrir(a)}>
      {texto}
    </Boton>
  )
  return (
    <div className="flex flex-col gap-3">
      <p id={`${base}-hecho`} role="status" tabIndex={-1} className="text-lg leading-snug font-bold text-exito empty:hidden focus:outline-none">
        {hecho}
      </p>
      {errorAlGuardar}
      {siguiente ? (
        <Boton tamano="captura" ancho ocupado={guardando} textoOcupado="Guardando…" onClick={() => marcar(siguiente)}>
          {textoMarcar(p.categoria, siguiente)}
        </Boton>
      ) : null}
      {abre('nota', 'Agregar nota')}
      {cambia && !cerrada ? abre('toca', 'Cambiar a quién le toca') : null}
      {cambia && cerrada ? (
        <Boton variante="secundario" tamano="captura" ancho onClick={() => marcar('abierta')}>
          {textoMarcar(p.categoria, 'abierta')}
        </Boton>
      ) : null}
      {cambia && !cerrada ? abre('cancelar', textoMarcar(p.categoria, 'cancelada'), 'enlace') : null}
    </div>
  )
}

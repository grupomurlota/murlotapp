import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type MouseEvent, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { Icono } from '../../components/Icono'
import { Aviso } from '../../components/Aviso'
import { CampoTexto } from '../../components/CampoTexto'
import { Confirmar } from '../../components/Confirmar'
import { EstadoVacio } from '../../components/EstadoVacio'
import { MarcoCampo } from '../../components/MarcoCampo'
import { MensajeCampo } from '../../components/MensajeCampo'
import { Tarjeta } from '../../components/Tarjeta'
import { clasesCampo } from '../../components/estilosCampo'
import { ETIQUETAS_ROL, type RolApp } from '../../lib/supabase/roles'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { ROLES_CLIENTE, ROLES_INTERNOS, ROLES_RESERVADOS, normalizarUsuario, type RolInterno } from '../../../supabase/functions/_shared/usuarios'
import { ErrorCarga } from './Avisos'
import { CampoOpciones } from './Campos'
import { EditorRoles } from './EditorRoles'
import { nombreCentro, revisarFilas, sinRepetir, type Centro, type FilaRol } from './filasRol'
import { InsigniaActivo } from './InsigniaActivo'
import { SIN_RESPUESTA, textoDeLaFuncion, type Accion } from './respuestaCuentas'
import { useConservarFoco, useFocoAlAbrir } from './useFocoFormulario'

interface Persona {
  id: string
  nombre: string
  correo: string | null
  activa: boolean
}
interface Membresia {
  persona_id: string
  rol: RolApp
  centro_id: string | null
  organizacion_id: string | null
  hasta: string | null
}

interface Datos {
  personas: Persona[]
  /** Hay cuentas que solo son de cliente: no van en `personas`. */
  hayClientes: boolean
  membresias: Membresia[]
  centros: Centro[]
}

async function leerDatos(cliente: SupabaseClient): Promise<Datos | string> {
  const [p, m, c] = await Promise.all([
    cliente.from('personas').select('id, nombre, correo, activa').order('nombre'),
    cliente.from('membresias').select('persona_id, rol, centro_id, organizacion_id, hasta'),
    cliente.from('centros').select('id, nombre, activo').order('nombre'),
  ])
  if (p.error || m.error || c.error) return 'No se pudo cargar la lista. Revisa tu conexión.'
  const membresias = (m.data ?? []) as Membresia[]
  // Quien solo es cliente se ve en la ficha de su organización. Si además tiene un rol del equipo, se queda.
  const hoy = fechaHoyMexico()
  const deCliente = new Set<string>()
  const delEquipo = new Set<string>()
  for (const { persona_id, rol, hasta } of membresias) {
    if (!hasta || hasta >= hoy) ((ROLES_CLIENTE as readonly string[]).includes(rol) ? deCliente : delEquipo).add(persona_id)
  }
  const todas = (p.data ?? []) as Persona[]
  const personas = todas.filter((x) => delEquipo.has(x.id) || !deCliente.has(x.id))
  return { personas, hayClientes: personas.length < todas.length, membresias, centros: (c.data ?? []) as Centro[] }
}

/** Verdadero si el foco sigue en el control que empezó la acción, o nadie lo tiene (desapareció o se deshabilitó). */
const focoLibre = (inicio: Element | null) => document.activeElement === document.body || document.activeElement === inicio

type Cuerpo = { accion: Accion } & Record<string, unknown>
/** `enDuda`: el cambio pudo hacerse, completo o en parte. */
type Resultado = { ok: true } | { ok: false; mensaje: string; conflicto: boolean; enDuda: boolean }
/** `inicio`: el control que empezó la acción. Si el foco sigue ahí, pasa a lo que aparezca (un aviso, la contraseña). */
type Invocar = (cuerpo: Cuerpo, inicio?: Element | null) => Promise<Resultado>

/** Una contraseña temporal a la vista. `inicio`: lo que tenía el foco al pedirla. */
export interface Temporal {
  personaId: string
  usuario: string
  contrasena: string
  inicio: Element | null
}

export function CajaContrasena({ temporal: t, alEntregar }: { temporal: Temporal; alEntregar: () => void }) {
  const id = useId()
  const caja = useRef<HTMLDivElement>(null)

  // Sale arriba del formulario, fuera de la pantalla en un celular: el foco la trae a la vista.
  useEffect(() => {
    if (focoLibre(t.inicio)) caja.current?.focus()
  }, [t.inicio])

  return (
    <div ref={caja} tabIndex={-1} role="status" className="flex scroll-mt-2 flex-col gap-2 border-4 border-noche bg-white p-4 focus:outline-3 focus:outline-offset-2 focus:outline-tinta"
    >
      <p id={id} className="text-lg font-bold leading-tight wrap-anywhere">
        Contraseña temporal de {t.usuario}
      </p>
      <p className="font-titulo text-3xl font-extrabold tracking-wider wrap-anywhere text-noche select-all">{t.contrasena}</p>
      <p className="text-base">
        Vence en 7 días. Entrégala en persona o por WhatsApp directo, nunca en un grupo. No se vuelve a mostrar; la app le pedirá cambiarla al
        entrar.
      </p>
      <div>
        <Boton variante="secundario" aria-describedby={id} onClick={alEntregar}>
          Ya la entregué
        </Boton>
      </div>
    </div>
  )
}

/**
 * Administración → Usuarios (RF-ACC-05, docs/07 §4): alta con contraseña temporal, cambio de roles,
 * restablecer contraseña y baja sin borrar. Todo pasa por la Edge Function `admin-usuarios`, que
 * solo acepta a admin_app. Dirección ve la lista sin poder cambiarla.
 */
export function SeccionUsuarios({ cliente, puedeEditar, puedeReservados, miId }: {
  cliente: SupabaseClient
  puedeEditar: boolean
  /** Puede dar y quitar los roles reservados y cambiar las cuentas que los tienen. */
  puedeReservados: boolean
  miId: string | null
}) {
  const idBusqueda = useId()
  const [datos, setDatos] = useState<Datos | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** Una por persona: la de alguien no quita la de otro que quizá aún no se ha visto. */
  const [temporales, setTemporales] = useState<Temporal[]>([])
  /** Peticiones sin respuesta: la que viene puede traer una contraseña temporal. */
  const [enCamino, setEnCamino] = useState(0)
  // Una contraseña temporal no se vuelve a mostrar: la versión nueva de la app espera a que se entregue.
  useSinGuardar(temporales.length > 0 || enCamino > 0)
  /** El error de una persona que ya no aparece en la lista: su renglón no puede mostrarlo. */
  const [sinRenglon, setSinRenglon] = useState<{ nombre: string; mensaje: string; inicio: Element | null } | null>(null)
  const avisoSinRenglon = useRef<HTMLDivElement>(null)
  const lista = useRef<HTMLUListElement>(null)
  const [recargando, setRecargando] = useState(false)
  /** El «Volver a cargar» que se tocó. */
  const recarga = useRef<HTMLElement | null>(null)
  /** Formulario «Nueva cuenta» abierto. */
  const [alta, setAlta] = useState(false)
  const botonAlta = useRef<HTMLElement | null>(null)
  /** Personas con «Administrar» abierto; la última que se abrió va al final. */
  const [abiertas, setAbiertas] = useState<string[]>([])
  const [busqueda, setBusqueda] = useState('')
  const [centroVisto, setCentroVisto] = useState('')
  /** Número de la última carga pedida y de la última contestada que se aplicó. */
  const pedidas = useRef(0)
  const contestada = useRef(0)

  useEffect(() => {
    if (sinRenglon && focoLibre(sinRenglon.inicio)) avisoSinRenglon.current?.focus()
  }, [sinRenglon])

  // Al terminar una carga a mano, el foco vuelve al botón o, si ya no está, pasa a la lista.
  useEffect(() => {
    const boton = recarga.current
    if (recargando || !boton) return
    recarga.current = null
    if (!focoLibre(boton)) return
    if (boton.isConnected) boton.focus()
    else lista.current?.focus()
  }, [recargando])

  const aplicar = useCallback((r: Datos | string) => {
    // Si ya había una lista, se conserva junto con el aviso.
    if (typeof r === 'string') return setError(r)
    setError(null)
    setDatos(r)
  }, [])
  /** Regresa lo que contestó esta carga; a la pantalla solo llega si no hay ya una respuesta más nueva. */
  const cargar = useCallback(
    (sigue: () => boolean = () => true) => {
      const turno = ++pedidas.current
      return leerDatos(cliente).then((r) => {
        if (sigue() && turno > contestada.current) {
          contestada.current = turno
          aplicar(r)
        }
        return r
      })
    },
    [cliente, aplicar],
  )

  useEffect(() => {
    let activo = true
    void cargar(() => activo)
    return () => {
      activo = false
    }
  }, [cargar])

  const recargarAMano = async () => {
    recarga.current = document.activeElement as HTMLElement | null
    setRecargando(true)
    await cargar()
    setRecargando(false)
  }

  const invocar: Invocar = async (cuerpo, inicio = document.activeElement) => {
    setEnCamino((n) => n + 1)
    try {
      return await pedir(cuerpo, inicio)
    } finally {
      setEnCamino((n) => n - 1)
    }
  }

  const pedir = async (cuerpo: Cuerpo, inicio: Element | null): Promise<Resultado> => {
    setSinRenglon(null)
    // La contraseña que estaba a la vista deja de servir en cuanto se pide otra para esa persona.
    if (cuerpo.accion === 'restablecer') setTemporales((t) => t.filter((x) => x.personaId !== cuerpo.persona_id))
    const { data, error: e } = await cliente.functions.invoke('admin-usuarios', { body: cuerpo })
    const antes = datos?.personas.find((p) => p.id === cuerpo.persona_id)
    const daContrasena = cuerpo.accion === 'crear' || cuerpo.accion === 'restablecer'
    if (e) {
      const status = (e as { context?: { status?: number } }).context?.status ?? 0
      const texto = await textoDeLaFuncion(e)
      const perdida = status === 0 || !texto
      const mensaje = perdida ? SIN_RESPUESTA[cuerpo.accion] : texto
      const conflicto = status === 409
      const bloqueo = cuerpo.accion === 'desactivar' || cuerpo.accion === 'reactivar'
      // Se vuelve a cargar si lo que se ve puede no ser lo que hay: 409, respuesta perdida, un 403 o 500
      // en el alta o en la contraseña (la cuenta ya pudo cambiar) y un 500 a medias al desactivar o reactivar.
      if (conflicto || perdida || (daContrasena && (status === 403 || status >= 500)) || (bloqueo && status >= 500)) {
        const nuevos = await cargar()
        if (antes && typeof nuevos !== 'string' && !nuevos.personas.some((p) => p.id === antes.id)) {
          setSinRenglon({ nombre: antes.nombre, mensaje, inicio })
        }
      }
      return { ok: false, mensaje, conflicto, enDuda: perdida || status >= 500 }
    }
    if (!daContrasena) {
      await cargar()
      return { ok: true }
    }
    // La contraseña se muestra ya: la lista se pone al día aparte, sin detener la pantalla.
    const r = (data ?? {}) as Record<string, unknown>
    if (r.contrasena_temporal) {
      const nueva: Temporal = {
        personaId: String(cuerpo.persona_id ?? r.persona_id),
        usuario: antes ? (antes.correo ?? antes.nombre) : String(r.usuario),
        contrasena: String(r.contrasena_temporal),
        inicio,
      }
      setTemporales((t) => [...t, nueva])
    }
    void cargar()
    return { ok: true }
  }

  const errorDeCarga = error ? <ErrorCarga mensaje={error} ocupado={recargando} alReintentar={() => void recargarAMano()} /> : null
  if (!datos) return errorDeCarga ?? <Cargando texto="Cargando personas…" />
  const hoy = fechaHoyMexico()
  const centros = new Map(datos.centros.map((c) => [c.id, nombreCentro(c)]))
  const vigentes = (id: string) => datos.membresias.filter((m) => m.persona_id === id && (!m.hasta || m.hasta >= hoy))

  const buscado = sinAcentos(busqueda.trim())
  const coincide = (p: Persona) =>
    (!buscado || sinAcentos(`${p.nombre} ${p.correo ?? ''}`).includes(buscado)) &&
    (!centroVisto || vigentes(p.id).some((m) => (centroVisto === TODA_LA_RED ? !m.centro_id && !m.organizacion_id : m.centro_id === centroVisto)))
  // Quien tiene «Administrar» abierto no se esconde: podría tener cambios sin guardar.
  const visibles = new Set(datos.personas.filter((p) => abiertas.includes(p.id) || coincide(p)).map((p) => p.id))
  const filtrando = buscado !== '' || centroVisto !== ''

  return (
    <div className="flex flex-col gap-6">
      {errorDeCarga}
      {sinRenglon ? (
        <div ref={avisoSinRenglon} tabIndex={-1} className="scroll-mt-2 focus:outline-3 focus:outline-offset-2 focus:outline-tinta">
          <Aviso
            tipo="error"
            titulo={`Cuenta de ${sinRenglon.nombre}:`}
            accion={
              <Boton
                variante="enlace"
                onClick={() => {
                  setSinRenglon(null)
                  lista.current?.focus()
                }}
              >
                Cerrar
              </Boton>
            }
          >
            {sinRenglon.mensaje}
          </Aviso>
        </div>
      ) : null}
      {temporales.map((t) => (
        <CajaContrasena
          key={t.personaId}
          temporal={t}
          alEntregar={() => setTemporales((lista) => lista.filter((x) => x.personaId !== t.personaId))}
        />
      ))}

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 className="text-2xl">Personas</h2>
          <p className="text-base text-tinta-2">{datos.personas.length === 1 ? '1 cuenta' : `${datos.personas.length} cuentas`}</p>
          {datos.hayClientes ? <p className="text-base text-tinta-2">Las cuentas de clientes están en Clientes, en la ficha de cada uno.</p> : null}
        </div>
        {puedeEditar ? (
          <div hidden={alta}>
            <Boton
              variante={datos.personas.some((p) => abiertas.includes(p.id)) ? 'secundario' : 'primario'}
              onClick={(e) => {
                botonAlta.current = e.currentTarget
                setAlta(true)
              }}
            >
              <Icono nombre="sumar" className="size-5" />
              Nueva cuenta
            </Boton>
          </div>
        ) : null}
      </div>
      {puedeEditar ? null : <p className="-mt-3 text-base text-tinta-2">Solo quien administra la app da de alta o cambia cuentas.</p>}

      {alta ? (
        <FormularioAlta
          centros={datos.centros}
          puedeReservados={puedeReservados}
          disparador={botonAlta}
          alCancelar={() => setAlta(false)}
          alCrear={async (cuerpo) => {
            const r = await invocar({ accion: 'crear', ...cuerpo })
            if (!r.ok) return r.mensaje
            // El foco es para la contraseña temporal, no para el botón que abrió el formulario.
            botonAlta.current = null
            setAlta(false)
            return null
          }}
        />
      ) : null}

      {/* SUPUESTO: con seis personas o menos se ven todas de un vistazo y buscar estorba. */}
      {datos.personas.length > 6 ? (
        <div className="@container">
          <div className="grid grid-cols-2 items-end @max-3xs:grid-cols-1 gap-3 sm:max-w-xl">
            <MarcoCampo id={idBusqueda} etiqueta="Buscar" obligatorio tamano="normal">
              <input
                id={idBusqueda}
                type="search"
                placeholder="Nombre"
                autoComplete="off"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className={`${clasesCampo({ tamano: 'normal' })} placeholder:text-tinta-2`}
              />
            </MarcoCampo>
            <CampoOpciones id={`${idBusqueda}-centro`} etiqueta="Dónde trabaja" obligatorio value={centroVisto} onChange={(e) => setCentroVisto(e.target.value)}>
              <option value="">Todos</option>
              {datos.centros.map((c) => (
                <option key={c.id} value={c.id}>
                  {nombreCentro(c)}
                </option>
              ))}
              <option value={TODA_LA_RED}>Toda la red</option>
            </CampoOpciones>
          </div>
        </div>
      ) : null}
      <div role="status" className="-mt-3 text-base text-tinta-2 empty:absolute">
        {filtrando ? `Se ${visibles.size === 1 ? 've 1' : `ven ${visibles.size}`} de ${datos.personas.length}` : null}
      </div>

      {visibles.size === 0 ? (
        <EstadoVacio
          nota={filtrando ? 'Nadie coincide con lo que buscas' : 'Todavía no hay personas que puedas ver'}
          accion={
            filtrando ? (
              <Boton
                variante="enlace"
                onClick={() => {
                  setBusqueda('')
                  setCentroVisto('')
                  document.getElementById(idBusqueda)?.focus()
                }}
              >
                Ver a todas
              </Boton>
            ) : null
          }
        />
      ) : null}
      <ul
        ref={lista}
        tabIndex={-1}
        role="list"
        hidden={visibles.size === 0}
        aria-label="Personas"
        className="border-t-4 border-noche focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta [&>:first-child]:border-t-0"
      >
        {datos.personas
          .filter((p) => visibles.has(p.id))
          .map((p) => (
            <FilaPersona
              key={p.id}
              persona={p}
              membresias={vigentes(p.id)}
              centros={centros}
              listaCentros={datos.centros}
              puedeEditar={puedeEditar}
              puedeReservados={puedeReservados}
              esPropia={p.id === miId}
              abierta={abiertas.includes(p.id)}
              alAbrir={(abrir) => setAbiertas((antes) => [...antes.filter((x) => x !== p.id), ...(abrir ? [p.id] : [])])}
              principal={!alta && abiertas.at(-1) === p.id}
              invocar={invocar}
            />
          ))}
      </ul>
    </div>
  )
}

/** Valor del filtro para quienes tienen un rol de toda la red. */
const TODA_LA_RED = 'red'

const sinAcentos = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const AVISO_RESERVADO =
  'Esta persona ya tenía cuenta. Antes de darle este rol, dale tú una contraseña temporal nueva y espera a que la cambie.'

const FILAS_INICIALES: FilaRol[] = [{ rol: 'campo', centro_id: null }]

interface ErroresAlta {
  usuario?: string
  nombre?: string
  roles?: string
}

function FormularioAlta({ centros, puedeReservados, disparador, alCrear, alCancelar }: {
  centros: Centro[]
  puedeReservados: boolean
  disparador: RefObject<HTMLElement | null>
  /** Regresa el mensaje si falló; si salió bien, este formulario se cierra. */
  alCrear: (c: Record<string, unknown>) => Promise<string | null>
  alCancelar: () => void
}) {
  const id = useId()
  const [usuario, setUsuario] = useState('')
  const [nombre, setNombre] = useState('')
  const [filas, setFilas] = useState(FILAS_INICIALES)
  const [errores, setErrores] = useState<ErroresAlta>({})
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)
  const formulario = useRef<HTMLFormElement>(null)
  useFocoAlAbrir(formulario, disparador)
  const recordarFoco = useConservarFoco(formulario, enviando)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const faltan: ErroresAlta = {
      usuario: usuario.trim() ? undefined : 'Escribe el correo o el usuario.',
      nombre: nombre.trim().length < 3 ? 'Escribe el nombre completo.' : undefined,
      roles: revisarFilas(filas) ?? undefined,
    }
    setErrores(faltan)
    const primero = faltan.nombre ? 'nombre' : faltan.usuario ? 'usuario' : null
    if (primero) return document.getElementById(`${id}-${primero}`)?.focus()
    if (faltan.roles) return
    recordarFoco()
    setEnviando(true)
    const r = await alCrear({ usuario, nombre, membresias: filas })
    setEnviando(false)
    setError(r)
  }

  return (
    <Tarjeta titulo="Nueva cuenta">
      <form ref={formulario} noValidate aria-label="Nueva cuenta" onSubmit={(e) => void enviar(e)} onChange={() => setTocado(true)} className="flex flex-col gap-4">
        <fieldset disabled={enviando} className="flex min-w-0 flex-col gap-4">
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <CampoTexto
              id={`${id}-nombre`}
              etiqueta="Nombre completo"
              obligatorio
              tamano="normal"
              valor={nombre}
              onCambio={setNombre}
              errores={errores.nombre ? [errores.nombre] : []}
              autoComplete="off"
            />
            <div className="flex flex-col gap-1.5">
              <CampoTexto
                id={`${id}-usuario`}
                etiqueta="Correo o usuario"
                obligatorio
                tamano="normal"
                valor={usuario}
                onCambio={setUsuario}
                errores={errores.usuario ? [errores.usuario] : []}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
              />
              <p className="text-base leading-snug text-tinta-2 wrap-anywhere">
                {usuario.trim() ? `Entrará como ${normalizarUsuario(usuario)}` : 'Sin @ se completa con @equipo.grupomurlota.com'}
              </p>
            </div>
          </div>
          <EditorRoles
            filas={filas}
            centros={centros}
            puedeReservados={puedeReservados}
            alCambiar={(f) => {
              setError(null)
              setErrores((antes) => ({ ...antes, roles: undefined }))
              setTocado(true)
              setFilas(f)
            }}
          />
          <MensajeCampo id={`${id}-roles`} tipo="error" tamano="normal" mensajes={errores.roles ? [errores.roles] : []} />
        </fieldset>
        {error ? <Aviso tipo="error" titulo={error} /> : null}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Boton type="submit" ocupado={enviando} textoOcupado="Creando…">
            Crear cuenta
          </Boton>
          <Boton variante="secundario" disabled={enviando} onClick={alCancelar}>
            Cancelar
          </Boton>
        </div>
      </form>
    </Tarjeta>
  )
}

/** Lo que se dice en el renglón cuando el cambio sí se hizo. La contraseña no lo necesita: aparece arriba. */
const LISTO: Partial<Record<Accion, string>> = {
  membresias: 'Roles guardados.',
  desactivar: 'Cuenta desactivada. Ya no puede entrar.',
  reactivar: 'Cuenta reactivada. Ya puede entrar.',
}

function FilaPersona({
  persona: p,
  membresias,
  centros,
  listaCentros,
  puedeEditar,
  puedeReservados,
  esPropia,
  abierta,
  alAbrir,
  principal,
  invocar,
}: {
  persona: Persona
  /** Sin terminar: las de hoy y las que empiezan después. */
  membresias: Membresia[]
  centros: Map<string, string>
  listaCentros: Centro[]
  puedeEditar: boolean
  puedeReservados: boolean
  esPropia: boolean
  /** «Administrar» abierto. */
  abierta: boolean
  alAbrir: (abrir: boolean) => void
  /** Su «Guardar roles» es el botón amarillo de la pantalla. */
  principal: boolean
  invocar: Invocar
}) {
  const id = useId()
  /** Nulo = sin editar. `mostradas`: los roles internos que había al abrir el editor. */
  const [edicion, setEdicion] = useState<{ mostradas: FilaRol[]; filas: FilaRol[] } | null>(null)
  useSinGuardar(edicion !== null)
  const [porConfirmar, setPorConfirmar] = useState<'desactivar' | 'restablecer' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [listo, setListo] = useState<string | null>(null)
  /** Lo que se está haciendo, y si es un reintento. */
  const [enCurso, setEnCurso] = useState<{ accion: Accion; reintento: boolean } | null>(null)
  const ocupado = enCurso !== null
  /** Desactivar o reactivar que pudo quedarse a medias: se ofrece repetirlo aunque el botón ya sea el contrario. */
  const [pendiente, setPendiente] = useState<'desactivar' | 'reactivar' | null>(null)
  /** A dónde va el foco después del siguiente dibujo. */
  const enfocar = useRef<'boton' | 'aviso' | 'editor' | null>(null)
  /** El botón que empezó la acción o abrió la confirmación. */
  const inicio = useRef<HTMLElement | null>(null)
  const acciones = useRef<HTMLDivElement>(null)
  const aviso = useRef<HTMLDivElement>(null)
  const editor = useRef<HTMLFieldSetElement>(null)
  const reservada = membresias.some((m) => ROLES_RESERVADOS.includes(m.rol))
  const puedeCambiar = puedeEditar && !esPropia && (puedeReservados || !reservada)

  useEffect(() => {
    const destino = enfocar.current
    if (!destino) return
    enfocar.current = null
    if (destino === 'aviso') {
      if (focoLibre(inicio.current)) aviso.current?.focus()
    } else if (destino === 'editor') editor.current?.querySelector<HTMLElement>('select, button')?.focus()
    else acciones.current?.querySelector('button')?.focus()
  })

  const hacer = async (cuerpo: Cuerpo, reintento = false) => {
    setEnCurso({ accion: cuerpo.accion, reintento })
    setError(null)
    setListo(null)
    const r = await invocar(cuerpo, inicio.current)
    setEnCurso(null)
    if (r.ok) setListo(LISTO[cuerpo.accion] ?? null)
    else {
      setError(r.mensaje)
      if (r.conflicto) setEdicion(null)
      enfocar.current = 'aviso'
    }
    return r
  }

  const cambiarAcceso = async (accion: 'desactivar' | 'reactivar', reintento = false) => {
    const r = await hacer({ accion, persona_id: p.id }, reintento)
    setPendiente(!r.ok && r.enDuda ? accion : null)
    // Al salir bien, el botón de reintento desaparece: el foco pasa al primero del renglón.
    if (r.ok && reintento && focoLibre(inicio.current)) enfocar.current = 'boton'
  }

  /** La pregunta se cierra y el avance se ve en el botón que la abrió, que recupera el foco. */
  const confirmar = () => {
    setPorConfirmar(null)
    if (porConfirmar === 'desactivar') void cambiarAcceso('desactivar')
    else void hacer({ accion: 'restablecer', persona_id: p.id })
  }
  const preguntar = (que: 'desactivar' | 'restablecer') => (e: MouseEvent<HTMLButtonElement>) => {
    inicio.current = e.currentTarget
    setError(null)
    setListo(null)
    setPorConfirmar(que)
  }

  const cerrar = () => {
    setEdicion(null)
    setError(null)
    enfocar.current = 'boton'
  }

  const abrirEditor = () => {
    const mostradas = membresias
      .filter((m) => !m.organizacion_id && (ROLES_INTERNOS as readonly string[]).includes(m.rol))
      .map((m) => ({ rol: m.rol as RolInterno, centro_id: m.centro_id }))
    setError(null)
    setListo(null)
    enfocar.current = 'editor'
    setEdicion({ mostradas, filas: sinRepetir(mostradas.map((f) => (f.rol === 'admin_app' ? { ...f, centro_id: null } : f))) })
  }

  const guardar = async (boton: HTMLElement) => {
    if (!edicion) return
    const falta = revisarFilas(edicion.filas)
    if (falta) return setError(falta)
    inicio.current = boton
    if ((await hacer({ accion: 'membresias', persona_id: p.id, membresias: edicion.filas, mostradas: edicion.mostradas })).ok) cerrar()
  }

  const textoRoles = [
    ...new Set(
      membresias.map((m) => {
        const lugar = m.centro_id ? (centros.get(m.centro_id) ?? 'Centro') : m.organizacion_id ? null : 'toda la red'
        return [ETIQUETAS_ROL[m.rol] ?? m.rol, lugar].filter(Boolean).join(', ')
      }),
    ),
  ]
  const avisoReservado = !reservada && edicion?.filas.some((f) => ROLES_RESERVADOS.includes(f.rol))
  const enEspera = (accion: Accion, reintento = false) => enCurso?.accion === accion && enCurso.reintento === reintento
  const cambio = p.activa ? 'desactivar' : 'reactivar'

  return (
    <li className="@container border-t-2 border-linea py-3 text-base">
      {/* Con letra muy grande en celular va en una columna: junto al botón, el nombre quedaba en una letra por renglón. */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 @max-3xs:grid-cols-1 lg:items-center lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_9rem]">
        <p className="text-lg font-bold leading-tight wrap-anywhere lg:self-end">{p.nombre}</p>
        <p className="col-span-2 leading-snug text-tinta-2 @max-3xs:col-span-1 wrap-anywhere lg:col-span-1 lg:col-start-1 lg:row-start-2 lg:self-start">{p.correo ?? 'Sin correo'}</p>
        <div className="col-span-2 flex flex-col pt-0.5 leading-snug @max-3xs:col-span-1 lg:col-span-1 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:pt-0">
          {p.activa ? null : <InsigniaActivo activo={false} textoInactivo="Desactivada" />}
          <ul role="list" aria-label={`Roles de ${p.nombre}`}>
            {(textoRoles.length > 0 ? textoRoles : ['Sin rol vigente']).map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
        <div className="col-start-2 row-start-1 -my-3 flex min-h-12 items-center justify-end @max-3xs:col-start-1 @max-3xs:row-start-auto @max-3xs:my-0 @max-3xs:justify-start lg:col-start-3 lg:-my-1 lg:row-span-2">
          {esPropia ? <span className="text-tinta-2">Tu cuenta</span> : null}
          {/* Con algo sin guardar no se puede plegar: se perdería. Para eso está «Cancelar». */}
          {puedeCambiar ? (
            <Boton
              variante="enlace"
              aria-expanded={abierta}
              disabled={edicion !== null || ocupado}
              onClick={() => {
                setPorConfirmar(null)
                setError(null)
                setListo(null)
                alAbrir(!abierta)
              }}
            >
              <span>
                Administrar <span className="sr-only">a {p.nombre}</span>
              </span>
              <Icono nombre="flecha" className={`size-5 transition-transform ${abierta ? '-rotate-90' : 'rotate-90'}`} />
            </Boton>
          ) : null}
        </div>
      </div>
      {puedeEditar && !esPropia && !puedeCambiar ? (
        <p className="pt-0.5 leading-snug text-tinta-2">Solo Dirección que administra cuentas puede cambiar esta cuenta.</p>
      ) : null}

      {puedeCambiar && abierta ? (
        <div className="flex flex-col gap-3 pt-3 pb-2">
          {edicion ? (
            <fieldset ref={editor} disabled={ocupado} className="min-w-0">
              <legend className="mb-2 text-base font-bold text-noche">Roles de {p.nombre}</legend>
              <EditorRoles
                filas={edicion.filas}
                centros={listaCentros}
                puedeReservados={puedeReservados}
                alCambiar={(filas) => {
                  setError(null)
                  setEdicion({ ...edicion, filas })
                }}
              />
            </fieldset>
          ) : null}
          {/* La región existe desde antes para que el lector de pantalla anuncie lo que aparezca. */}
          <div role="status" className="empty:absolute">
            {avisoReservado ? (
              <MensajeCampo id={`${id}-reservado`} tipo="aviso" tamano="normal" mensajes={[AVISO_RESERVADO]} />
            ) : listo ? (
              <p className="flex items-center gap-2 font-bold text-exito">
                <Icono nombre="completo" className="size-5 shrink-0" />
                {listo}
              </p>
            ) : null}
          </div>
          {edicion ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Boton
                variante={principal ? 'primario' : 'secundario'}
                ocupado={ocupado}
                textoOcupado="Guardando…"
                onClick={(e) => void guardar(e.currentTarget)}
              >
                Guardar roles
              </Boton>
              <Boton variante="secundario" disabled={ocupado} onClick={cerrar}>
                Cancelar
              </Boton>
            </div>
          ) : null}
          <div ref={acciones} hidden={edicion !== null || porConfirmar !== null} className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Boton variante="secundario" disabled={ocupado} onClick={abrirEditor}>
              <span>
                Cambiar roles <span className="sr-only">de {p.nombre}</span>
              </span>
            </Boton>
            <Boton
              variante="secundario"
              ocupado={enEspera('restablecer')}
              textoOcupado="Cambiando la contraseña…"
              disabled={ocupado}
              onClick={preguntar('restablecer')}
            >
              <span>
                Nueva contraseña temporal <span className="sr-only">para {p.nombre}</span>
              </span>
            </Boton>
            <Boton
              variante={p.activa ? 'peligro' : 'secundario'}
              ocupado={enEspera(cambio)}
              textoOcupado={p.activa ? 'Desactivando…' : 'Reactivando…'}
              disabled={ocupado}
              onClick={
                p.activa
                  ? preguntar('desactivar')
                  : (e) => {
                      inicio.current = e.currentTarget
                      void cambiarAcceso('reactivar')
                    }
              }
            >
              <span>
                {p.activa ? 'Desactivar' : 'Reactivar'} <span className="sr-only">a {p.nombre}</span>
              </span>
            </Boton>
            {pendiente && p.activa === (pendiente === 'reactivar') ? (
              <Boton
                variante="secundario"
                ocupado={enEspera(pendiente, true)}
                textoOcupado="Reintentando…"
                disabled={ocupado}
                onClick={(e) => {
                  inicio.current = e.currentTarget
                  void cambiarAcceso(pendiente, true)
                }}
              >
                <span>
                  {pendiente === 'desactivar' ? 'Reintentar el bloqueo' : 'Reintentar el desbloqueo'} <span className="sr-only">de {p.nombre}</span>
                </span>
              </Boton>
            ) : null}
          </div>
          {porConfirmar === 'desactivar' ? (
            <Confirmar
              pregunta={`¿Desactivar a ${p.nombre}?`}
              textoConfirmar="Sí, desactivar"
              disparador={inicio}
              alConfirmar={confirmar}
              alCancelar={() => setPorConfirmar(null)}
            >
              No podrá entrar hasta que reactives su cuenta. Lo que ya envió se queda. Si tiene capturas por enviar en su celular, pídele que las
              envíe antes.
            </Confirmar>
          ) : porConfirmar === 'restablecer' ? (
            <Confirmar
              pregunta={`¿Dar otra contraseña a ${p.nombre}?`}
              textoConfirmar="Sí, dar otra contraseña"
              disparador={inicio}
              alConfirmar={confirmar}
              alCancelar={() => setPorConfirmar(null)}
            >
              La que usa hoy dejará de servir. Verás una contraseña temporal para entregársela y la app le pedirá cambiarla al entrar.
            </Confirmar>
          ) : null}
        </div>
      ) : null}
      <div ref={aviso} tabIndex={-1} className="scroll-mt-2 focus:outline-3 focus:outline-offset-2 focus:outline-tinta">
        <MensajeCampo id={`${id}-error`} tipo="error" tamano="normal" mensajes={error ? [error] : []} />
      </div>
    </li>
  )
}

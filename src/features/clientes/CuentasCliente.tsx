import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Cargando } from '../../components/Cargando'
import { Confirmar } from '../../components/Confirmar'
import { Icono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { fechaConAnio, sumarDiasFecha } from '../../lib/dominio/fechas'
import { ROLES_CUENTAS, tieneAlgunRol, type RolApp } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { CORREO_DE_CLIENTE, ROLES_CLIENTE, SIN_ALTA_DE_CLIENTES, correoDeCliente, type RolCliente } from '../../../supabase/functions/_shared/usuarios'
import { AvisosGuardado, ErrorCarga } from '../admin/Avisos'
import { CampoOpciones } from '../admin/Campos'
import { ErrorSinPermiso, mensajeErrorCatalogo } from '../admin/errores'
import { InsigniaActivo } from '../admin/InsigniaActivo'
import { RenglonAcciones } from '../admin/RenglonAcciones'
import { SIN_RESPUESTA, textoDeLaFuncion } from '../admin/respuestaCuentas'
import { CajaContrasena, type Temporal } from '../admin/SeccionUsuarios'
import { useCarga } from '../admin/useCarga'
import { useConservarFoco, useFocoAlAbrir } from '../admin/useFocoFormulario'
import { cargarPreparacion, type Preparacion } from './datosClientes'

const ETIQUETA: Record<RolCliente, string> = { cliente_admin: 'Administrador', cliente_usuario: 'Usuario' }

interface MembresiaCliente {
  id: string
  persona_id: string
  rol: RolCliente
  desde: string
}
interface Cuenta {
  id: string
  nombre: string
  correo: string | null
  activa: boolean
  /** Las que tiene en esta organización, sin terminar. */
  membresias: MembresiaCliente[]
  /** En qué va. Sin él, no se dice. */
  avance?: Preparacion['cuentas'][number]
}

/** Quién ve en qué va cada cuenta: los mismos de `preparacion_del_portal()` (0048). */
const VEN_AVANCE: RolApp[] = ['direccion', 'comercial', 'admin_app']

function textoAvance({ estado, vence_en }: Preparacion['cuentas'][number]): string | null {
  switch (estado) {
    case 'temporal':
      return `Falta que cambie su contraseña temporal.${vence_en ? ` Vence el ${fechaConAnio(fechaHoyMexico(new Date(vence_en)))}.` : ''}`
    case 'vencida':
      return 'Su contraseña temporal venció. Hay que darle otra.'
    case 'por_aceptar':
      return 'Falta que acepte el aviso de privacidad.'
    case 'lista':
      return 'Ya aceptó el aviso.'
    case 'equipo':
      return 'También es del equipo: no entra al portal.'
    default:
      // Desactivada: ya lo dice junto a su nombre.
      return null
  }
}

const esDeCliente = (rol: string) => (ROLES_CLIENTE as readonly string[]).includes(rol)
const sinTerminar = (m: { hasta: string | null }) => !m.hasta || m.hasta >= fechaHoyMexico()

async function leerCuentas(cliente: SupabaseClient, organizacionId: string, conAvance: boolean): Promise<Cuenta[]> {
  const m = await cliente.from('membresias').select('id, persona_id, rol, desde, hasta').eq('organizacion_id', organizacionId)
  if (m.error) throw m.error
  const membresias = (m.data as (MembresiaCliente & { hasta: string | null })[]).filter((x) => esDeCliente(x.rol) && sinTerminar(x))
  if (membresias.length === 0) return []
  const [p, preparacion] = await Promise.all([
    cliente
      .from('personas')
      .select('id, nombre, correo, activa')
      .in('id', [...new Set(membresias.map((x) => x.persona_id))])
      .order('nombre'),
    // Si no se pudo leer, la ficha sigue sin ese dato.
    conAvance ? cargarPreparacion(cliente).catch(() => null) : null,
  ])
  if (p.error) throw p.error
  const avances = preparacion?.find((o) => o.organizacion_id === organizacionId)?.cuentas
  return (p.data as Omit<Cuenta, 'membresias' | 'avance'>[]).map((x) => ({
    ...x,
    membresias: membresias.filter((y) => y.persona_id === x.id),
    avance: avances?.find((a) => a.persona_id === x.id),
  }))
}

interface CuentaExistente {
  id: string
  nombre: string
}

/** La cuenta que ya usa ese correo, si se puede agregar a esta organización; si no, por qué no. */
async function buscarExistente(cliente: SupabaseClient, organizacionId: string, correo: string): Promise<CuentaExistente | string> {
  const p = await cliente.from('personas').select('id, nombre').eq('correo', correo)
  if (p.error) throw p.error
  const persona = (p.data as CuentaExistente[])[0]
  if (!persona) return 'Ya existe una cuenta con ese correo, pero no está en la lista de personas. Usa otro correo.'
  const m = await cliente.from('membresias').select('rol, organizacion_id, hasta').eq('persona_id', persona.id)
  if (m.error) throw m.error
  const vigentes = (m.data as { rol: string; organizacion_id: string | null; hasta: string | null }[]).filter(sinTerminar)
  if (vigentes.some((x) => !esDeCliente(x.rol))) return 'Ese correo es de alguien del equipo. El portal no abre mientras tenga un rol interno: usa otro correo.'
  if (vigentes.some((x) => x.organizacion_id === organizacionId)) return `${persona.nombre} ya tiene cuenta en este cliente.`
  return persona
}

async function agregarExistente(cliente: SupabaseClient, organizacionId: string, personaId: string, rol: RolCliente): Promise<void> {
  const { error } = await cliente.from('membresias').insert([{ persona_id: personaId, organizacion_id: organizacionId, rol }])
  if (error) throw error
}

/** Le pone fin a sus membresías en esta organización: no se borran. */
async function quitarCuenta(cliente: SupabaseClient, cuenta: Cuenta): Promise<void> {
  const ayer = sumarDiasFecha(fechaHoyMexico(), -1)
  for (const m of cuenta.membresias) {
    // Si empezó hoy, el inicio también se recorre: el fin no puede ir antes.
    const cambio = m.desde > ayer ? { desde: ayer, hasta: ayer } : { hasta: ayer }
    const { data, error } = await cliente.from('membresias').update(cambio).eq('id', m.id).select('id')
    if (error) throw error
    if (!data?.length) throw new ErrorSinPermiso()
  }
}

type AccionFuncion = 'crear_cliente' | 'desactivar' | 'reactivar' | 'restablecer'
type Cuerpo = { accion: AccionFuncion } & Record<string, unknown>
type Respuesta = { ok: true } | { ok: false; mensaje: string; yaExiste: boolean; enDuda: boolean }
type Pregunta = 'quitar' | 'desactivar' | 'restablecer'

interface Props {
  organizacionId: string
  /** Falso sin aviso de privacidad publicado o con el cliente inactivo: la base no aceptaría la cuenta. */
  puedeAgregar?: boolean
}

/**
 * Cuentas de una organización de cliente (RF-POR-02): alta con contraseña temporal, agregar a quien ya
 * tiene cuenta, contraseña nueva, baja y quitar. Solo las cambia quien administra la app; los demás
 * roles de red las ven. La contraseña y la baja pasan por la Edge Function `admin-usuarios`.
 */
export function CuentasCliente(props: Props) {
  const { cliente, roles } = useSesion()
  // Con `key`, lo escrito para una organización nunca se guarda en otra.
  return cliente ? <Cuentas key={props.organizacionId} {...props} cliente={cliente} puedeEditar={tieneAlgunRol(roles, ROLES_CUENTAS)} conAvance={tieneAlgunRol(roles, VEN_AVANCE)} /> : null
}

function Cuentas({ organizacionId, puedeAgregar = true, cliente, puedeEditar, conAvance }: Props & { cliente: SupabaseClient; puedeEditar: boolean; conAvance: boolean }) {
  const { datos, cargando, error, recargar } = useCarga(useCallback(() => leerCuentas(cliente, organizacionId, conAvance), [cliente, organizacionId, conAvance]))
  const [temporales, setTemporales] = useState<Temporal[]>([])
  /** Lo que se está haciendo, y con quién. */
  const [enCurso, setEnCurso] = useState<{ que: Pregunta | 'crear' | 'reactivar'; id?: string } | null>(null)
  // Una contraseña temporal no se vuelve a mostrar: la versión nueva de la app espera a que se entregue.
  useSinGuardar(temporales.length > 0 || enCurso !== null)
  const [resultado, setResultado] = useState<{ error?: string; exito?: string } | null>(null)
  const [alta, setAlta] = useState(false)
  const [abierta, setAbierta] = useState<string | null>(null)
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  /** Desactivar o reactivar que pudo quedarse a medias: se ofrece repetirlo. */
  const [pendiente, setPendiente] = useState<{ id: string; accion: 'desactivar' | 'reactivar' } | null>(null)
  const botonAlta = useRef<HTMLElement | null>(null)
  const inicio = useRef<HTMLElement | null>(null)
  const avisos = useRef<HTMLDivElement>(null)

  // El renglón pudo desaparecer o quedar lejos: el foco pasa al resultado si nadie está escribiendo.
  useEffect(() => {
    const activo = document.activeElement
    if (resultado && (activo === document.body || activo?.tagName === 'BUTTON')) avisos.current?.focus()
  }, [resultado])

  const invocar = async (cuerpo: Cuerpo): Promise<Respuesta> => {
    const foco = document.activeElement
    const personaId = cuerpo.persona_id as string | undefined
    // La contraseña que estaba a la vista deja de servir en cuanto se pide otra para esa persona.
    if (cuerpo.accion === 'restablecer') setTemporales((t) => t.filter((x) => x.personaId !== personaId))
    const { data, error: e } = await cliente.functions.invoke('admin-usuarios', { body: cuerpo })
    recargar()
    if (e) {
      const status = (e as { context?: { status?: number } }).context?.status ?? 0
      const texto = status === 0 ? null : await textoDeLaFuncion(e)
      return {
        ok: false,
        mensaje: texto ?? SIN_RESPUESTA[cuerpo.accion === 'crear_cliente' ? 'crear' : cuerpo.accion],
        yaExiste: status === 409,
        enDuda: !texto || status >= 500,
      }
    }
    const r = (data ?? {}) as { persona_id?: string; usuario?: string; contrasena_temporal?: string }
    if (r.contrasena_temporal) {
      const antes = datos?.find((c) => c.id === personaId)
      const nueva: Temporal = {
        personaId: String(r.persona_id),
        usuario: String(r.usuario ?? antes?.correo ?? antes?.nombre),
        contrasena: r.contrasena_temporal,
        inicio: foco,
      }
      setTemporales((t) => [...t, nueva])
    }
    return { ok: true }
  }

  const cambiarAcceso = async (c: Cuenta, accion: 'desactivar' | 'reactivar') => {
    const r = await invocar({ accion, persona_id: c.id })
    setPendiente(!r.ok && r.enDuda ? { id: c.id, accion } : null)
    if (!r.ok) return setResultado({ error: r.mensaje })
    setResultado({ exito: accion === 'desactivar' ? `Cuenta de ${c.nombre} desactivada. Ya no puede entrar.` : `Cuenta de ${c.nombre} reactivada. Ya puede entrar.` })
  }

  const hacer = async (c: Cuenta, que: Pregunta | 'reactivar') => {
    setPregunta(null)
    setResultado(null)
    setEnCurso({ que, id: c.id })
    if (que === 'restablecer') {
      const r = await invocar({ accion: 'restablecer', persona_id: c.id })
      if (!r.ok) setResultado({ error: r.mensaje })
    } else if (que === 'quitar') {
      try {
        await quitarCuenta(cliente, c)
        setResultado({ exito: `${c.nombre} ya no tiene cuenta en este cliente.` })
      } catch (e) {
        setResultado({ error: mensajeErrorCatalogo(e) })
      }
      recargar()
    } else await cambiarAcceso(c, que)
    setEnCurso(null)
  }

  const crear = async (cuerpo: Record<string, unknown>) => {
    setResultado(null)
    setEnCurso({ que: 'crear' })
    const r = await invocar({ accion: 'crear_cliente', organizacion_id: organizacionId, ...cuerpo })
    setEnCurso(null)
    if (r.ok) {
      // El foco es para la contraseña temporal, no para el botón que abrió el formulario.
      botonAlta.current = null
      setAlta(false)
    }
    return r
  }

  return (
    <Seccion
      titulo="Cuentas del portal"
      detalle={puedeEditar ? undefined : 'Solo quien administra la app da de alta o cambia cuentas.'}
      accion={
        puedeEditar && puedeAgregar && datos && !alta ? (
          <Boton
            variante="secundario"
            disabled={enCurso !== null}
            onClick={(e) => {
              botonAlta.current = e.currentTarget
              setResultado(null)
              setAlta(true)
            }}
          >
            <Icono nombre="sumar" className="size-5" />
            Nueva cuenta de cliente
          </Boton>
        ) : null
      }
    >
      {error ? <ErrorCarga mensaje={error} ocupado={cargando} alReintentar={recargar} /> : null}
      {temporales.map((t) => (
        <CajaContrasena key={t.personaId} temporal={t} alEntregar={() => setTemporales((lista) => lista.filter((x) => x.personaId !== t.personaId))} />
      ))}
      <div ref={avisos} tabIndex={-1} className={`scroll-mt-2 focus:outline-3 focus:outline-offset-2 focus:outline-tinta ${resultado ? '' : '-mt-3'}`}>
        <AvisosGuardado error={resultado?.error ?? null} exito={resultado?.exito} />
      </div>
      {alta && datos ? (
        <FormularioCuenta
          cliente={cliente}
          organizacionId={organizacionId}
          primera={datos.length === 0}
          disparador={botonAlta}
          crear={crear}
          alAgregar={(nombre) => {
            setAlta(false)
            setResultado({ exito: `${nombre} ya tiene cuenta en este cliente. Entra con la contraseña que ya usa.` })
            recargar()
          }}
          alCancelar={() => setAlta(false)}
        />
      ) : null}
      {!datos ? (
        error ? null : <Cargando texto="Cargando cuentas…" />
      ) : datos.length === 0 ? (
        <p className="text-base text-tinta-2">Todavía nadie de este cliente tiene cuenta.</p>
      ) : (
        <ul role="list" aria-label="Cuentas del portal" className="[&>:first-child]:border-t-0">
          {datos.map((c) => {
            const ocupado = enCurso?.id === c.id ? enCurso.que : null
            const boton = (que: Pregunta | 'reactivar', texto: string, textoOcupado: string) => (
              <Boton
                variante={que === 'quitar' || que === 'desactivar' ? 'peligro' : 'secundario'}
                ocupado={ocupado === que}
                textoOcupado={textoOcupado}
                disabled={enCurso !== null}
                onClick={(e) => {
                  inicio.current = e.currentTarget
                  if (que === 'reactivar') return void hacer(c, que)
                  setResultado(null)
                  setPregunta(que)
                }}
              >
                <span>
                  {texto} <span className="sr-only">: {c.nombre}</span>
                </span>
              </Boton>
            )
            return (
              <RenglonAcciones
                key={c.id}
                titulo={c.nombre}
                detalle={
                  <>
                    <span className="block">{[c.correo ?? 'Sin correo', ...new Set(c.membresias.map((m) => ETIQUETA[m.rol]))].join(' · ')}</span>
                    {c.avance ? <span className="block text-tinta empty:hidden">{textoAvance(c.avance)}</span> : null}
                  </>
                }
                estado={c.activa ? null : <InsigniaActivo activo={false} textoInactivo="Desactivada" />}
                acciones={
                  puedeEditar ? (
                    <Boton
                      variante="enlace"
                      aria-expanded={abierta === c.id}
                      disabled={enCurso !== null}
                      onClick={() => {
                        setPregunta(null)
                        setAbierta(abierta === c.id ? null : c.id)
                      }}
                    >
                      <span>
                        Administrar <span className="sr-only">a {c.nombre}</span>
                      </span>
                      <Icono nombre="flecha" className={`size-5 transition-transform ${abierta === c.id ? '-rotate-90' : 'rotate-90'}`} />
                    </Boton>
                  ) : null
                }
              >
                {puedeEditar && abierta === c.id ? (
                  <>
                    <div hidden={pregunta !== null} className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                      {boton('restablecer', 'Nueva contraseña temporal', 'Cambiando la contraseña…')}
                      {c.activa ? boton('desactivar', 'Desactivar', 'Desactivando…') : boton('reactivar', 'Reactivar', 'Reactivando…')}
                      {pendiente?.id === c.id && c.activa === (pendiente.accion === 'reactivar') ? (
                        <Boton
                          variante="secundario"
                          disabled={enCurso !== null}
                          onClick={() => void hacer(c, pendiente.accion)}
                        >
                          {pendiente.accion === 'desactivar' ? 'Reintentar el bloqueo' : 'Reintentar el desbloqueo'}
                        </Boton>
                      ) : null}
                      {boton('quitar', 'Quitar de este cliente', 'Quitando…')}
                    </div>
                    {pregunta ? (
                      <Confirmar
                        {...PREGUNTAS[pregunta](c.nombre)}
                        disparador={inicio}
                        alConfirmar={() => void hacer(c, pregunta)}
                        alCancelar={() => setPregunta(null)}
                      />
                    ) : null}
                  </>
                ) : null}
              </RenglonAcciones>
            )
          })}
        </ul>
      )}
    </Seccion>
  )
}

const PREGUNTAS: Record<Pregunta, (nombre: string) => { pregunta: string; textoConfirmar: string; children: string }> = {
  quitar: (nombre) => ({
    pregunta: `¿Quitar a ${nombre} de este cliente?`,
    textoConfirmar: 'Sí, quitar',
    children: 'Ya no verá nada de este cliente. Su cuenta no se borra y sigue en los demás clientes que tenga.',
  }),
  desactivar: (nombre) => ({
    pregunta: `¿Desactivar a ${nombre}?`,
    textoConfirmar: 'Sí, desactivar',
    children: 'No podrá entrar a la app, tampoco a otros clientes que tenga, hasta que reactives su cuenta.',
  }),
  restablecer: (nombre) => ({
    pregunta: `¿Dar otra contraseña a ${nombre}?`,
    textoConfirmar: 'Sí, dar otra contraseña',
    children: 'La que usa hoy dejará de servir. Verás una contraseña temporal para entregársela y la app le pedirá cambiarla al entrar.',
  }),
}

function FormularioCuenta({ cliente, organizacionId, primera, disparador, crear, alAgregar, alCancelar }: Props & {
  cliente: SupabaseClient
  /** Todavía no hay ninguna cuenta. SUPUESTO: a la primera se le propone Administrador; a las demás, Usuario. */
  primera: boolean
  disparador: RefObject<HTMLElement | null>
  crear: (cuerpo: Record<string, unknown>) => Promise<Respuesta>
  alAgregar: (nombre: string) => void
  alCancelar: () => void
}) {
  const id = useId()
  const [nombre, setNombre] = useState('')
  const [correo, setCorreo] = useState('')
  const [rol, setRol] = useState<RolCliente>(primera ? 'cliente_admin' : 'cliente_usuario')
  const [errores, setErrores] = useState<{ nombre?: string; correo?: string }>({})
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  /** Ya hay una cuenta con ese correo: se pregunta si se agrega. */
  const [existente, setExistente] = useState<CuentaExistente | null>(null)
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)
  const formulario = useRef<HTMLFormElement>(null)
  const enviar = useRef<HTMLButtonElement>(null)
  useFocoAlAbrir(formulario, disparador)
  const recordarFoco = useConservarFoco(formulario, enviando)

  const buscar = async (agregar: boolean) => {
    try {
      // Se vuelve a leer antes de agregar: si un intento anterior sí se guardó, no se repite.
      const r = await buscarExistente(cliente, organizacionId, correoDeCliente(correo) ?? '')
      if (typeof r === 'string') {
        setExistente(null)
        return setError(r)
      }
      if (!agregar) return setExistente(r)
      await agregarExistente(cliente, organizacionId, r.id, rol)
      alAgregar(r.nombre)
    } catch (e) {
      setError((e as { code?: string })?.code === '42501' ? SIN_ALTA_DE_CLIENTES : mensajeErrorCatalogo(e))
    }
  }

  const alEnviar = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const usuario = correoDeCliente(correo)
    const faltan = { nombre: nombre.trim().length < 3 ? 'Escribe el nombre completo.' : undefined, correo: usuario ? undefined : CORREO_DE_CLIENTE }
    setErrores(faltan)
    const primero = faltan.nombre ? 'nombre' : faltan.correo ? 'correo' : null
    if (primero) return document.getElementById(`${id}-${primero}`)?.focus()
    recordarFoco()
    setEnviando(true)
    const r = await crear({ usuario, nombre, rol })
    if (!r.ok && r.yaExiste) await buscar(false)
    else if (!r.ok) setError(r.mensaje)
    setEnviando(false)
  }

  const agregar = async () => {
    setError(null)
    setEnviando(true)
    await buscar(true)
    setEnviando(false)
  }

  return (
    <div className="border-2 border-linea p-4">
      <h3 className="mb-2 text-xl">Nueva cuenta de cliente</h3>
      <form
        ref={formulario}
        noValidate
        aria-label="Nueva cuenta de cliente"
        hidden={existente !== null}
        onSubmit={(e) => void alEnviar(e)}
        onChange={() => setTocado(true)}
      >
        <div className="flex flex-col gap-4">
          <fieldset disabled={enviando} className="flex min-w-0 flex-col gap-4">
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
            <CampoTexto
              id={`${id}-correo`}
              etiqueta="Correo"
              tipo="correo"
              obligatorio
              tamano="normal"
              ayuda="Con este correo entra. La app no le manda ningún mensaje: la contraseña se la entregas tú."
              valor={correo}
              onCambio={setCorreo}
              errores={errores.correo ? [errores.correo] : []}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
            <CampoOpciones
              id={`${id}-rol`}
              etiqueta="Qué puede hacer"
              obligatorio
              ayuda="Las cotizaciones solo las verá y aceptará un administrador."
              value={rol}
              onChange={(e) => setRol(e.target.value as RolCliente)}
            >
              {ROLES_CLIENTE.map((r) => (
                <option key={r} value={r}>
                  {ETIQUETA[r]}
                </option>
              ))}
            </CampoOpciones>
          </fieldset>
          {error && !existente ? <Aviso tipo="error" titulo={error} /> : null}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Boton ref={enviar} type="submit" variante="primario" ocupado={enviando} textoOcupado="Creando…">
              Crear cuenta
            </Boton>
            <Boton variante="secundario" disabled={enviando} onClick={alCancelar}>
              Cancelar
            </Boton>
          </div>
        </div>
      </form>
      {existente ? (
        <Confirmar
          pregunta={`${existente.nombre} ya tiene cuenta con ese correo. ¿Agregarla a este cliente?`}
          textoConfirmar="Sí, agregar"
          peligro={false}
          ocupado={enviando}
          error={error}
          disparador={enviar}
          alConfirmar={() => void agregar()}
          alCancelar={() => {
            setError(null)
            setExistente(null)
          }}
        >
          Entrará con la contraseña que ya usa y con el rol {ETIQUETA[rol]}.
        </Confirmar>
      ) : null}
    </div>
  )
}

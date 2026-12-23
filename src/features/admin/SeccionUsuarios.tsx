import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { Icono } from '../../components/Icono'
import { MensajeCampo } from '../../components/MensajeCampo'
import { Tarjeta } from '../../components/Tarjeta'
import { ETIQUETAS_ROL, type RolApp } from '../../lib/supabase/roles'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { ROLES_INTERNOS, ROLES_RESERVADOS, normalizarUsuario, type RolInterno } from '../../../supabase/functions/_shared/usuarios'
import { EditorRoles } from './EditorRoles'
import { nombreCentro, revisarFilas, sinRepetir, type Centro, type FilaRol } from './filasRol'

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
  return { personas: (p.data ?? []) as Persona[], membresias: (m.data ?? []) as Membresia[], centros: (c.data ?? []) as Centro[] }
}

/** Verdadero si el foco sigue en el control que empezó la acción, o nadie lo tiene (desapareció o se deshabilitó). */
const focoLibre = (inicio: Element | null) => document.activeElement === document.body || document.activeElement === inicio

type Accion = 'crear' | 'membresias' | 'desactivar' | 'reactivar' | 'restablecer'
type Cuerpo = { accion: Accion } & Record<string, unknown>
/** `enDuda`: el cambio pudo hacerse, completo o en parte. */
type Resultado = { ok: true } | { ok: false; mensaje: string; conflicto: boolean; enDuda: boolean }
type Invocar = (cuerpo: Cuerpo) => Promise<Resultado>

/** Cuando la respuesta se pierde no se sabe si el cambio se hizo. */
const SIN_RESPUESTA: Record<Accion, string> = {
  restablecer: 'No supimos si la contraseña cambió. La anterior puede ya no servir: vuelve a tocar «Nueva contraseña temporal» cuando tengas señal.',
  crear: 'Quizá la cuenta sí se creó: búscala en la lista antes de repetir.',
  membresias: 'No supimos si los roles se guardaron. Revísalos en la lista cuando tengas señal antes de repetir.',
  desactivar: 'No supimos si la cuenta se desactivó. Revísala en la lista cuando tengas señal antes de repetir.',
  reactivar: 'No supimos si la cuenta se reactivó. Revísala en la lista cuando tengas señal antes de repetir.',
}

/** El mensaje de la función (su cuerpo trae `error`), o nulo. El texto de la librería viene en inglés: no se muestra. */
async function textoDeLaFuncion(error: unknown): Promise<string | null> {
  const contexto = (error as { context?: unknown })?.context as Response | undefined
  if (typeof contexto?.json !== 'function') return null
  const cuerpo = (await contexto.json().catch(() => null)) as { error?: string } | null
  return cuerpo?.error || null
}

/** Una contraseña temporal a la vista. `inicio`: lo que tenía el foco al pedirla. */
interface Temporal {
  personaId: string
  usuario: string
  contrasena: string
  inicio: Element | null
}

function CajaContrasena({ temporal: t, alEntregar }: { temporal: Temporal; alEntregar: () => void }) {
  const id = useId()
  const caja = useRef<HTMLDivElement>(null)

  // Sale arriba del formulario, fuera de la pantalla en un celular: el foco la trae a la vista.
  useEffect(() => {
    if (focoLibre(t.inicio)) caja.current?.focus()
  }, [t.inicio])

  return (
    <div ref={caja} tabIndex={-1} role="status" className="flex flex-col gap-2 rounded-2xl border-4 border-yema bg-white p-4">
      <p id={id} className="text-lg font-semibold">
        Contraseña temporal de {t.usuario}
      </p>
      <p className="font-titulo text-3xl font-extrabold tracking-wider select-all">{t.contrasena}</p>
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

  const recargarAMano = async (boton: HTMLElement) => {
    recarga.current = boton
    setRecargando(true)
    await cargar()
    setRecargando(false)
  }

  const invocar: Invocar = async (cuerpo) => {
    setEnCamino((n) => n + 1)
    try {
      return await pedir(cuerpo)
    } finally {
      setEnCamino((n) => n - 1)
    }
  }

  const pedir: Invocar = async (cuerpo) => {
    setSinRenglon(null)
    const inicio = document.activeElement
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

  const errorDeCarga = error ? (
    <div className="flex flex-col items-start gap-2">
      <MensajeCampo id="usuarios-error" tipo="error" mensajes={[error]} />
      <Boton variante="secundario" disabled={recargando} onClick={(e) => void recargarAMano(e.currentTarget)}>
        {recargando ? 'Cargando…' : 'Volver a cargar'}
      </Boton>
    </div>
  ) : null
  if (!datos) return errorDeCarga ?? <Cargando texto="Cargando personas…" />
  const hoy = fechaHoyMexico()
  const centros = new Map(datos.centros.map((c) => [c.id, nombreCentro(c)]))
  const vigentes = (id: string) => datos.membresias.filter((m) => m.persona_id === id && (!m.hasta || m.hasta >= hoy))

  return (
    <div className="flex flex-col gap-6">
      {errorDeCarga}
      {sinRenglon ? (
        <div ref={avisoSinRenglon} tabIndex={-1}>
          <MensajeCampo id="usuarios-sin-renglon" tipo="error" mensajes={[`Cuenta de ${sinRenglon.nombre}:`, sinRenglon.mensaje]} />
          <Boton
            variante="secundario"
            className="mt-2"
            onClick={() => {
              setSinRenglon(null)
              lista.current?.focus()
            }}
          >
            Cerrar
          </Boton>
        </div>
      ) : null}
      {temporales.map((t) => (
        <CajaContrasena
          key={t.personaId}
          temporal={t}
          alEntregar={() => setTemporales((lista) => lista.filter((x) => x.personaId !== t.personaId))}
        />
      ))}

      {puedeEditar ? (
        <FormularioAlta centros={datos.centros} puedeReservados={puedeReservados} alCrear={async (cuerpo) => {
          const r = await invocar({ accion: 'crear', ...cuerpo })
          return r.ok ? null : r.mensaje
        }} />
      ) : (
        <p className="text-base text-tinta-2">Solo quien administra la app (admin_app) da de alta o cambia cuentas.</p>
      )}

      <Tarjeta titulo={`Personas (${datos.personas.length})`}>
        <ul ref={lista} tabIndex={-1} aria-label="Personas" className="flex flex-col divide-y divide-costal">
          {datos.personas.map((p) => (
            <FilaPersona
              key={p.id}
              persona={p}
              membresias={vigentes(p.id)}
              centros={centros}
              listaCentros={datos.centros}
              puedeEditar={puedeEditar}
              puedeReservados={puedeReservados}
              esPropia={p.id === miId}
              invocar={invocar}
            />
          ))}
        </ul>
      </Tarjeta>
    </div>
  )
}

const AVISO_RESERVADO =
  'Esta persona ya tenía cuenta. Antes de darle este rol, dale tú una contraseña temporal nueva y espera a que la cambie.'

const FILAS_INICIALES: FilaRol[] = [{ rol: 'campo', centro_id: null }]

function FormularioAlta({ centros, puedeReservados, alCrear }: {
  centros: Centro[]
  puedeReservados: boolean
  alCrear: (c: Record<string, unknown>) => Promise<string | null>
}) {
  const id = useId()
  const [usuario, setUsuario] = useState('')
  const [nombre, setNombre] = useState('')
  const [filas, setFilas] = useState(FILAS_INICIALES)
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)
  const formulario = useRef<HTMLFormElement>(null)
  /** Lo que tenía el foco al enviar: deshabilitarlo lo suelta. */
  const conFoco = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const antes = conFoco.current
    if (enviando || !antes) return
    conFoco.current = null
    const actual = document.activeElement
    if (actual === document.body || formulario.current?.contains(actual)) antes.focus()
  }, [enviando])

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!usuario.trim() || nombre.trim().length < 3) return setError('Escribe el usuario o correo y el nombre completo.')
    const falta = revisarFilas(filas)
    if (falta) return setError(falta)
    conFoco.current = document.activeElement as HTMLElement | null
    setEnviando(true)
    const r = await alCrear({ usuario, nombre, membresias: filas })
    setEnviando(false)
    if (r) return setError(r)
    setUsuario('')
    setNombre('')
    setFilas(FILAS_INICIALES)
    setTocado(false)
  }

  return (
    <Tarjeta titulo="Nueva cuenta">
      <form ref={formulario} noValidate onSubmit={(e) => void enviar(e)} onChange={() => setTocado(true)}>
        <fieldset disabled={enviando} className="flex min-w-0 flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-usuario`} className="text-base font-semibold">
                Correo o usuario
              </label>
              <input id={`${id}-usuario`} value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="off" aria-describedby={`${id}-usuario-ayuda`} className="min-h-12 rounded-xl border-2 border-tinta-2 bg-white px-3 text-base" />
              <p id={`${id}-usuario-ayuda`} className="text-base text-tinta-2">
                {usuario.trim() ? `Entrará como ${normalizarUsuario(usuario)}` : 'Sin @ se completa con @equipo.grupomurlota.com'}
              </p>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-nombre`} className="text-base font-semibold">
                Nombre completo
              </label>
              <input id={`${id}-nombre`} value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="off" className="min-h-12 rounded-xl border-2 border-tinta-2 bg-white px-3 text-base" />
            </div>
          </div>
          <EditorRoles
            filas={filas}
            centros={centros}
            puedeReservados={puedeReservados}
            alCambiar={(f) => {
              setError(null)
              setTocado(true)
              setFilas(f)
            }}
          />
          <MensajeCampo id={`${id}-error`} tipo="error" mensajes={error ? [error] : []} />
          <div>
            <Boton type="submit">
              <Icono nombre="sumar" className="size-5" />
              {enviando ? 'Creando…' : 'Crear cuenta'}
            </Boton>
          </div>
        </fieldset>
      </form>
    </Tarjeta>
  )
}

function FilaPersona({ persona: p, membresias, centros, listaCentros, puedeEditar, puedeReservados, esPropia, invocar }: {
  persona: Persona
  /** Sin terminar: las de hoy y las que empiezan después. */
  membresias: Membresia[]
  centros: Map<string, string>
  listaCentros: Centro[]
  puedeEditar: boolean
  puedeReservados: boolean
  esPropia: boolean
  invocar: Invocar
}) {
  const id = useId()
  /** Nulo = sin editar. `mostradas`: los roles internos que había al abrir el editor. */
  const [edicion, setEdicion] = useState<{ mostradas: FilaRol[]; filas: FilaRol[] } | null>(null)
  useSinGuardar(edicion !== null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  /** Desactivar o reactivar que pudo quedarse a medias: se ofrece repetirlo aunque el botón ya sea el contrario. */
  const [pendiente, setPendiente] = useState<'desactivar' | 'reactivar' | null>(null)
  /** A dónde va el foco después del siguiente dibujo. */
  const enfocar = useRef<'boton' | 'aviso' | 'editor' | null>(null)
  /** Lo que tenía el foco al empezar la acción. */
  const inicio = useRef<Element | null>(null)
  const abrir = useRef<HTMLDivElement>(null)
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
    else abrir.current?.querySelector('button')?.focus()
  })

  const hacer = async (cuerpo: Cuerpo) => {
    inicio.current = document.activeElement
    setOcupado(true)
    setError(null)
    const r = await invocar(cuerpo)
    setOcupado(false)
    if (!r.ok) {
      setError(r.mensaje)
      if (r.conflicto) setEdicion(null)
      // El botón tocado se deshabilitó mientras respondía: el foco va al aviso.
      enfocar.current = 'aviso'
    }
    return r
  }

  const cambiarAcceso = async (accion: 'desactivar' | 'reactivar') => {
    const repetido = accion === pendiente
    const r = await hacer({ accion, persona_id: p.id })
    setPendiente(!r.ok && r.enDuda ? accion : null)
    // Al salir bien, el botón de reintento desaparece: el foco pasa al primero del renglón.
    if (r.ok && repetido && focoLibre(inicio.current)) enfocar.current = 'boton'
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
    enfocar.current = 'editor'
    setEdicion({ mostradas, filas: sinRepetir(mostradas.map((f) => (f.rol === 'admin_app' ? { ...f, centro_id: null } : f))) })
  }

  const guardar = async () => {
    if (!edicion) return
    const falta = revisarFilas(edicion.filas)
    if (falta) return setError(falta)
    if ((await hacer({ accion: 'membresias', persona_id: p.id, membresias: edicion.filas, mostradas: edicion.mostradas })).ok) cerrar()
  }

  const textoRoles = [
    ...new Set(
      membresias.map((m) => {
        const lugar = m.centro_id ? (centros.get(m.centro_id) ?? 'Centro') : m.organizacion_id ? null : 'Toda la red'
        return [ETIQUETAS_ROL[m.rol] ?? m.rol, lugar].filter(Boolean).join(' · ')
      }),
    ),
  ].join(' / ')

  return (
    <li className="flex flex-col gap-2 py-3 text-base">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <span className="font-semibold">{p.nombre}</span>
          <span className="text-tinta-2"> · {p.correo ?? 'sin correo'}</span>
        </span>
        {p.activa ? null : (
          <span className="inline-flex items-center gap-1 rounded-full bg-tinta-2 px-3 py-1 text-sm font-semibold text-white">Desactivada</span>
        )}
      </div>
      <p className="text-tinta-2">{textoRoles || 'Sin rol vigente'}</p>
      {puedeEditar && !esPropia && !puedeCambiar ? (
        <p className="text-tinta-2">Solo Dirección que administra cuentas puede cambiar esta cuenta.</p>
      ) : null}
      {puedeCambiar ? (
        edicion ? (
          <fieldset ref={editor} disabled={ocupado} className="flex min-w-0 flex-col gap-2">
            <EditorRoles
              filas={edicion.filas}
              centros={listaCentros}
              puedeReservados={puedeReservados}
              alCambiar={(filas) => {
                setError(null)
                setEdicion({ ...edicion, filas })
              }}
            />
            {/* La región existe desde antes para que el lector de pantalla anuncie el aviso. */}
            <div role="status">
              <MensajeCampo
                id={`${id}-reservado`}
                tipo="aviso"
                mensajes={!reservada && edicion.filas.some((f) => ROLES_RESERVADOS.includes(f.rol)) ? [AVISO_RESERVADO] : []}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Boton onClick={() => void guardar()}>{ocupado ? 'Guardando…' : 'Guardar roles'}</Boton>
              <Boton variante="secundario" onClick={cerrar}>
                Cancelar
              </Boton>
            </div>
          </fieldset>
        ) : (
          <div ref={abrir} className="flex flex-wrap gap-2">
            <Boton variante="secundario" onClick={abrirEditor} disabled={ocupado}>
              Cambiar roles
            </Boton>
            <Boton
              variante="secundario"
              disabled={ocupado}
              onClick={() => void hacer({ accion: 'restablecer', persona_id: p.id })}
            >
              Nueva contraseña temporal
            </Boton>
            <Boton variante="secundario" disabled={ocupado} onClick={() => void cambiarAcceso(p.activa ? 'desactivar' : 'reactivar')}>
              {p.activa ? 'Desactivar' : 'Reactivar'}
            </Boton>
            {pendiente && p.activa === (pendiente === 'reactivar') ? (
              <Boton variante="secundario" disabled={ocupado} onClick={() => void cambiarAcceso(pendiente)}>
                {pendiente === 'desactivar' ? 'Reintentar el bloqueo' : 'Reintentar el desbloqueo'}
              </Boton>
            ) : null}
          </div>
        )
      ) : null}
      <div ref={aviso} tabIndex={-1}>
        <MensajeCampo id={`${id}-error`} tipo="error" mensajes={error ? [error] : []} />
      </div>
    </li>
  )
}

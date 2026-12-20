import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { Icono } from '../../components/Icono'
import { MensajeCampo } from '../../components/MensajeCampo'
import { Tarjeta } from '../../components/Tarjeta'
import { ETIQUETAS_ROL, type RolApp } from '../../lib/supabase/roles'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { ROLES_DE_RED, ROLES_INTERNOS, normalizarUsuario } from '../../../supabase/functions/_shared/usuarios'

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
  hasta: string | null
}
interface Centro {
  id: string
  nombre: string
}

interface Datos {
  personas: Persona[]
  membresias: Membresia[]
  centros: Centro[]
}

async function leerDatos(cliente: SupabaseClient): Promise<Datos | string> {
  const [p, m, c] = await Promise.all([
    cliente.from('personas').select('id, nombre, correo, activa').order('nombre'),
    cliente.from('membresias').select('persona_id, rol, centro_id, hasta'),
    cliente.from('centros').select('id, nombre').order('nombre'),
  ])
  if (p.error || m.error || c.error) return 'No se pudo cargar la lista. Revisa tu conexión.'
  return { personas: (p.data ?? []) as Persona[], membresias: (m.data ?? []) as Membresia[], centros: (c.data ?? []) as Centro[] }
}

/** Mensaje de la función (su cuerpo trae `error`) o uno general. */
async function mensajeDeError(error: unknown): Promise<string> {
  const contexto = (error as { context?: Response | { status?: number } })?.context
  if (contexto && 'json' in contexto && typeof contexto.json === 'function') {
    const cuerpo = (await contexto.json().catch(() => null)) as { error?: string } | null
    if (cuerpo?.error) return cuerpo.error
  }
  const mensaje = (error as { message?: string })?.message
  return mensaje && !/fetch|network/i.test(mensaje) ? mensaje : 'No se pudo completar. Revisa tu conexión e inténtalo de nuevo.'
}

/**
 * Administración → Usuarios (RF-ACC-05, docs/07 §4): alta con contraseña temporal, cambio de rol,
 * restablecer contraseña y baja sin borrar. Todo pasa por la Edge Function `admin-usuarios`, que
 * solo acepta a admin_app. Dirección ve la lista sin poder cambiarla.
 */
export function SeccionUsuarios({ cliente, puedeEditar }: { cliente: SupabaseClient; puedeEditar: boolean }) {
  const [datos, setDatos] = useState<Datos | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [temporal, setTemporal] = useState<{ usuario: string; contrasena: string } | null>(null)

  const aplicar = useCallback((r: Datos | string) => {
    if (typeof r === 'string') setError(r)
    else setDatos(r)
  }, [])
  const cargar = useCallback(() => leerDatos(cliente).then(aplicar), [cliente, aplicar])

  useEffect(() => {
    let activo = true
    leerDatos(cliente).then((r) => activo && aplicar(r))
    return () => {
      activo = false
    }
  }, [cliente, aplicar])

  const invocar = async (cuerpo: Record<string, unknown>): Promise<Record<string, unknown> | string> => {
    const { data, error: e } = await cliente.functions.invoke('admin-usuarios', { body: cuerpo })
    if (e) return mensajeDeError(e)
    await cargar()
    return (data ?? {}) as Record<string, unknown>
  }

  if (error) return <MensajeCampo id="usuarios-error" tipo="error" mensajes={[error]} />
  if (!datos) return <Cargando texto="Cargando personas…" />
  const hoy = fechaHoyMexico()
  const centros = new Map(datos.centros.map((c) => [c.id, c.nombre]))
  const vigentes = (id: string) => datos.membresias.filter((m) => m.persona_id === id && (!m.hasta || m.hasta >= hoy))

  return (
    <div className="flex flex-col gap-6">
      {temporal ? (
        <div role="status" className="flex flex-col gap-2 rounded-2xl border-4 border-yema bg-white p-4">
          <p className="text-lg font-semibold">Contraseña temporal de {temporal.usuario}</p>
          <p className="font-titulo text-3xl font-extrabold tracking-wider select-all">{temporal.contrasena}</p>
          <p className="text-base">
            Entrégala en persona o por WhatsApp directo, nunca en un grupo. No se vuelve a mostrar; la app le pedirá cambiarla al entrar.
          </p>
          <div>
            <Boton variante="secundario" onClick={() => setTemporal(null)}>
              Ya la entregué
            </Boton>
          </div>
        </div>
      ) : null}

      {puedeEditar ? (
        <FormularioAlta centros={datos.centros} alCrear={async (cuerpo) => {
          const r = await invocar({ accion: 'crear', ...cuerpo })
          if (typeof r === 'string') return r
          setTemporal({ usuario: String(r.usuario), contrasena: String(r.contrasena_temporal) })
          return null
        }} />
      ) : (
        <p className="text-base text-tinta-2">Solo quien administra la app (admin_app) da de alta o cambia cuentas.</p>
      )}

      <Tarjeta titulo={`Personas (${datos.personas.length})`}>
        <ul className="flex flex-col divide-y divide-costal">
          {datos.personas.map((p) => (
            <FilaPersona
              key={p.id}
              persona={p}
              membresias={vigentes(p.id)}
              centros={centros}
              listaCentros={datos.centros}
              puedeEditar={puedeEditar}
              invocar={invocar}
              alRestablecer={(contrasena) => setTemporal({ usuario: p.correo ?? p.nombre, contrasena })}
            />
          ))}
        </ul>
      </Tarjeta>
    </div>
  )
}

function SelectorRol({ id, rol, centro, centros, onRol, onCentro }: {
  id: string
  rol: string
  centro: string
  centros: Centro[]
  onRol: (v: string) => void
  onCentro: (v: string) => void
}) {
  const deRed = ROLES_DE_RED.includes(rol)
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-rol`} className="text-base font-semibold">
          Rol
        </label>
        <select id={`${id}-rol`} value={rol} onChange={(e) => onRol(e.target.value)} className="min-h-12 rounded-xl border-2 border-tinta-2 bg-white px-3 text-base">
          {ROLES_INTERNOS.map((r) => (
            <option key={r} value={r}>
              {ETIQUETAS_ROL[r]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-centro`} className="text-base font-semibold">
          Centro
        </label>
        <select id={`${id}-centro`} value={centro} onChange={(e) => onCentro(e.target.value)} className="min-h-12 rounded-xl border-2 border-tinta-2 bg-white px-3 text-base">
          {deRed ? <option value="">Toda la red</option> : <option value="">Elige un centro</option>}
          {centros.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}

function FormularioAlta({ centros, alCrear }: { centros: Centro[]; alCrear: (c: Record<string, unknown>) => Promise<string | null> }) {
  const id = useId()
  const [usuario, setUsuario] = useState('')
  const [nombre, setNombre] = useState('')
  const [rol, setRol] = useState('campo')
  const [centro, setCentro] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!usuario.trim() || nombre.trim().length < 3) return setError('Escribe el usuario o correo y el nombre completo.')
    if (!centro && !ROLES_DE_RED.includes(rol)) return setError('Ese rol necesita un centro.')
    setEnviando(true)
    const r = await alCrear({ usuario, nombre, membresias: [{ rol, centro_id: centro || null }] })
    setEnviando(false)
    if (r) return setError(r)
    setUsuario('')
    setNombre('')
  }

  return (
    <Tarjeta titulo="Nueva cuenta">
      <form noValidate onSubmit={(e) => void enviar(e)} className="flex flex-col gap-3">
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
        <SelectorRol id={id} rol={rol} centro={centro} centros={centros} onRol={setRol} onCentro={setCentro} />
        <MensajeCampo id={`${id}-error`} tipo="error" mensajes={error ? [error] : []} />
        <div>
          <Boton type="submit" disabled={enviando}>
            <Icono nombre="sumar" className="size-5" />
            {enviando ? 'Creando…' : 'Crear cuenta'}
          </Boton>
        </div>
      </form>
    </Tarjeta>
  )
}

function FilaPersona({ persona: p, membresias, centros, listaCentros, puedeEditar, invocar, alRestablecer }: {
  persona: Persona
  membresias: Membresia[]
  centros: Map<string, string>
  listaCentros: Centro[]
  puedeEditar: boolean
  invocar: (c: Record<string, unknown>) => Promise<Record<string, unknown> | string>
  alRestablecer: (contrasena: string) => void
}) {
  const id = useId()
  const [editando, setEditando] = useState(false)
  const [rol, setRol] = useState<string>(membresias[0]?.rol ?? 'campo')
  const [centro, setCentro] = useState(membresias[0]?.centro_id ?? '')
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const hacer = async (cuerpo: Record<string, unknown>) => {
    setOcupado(true)
    setError(null)
    const r = await invocar(cuerpo)
    setOcupado(false)
    if (typeof r === 'string') {
      setError(r)
      return null
    }
    return r
  }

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
      <p className="text-tinta-2">
        {membresias.length === 0
          ? 'Sin rol vigente'
          : membresias.map((m) => `${ETIQUETAS_ROL[m.rol] ?? m.rol} · ${m.centro_id ? (centros.get(m.centro_id) ?? 'Centro') : 'Toda la red'}`).join(' / ')}
      </p>
      {puedeEditar ? (
        editando ? (
          <div className="flex flex-col gap-2">
            <SelectorRol id={id} rol={rol} centro={centro} centros={listaCentros} onRol={setRol} onCentro={setCentro} />
            <div className="flex flex-wrap gap-2">
              <Boton
                disabled={ocupado}
                onClick={async () => {
                  if (await hacer({ accion: 'membresias', persona_id: p.id, membresias: [{ rol, centro_id: centro || null }] })) setEditando(false)
                }}
              >
                Guardar rol
              </Boton>
              <Boton variante="secundario" onClick={() => setEditando(false)}>
                Cancelar
              </Boton>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Boton variante="secundario" onClick={() => setEditando(true)} disabled={ocupado}>
              Cambiar rol
            </Boton>
            <Boton
              variante="secundario"
              disabled={ocupado}
              onClick={async () => {
                const r = await hacer({ accion: 'restablecer', persona_id: p.id })
                if (r?.contrasena_temporal) alRestablecer(String(r.contrasena_temporal))
              }}
            >
              Nueva contraseña temporal
            </Boton>
            <Boton variante="secundario" disabled={ocupado} onClick={() => void hacer({ accion: p.activa ? 'desactivar' : 'reactivar', persona_id: p.id })}>
              {p.activa ? 'Desactivar' : 'Reactivar'}
            </Boton>
          </div>
        )
      ) : null}
      <MensajeCampo id={`${id}-error`} tipo="error" mensajes={error ? [error] : []} />
    </li>
  )
}

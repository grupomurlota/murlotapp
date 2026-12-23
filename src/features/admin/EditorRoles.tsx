import { useEffect, useId, useRef } from 'react'
import { Boton } from '../../components/Boton'
import { Icono } from '../../components/Icono'
import { ETIQUETAS_ROL } from '../../lib/supabase/roles'
import { ROLES_DE_RED, ROLES_INTERNOS, ROLES_RESERVADOS, type RolInterno } from '../../../supabase/functions/_shared/usuarios'
import { nombreCentro, type Centro, type FilaRol } from './filasRol'

const CLASE_SELECTOR = 'min-h-12 rounded-xl border-2 border-tinta-2 bg-white px-3 text-base'

interface Props {
  filas: FilaRol[]
  centros: Centro[]
  /** Ofrece los roles que solo da Dirección. */
  puedeReservados: boolean
  alCambiar: (f: FilaRol[]) => void
}

/** Lista editable de roles y centros de una persona: un renglón por rol. La usan el alta y el cambio de roles. */
export function EditorRoles({ filas, centros, puedeReservados, alCambiar }: Props) {
  const id = useId()
  const agregar = useRef<HTMLDivElement>(null)
  const quitado = useRef(false)

  // El botón «Quitar» desaparece con su renglón: el foco pasa a «Agregar rol».
  useEffect(() => {
    if (!quitado.current) return
    quitado.current = false
    agregar.current?.querySelector('button')?.focus()
  }, [filas])

  const cambiar = (indice: number, cambio: Partial<FilaRol>) =>
    alCambiar(
      filas.map((f, i) => {
        if (i !== indice) return f
        const nueva = { ...f, ...cambio }
        // admin_app es siempre de toda la red.
        return nueva.rol === 'admin_app' ? { ...nueva, centro_id: null } : nueva
      }),
    )

  return (
    <div className="flex flex-col gap-3">
      {filas.map((f, i) => {
        const centro = centros.find((c) => c.id === f.centro_id)
        const lugar = f.centro_id ? `en ${centro ? nombreCentro(centro) : 'Centro'}` : ROLES_DE_RED.includes(f.rol) ? 'en Toda la red' : 'sin centro'
        return (
          <fieldset key={i} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <legend className="sr-only">Rol {i + 1}</legend>
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-${i}-rol`} className="text-base font-semibold">
                Rol
              </label>
              <select id={`${id}-${i}-rol`} value={f.rol} onChange={(e) => cambiar(i, { rol: e.target.value as RolInterno })} className={CLASE_SELECTOR}>
                {ROLES_INTERNOS.filter((r) => puedeReservados || r === f.rol || !ROLES_RESERVADOS.includes(r)).map((r) => (
                  <option key={r} value={r}>
                    {ETIQUETAS_ROL[r]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-${i}-centro`} className="text-base font-semibold">
                Centro
              </label>
              <select id={`${id}-${i}-centro`} value={f.centro_id ?? ''} onChange={(e) => cambiar(i, { centro_id: e.target.value || null })} className={CLASE_SELECTOR}>
                <option value="">{ROLES_DE_RED.includes(f.rol) ? 'Toda la red' : 'Elige un centro'}</option>
                {f.rol === 'admin_app' ? null : (
                  <>
                    {centros.map((c) => (
                      <option key={c.id} value={c.id}>
                        {nombreCentro(c)}
                      </option>
                    ))}
                    {f.centro_id && !centro ? <option value={f.centro_id}>Centro</option> : null}
                  </>
                )}
              </select>
            </div>
            <Boton
              variante="secundario"
              aria-label={`Quitar ${ETIQUETAS_ROL[f.rol]} ${lugar}`}
              onClick={() => {
                quitado.current = true
                alCambiar(filas.filter((_, j) => j !== i))
              }}
            >
              Quitar
            </Boton>
          </fieldset>
        )
      })}
      <div ref={agregar}>
        <Boton variante="secundario" onClick={() => alCambiar([...filas, { rol: 'campo', centro_id: null }])}>
          <Icono nombre="sumar" className="size-5" />
          Agregar rol
        </Boton>
      </div>
    </div>
  )
}

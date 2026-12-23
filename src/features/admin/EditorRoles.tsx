import { useEffect, useId, useRef } from 'react'
import { Boton } from '../../components/Boton'
import { Icono } from '../../components/Icono'
import { ETIQUETAS_ROL } from '../../lib/supabase/roles'
import { ROLES_DE_RED, ROLES_INTERNOS, ROLES_RESERVADOS, type RolInterno } from '../../../supabase/functions/_shared/usuarios'
import { CampoOpciones } from './Campos'
import { nombreCentro, type Centro, type FilaRol } from './filasRol'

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
    <div className="flex flex-col gap-4">
      {filas.map((f, i) => {
        const centro = centros.find((c) => c.id === f.centro_id)
        const lugar = f.centro_id ? `en ${centro ? nombreCentro(centro) : 'Centro'}` : ROLES_DE_RED.includes(f.rol) ? 'en Toda la red' : 'sin centro'
        return (
          <fieldset key={i} className="grid min-w-0 items-end gap-x-4 gap-y-3 not-first:border-t-2 not-first:border-linea not-first:pt-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <legend className="sr-only">Rol {i + 1}</legend>
            <CampoOpciones id={`${id}-${i}-rol`} etiqueta="Rol" obligatorio value={f.rol} onChange={(e) => cambiar(i, { rol: e.target.value as RolInterno })}>
              {ROLES_INTERNOS.filter((r) => puedeReservados || r === f.rol || !ROLES_RESERVADOS.includes(r)).map((r) => (
                <option key={r} value={r}>
                  {ETIQUETAS_ROL[r]}
                </option>
              ))}
            </CampoOpciones>
            <CampoOpciones
              id={`${id}-${i}-centro`}
              etiqueta="Centro"
              obligatorio
              value={f.centro_id ?? ''}
              onChange={(e) => cambiar(i, { centro_id: e.target.value || null })}
            >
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
            </CampoOpciones>
            <Boton
              variante="enlace"
              className="justify-self-start"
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
        <Boton variante="enlace" onClick={() => alCambiar([...filas, { rol: 'campo', centro_id: null }])}>
          <Icono nombre="sumar" className="size-5" />
          Agregar rol
        </Boton>
      </div>
    </div>
  )
}

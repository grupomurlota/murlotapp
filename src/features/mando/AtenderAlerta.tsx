import { useState } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { useSesion } from '../../lib/supabase/sesionContexto'
import type { Alerta } from './useDatosMando'

export type EstadoAtencion = 'atendida' | 'cerrada'

/** Cómo va el guardado de una alerta. Lo lleva la página: el formulario puede cerrarse antes de que termine. */
export interface Envio {
  guardando: EstadoAtencion | null
  error: string | null
}

interface Props {
  /** id del campo «Qué se hizo». */
  id: string
  alerta: Alerta
  texto: string
  onTexto: (texto: string) => void
  envio: Envio
  onEnvio: (envio: Envio) => void
  alGuardar: (estado: EstadoAtencion, accion: string) => void
  alCancelar: () => void
}

/** Qué se hizo con una alerta. Cada alerta se guarda con su propia clave. */
export function AtenderAlerta({ id, alerta: a, texto, onTexto, envio, onEnvio, alGuardar, alCancelar }: Props) {
  const { cliente } = useSesion()
  const { guardando, error } = envio
  const [falta, setFalta] = useState(false)

  const guardar = async (estado: EstadoAtencion) => {
    const accion = texto.trim()
    if (!accion) {
      setFalta(true)
      document.getElementById(id)?.focus()
      return
    }
    if (!cliente || guardando) return
    onEnvio({ guardando: estado, error: null })
    const { error: e } = await cliente
      .from('alertas_atencion')
      .upsert({ clave: a.clave, centro_id: a.centro_id, indicador: a.indicador, estado, accion }, { onConflict: 'clave' })
    if (e) {
      onEnvio({
        guardando: null,
        error: e.code === '42501' ? 'No tienes permiso para atender alertas de este centro.' : 'Revisa tu conexión e inténtalo de nuevo. Tu texto sigue aquí.',
      })
      return
    }
    alGuardar(estado, accion)
  }

  return (
    <div className="flex max-w-2xl flex-col gap-3">
      <CampoTexto
        id={id}
        etiqueta="Qué se hizo"
        tipo="multilinea"
        obligatorio
        tamano="normal"
        valor={texto}
        onCambio={(t) => {
          setFalta(false)
          onTexto(t)
        }}
        readOnly={guardando !== null}
        ayuda="Si la marcas atendida, después puedes agregar más. Si la cierras, ya no se cambia."
        errores={falta && !texto.trim() ? ['Escribe qué se hizo.'] : []}
        className="scroll-mt-2"
      />
      {error ? (
        <Aviso tipo="error" titulo="No se pudo guardar">
          {error}
        </Aviso>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Boton onClick={() => void guardar('atendida')} ocupado={guardando === 'atendida'} textoOcupado="Guardando…" disabled={guardando !== null}>
          Marcar atendida
        </Boton>
        <Boton
          variante="secundario"
          onClick={() => void guardar('cerrada')}
          ocupado={guardando === 'cerrada'}
          textoOcupado="Guardando…"
          disabled={guardando !== null}
        >
          Cerrar alerta
        </Boton>
        <Boton variante="enlace" onClick={alCancelar} disabled={guardando !== null}>
          Cancelar
        </Boton>
      </div>
    </div>
  )
}

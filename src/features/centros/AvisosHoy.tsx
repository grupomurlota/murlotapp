import { useState } from 'react'
import { Boton } from '../../components/Boton'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import type { NombreIcono } from '../../components/Icono'
import { ORDEN_AVISOS, type IdAviso } from './ordenAvisos'

/** Un aviso por tema, nunca uno por parvada o por lote. */
export interface AvisoHoy {
  id: IdAviso
  icono: NombreIcono
  tono: 'normal' | 'error'
  titulo: string
  detalle?: string
  a: string
  textoAccion: string
}

/** Cuántos se ven sin tocar nada, para que las rutinas del día no se vayan hasta abajo. */
const VISIBLES = 3

/**
 * El único lugar de Hoy para avisos: un renglón por tema, lo grave primero. Se ven tres y el resto
 * sale al pedirlo. Ninguno es amarillo: ese botón es de la rutina que sigue.
 */
export function AvisosHoy({ avisos }: { avisos: AvisoHoy[] }) {
  const [todos, setTodos] = useState(false)
  if (avisos.length === 0) return null
  const lugar = (a: AvisoHoy) => (a.tono === 'error' ? 0 : ORDEN_AVISOS.length) + ORDEN_AVISOS.indexOf(a.id)
  const enOrden = [...avisos].sort((a, b) => lugar(a) - lugar(b))
  const ocultos = Math.max(0, enOrden.length - VISIBLES)
  return (
    <section aria-label="Avisos">
      <ListaFilas>
        {(todos ? enOrden : enOrden.slice(0, VISIBLES)).map(({ id, ...aviso }, i) => (
          <FilaLista key={id} {...aviso} sinLinea={i === 0} />
        ))}
      </ListaFilas>
      {ocultos > 0 ? (
        <div className="border-t-2 border-linea pt-1">
          <Boton variante="enlace" aria-expanded={todos} onClick={() => setTodos(!todos)}>
            {todos ? 'Ver menos avisos' : ocultos === 1 ? 'Ver 1 aviso más' : `Ver ${ocultos} avisos más`}
          </Boton>
        </div>
      ) : null}
    </section>
  )
}

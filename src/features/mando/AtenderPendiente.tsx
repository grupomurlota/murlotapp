import { useState } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { estaCerrada, type EstadoIncidencia, type Incidencia, type LeTocaA } from '../../lib/dominio/incidencias'
import { LES_TOCA, NOMBRE_LE_TOCA, siguienteEstado, textoMarcar } from '../../lib/dominio/textosIncidencias'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { CampoCasilla, CampoOpciones } from '../admin/Campos'
import { nuevoId } from '../centros/captura/logica'
import type { BorradorCambio, EnvioPendiente } from './borradorPendiente'
import { LLEGO_EL_ANTERIOR, registrarCambio, type NuevoCambio } from './usePendientesRed'

interface Props {
  /** id del campo de la nota. */
  id: string
  pendiente: Incidencia
  borrador: BorradorCambio
  onBorrador: (borrador: BorradorCambio) => void
  envio: EnvioPendiente
  onEnvio: (envio: EnvioPendiente) => void
  /** Se guardó un intento anterior y no lo de ahora: hay que leer los datos otra vez. */
  alLlegarElAnterior: () => void
  /** Hora del último cambio conocido; nulo si no hay. */
  ultimoCambio: () => string | null
  alGuardar: (cambio: NuevoCambio) => void
}

/** Cambiar un pendiente: en qué va, a quién le toca, si urge y una nota. Todo sale en un solo cambio. */
export function AtenderPendiente({ id, pendiente: p, borrador, onBorrador, envio, onEnvio, alLlegarElAnterior, ultimoCambio, alGuardar }: Props) {
  const { cliente } = useSesion()
  const [falta, setFalta] = useState<string | null>(null)
  const cerrada = estaCerrada(p.estado)
  const siguiente = siguienteEstado(p.estado)
  const leToca = borrador.le_toca_a ?? p.le_toca_a
  const urgente = borrador.urgente ?? p.prioridad === 'urgente'
  const ocupado = envio.guardando !== null

  const cambiar = (parte: Partial<BorradorCambio>) => {
    setFalta(null)
    onBorrador({ ...borrador, ...parte })
  }

  const guardar = async (estado: EstadoIncidencia | null) => {
    const nota = borrador.nota.trim() || null
    const datos = {
      estado,
      prioridad: !cerrada && urgente !== (p.prioridad === 'urgente') ? (urgente ? ('urgente' as const) : ('normal' as const)) : null,
      le_toca_a: !cerrada && leToca !== p.le_toca_a ? leToca : null,
      nota,
    }
    const problema =
      estado === 'cancelada' && !nota ? 'Escribe por qué se cancela.' : Object.values(datos).every((v) => v === null) ? 'Escribe una nota o cambia algo antes de guardar.' : null
    if (problema) {
      setFalta(problema)
      document.getElementById(id)?.focus()
      return
    }
    if (!cliente || ocupado) return
    const firma = JSON.stringify(datos)
    // Con el reloj de la computadora atrasado, lo que se hace ahora sigue siendo lo último.
    const ultimo = ultimoCambio()
    const hecho_en = new Date(Math.max(Date.now(), ultimo ? Date.parse(ultimo) + 1 : 0)).toISOString()
    const intento = envio.intento?.firma === firma ? envio.intento : envio.intento ? { firma, id: envio.intento.id, hecho_en, reusado: true as const } : { firma, id: nuevoId(), hecho_en }
    const cambio: NuevoCambio = { id: intento.id, incidencia_id: p.id, centro_id: p.centro_id, ...datos, hecho_en: intento.hecho_en }
    onEnvio({ guardando: estado ?? 'datos', error: null, intento })
    const error = await registrarCambio(cliente, cambio, intento.reusado)
    if (error === LLEGO_EL_ANTERIOR) {
      onEnvio({ guardando: null, error: null, anterior: true })
      return alLlegarElAnterior()
    }
    if (error) return onEnvio({ guardando: null, error, intento })
    alGuardar(cambio)
  }

  const boton = (estado: EstadoIncidencia | null, variante: 'primario' | 'secundario' | 'enlace', texto: string) => {
    const guardando = envio.guardando === (estado ?? 'datos')
    return (
      <Boton variante={variante} onClick={() => void guardar(estado)} ocupado={guardando} textoOcupado="Guardando…" disabled={ocupado}>
        {texto}
      </Boton>
    )
  }

  return (
    <div className="flex max-w-2xl flex-col gap-3">
      {cerrada ? null : (
        <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2 sm:items-end">
          <CampoOpciones id={`${id}-toca`} etiqueta="Le toca a" obligatorio disabled={ocupado} value={leToca} onChange={(e) => cambiar({ le_toca_a: e.target.value as LeTocaA })}>
            {LES_TOCA.map((l) => (
              <option key={l} value={l}>
                {NOMBRE_LE_TOCA[l]}
              </option>
            ))}
          </CampoOpciones>
          <CampoCasilla etiqueta="Es urgente" disabled={ocupado} checked={urgente} onChange={(e) => cambiar({ urgente: e.target.checked })} />
        </div>
      )}
      <CampoTexto
        id={id}
        etiqueta="Nota"
        tipo="multilinea"
        tamano="normal"
        renglones={2}
        maxLength={500}
        valor={borrador.nota}
        onCambio={(nota) => cambiar({ nota })}
        readOnly={ocupado}
        ayuda="La lee el centro. No escribas precios."
        errores={falta ? [falta] : []}
        className="scroll-mt-2"
      />
      {envio.anterior ? (
        <Aviso tipo="atencion" titulo="Lo que mandaste antes sí se guardó" anunciar>
          Revísalo en la historia, aquí arriba. Guarda esto solo si hace falta.
        </Aviso>
      ) : null}
      {envio.error ? (
        <Aviso tipo="error" titulo="No se pudo guardar">
          {envio.error}
        </Aviso>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {siguiente ? boton(siguiente, 'primario', textoMarcar(p.categoria, siguiente)) : null}
        {siguiente === 'en_atencion' ? boton('resuelta', 'secundario', textoMarcar(p.categoria, 'resuelta')) : null}
        {cerrada ? boton('abierta', 'secundario', textoMarcar(p.categoria, 'abierta')) : null}
        {boton(null, 'secundario', cerrada ? 'Guardar nota' : 'Guardar sin cambiar el estado')}
        {cerrada ? null : boton('cancelada', 'enlace', textoMarcar(p.categoria, 'cancelada'))}
      </div>
    </div>
  )
}

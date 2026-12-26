import { useState } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Seccion } from '../../components/Seccion'
import { LE_TOCA_POR_CATEGORIA, type CategoriaIncidencia, type LeTocaA } from '../../lib/dominio/incidencias'
import { CATEGORIAS, LES_TOCA, NOMBRE_CATEGORIA, NOMBRE_LE_TOCA } from '../../lib/dominio/textosIncidencias'
import { nombreCentro } from '../../lib/nombreCentro'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico, type CentroResumen } from '../../lib/supabase/tipos'
import { CampoCasilla, CampoOpciones } from '../admin/Campos'
import { nuevoId } from '../centros/captura/logica'
import type { EnvioPendiente } from './borradorPendiente'
import { LLEGO_EL_ANTERIOR, registrarPendiente, type AreaPendiente, type NuevoPendiente } from './usePendientesRed'

export interface BorradorPendiente {
  centro_id: string
  texto: string
  categoria: CategoriaIncidencia
  /** Nulo mientras nadie lo cambie: se propone según el tipo. */
  le_toca_a: LeTocaA | null
  urgente: boolean
  cantidad: string
  area_id: string
  para_el: string
}

interface Props {
  /** Empieza el id de cada campo; el del texto es `${id}-texto`. */
  id: string
  /** Centros activos. */
  centros: CentroResumen[]
  areas: AreaPendiente[]
  borrador: BorradorPendiente
  onBorrador: (borrador: BorradorPendiente) => void
  envio: EnvioPendiente
  onEnvio: (envio: EnvioPendiente) => void
  /** Se guardó un intento anterior y no lo de ahora: hay que leer los datos otra vez. */
  alLlegarElAnterior: () => void
  alGuardar: (pendiente: NuevoPendiente) => void
  alCancelar: () => void
}

/** Agregar un pendiente a un centro desde el Mando. Sin foto: las fotos se toman en Centros. */
export function AgregarPendiente({ id, centros, areas, borrador: b, onBorrador, envio, onEnvio, alLlegarElAnterior, alGuardar, alCancelar }: Props) {
  const { cliente } = useSesion()
  const [revisar, setRevisar] = useState(false)
  const ocupado = envio.guardando !== null
  const leToca = b.le_toca_a ?? LE_TOCA_POR_CATEGORIA[b.categoria]
  const areasDelCentro = areas.filter((a) => a.centro_id === b.centro_id)
  const cambiar = (parte: Partial<BorradorPendiente>) => onBorrador({ ...b, ...parte })

  const guardar = async () => {
    const texto = b.texto.trim()
    if (!b.centro_id || !texto) {
      setRevisar(true)
      document.getElementById(b.centro_id ? `${id}-texto` : `${id}-centro`)?.focus()
      return
    }
    if (!cliente || ocupado) return
    const datos = {
      centro_id: b.centro_id,
      area_id: b.area_id || null,
      categoria: b.categoria,
      texto,
      cantidad: b.cantidad.trim() || null,
      para_el: b.para_el || null,
      prioridad: b.urgente ? ('urgente' as const) : ('normal' as const),
      le_toca_a: leToca,
    }
    const firma = JSON.stringify(datos)
    const intento = envio.intento?.firma === firma ? envio.intento : envio.intento ? { firma, id: envio.intento.id, hecho_en: new Date().toISOString(), reusado: true as const } : { firma, id: nuevoId(), hecho_en: new Date().toISOString() }
    const pendiente: NuevoPendiente = { id: intento.id, ...datos, abierta_el: fechaHoyMexico(new Date(intento.hecho_en)) }
    onEnvio({ guardando: 'datos', error: null, intento })
    const error = await registrarPendiente(cliente, pendiente, intento.reusado)
    if (error === LLEGO_EL_ANTERIOR) {
      onEnvio({ guardando: null, error: null, anterior: true })
      return alLlegarElAnterior()
    }
    if (error) return onEnvio({ guardando: null, error, intento })
    alGuardar(pendiente)
  }

  return (
    <Seccion titulo="Agregar pendiente">
      <div className="flex max-w-2xl flex-col gap-4">
        {centros.length > 1 ? (
          <CampoOpciones
            id={`${id}-centro`}
            etiqueta="Centro"
            obligatorio
            disabled={ocupado}
            value={b.centro_id}
            onChange={(e) => cambiar({ centro_id: e.target.value, area_id: '' })}
            errores={revisar && !b.centro_id ? ['Elige el centro.'] : []}
          >
            <option value="">Elige el centro</option>
            {centros.map((c) => (
              <option key={c.id} value={c.id}>
                {nombreCentro(c.nombre)}
              </option>
            ))}
          </CampoOpciones>
        ) : null}
        <CampoTexto
          id={`${id}-texto`}
          etiqueta="¿Qué falta o qué pasó?"
          tipo="multilinea"
          tamano="normal"
          renglones={2}
          obligatorio
          maxLength={500}
          valor={b.texto}
          onCambio={(texto) => cambiar({ texto })}
          readOnly={ocupado}
          ayuda="No escribas precios."
          errores={revisar && !b.texto.trim() ? ['Escribe qué falta o qué pasó.'] : []}
          className="scroll-mt-2"
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoOpciones
            id={`${id}-tipo`}
            etiqueta="Tipo"
            obligatorio
            disabled={ocupado}
            value={b.categoria}
            onChange={(e) => cambiar({ categoria: e.target.value as CategoriaIncidencia })}
            ayuda={b.categoria === 'envio' ? 'Las aves se registran en Movimientos.' : undefined}
          >
            {CATEGORIAS.map((c) => (
              <option key={c} value={c}>
                {NOMBRE_CATEGORIA[c]}
              </option>
            ))}
          </CampoOpciones>
          <CampoOpciones id={`${id}-toca`} etiqueta="Le toca a" obligatorio disabled={ocupado} value={leToca} onChange={(e) => cambiar({ le_toca_a: e.target.value as LeTocaA })}>
            {LES_TOCA.map((l) => (
              <option key={l} value={l}>
                {NOMBRE_LE_TOCA[l]}
              </option>
            ))}
          </CampoOpciones>
          <CampoTexto id={`${id}-cantidad`} etiqueta="Cantidad" tamano="normal" maxLength={60} valor={b.cantidad} onCambio={(cantidad) => cambiar({ cantidad })} readOnly={ocupado} />
          <CampoTexto id={`${id}-para`} etiqueta="Para cuándo" tipo="fecha" tamano="normal" valor={b.para_el} onCambio={(para_el) => cambiar({ para_el })} readOnly={ocupado} />
          {areasDelCentro.length > 0 ? (
            <CampoOpciones id={`${id}-area`} etiqueta="Área" disabled={ocupado} value={b.area_id} onChange={(e) => cambiar({ area_id: e.target.value })}>
              <option value="">Sin área</option>
              {areasDelCentro.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                </option>
              ))}
            </CampoOpciones>
          ) : null}
        </div>
        <div>
          <CampoCasilla etiqueta="Es urgente" disabled={ocupado} checked={b.urgente} onChange={(e) => cambiar({ urgente: e.target.checked })} />
          {b.urgente || b.categoria === 'sanitaria' ? <p className="text-base font-bold">Si es urgente, llama también.</p> : null}
        </div>
        {envio.anterior ? (
          <Aviso tipo="atencion" titulo="Lo que mandaste antes sí se guardó" anunciar>
            Revísalo en la lista. Guarda esto solo si hace falta.
          </Aviso>
        ) : null}
        {envio.error ? (
          <Aviso tipo="error" titulo="No se pudo guardar">
            {envio.error}
          </Aviso>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Boton onClick={() => void guardar()} ocupado={ocupado} textoOcupado="Guardando…">
            Guardar pendiente
          </Boton>
          <Boton variante="enlace" onClick={alCancelar} disabled={ocupado}>
            Cancelar
          </Boton>
        </div>
      </div>
    </Seccion>
  )
}

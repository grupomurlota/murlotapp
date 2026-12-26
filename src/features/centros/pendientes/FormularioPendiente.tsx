import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { Boton } from '../../../components/Boton'
import { CampoEleccion } from '../../../components/CampoEleccion'
import { CampoTexto } from '../../../components/CampoTexto'
import { CapturaFoto } from '../../../components/CapturaFoto'
import { Icono } from '../../../components/Icono'
import { MensajeCampo } from '../../../components/MensajeCampo'
import { SeccionPlegada } from '../../../components/SeccionPlegada'
import { LE_TOCA_POR_CATEGORIA, type CategoriaIncidencia, type LeTocaA } from '../../../lib/dominio/incidencias'
import { CATEGORIAS, LES_TOCA, NOMBRE_CATEGORIA, NOMBRE_LE_TOCA } from '../../../lib/dominio/textosIncidencias'
import type { CatalogoCentro } from '../../../lib/offline/cache'
import { encolarIncidencia } from '../../../lib/offline/pendientesCentro'
import { useSesion } from '../../../lib/supabase/sesionContexto'
import { fechaHoyMexico, type CentroResumen } from '../../../lib/supabase/tipos'
import { useMargenBarra } from '../../../lib/useMargenBarra'
import { usePantalla } from '../../../lib/usePantalla'
import { useSinGuardar } from '../../../lib/useSinGuardar'
import { CampoOpciones } from '../../admin/Campos'
import { nuevoId } from '../captura/logica'
import { useCatalogoActivo } from '../useCatalogoActivo'
import type { RecienGuardado } from './PaginaPendientesCentro'

/**
 * Agregar un pendiente del centro (RF-CEN-16). Basta con escribir qué falta: lo demás es opcional y se guarda en el
 * celular aunque no haya señal. `?tipo=abasto` llega con el tipo elegido (Capturar → Pedir insumos).
 */
export function FormularioPendiente() {
  const { centro, catalogo, aviso } = useCatalogoActivo()
  if (aviso || !centro || !catalogo) return <>{aviso}</>
  // `key`: al cambiar de centro no se quedan el área ni la foto del otro.
  return <Formulario key={centro.id} centro={centro} areas={catalogo.areas} />
}

function Formulario({ centro, areas }: { centro: CentroResumen; areas: CatalogoCentro['areas'] }) {
  const { sesion, persona } = useSesion()
  const autorId = sesion?.user?.id ?? persona?.id ?? null
  const navegar = useNavigate()
  const { search } = useLocation()
  const [parametros] = useSearchParams()
  const tipo = CATEGORIAS.find((c) => c === parametros.get('tipo')) ?? null
  usePantalla({ titulo: tipo === 'abasto' ? 'Pedir insumos' : undefined })
  const base = useId()
  const campoTexto = useRef<HTMLTextAreaElement>(null)
  const pie = useRef<HTMLDivElement>(null)
  useMargenBarra(pie, 'abajo')

  const [id] = useState(nuevoId)
  const [texto, setTexto] = useState('')
  const [categoria, setCategoria] = useState<CategoriaIncidencia | null>(tipo)
  const [urgente, setUrgente] = useState(false)
  const [fotoId, setFotoId] = useState<string | null>(null)
  const [fotoEnProceso, setFotoEnProceso] = useState(false)
  const [cantidad, setCantidad] = useState('')
  const [areaId, setAreaId] = useState('')
  const [paraEl, setParaEl] = useState('')
  /** Nulo mientras nadie lo cambie: se propone según el tipo. */
  const [leTocaElegido, setLeToca] = useState<LeTocaA | null>(null)
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)
  const [intentado, setIntentado] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [fallo, setFallo] = useState(false)

  // Lo primero es escribir: el teclado sale sin tocar el campo donde el celular lo permite.
  useEffect(() => campoTexto.current?.focus({ preventScroll: true }), [])

  // SUPUESTO: sin elegir el tipo se guarda como «Otra cosa».
  const tipoFinal = categoria ?? 'otra'
  const leToca = leTocaElegido ?? LE_TOCA_POR_CATEGORIA[tipoFinal]
  const activas = areas.filter((a) => a.activa !== false)

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    // Guardar ahora dejaría fuera la foto que se acaba de tomar.
    if (guardando || fotoEnProceso) return
    setIntentado(true)
    setFallo(false)
    if (!texto.trim()) {
      campoTexto.current?.focus()
      return
    }
    setGuardando(true)
    try {
      await encolarIncidencia(
        {
          id,
          centro_id: centro.id,
          area_id: areaId || null,
          categoria: tipoFinal,
          texto,
          cantidad: cantidad || null,
          para_el: paraEl || null,
          prioridad: urgente ? 'urgente' : 'normal',
          le_toca_a: leToca,
          estado: 'abierta',
          foto_ruta: null,
          abierta_el: fechaHoyMexico(),
          cerrada_el: null,
          creado_por: autorId,
        },
        fotoId,
        autorId,
      )
    } catch {
      setFallo(true)
      setGuardando(false)
      return
    }
    // `replace`: «atrás» en el celular no regresa a un formulario ya guardado.
    void navegar('/centros/pendientes-centro', { replace: true, state: { guardado: { id, texto: texto.trim(), otro: search } } satisfies RecienGuardado })
  }

  return (
    <form noValidate onSubmit={(e) => void guardar(e)} onChange={() => setTocado(true)} className="flex flex-col gap-6 pb-24">
      <CampoTexto
        ref={campoTexto}
        id={`${base}-texto`}
        etiqueta="¿Qué falta o qué pasó?"
        tipo="multilinea"
        renglones={2}
        obligatorio
        maxLength={500}
        ayuda={categoria === 'abasto' ? 'Di qué y cuánto. No escribas precios.' : 'No escribas precios.'}
        valor={texto}
        onCambio={setTexto}
        errores={intentado && !texto.trim() ? ['Escribe qué falta o qué pasó.'] : []}
      />
      <div className="flex flex-col gap-2">
        <CampoEleccion
          id={`${base}-urgente`}
          etiqueta="¿Es urgente?"
          modo="una"
          obligatorio
          enLinea
          opciones={[
            { valor: 'no', etiqueta: 'No' },
            { valor: 'si', etiqueta: 'Sí' },
          ]}
          valor={urgente ? 'si' : 'no'}
          onCambio={(v) => setUrgente(v === 'si')}
        />
        <div role="status">
          {urgente || categoria === 'sanitaria' ? (
            <p className="flex items-start gap-2 text-lg leading-snug font-bold">
              <Icono nombre="alertas" className="mt-0.5 size-5 shrink-0" />
              Si es urgente, llama también.
            </p>
          ) : null}
        </div>
      </div>
      <CampoEleccion
        id={`${base}-tipo`}
        etiqueta="Tipo"
        modo="una"
        opciones={CATEGORIAS.map((c) => ({ valor: c, etiqueta: NOMBRE_CATEGORIA[c] }))}
        valor={categoria}
        onCambio={(v) => setCategoria(v as CategoriaIncidencia)}
        avisos={categoria === 'envio' ? ['Las aves se registran en Movimientos.'] : []}
      />
      <CapturaFoto
        id={`${base}-foto`}
        etiqueta="Foto"
        guia="Que se vea lo que falta o lo que pasó."
        fotoId={fotoId}
        onCambio={setFotoId}
        onProcesando={setFotoEnProceso}
        datos={{ centroId: centro.id, tomadaPor: autorId, campoId: 'pendiente' }}
      />
      <SeccionPlegada titulo="Más datos" detalle={`Le toca a: ${NOMBRE_LE_TOCA[leToca]}. También cantidad, área y para cuándo.`}>
        <div className="flex flex-col gap-5 pt-2">
          <CampoOpciones id={`${base}-toca`} etiqueta="Le toca a" obligatorio tamano="captura" value={leToca} onChange={(e) => setLeToca(e.target.value as LeTocaA)}>
            {LES_TOCA.map((l) => (
              <option key={l} value={l}>
                {NOMBRE_LE_TOCA[l]}
              </option>
            ))}
          </CampoOpciones>
          <CampoTexto id={`${base}-cantidad`} etiqueta="Cantidad" maxLength={60} autoComplete="off" ayuda="Por ejemplo: 3 piezas." valor={cantidad} onCambio={setCantidad} />
          <CampoTexto id={`${base}-para`} etiqueta="Para cuándo" tipo="fecha" valor={paraEl} onCambio={setParaEl} />
          {activas.length > 0 ? (
            <CampoOpciones id={`${base}-area`} etiqueta="Área" tamano="captura" value={areaId} onChange={(e) => setAreaId(e.target.value)}>
              <option value="">Sin área</option>
              {activas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                </option>
              ))}
            </CampoOpciones>
          ) : null}
        </div>
      </SeccionPlegada>
      {/* Siempre a la vista: con lo primero ya escrito se puede guardar. Con letra muy grande se suelta (`data-alta`). */}
      <div ref={pie} className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-linea bg-costal pb-[env(safe-area-inset-bottom)] data-alta:static data-alta:-mx-4">
        <div className="mx-auto flex max-w-xl flex-col gap-2 px-4 pt-3 pb-4">
          <MensajeCampo id={`${base}-fallo`} tipo="error" mensajes={fallo ? ['No se pudo guardar en tu celular. Inténtalo de nuevo.'] : []} />
          <Boton type="submit" tamano="captura" ancho ocupado={guardando || fotoEnProceso} textoOcupado={fotoEnProceso ? 'Guardando foto…' : 'Guardando…'}>
            Guardar pendiente
          </Boton>
        </div>
      </div>
    </form>
  )
}

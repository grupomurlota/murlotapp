import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoEleccion } from '../../components/CampoEleccion'
import { CampoTexto } from '../../components/CampoTexto'
import { PasoCaptura } from '../../components/PasoCaptura'
import { CATEGORIAS_CASO, LARGO_MENSAJE, NOMBRE_CATEGORIA_CASO, type CategoriaCaso, type UrgenciaCaso } from '../../lib/dominio/casos'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { useCarga } from '../admin/useCarga'
import { mensajeErrorCaso, subirFotos, type FotoNueva } from '../casos/enviar'
import { FotosMensaje } from '../casos/FotosMensaje'
import { nuevoId } from '../centros/captura/logica'
import { usePortal } from './contextoPortal'
import type { RecienAbierto } from './DetalleIncidencia'
import type { GranjaPortal } from './tiposPortal'

const TITULOS = ['¿Qué pasa?', 'Fotos', '¿Es urgente?']
const NINGUNA = 'ninguna'
/** Dos casos con el mismo folio: se intenta con otro identificador. */
const INTENTOS_DE_FOLIO = 3

/**
 * Reportar un problema en tres pasos (RF-POR-04): qué pasa, fotos y urgencia. `?categoria=sanitaria` llega con el tipo
 * elegido. El paso va en la dirección (`?paso=2`): «atrás» en el celular regresa un paso y no se pierde lo escrito.
 */
export function NuevaIncidencia() {
  const { cliente } = useSesion()
  const { organizacion } = usePortal()
  const navegar = useNavigate()
  const [parametros, setParametros] = useSearchParams()
  // Al volver la señal se piden otra vez.
  const enLinea = useEnLinea()
  const cargar = useCallback(async (): Promise<GranjaPortal[]> => {
    if (!enLinea) throw new Error('Sin señal.')
    const { data, error } = await cliente!.rpc('portal_mi_granja', { p_org: organizacion.id })
    if (error) throw error
    return (data ?? []) as GranjaPortal[]
  }, [cliente, organizacion.id, enLinea])
  const { datos: granjas, error: sinGranjas, recargar, fijar } = useCarga(cargar)

  const [categoria, setCategoria] = useState<CategoriaCaso | null>(() => CATEGORIAS_CASO.find((c) => c === parametros.get('categoria')) ?? null)
  const [texto, setTexto] = useState('')
  const [granja, setGranja] = useState<string | null>(null)
  const [fotos, setFotos] = useState<FotoNueva[]>([])
  const [procesando, setProcesando] = useState(false)
  const [urgencia, setUrgencia] = useState<UrgenciaCaso>('normal')
  const [intentado, setIntentado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** El último intento: enviar otra vez lo mismo lleva los mismos identificadores; si cambió algo, otros. */
  const intento = useRef({ firma: '', caso: '', mensaje: '' })
  /** El último intento no tuvo respuesta: no se sabe si llegó. */
  const sinRespuesta = useRef(false)
  useSinGuardar(texto.trim() !== '' || fotos.length > 0)

  const varias = (granjas?.length ?? 0) > 1
  const errores = {
    categoria: categoria ? [] : ['Elija qué pasa.'],
    texto: texto.trim() ? [] : ['Escriba qué pasa.'],
    granja: varias && !granja ? ['Elija la granja.'] : [],
  }
  const primero = errores.categoria.length ? 'categoria' : errores.granja.length ? 'granja' : errores.texto.length ? 'texto' : null

  const pedido = Number(parametros.get('paso') ?? 1)
  const paso = pedido === 2 || pedido === 3 ? pedido : 1
  const titulo = useRef<HTMLHeadingElement>(null)
  const anterior = useRef(paso)
  useEffect(() => {
    if (anterior.current === paso) return
    anterior.current = paso
    titulo.current?.focus()
  }, [paso])

  // Se llegó a un paso sin lo del primero (por ejemplo, «atrás» después de enviar).
  if (paso > 1 && !texto.trim()) return <Navigate to="/portal/incidencias" replace />

  const ir = (nuevo: number) => {
    setError(null)
    setParametros((p) => {
      p.set('paso', String(nuevo))
      return p
    })
  }
  const siguiente = () => {
    if (paso === 1 && primero) {
      setIntentado(true)
      document.getElementById(`nueva-${primero}`)?.focus()
      return
    }
    ir(paso + 1)
  }

  async function enviar() {
    if (enviando || !categoria) return
    setEnviando(true)
    setError(null)
    // Sin su granja, el caso no le llega a su centro. Si tampoco ahora se pueden traer, va sin ella.
    const suyas = granjas ?? (await cargar().catch(() => null))
    if (!granjas && suyas) fijar(() => suyas)
    const hayVarias = (suyas?.length ?? 0) > 1
    // Las granjas pudieron llegar después del primer paso.
    if (primero || (hayVarias && !granja)) {
      setEnviando(false)
      setIntentado(true)
      ir(1)
      return
    }
    const granjaId = hayVarias ? (granja === NINGUNA ? null : granja) : (suyas?.[0]?.id ?? null)
    const datos = { organizacion_id: organizacion.id, granja_id: granjaId, categoria, urgencia, texto: texto.trim() }
    const firma = JSON.stringify([datos, fotos.map((f) => f.id)])
    const abrir = (state: RecienAbierto) => navegar(`/portal/incidencias/${intento.current.caso}`, { replace: true, state })
    try {
      if (intento.current.firma !== firma) {
        if (sinRespuesta.current) {
          // El envío anterior no contestó y después cambió algo: si sí llegó, otro envío abriría un segundo caso.
          const { data, error: fallo } = await cliente!.rpc('portal_incidencia', { p_id: intento.current.caso })
          if (fallo && fallo.code !== '42501') throw fallo
          if (data) {
            void abrir({ recien: true, sinCambios: true })
            return
          }
          sinRespuesta.current = false
        }
        intento.current = { firma, caso: nuevoId(), mensaje: nuevoId() }
      }
      for (let vez = 1; ; vez++) {
        const { caso, mensaje } = intento.current
        const rutas = await subirFotos(cliente!, organizacion.id, caso, fotos)
        sinRespuesta.current = true
        const { error: fallo } = await cliente!.rpc('portal_abrir_incidencia', { p: { ...datos, id: caso, mensaje_id: mensaje, fotos: rutas } })
        if (!fallo) {
          void abrir({ recien: true })
          return
        }
        // Con código, la base contestó que no lo guardó.
        if (fallo.code) sinRespuesta.current = false
        if (fallo.code !== '23505' || vez === INTENTOS_DE_FOLIO) throw fallo
        intento.current = { firma, caso: nuevoId(), mensaje: nuevoId() }
      }
    } catch (fallo) {
      setError(mensajeErrorCaso(fallo, true))
      setEnviando(false)
    }
  }

  return (
    <PasoCaptura
      numero={paso}
      total={TITULOS.length}
      titulo={TITULOS[paso - 1]!}
      refTitulo={titulo}
      onAtras={paso > 1 && !enviando && !procesando ? () => void navegar(-1) : undefined}
      avisos={error ? <Aviso tipo="error" tamano="captura" titulo={error} /> : null}
      accion={
        paso < 3 ? (
          <Boton tamano="captura" ancho ocupado={procesando} textoOcupado="Preparando foto…" onClick={siguiente}>
            Siguiente
          </Boton>
        ) : (
          <Boton tamano="captura" ancho ocupado={enviando} textoOcupado="Enviando…" onClick={() => void enviar()}>
            Enviar
          </Boton>
        )
      }
    >
      {paso === 1 ? (
        <>
          <CampoEleccion
            id="nueva-categoria"
            etiqueta="¿De qué se trata?"
            modo="una"
            obligatorio
            opciones={CATEGORIAS_CASO.map((c) => ({ valor: c, etiqueta: NOMBRE_CATEGORIA_CASO[c] }))}
            valor={categoria}
            onCambio={(v) => setCategoria(v as CategoriaCaso)}
            errores={intentado ? errores.categoria : []}
          />
          {varias && granjas ? (
            <CampoEleccion
              id="nueva-granja"
              etiqueta="¿En qué granja?"
              modo="una"
              obligatorio
              opciones={[...granjas.map((g) => ({ valor: g.id, etiqueta: g.nombre })), { valor: NINGUNA, etiqueta: 'No es de una granja' }]}
              valor={granja}
              onCambio={(v) => setGranja(String(v))}
              errores={intentado ? errores.granja : []}
            />
          ) : null}
          {sinGranjas ? (
            <Aviso
              tipo="atencion"
              accion={
                <Boton variante="enlace" onClick={recargar}>
                  Intentar otra vez
                </Boton>
              }
            >
              No pudimos traer sus granjas. Puede seguir: escriba abajo en cuál pasa.
            </Aviso>
          ) : null}
          <CampoTexto
            id="nueva-texto"
            etiqueta="Cuéntenos qué pasa"
            tipo="multilinea"
            renglones={4}
            obligatorio
            maxLength={LARGO_MENSAJE}
            ayuda="Diga desde cuándo y a cuántas aves o cosas les pasa."
            valor={texto}
            onCambio={setTexto}
            errores={intentado ? errores.texto : []}
          />
        </>
      ) : paso === 2 ? (
        <>
          <p>Si puede, agregue hasta 3 fotos de lo que pasa. Si no, siga adelante.</p>
          <FotosMensaje id="nueva-fotos" fotos={fotos} onCambio={setFotos} procesando={procesando} onProcesando={setProcesando} />
        </>
      ) : (
        <>
          <CampoEleccion
            id="nueva-urgencia"
            etiqueta="¿Qué tan pronto necesita ayuda?"
            modo="una"
            obligatorio
            opciones={[
              { valor: 'normal', etiqueta: 'Puede esperar' },
              { valor: 'urgente', etiqueta: 'Es urgente' },
            ]}
            valor={urgencia}
            onCambio={(v) => setUrgencia(v as UrgenciaCaso)}
          />
          <p role="status" className="font-bold empty:hidden">
            {urgencia === 'urgente' ? 'Envíelo y llame también por teléfono.' : null}
          </p>
          <p>Le respondemos en horario de oficina.</p>
        </>
      )}
    </PasoCaptura>
  )
}

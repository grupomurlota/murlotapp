import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoEleccion } from '../../components/CampoEleccion'
import { CampoTexto } from '../../components/CampoTexto'
import { Confirmar } from '../../components/Confirmar'
import { PasoCaptura } from '../../components/PasoCaptura'
import { CATEGORIAS_CASO, LARGO_MENSAJE, NOMBRE_CATEGORIA_CASO, type CategoriaCaso, type UrgenciaCaso } from '../../lib/dominio/casos'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { m, t } from '../../lib/idioma/idioma'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { esErrorDeRed } from '../admin/errores'
import { mensajeErrorCaso, subirFotos, type FotoNueva } from '../casos/enviar'
import { FotosMensaje } from '../casos/FotosMensaje'
import { nuevoId } from '../centros/captura/logica'
import { guardarReporte, leerReporte, type BorradorReporte } from './borradorReporte'
import { useContactoPortal, usePortal } from './contextoPortal'
import type { RecienAbierto } from './DetalleIncidencia'
import { EnlaceTelefono } from './EnlaceTelefono'
import { useGranjas } from './useGranjas'

type Escrito = Pick<BorradorReporte, 'categoria' | 'granja' | 'texto' | 'urgencia' | 'fecha'>

const TITULOS = [m('¿Qué pasa?'), m('Fotos'), m('¿Es urgente?')]
const NINGUNA = 'ninguna'
/** Dos casos con el mismo folio: se intenta con otro identificador. */
const INTENTOS_DE_FOLIO = 3

/**
 * Reportar un problema en tres pasos (RF-POR-04): qué pasa, fotos y urgencia. `?categoria=sanitaria` llega con el tipo
 * elegido. El paso va en la dirección (`?paso=2`): «atrás» en el celular regresa un paso y no se pierde lo escrito.
 * Lo escrito, sin las fotos, también se guarda en el celular hasta que se envía.
 */
export function NuevaIncidencia() {
  const { organizacion } = usePortal()
  return <Reporte key={organizacion.id} org={organizacion.id} />
}

function Reporte({ org }: { org: string }) {
  const { cliente, sesion } = useSesion()
  const uid = sesion?.user.id ?? ''
  const contacto = useContactoPortal()
  const navegar = useNavigate()
  const [parametros, setParametros] = useSearchParams()
  const { datos: vistas, error: sinGranjas, recargar, fijar, cargar } = useGranjas()
  const granjas = vistas?.granjas

  /** Lo que se había quedado escrito en este celular; nulo si no hay o si se empezó de nuevo. */
  const [retomado, setRetomado] = useState(() => leerReporte(uid, org))
  const [empezando, setEmpezando] = useState(false)
  const nuevo = (): Escrito => ({ categoria: CATEGORIAS_CASO.find((c) => c === parametros.get('categoria')) ?? null, granja: null, texto: '', urgencia: 'normal', fecha: '' })
  const [escrito, setEscrito] = useState<Escrito>(() => retomado ?? nuevo())
  const { categoria, texto, urgencia } = escrito
  // Una granja que ya no está en la lista se vuelve a elegir.
  const granja = !granjas || escrito.granja === NINGUNA || granjas.some((g) => g.id === escrito.granja) ? escrito.granja : null
  const [fotos, setFotos] = useState<FotoNueva[]>([])
  const [procesando, setProcesando] = useState(false)
  const [intentado, setIntentado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enCelular, setEnCelular] = useState(retomado !== null)
  /** El último intento: enviar otra vez lo mismo lleva los mismos identificadores; si cambió algo, otros. */
  const intento = useRef(retomado?.intento ?? null)
  /** El último intento no tuvo respuesta: no se sabe si llegó. */
  const sinRespuesta = useRef(retomado?.sinRespuesta ?? false)
  useSinGuardar((texto.trim() !== '' && !enCelular) || fotos.length > 0 || enviando)

  /** Falso si no quedó guardado en el celular. */
  const anotar = ({ categoria, granja, texto, urgencia, fecha }: Escrito): boolean => {
    const guardado = guardarReporte(uid, org, { categoria, granja, texto, urgencia, fecha, intento: intento.current, sinRespuesta: sinRespuesta.current })
    setEnCelular(guardado)
    return guardado
  }
  const cambiar = (cambio: Partial<Escrito>) => {
    const ahora = { ...escrito, ...cambio, fecha: new Date().toISOString() }
    setEscrito(ahora)
    anotar(ahora)
  }
  const empezarDeNuevo = () => {
    intento.current = null
    sinRespuesta.current = false
    guardarReporte(uid, org, null)
    setEnCelular(false)
    setEscrito(nuevo())
    setFotos([])
    setRetomado(null)
    setEmpezando(false)
    setIntentado(false)
    setError(null)
  }

  const varias = (granjas?.length ?? 0) > 1
  const errores = {
    categoria: categoria ? [] : [t('Elija qué pasa.')],
    texto: texto.trim() ? [] : [t('Escriba qué pasa.')],
    granja: varias && !granja ? [t('Elija la granja.')] : [],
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
    const suyas = vistas ?? (await cargar().catch(() => null))
    if (!vistas && suyas) fijar(() => suyas)
    const hayVarias = (suyas?.granjas.length ?? 0) > 1
    // Las granjas pudieron llegar después del primer paso.
    if (primero || (hayVarias && !granja)) {
      setEnviando(false)
      setIntentado(true)
      ir(1)
      return
    }
    const granjaId = hayVarias ? (granja === NINGUNA ? null : granja) : (suyas?.granjas[0]?.id ?? null)
    const datos = { organizacion_id: org, granja_id: granjaId, categoria, urgencia, texto: texto.trim() }
    // Primero lo escrito: así se sabe si lo que cambió fueron solo las fotos.
    const loEscrito = `${JSON.stringify(datos)} `
    const firma = loEscrito + fotos.map((f) => f.id).join()
    const abrir = (caso: string, state: RecienAbierto) => {
      guardarReporte(uid, org, null)
      void navegar(`/portal/incidencias/${caso}`, { replace: true, state })
    }
    let guardado = enCelular
    try {
      const anterior = intento.current
      if (anterior?.firma !== firma) {
        if (anterior && sinRespuesta.current) {
          // El envío anterior no contestó y después cambió algo: si sí llegó, otro envío abriría un segundo caso.
          const { data, error: fallo } = await cliente!.rpc('portal_incidencia', { p_id: anterior.caso })
          if (fallo && fallo.code !== '42501') throw fallo
          if (data) {
            // Al volver a abrir la app las fotos ya no están: eso no es un cambio de la persona.
            abrir(anterior.caso, anterior.firma.startsWith(loEscrito) && fotos.length === 0 ? { recien: true } : { recien: true, sinCambios: true })
            return
          }
          sinRespuesta.current = false
        }
        intento.current = { firma, caso: nuevoId(), mensaje: nuevoId() }
      }
      for (let vez = 1; ; vez++) {
        const { caso, mensaje } = intento.current!
        const rutas = await subirFotos(cliente!, org, caso, fotos)
        // Antes de enviar: si la app se cierra sin respuesta, al volver se usa el mismo identificador.
        sinRespuesta.current = true
        guardado = anotar(escrito)
        const { error: fallo } = await cliente!.rpc('portal_abrir_incidencia', { p: { ...datos, id: caso, mensaje_id: mensaje, fotos: rutas } })
        if (!fallo) {
          abrir(caso, { recien: true })
          return
        }
        // Con código, la base contestó que no lo guardó.
        if (fallo.code) {
          sinRespuesta.current = false
          anotar(escrito)
        }
        if (fallo.code !== '23505' || vez === INTENTOS_DE_FOLIO) throw fallo
        intento.current = { firma, caso: nuevoId(), mensaje: nuevoId() }
      }
    } catch (fallo) {
      setError(
        guardado && esErrorDeRed(fallo)
          ? fotos.length > 0
            ? t('No hay señal. Lo que escribió queda guardado en este celular: envíelo cuando vuelva. Las fotos no.')
            : t('No hay señal. Lo que escribió queda guardado en este celular: envíelo cuando vuelva.')
          : mensajeErrorCaso(fallo, true),
      )
      setEnviando(false)
    }
  }

  return (
    <PasoCaptura
      numero={paso}
      total={TITULOS.length}
      titulo={t(TITULOS[paso - 1]!)}
      refTitulo={titulo}
      onAtras={paso > 1 && !enviando && !procesando ? () => void navegar(-1) : undefined}
      avisos={
        <>
          {retomado && empezando && paso === 1 ? (
            <Confirmar
              tamano="captura"
              pregunta={t('¿Empezar de nuevo?')}
              textoConfirmar={t('Sí, borrar lo escrito')}
              alConfirmar={empezarDeNuevo}
              alCancelar={() => setEmpezando(false)}
            >
              {t('Se borra lo que escribió y no se envía.')}
            </Confirmar>
          ) : retomado ? (
            <Aviso
              tipo="info"
              tamano="captura"
              accion={
                paso === 1 ? (
                  <Boton variante="enlace" onClick={() => setEmpezando(true)}>
                    {t('Empezar de nuevo')}
                  </Boton>
                ) : undefined
              }
            >
              {t('Aquí está lo que escribió el {fecha}. Las fotos no se guardan: agréguelas otra vez.', {
                fecha: fechaConAnio(fechaHoyMexico(new Date(retomado.fecha))),
              })}
            </Aviso>
          ) : null}
          {error ? <Aviso tipo="error" tamano="captura" titulo={error} /> : null}
        </>
      }
      accion={
        paso < 3 ? (
          <Boton tamano="captura" ancho ocupado={procesando} textoOcupado={t('Preparando foto…')} onClick={siguiente}>
            {t('Siguiente')}
          </Boton>
        ) : (
          <Boton tamano="captura" ancho ocupado={enviando} textoOcupado={t('Enviando…')} onClick={() => void enviar()}>
            {t('Enviar')}
          </Boton>
        )
      }
    >
      {paso === 1 ? (
        <>
          <CampoEleccion
            id="nueva-categoria"
            etiqueta={t('¿De qué se trata?')}
            modo="una"
            obligatorio
            opciones={CATEGORIAS_CASO.map((c) => ({ valor: c, etiqueta: t(NOMBRE_CATEGORIA_CASO[c]) }))}
            valor={categoria}
            onCambio={(v) => cambiar({ categoria: v as CategoriaCaso })}
            errores={intentado ? errores.categoria : []}
          />
          {varias && granjas ? (
            <CampoEleccion
              id="nueva-granja"
              etiqueta={t('¿En qué granja?')}
              modo="una"
              obligatorio
              opciones={[...granjas.map((g) => ({ valor: g.id, etiqueta: g.nombre })), { valor: NINGUNA, etiqueta: t('No es de una granja') }]}
              valor={granja}
              onCambio={(v) => cambiar({ granja: String(v) })}
              errores={intentado ? errores.granja : []}
            />
          ) : null}
          {sinGranjas ? (
            <Aviso
              tipo="atencion"
              accion={
                <Boton variante="enlace" onClick={recargar}>
                  {t('Intentar otra vez')}
                </Boton>
              }
            >
              {t('No pudimos traer sus granjas. Puede seguir: escriba abajo en cuál pasa.')}
            </Aviso>
          ) : null}
          <CampoTexto
            id="nueva-texto"
            etiqueta={t('Cuéntenos qué pasa')}
            tipo="multilinea"
            renglones={4}
            obligatorio
            maxLength={LARGO_MENSAJE}
            ayuda={t('Diga desde cuándo y a cuántas aves o cosas les pasa.')}
            valor={texto}
            onCambio={(v) => cambiar({ texto: v })}
            errores={intentado ? errores.texto : []}
          />
        </>
      ) : paso === 2 ? (
        <>
          <p>{t('Si puede, agregue hasta 3 fotos de lo que pasa. Si no, siga adelante.')}</p>
          <FotosMensaje id="nueva-fotos" fotos={fotos} onCambio={setFotos} procesando={procesando} onProcesando={setProcesando} />
        </>
      ) : (
        <>
          <CampoEleccion
            id="nueva-urgencia"
            etiqueta={t('¿Qué tan pronto necesita ayuda?')}
            modo="una"
            obligatorio
            opciones={[
              { valor: 'normal', etiqueta: t('Puede esperar') },
              { valor: 'urgente', etiqueta: t('Es urgente') },
            ]}
            valor={urgencia}
            onCambio={(v) => cambiar({ urgencia: v as UrgenciaCaso })}
          />
          <div>
            <p role="status" className="font-bold empty:hidden">
              {urgencia !== 'urgente' ? null : contacto ? t('Envíelo y llame también por teléfono.') : t('Envíelo y llame también a su contacto en Grupo Murlota.')}
            </p>
            {urgencia === 'urgente' && contacto ? <EnlaceTelefono contacto={contacto} /> : null}
          </div>
          <p>{t('Le respondemos en horario de oficina.')}</p>
        </>
      )}
    </PasoCaptura>
  )
}

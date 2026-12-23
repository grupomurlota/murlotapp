import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Aviso } from '../../../components/Aviso'
import { Boton, EnlaceBoton } from '../../../components/Boton'
import { CampoEleccion } from '../../../components/CampoEleccion'
import { CampoTexto } from '../../../components/CampoTexto'
import { CapturaFoto } from '../../../components/CapturaFoto'
import { EstadoVacio } from '../../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../../components/FilaLista'
import { Huevo } from '../../../components/Huevo'
import { Icono } from '../../../components/Icono'
import { Insignia } from '../../../components/Insignia'
import { Seccion } from '../../../components/Seccion'
import { encolarMovimientoCaja, useCajaLocal } from '../../../lib/offline/cajaChica'
import type { EnvioCola, PayloadCajaLocal } from '../../../lib/offline/db'
import { useEnLinea } from '../../../lib/offline/useEnLinea'
import { aNumero } from '../../../lib/routines/calcular'
import { tieneAlgunRol } from '../../../lib/supabase/roles'
import { useSesion } from '../../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../../lib/supabase/tipos'
import { useSinGuardar } from '../../../lib/useSinGuardar'
import { nuevoId } from '../captura/logica'
import { ROLES_CAJA } from '../permisosCentros'
import { useCatalogoActivo } from '../useCatalogoActivo'
import { fechaCorta, unir } from './textos'

/** SUPUESTO: categorías provisionales de R-17 hasta tener el catálogo de Administración. */
const CATEGORIAS = [
  { valor: 'alimento_insumos', etiqueta: 'Alimento e insumos' },
  { valor: 'combustible', etiqueta: 'Combustible' },
  { valor: 'mantenimiento', etiqueta: 'Mantenimiento' },
  { valor: 'servicios', etiqueta: 'Servicios' },
  { valor: 'limpieza', etiqueta: 'Limpieza' },
  { valor: 'papeleria', etiqueta: 'Papelería' },
  { valor: 'reposicion', etiqueta: 'Reposición de caja' },
  { valor: 'otro', etiqueta: 'Otro' },
]
const NOMBRE_CATEGORIA = Object.fromEntries(CATEGORIAS.map((c) => [c.valor, c.etiqueta]))

const pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })

interface MovimientoServidor {
  id: string
  fecha: string
  concepto: string
  categoria: string
  tipo: string
  monto: number | string
}

/**
 * Caja chica (RF-CEN-14): formulario propio que guarda en el celular y manda a
 * `finanzas.movimientos_caja` (nunca a capturas). El comprobante es obligatorio. «Mis movimientos»
 * muestra solo lo tuyo (la base no deja ver más); sin totales: los ven Dirección y Administración.
 */
export function PaginaCajaChica() {
  const { centro, aviso } = useCatalogoActivo()
  const { cliente, roles, sesion, persona } = useSesion()
  const enLinea = useEnLinea()
  const autorId = sesion?.user?.id ?? persona?.id ?? null
  const locales = useCajaLocal(centro?.id ?? null, autorId)
  const base = useId()
  const [id, setId] = useState(nuevoId)
  const [fecha, setFecha] = useState(fechaHoyMexico)
  const [tipo, setTipo] = useState<'gasto' | 'ingreso'>('gasto')
  const [concepto, setConcepto] = useState('')
  const [categoria, setCategoria] = useState('')
  const [monto, setMonto] = useState('')
  const [fotoId, setFotoId] = useState<string | null>(null)
  const [intentado, setIntentado] = useState(false)
  // Hay algo escrito o fotografiado que todavía no se guarda en el celular.
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)
  const [guardando, setGuardando] = useState(false)
  // Lo último que se guardó: mientras exista, la confirmación ocupa el lugar del formulario.
  const [guardado, setGuardado] = useState<{ id: string; concepto: string } | null>(null)
  const tituloFormulario = useRef<HTMLHeadingElement>(null)
  const registrandoOtro = useRef(false)
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null)
  const [delServidor, setDelServidor] = useState<MovimientoServidor[] | null>(null)
  const [falloLectura, setFalloLectura] = useState(false)

  // «Registrar otro» desaparece al tocarlo: el foco pasa al título del formulario.
  useEffect(() => {
    if (guardado || !registrandoOtro.current) return
    registrandoOtro.current = false
    enfocarArriba(tituloFormulario.current)
  }, [guardado])

  // Al confirmarse un envío se vuelve a leer: el celular ya borró su monto y lo tiene el servidor.
  const enviados = locales.filter((l) => l.estado === 'enviado').length
  useEffect(() => {
    if (!cliente || !enLinea || !centro) return
    let activo = true
    cliente
      .schema('finanzas')
      .from('movimientos_caja')
      .select('id, fecha, concepto, categoria, tipo, monto')
      .eq('centro_id', centro.id)
      .eq('creado_por', autorId ?? '')
      .order('fecha', { ascending: false })
      .limit(30)
      .then(({ data, error }) => {
        if (!activo) return
        setFalloLectura(Boolean(error))
        if (!error) setDelServidor((data ?? []) as MovimientoServidor[])
      })
    return () => {
      activo = false
    }
  }, [cliente, enLinea, centro, autorId, locales.length, enviados])

  if (aviso || !centro) return <>{aviso}</>
  if (!tieneAlgunRol(roles, ROLES_CAJA)) {
    return <EstadoVacio nota="La caja chica la manejan otras personas" detalle="La registran el responsable del centro, campo, logística y Administración." />
  }

  const hoy = fechaHoyMexico()
  const montoNum = aNumero(monto)
  const errores: Record<string, string> = {}
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha > hoy) errores.fecha = 'Elige una fecha de hoy o de días anteriores.'
  if (!concepto.trim()) errores.concepto = 'Escribe en qué se gastó o de dónde entró.'
  if (!categoria) errores.categoria = 'Elige la categoría.'
  if (montoNum === null || montoNum <= 0) errores.monto = 'Escribe el monto (mayor que cero).'
  if (!fotoId) errores.comprobante = 'Falta la foto del comprobante.'
  const ver = (c: string) => (intentado && errores[c] ? [errores[c]] : [])

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    setIntentado(true)
    setErrorGuardar(null)
    const primero = Object.keys(errores)[0]
    if (primero) {
      document.getElementById(`${base}-${primero}`)?.focus()
      return
    }
    setGuardando(true)
    try {
      await encolarMovimientoCaja({ id, centroId: centro.id, fecha, concepto, categoria, tipo, monto: montoNum ?? 0, fotoId: fotoId ?? '', autorId })
      setGuardado({ id, concepto: concepto.trim() })
      setId(nuevoId())
      setConcepto('')
      setCategoria('')
      setMonto('')
      setFotoId(null)
      setIntentado(false)
      setTocado(false)
    } catch {
      setErrorGuardar('No se pudo guardar en tu celular. Inténtalo de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  // Lo ya enviado se muestra con los datos del servidor (el celular borra el monto al enviar).
  const idsServidor = new Set((delServidor ?? []).map((m) => m.id))
  const localesVisibles = locales.filter((l) => !(l.estado === 'enviado' && idsServidor.has(l.id)))
  const idsLocales = new Set(localesVisibles.map((l) => l.id))
  const delServidorSolo = (delServidor ?? []).filter((m) => !idsLocales.has(m.id))

  const notaServidor = delServidor
    ? null
    : !enLinea
      ? 'Con señal verás tus movimientos enviados.'
      : falloLectura
        ? 'No pudimos leer tus movimientos enviados. Revisa tu señal.'
        : 'Buscando tus movimientos enviados…'
  const hayMovimientos = localesVisibles.length > 0 || delServidorSolo.length > 0

  return (
    <div className="flex flex-col gap-8">
      {guardado ? (
        <MovimientoGuardado
          concepto={guardado.concepto}
          envio={locales.find((l) => l.id === guardado.id) ?? null}
          enLinea={enLinea}
          alRegistrarOtro={() => {
            registrandoOtro.current = true
            setGuardado(null)
          }}
        />
      ) : (
        <form noValidate onSubmit={(e) => void guardar(e)} onChange={() => setTocado(true)} className="flex flex-col gap-6">
          <h2 ref={tituloFormulario} tabIndex={-1} className="text-2xl focus:outline-none">
            Nuevo movimiento
          </h2>
          <CampoEleccion
            id={`${base}-tipo`}
            etiqueta="Tipo"
            modo="una"
            obligatorio
            enLinea
            opciones={[
              { valor: 'gasto', etiqueta: 'Gasto' },
              { valor: 'ingreso', etiqueta: 'Ingreso' },
            ]}
            valor={tipo}
            onCambio={(v) => setTipo((Array.isArray(v) ? v[0] : v) === 'ingreso' ? 'ingreso' : 'gasto')}
          />
          <CampoTexto id={`${base}-fecha`} etiqueta="Fecha" tipo="fecha" obligatorio max={hoy} valor={fecha} onCambio={setFecha} errores={ver('fecha')} />
          <CampoTexto
            id={`${base}-concepto`}
            etiqueta="Concepto"
            obligatorio
            ayuda={tipo === 'gasto' ? 'En qué se gastó.' : 'De dónde entró.'}
            valor={concepto}
            onCambio={setConcepto}
            errores={ver('concepto')}
          />
          <CampoEleccion
            id={`${base}-categoria`}
            etiqueta="Categoría"
            modo="una"
            obligatorio
            opciones={CATEGORIAS}
            valor={categoria}
            onCambio={(v) => setCategoria(Array.isArray(v) ? (v[0] ?? '') : v)}
            errores={ver('categoria')}
          />
          <CampoTexto
            id={`${base}-monto`}
            etiqueta="Monto"
            tipo="monto"
            obligatorio
            ayuda="En pesos, con centavos si los hay."
            valor={monto}
            onCambio={setMonto}
            errores={ver('monto')}
          />
          <CapturaFoto
            id={`${base}-comprobante`}
            etiqueta="Foto del comprobante"
            guia="Que se lean la fecha, el concepto y el total del ticket o la nota."
            obligatorio
            fotoId={fotoId}
            onCambio={setFotoId}
            datos={{ centroId: centro.id, tomadaPor: autorId, campoId: 'comprobante' }}
            errores={ver('comprobante')}
          />
          {errorGuardar ? <Aviso tipo="error" tamano="captura" titulo={errorGuardar} /> : null}
          <div className="flex flex-col gap-2">
            <Boton type="submit" tamano="captura" ancho ocupado={guardando} textoOcupado="Guardando…">
              Guardar movimiento
            </Boton>
            <p className="text-base text-tinta-2">Se guarda en tu celular y se envía en cuanto haya señal. Solo lo ven tú, Administración y Dirección.</p>
          </div>
        </form>
      )}

      <Seccion titulo="Mis movimientos">
        {hayMovimientos ? (
          <ListaFilas>
            {localesVisibles.map((l) => {
              const m = (l.payload as PayloadCajaLocal).movimiento
              return (
                <FilaLista
                  key={l.id}
                  titulo={m.concepto}
                  detalle={unir(NOMBRE_CATEGORIA[m.categoria] ?? m.categoria, fechaCorta(m.fecha))}
                  masDetalle={<EstadoEnvio envio={l} />}
                  valor={typeof m.monto === 'number' ? conSigno(m.tipo, m.monto) : undefined}
                />
              )
            })}
            {delServidorSolo.map((m) => (
              <FilaLista
                key={m.id}
                titulo={m.concepto}
                detalle={unir(NOMBRE_CATEGORIA[m.categoria] ?? m.categoria, fechaCorta(m.fecha))}
                valor={conSigno(m.tipo, Number(m.monto))}
              />
            ))}
          </ListaFilas>
        ) : null}
        {notaServidor || !hayMovimientos ? <p className="text-base text-tinta-2">{notaServidor ?? 'Aún no registras movimientos.'}</p> : null}
      </Seccion>
    </div>
  )
}

/** Los dos títulos van al inicio de la página: se sube hasta arriba para que la franja fija no tape nada. */
function enfocarArriba(titulo: HTMLElement | null) {
  titulo?.focus({ preventScroll: true })
  window.scrollTo(0, 0)
}

function conSigno(tipo: string, monto: number): string {
  return `${tipo === 'ingreso' ? '+' : '−'}${pesos.format(monto)}`
}

function EstadoEnvio({ envio: l }: { envio: EnvioCola }) {
  return (
    <>
      <span className="block">
        {l.estado === 'enviado' ? (
          <Insignia estado="enviado" texto="Enviado" />
        ) : l.estado === 'error' ? (
          <Insignia estado="alerta" texto="No se pudo enviar" />
        ) : (
          <Insignia estado="pendiente" texto="Por enviar" />
        )}
      </span>
      {l.estado === 'error' && l.ultimoError ? <span className="block text-tinta">{l.ultimoError}</span> : null}
    </>
  )
}

interface PropsGuardado {
  concepto: string
  /** Cómo va en la cola del celular (nulo mientras se lee). */
  envio: EnvioCola | null
  enLinea: boolean
  alRegistrarOtro: () => void
}

/**
 * Toma el lugar del formulario al guardar: antes el aviso quedaba arriba, fuera de la vista, y parecía
 * que los datos se habían borrado. «Enviado» solo cuando el servidor confirmó.
 */
function MovimientoGuardado({ concepto, envio, enLinea, alRegistrarOtro }: PropsGuardado) {
  const titulo = useRef<HTMLHeadingElement>(null)
  useEffect(() => enfocarArriba(titulo.current), [])
  const enviado = envio?.estado === 'enviado'
  const conError = envio?.estado === 'error'
  const espera = !enLinea || Boolean(envio && (envio.intentos > 0 || envio.ultimoError))
  return (
    <section aria-labelledby="titulo-guardado" className="flex flex-col items-start gap-4">
      <Huevo estado={enviado ? 'enviado' : conError ? 'alerta' : 'por_enviar'} className="size-16" />
      <div className="flex flex-col gap-1">
        <h2 id="titulo-guardado" ref={titulo} tabIndex={-1} className="text-3xl focus:outline-none">
          {enviado ? 'Enviado' : 'Guardado en tu celular'}
        </h2>
        <p className="text-lg font-bold wrap-anywhere">{concepto}</p>
        <p role="status" className="text-lg leading-snug">
          {enviado
            ? 'El movimiento ya se recibió.'
            : conError
              ? 'Hubo un problema al enviarlo. No se pierde: revísalo en Por enviar.'
              : espera
                ? 'Se enviará solo cuando haya señal.'
                : 'Se está enviando.'}
        </p>
      </div>
      <Boton tamano="captura" ancho onClick={alRegistrarOtro}>
        <Icono nombre="sumar" className="size-6" />
        Registrar otro
      </Boton>
      {conError ? (
        <EnlaceBoton to="/centros/pendientes" variante="secundario" tamano="captura" ancho>
          Ver lo que falta por enviar
        </EnlaceBoton>
      ) : null}
    </section>
  )
}

import { useEffect, useId, useState, type FormEvent } from 'react'
import { Boton } from '../../../components/Boton'
import { CampoEleccion } from '../../../components/CampoEleccion'
import { CapturaFoto } from '../../../components/CapturaFoto'
import { EstadoVacio } from '../../../components/EstadoVacio'
import { Icono } from '../../../components/Icono'
import { Insignia } from '../../../components/Insignia'
import { MensajeCampo } from '../../../components/MensajeCampo'
import { Tarjeta } from '../../../components/Tarjeta'
import { fechaCorta } from '../../../lib/dominio/fechas'
import { encolarMovimientoCaja, useCajaLocal } from '../../../lib/offline/cajaChica'
import type { PayloadCajaLocal } from '../../../lib/offline/db'
import { useEnLinea } from '../../../lib/offline/useEnLinea'
import { aNumero } from '../../../lib/routines/calcular'
import { tieneAlgunRol } from '../../../lib/supabase/roles'
import { useSesion } from '../../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../../lib/supabase/tipos'
import { useSinGuardar } from '../../../lib/useSinGuardar'
import { nuevoId } from '../captura/logica'
import { ROLES_CAJA } from '../permisosCentros'
import { useCatalogoActivo } from '../useCatalogoActivo'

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
  const [guardado, setGuardado] = useState<'sin_senal' | 'enviando' | null>(null)
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null)
  const [delServidor, setDelServidor] = useState<MovimientoServidor[] | null>(null)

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
        if (activo && !error) setDelServidor((data ?? []) as MovimientoServidor[])
      })
    return () => {
      activo = false
    }
  }, [cliente, enLinea, centro, autorId, locales.length])

  if (aviso || !centro) return <>{aviso}</>
  if (!tieneAlgunRol(roles, ROLES_CAJA)) return <EstadoVacio nota="La caja chica la manejan el responsable, campo, logística y Administración" />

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
    try {
      await encolarMovimientoCaja({ id, centroId: centro.id, fecha, concepto, categoria, tipo, monto: montoNum ?? 0, fotoId: fotoId ?? '', autorId })
      setGuardado(enLinea ? 'enviando' : 'sin_senal')
      setId(nuevoId())
      setConcepto('')
      setCategoria('')
      setMonto('')
      setFotoId(null)
      setIntentado(false)
      setTocado(false)
    } catch {
      setErrorGuardar('No se pudo guardar en tu celular. Inténtalo de nuevo.')
    }
  }

  // Lo ya enviado se muestra con los datos del servidor (el celular borra el monto al enviar).
  const idsServidor = new Set((delServidor ?? []).map((m) => m.id))
  const localesVisibles = locales.filter((l) => !(l.estado === 'enviado' && idsServidor.has(l.id)))
  const idsLocales = new Set(localesVisibles.map((l) => l.id))
  const delServidorSolo = (delServidor ?? []).filter((m) => !idsLocales.has(m.id))

  return (
    <div className="flex flex-col gap-4">
      {guardado ? (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-verde-huevo p-3 text-base font-semibold text-tinta">
          <Icono nombre="completo" className="size-6 shrink-0" />
          {guardado === 'sin_senal' ? 'Guardado en tu celular. Se enviará solo cuando haya señal.' : 'Guardado. Se está enviando.'}
        </p>
      ) : null}
      <form noValidate onSubmit={(e) => void guardar(e)} onChange={() => setTocado(true)} className="flex flex-col gap-5">
        <h2 className="font-titulo text-2xl font-semibold">Nuevo movimiento</h2>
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
        <div className="flex flex-col gap-2">
          <label htmlFor={`${base}-fecha`} className="text-xl font-semibold">
            Fecha
          </label>
          <input
            id={`${base}-fecha`}
            type="date"
            max={hoy}
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            aria-invalid={ver('fecha').length > 0 || undefined}
            aria-describedby={`${base}-fecha-error`}
            className="min-h-14 rounded-xl border-2 border-tinta-2 bg-white px-4 text-lg"
          />
          <MensajeCampo id={`${base}-fecha-error`} tipo="error" mensajes={ver('fecha')} />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor={`${base}-concepto`} className="text-xl font-semibold">
            Concepto
          </label>
          <input
            id={`${base}-concepto`}
            type="text"
            value={concepto}
            onChange={(e) => setConcepto(e.target.value)}
            aria-invalid={ver('concepto').length > 0 || undefined}
            aria-describedby={`${base}-concepto-error`}
            className={`min-h-14 rounded-xl border-2 bg-white px-4 text-lg ${ver('concepto').length ? 'border-granate' : 'border-tinta-2'}`}
          />
          <MensajeCampo id={`${base}-concepto-error`} tipo="error" mensajes={ver('concepto')} />
        </div>
        <CampoEleccion id={`${base}-categoria`} etiqueta="Categoría" modo="una" obligatorio enLinea opciones={CATEGORIAS} valor={categoria} onCambio={(v) => setCategoria(Array.isArray(v) ? (v[0] ?? '') : v)} errores={ver('categoria')} />
        <div className="flex flex-col gap-2">
          <label htmlFor={`${base}-monto`} className="text-xl font-semibold">
            Monto
          </label>
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="text-2xl font-semibold">
              $
            </span>
            <input
              id={`${base}-monto`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              aria-invalid={ver('monto').length > 0 || undefined}
              aria-describedby={`${base}-monto-ayuda ${base}-monto-error`}
              className={`min-h-14 w-full rounded-xl border-2 bg-white px-4 font-titulo text-2xl ${ver('monto').length ? 'border-granate' : 'border-tinta-2'}`}
            />
          </div>
          <p id={`${base}-monto-ayuda`} className="text-lg text-tinta-2">
            En pesos, con centavos si los hay (por ejemplo 125.50).
          </p>
          <MensajeCampo id={`${base}-monto-error`} tipo="error" mensajes={ver('monto')} />
        </div>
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
        {errorGuardar ? <MensajeCampo id={`${base}-guardar`} tipo="error" mensajes={[errorGuardar]} /> : null}
        <Boton type="submit" tamano="captura" ancho>
          <Icono nombre="enviado" className="size-6" />
          Guardar movimiento
        </Boton>
        <p className="text-base text-tinta-2">Se guarda en tu celular y se envía en cuanto haya señal. Solo lo ven tú, Administración y Dirección.</p>
      </form>

      <Tarjeta titulo="Mis movimientos">
        {localesVisibles.length === 0 && delServidorSolo.length === 0 ? (
          <p className="text-base text-tinta-2">{enLinea || delServidor ? 'Aún no registras movimientos.' : 'Con señal verás tus movimientos enviados.'}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-costal">
            {localesVisibles.map((l) => {
              const m = (l.payload as PayloadCajaLocal).movimiento
              return (
                <li key={l.id} className="flex flex-col gap-1 py-2 text-base">
                  <span className="flex flex-wrap justify-between gap-2">
                    <span className="font-semibold">{m.concepto}</span>
                    <span>{typeof m.monto === 'number' ? `${m.tipo === 'ingreso' ? '+' : '−'}${pesos.format(m.monto)}` : ''}</span>
                  </span>
                  <span className="flex flex-wrap items-center justify-between gap-2 text-tinta-2">
                    {NOMBRE_CATEGORIA[m.categoria] ?? m.categoria} · {fechaCorta(m.fecha)}
                    {l.estado === 'enviado' ? (
                      <Insignia estado="enviado" texto="Enviado" />
                    ) : l.estado === 'error' ? (
                      <Insignia estado="alerta" texto="No se pudo enviar" />
                    ) : (
                      <Insignia estado="pendiente" texto="Por enviar" />
                    )}
                  </span>
                  {l.estado === 'error' && l.ultimoError ? <span className="text-granate">{l.ultimoError}</span> : null}
                </li>
              )
            })}
            {delServidorSolo.map((m) => (
              <li key={m.id} className="flex flex-col gap-1 py-2 text-base">
                <span className="flex flex-wrap justify-between gap-2">
                  <span className="font-semibold">{m.concepto}</span>
                  <span>
                    {m.tipo === 'ingreso' ? '+' : '−'}
                    {pesos.format(Number(m.monto))}
                  </span>
                </span>
                <span className="text-tinta-2">
                  {NOMBRE_CATEGORIA[m.categoria] ?? m.categoria} · {fechaCorta(m.fecha)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>
    </div>
  )
}

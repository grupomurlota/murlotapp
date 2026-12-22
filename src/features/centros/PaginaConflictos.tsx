import { useCallback, useEffect, useState } from 'react'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import type { CatalogoCentro } from '../../lib/offline/cache'
import { idDispositivo } from '../../lib/offline/sincronizar'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { cuandoFue } from './formatoHora'
import { useCatalogoActivo } from './useCatalogoActivo'

/** Fila de `conflictos_sincronizacion` (migración 0006). */
interface Conflicto {
  id: string
  captura_id: string
  centro_id: string
  campo: string
  valor_a: unknown
  valor_b: unknown
  valor_final: unknown
  dispositivo_a: string | null
  dispositivo_b: string | null
  ocurrido_en: string
  revisado_por: string | null
  revisado_en: string | null
}

interface CapturaResumen {
  id: string
  plantilla_id: string
  fecha: string
  area_id: string | null
  parvada_id: string | null
}

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'error' }
  | { tipo: 'listo'; conflictos: Conflicto[]; capturas: Map<string, CapturaResumen> }

/** Campo de la plantilla tal como viene de la caché (solo lo que hace falta para mostrar el valor). */
interface CampoVista {
  id: string
  etiqueta: string
  tipo?: string
  opciones?: unknown
}

/** Ruta de una foto en el bucket evidencias («centro/AAAA-MM/uuid.jpg»). */
const RE_RUTA_FOTO = /^[0-9a-f-]{36}\/.+\.(jpe?g|png|webp)$/i

/**
 * Valor en palabras para el responsable: código de parvada, nombre de área, etiqueta de la opción y
 * «Foto» en lugar de la ruta. Nunca muestra identificadores internos.
 */
function texto(valor: unknown, campo: CampoVista | undefined, catalogo: CatalogoCentro | null): string {
  if (valor === null || valor === undefined || valor === '') return '(vacío)'
  if (typeof valor === 'number') return new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(valor)
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No'
  if (Array.isArray(valor)) return valor.map((v) => texto(v, campo, catalogo)).join(', ')
  if (typeof valor === 'string') {
    if (campo?.tipo === 'foto' || RE_RUTA_FOTO.test(valor)) return 'Foto'
    if (campo?.tipo === 'parvada') return catalogo?.parvadas.find((p) => p.id === valor)?.codigo ?? 'Otra parvada'
    if (campo?.tipo === 'area') return catalogo?.areas.find((a) => a.id === valor)?.nombre ?? 'Otra área'
    if (Array.isArray(campo?.opciones)) {
      for (const o of campo.opciones as unknown[]) {
        if (o && typeof o === 'object' && (o as { valor?: unknown }).valor === valor) {
          const etiqueta = (o as { etiqueta?: unknown }).etiqueta
          if (typeof etiqueta === 'string') return etiqueta
        }
      }
    }
    return valor
  }
  if (typeof valor === 'object' && typeof (valor as { etiqueta?: unknown }).etiqueta === 'string') {
    return (valor as { etiqueta: string }).etiqueta
  }
  return '(otro valor)'
}

/**
 * De qué celular llegó cada valor, en palabras. SUPUESTO: el identificador del celular es un UUID que
 * no le dice nada al responsable; solo se distingue «este celular» de «otro celular».
 */
function textoCelular(dispositivo: string | null): string {
  if (!dispositivo) return ''
  return dispositivo === idDispositivo() ? ' (este celular)' : ' (otro celular)'
}

function mismo(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Choques de datos (RF-CEN-05): cuando dos celulares editaron lo mismo sin señal, gana el último
 * cambio por campo y aquí queda constancia para el responsable del centro o el MVZ, que lo marca
 * revisado. Necesita señal (se lee del servidor); la base decide quién los ve y quién los marca.
 */
export function PaginaConflictos() {
  const { cliente, persona, sesion } = useSesion()
  const { centro, catalogo, aviso } = useCatalogoActivo()
  const enLinea = useEnLinea()
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const [intento, setIntento] = useState(0)
  const [marcando, setMarcando] = useState<string | null>(null)
  const [errorMarcar, setErrorMarcar] = useState<string | null>(null)
  const centroId = centro?.id ?? null

  useEffect(() => {
    if (!cliente || !centroId) return
    let activo = true
    const cargar = async () => {
      const { data, error } = await cliente
        .from('conflictos_sincronizacion')
        .select('*')
        .eq('centro_id', centroId)
        .order('ocurrido_en', { ascending: false })
        .limit(100)
      if (error) throw error
      const conflictos = (data ?? []) as Conflicto[]
      const ids = [...new Set(conflictos.map((c) => c.captura_id))]
      const capturas = new Map<string, CapturaResumen>()
      if (ids.length > 0) {
        const r = await cliente.from('capturas').select('id, plantilla_id, fecha, area_id, parvada_id').in('id', ids)
        // Si no se pueden leer las capturas, se muestran los choques sin el nombre de la rutina.
        for (const c of (r.data ?? []) as CapturaResumen[]) capturas.set(c.id, c)
      }
      return { conflictos, capturas }
    }
    cargar()
      .then(({ conflictos, capturas }) => {
        if (activo) setEstado({ tipo: 'listo', conflictos, capturas })
      })
      .catch(() => {
        if (activo) setEstado({ tipo: 'error' })
      })
    return () => {
      activo = false
    }
  }, [cliente, centroId, intento, enLinea])

  const recargar = useCallback(() => {
    setEstado({ tipo: 'cargando' })
    setIntento((n) => n + 1)
  }, [])

  if (aviso || !centro) return <>{aviso}</>

  const marcarRevisado = async (conflicto: Conflicto) => {
    if (!cliente || marcando) return
    setMarcando(conflicto.id)
    setErrorMarcar(null)
    const revisadoEn = new Date().toISOString()
    const revisadoPor = persona?.id ?? sesion?.user.id ?? null
    const { data, error } = await cliente
      .from('conflictos_sincronizacion')
      .update({ revisado_en: revisadoEn, revisado_por: revisadoPor })
      .eq('id', conflicto.id)
      .select('id')
    setMarcando(null)
    // Sin filas de vuelta: la base no dejó cambiarlo (permisos por fila).
    if (error || !Array.isArray(data) || data.length === 0) {
      if (import.meta.env.DEV && error) console.warn('No se pudo marcar el choque como revisado', error)
      setErrorMarcar(enLinea ? 'No se pudo marcar como revisado. Inténtalo otra vez.' : 'Necesitas señal para marcarlo como revisado.')
      return
    }
    setEstado((prev) =>
      prev.tipo === 'listo'
        ? {
            ...prev,
            conflictos: prev.conflictos.map((c) => (c.id === conflicto.id ? { ...c, revisado_en: revisadoEn, revisado_por: revisadoPor } : c)),
          }
        : prev,
    )
  }

  if (estado.tipo === 'cargando') return <Cargando texto="Buscando choques de datos…" />
  if (estado.tipo === 'error') {
    // Un error no es un estado vacío: se dice qué pasó y qué hacer, con el estilo normal (docs/05).
    return (
      <div className="flex flex-col gap-4 text-lg">
        <div role="alert" className="flex items-start gap-3 rounded-xl border-2 border-granate bg-costal p-4 text-granate">
          <Icono nombre={enLinea ? 'error' : 'sinSenal'} className="mt-0.5 size-6 shrink-0" />
          <div className="flex flex-col gap-1">
            <p className="font-semibold">
              {enLinea ? 'No pudimos leer los choques de datos.' : 'Necesitas señal para ver los choques de datos.'}
            </p>
            <p className="text-tinta">Se guardan en el servidor, no en tu celular. Toca Reintentar cuando tengas señal.</p>
          </div>
        </div>
        <Boton tamano="captura" ancho onClick={recargar}>
          <Icono nombre="reintentar" className="size-6" />
          Reintentar
        </Boton>
      </div>
    )
  }

  const { conflictos, capturas } = estado
  if (conflictos.length === 0) {
    return <EstadoVacio nota="Sin choques de datos" detalle="Cuando dos celulares cambien el mismo dato sin señal, lo verás aquí." />
  }

  const nombreRutina = (capturaId: string): string => {
    const c = capturas.get(capturaId)
    const p = c ? catalogo?.plantillas.find((x) => x.id === c.plantilla_id) : undefined
    return p ? `${p.nombre} (${p.codigo})` : 'Captura'
  }
  const lugarDe = (capturaId: string): string | null => {
    const c = capturas.get(capturaId)
    if (!c) return null
    const parvada = c.parvada_id ? catalogo?.parvadas.find((p) => p.id === c.parvada_id)?.codigo : null
    const area = c.area_id ? catalogo?.areas.find((a) => a.id === c.area_id)?.nombre : null
    return [parvada, area].filter(Boolean).join(' · ') || null
  }
  const campoDe = (capturaId: string, campo: string): CampoVista | undefined => {
    const c = capturas.get(capturaId)
    const p = c ? catalogo?.plantillas.find((x) => x.id === c.plantilla_id) : undefined
    return p?.campos.find((x) => x.id === campo) as CampoVista | undefined
  }
  const etiquetaCampo = (capturaId: string, campo: string): string => campoDe(capturaId, campo)?.etiqueta ?? campo.replaceAll('_', ' ')
  const sinRevisar = conflictos.filter((c) => !c.revisado_en).length

  return (
    <div className="flex flex-col gap-4 text-lg">
      <p>
        Cuando dos celulares cambian el mismo dato sin señal, se queda el cambio más reciente. Revisa que el valor que quedó sea el
        correcto.
      </p>
      <p className="font-semibold">{sinRevisar === 1 ? '1 choque sin revisar' : `${sinRevisar} choques sin revisar`}</p>
      {errorMarcar ? (
        <p role="alert" className="rounded-xl border-2 border-granate bg-costal p-3 font-semibold text-granate">
          {errorMarcar}
        </p>
      ) : null}
      <ul className="flex flex-col gap-3">
        {conflictos.map((c) => {
          const quedoA = mismo(c.valor_final, c.valor_a)
          const quedoB = mismo(c.valor_final, c.valor_b)
          const lugar = lugarDe(c.captura_id)
          const campo = campoDe(c.captura_id, c.campo)
          return (
            <li key={c.id}>
              <article className="flex flex-col gap-3 rounded-2xl bg-pulpa p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h2 className="font-titulo text-xl font-semibold leading-tight">{etiquetaCampo(c.captura_id, c.campo)}</h2>
                    <p className="text-base text-tinta-2">{[nombreRutina(c.captura_id), lugar].filter(Boolean).join(' · ')}</p>
                  </div>
                  {c.revisado_en ? <Insignia estado="completo" texto="Revisado" /> : <Insignia estado="pendiente" texto="Sin revisar" />}
                </div>
                <dl className="grid grid-cols-1 gap-2">
                  <div className="rounded-xl bg-costal p-3">
                    <dt className="text-base text-tinta-2">Lo que había{textoCelular(c.dispositivo_a)}</dt>
                    <dd className="font-semibold">
                      {texto(c.valor_a, campo, catalogo)}
                      {quedoA ? <span className="ml-2 inline-flex items-center gap-1 text-verde-texto"><Icono nombre="completo" className="size-5" />Quedó este</span> : null}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-costal p-3">
                    <dt className="text-base text-tinta-2">Lo que llegó{textoCelular(c.dispositivo_b)}</dt>
                    <dd className="font-semibold">
                      {texto(c.valor_b, campo, catalogo)}
                      {quedoB && !quedoA ? <span className="ml-2 inline-flex items-center gap-1 text-verde-texto"><Icono nombre="completo" className="size-5" />Quedó este</span> : null}
                    </dd>
                  </div>
                  {!quedoA && !quedoB ? (
                    <div className="rounded-xl bg-costal p-3">
                      <dt className="text-base text-tinta-2">Quedó</dt>
                      <dd className="font-semibold">{texto(c.valor_final, campo, catalogo)}</dd>
                    </div>
                  ) : null}
                </dl>
                <p className="text-base text-tinta-2">Ocurrió {cuandoFue(c.ocurrido_en)}</p>
                {c.revisado_en ? (
                  <p className="inline-flex items-center gap-2 text-base text-verde-texto">
                    <Icono nombre="completo" className="size-5" />
                    Revisado {cuandoFue(c.revisado_en)}
                  </p>
                ) : (
                  <Boton tamano="captura" variante="secundario" ancho disabled={marcando === c.id} onClick={() => marcarRevisado(c)}>
                    <Icono nombre="completo" className="size-6" />
                    {marcando === c.id ? 'Guardando…' : 'Marcar revisado'}
                  </Boton>
                )}
              </article>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

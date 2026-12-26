import { useCallback, useEffect, useRef, useState } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { Icono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { SinCortar } from '../../components/SinCortar'
import { plantillaPorId, type CatalogoCentro } from '../../lib/offline/cache'
import { useOperacionCentro } from '../../lib/offline/operacion'
import { idDispositivo } from '../../lib/offline/sincronizar'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico, type CentroResumen } from '../../lib/supabase/tipos'
import { DatosPorRevisar } from './DatosPorRevisar'
import { cuandoFue } from './formatoHora'
import { ROLES_CONFLICTOS } from './permisosCentros'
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
  unidad?: string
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
    if (campo?.tipo === 'centro') return 'Otro centro'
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

/** Las plantillas traen la unidad en plural; con 1 se dice en singular. Las demás (kg, L, %) no cambian. */
const UNA: Record<string, string> = { aves: 'ave', huevos: 'huevo', piezas: 'pieza', frascos: 'frasco' }

/** El valor con su unidad («4 aves», «1 ave»), si es un número. */
function conUnidad(valor: unknown, campo: CampoVista | undefined, catalogo: CatalogoCentro | null): string {
  const t = texto(valor, campo, catalogo)
  if (typeof valor !== 'number' || !campo?.unidad) return t
  return `${t} ${valor === 1 ? (UNA[campo.unidad] ?? campo.unidad) : campo.unidad}`
}

/**
 * De qué celular llegó cada valor, en palabras. SUPUESTO: el identificador del celular es un UUID que
 * no le dice nada al responsable; solo se distingue «este celular» de «otro celular».
 */
function textoCelular(dispositivo: string | null, elOtro: string | null): string {
  const este = idDispositivo()
  // Si ninguno es este celular, «otro celular» en los dos no ayuda a distinguirlos.
  if (!dispositivo || (dispositivo !== este && elOtro !== este)) return ''
  return dispositivo === este ? ' (este celular)' : ' (otro celular)'
}

function mismo(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Datos por revisar: arriba, los números que se repiten o que no cuadran (RF-CEN-07), que se ven sin señal; abajo, los
 * choques entre celulares, para quien los revisa.
 */
export function PaginaConflictos() {
  const { centro, catalogo, operacion, aviso } = useCatalogoActivo()
  const { roles } = useSesion()
  // Con señal, la refresca en segundo plano.
  const descarga = useOperacionCentro(centro?.id ?? null, fechaHoyMexico())
  if (aviso || !centro) return <>{aviso}</>
  return (
    <div className="flex flex-col gap-8">
      <DatosPorRevisar operacion={operacion} descarga={descarga} />
      {tieneAlgunRol(roles, ROLES_CONFLICTOS) ? (
        <Seccion titulo="Datos distintos">
          <DatosDistintos centro={centro} catalogo={catalogo} />
        </Seccion>
      ) : null}
    </div>
  )
}

/**
 * Datos distintos (choques, RF-CEN-05): cuando dos celulares editaron lo mismo sin señal, gana el último
 * cambio por campo y aquí queda constancia para el responsable del centro o el MVZ, que lo marca
 * revisado. Necesita señal (se lee del servidor); la base decide quién los ve y quién los marca.
 */
function DatosDistintos({ centro, catalogo }: { centro: CentroResumen; catalogo: CatalogoCentro | null }) {
  const { cliente, persona, sesion } = useSesion()
  const enLinea = useEnLinea()
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const [intento, setIntento] = useState(0)
  const [marcando, setMarcando] = useState<string | null>(null)
  const [errorMarcar, setErrorMarcar] = useState<string | null>(null)
  const centroId = centro.id
  const titulos = useRef(new Map<string, HTMLElement>())

  useEffect(() => {
    if (!cliente) return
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
      // Lo que falta revisar va primero. Se ordena al cargar: al marcar uno, no brinca de lugar.
      conflictos.sort((a, b) => Number(Boolean(a.revisado_en)) - Number(Boolean(b.revisado_en)))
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
      setErrorMarcar(enLinea ? 'No se pudo marcar como revisado. Inténtalo de nuevo.' : 'Necesitas señal para marcarlo como revisado.')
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
    // El botón desaparece: el foco pasa al título del dato que se acaba de revisar.
    titulos.current.get(conflicto.id)?.focus({ preventScroll: true })
  }

  if (estado.tipo === 'cargando') return <Cargando texto="Buscando datos distintos…" />
  if (estado.tipo === 'error') {
    // Un error no es un estado vacío: se dice qué pasó y qué hacer, con el estilo normal (docs/05).
    return (
      <div className="flex flex-col gap-4">
        <Aviso
          tipo="error"
          tamano="captura"
          icono={enLinea ? undefined : 'sinSenal'}
          titulo={enLinea ? 'No pudimos leer los datos distintos.' : 'Necesitas señal para ver los datos distintos.'}
        >
          No se guardan en tu celular. Toca Reintentar cuando tengas señal.
        </Aviso>
        <Boton variante="secundario" tamano="captura" ancho onClick={recargar}>
          <Icono nombre="reintentar" className="size-6" />
          Reintentar
        </Boton>
      </div>
    )
  }

  const { conflictos, capturas } = estado
  if (conflictos.length === 0) {
    return <p className="text-lg leading-snug">Ninguno. Si dos celulares anotan un dato distinto en la misma captura, lo verás aquí.</p>
  }

  const plantillaDe = (capturaId: string) => {
    const c = capturas.get(capturaId)
    return c && catalogo ? plantillaPorId(catalogo, c.plantilla_id) : null
  }
  const nombreRutina = (capturaId: string): string => plantillaDe(capturaId)?.nombre ?? 'Captura'
  const lugarDe = (capturaId: string): string | null => {
    const c = capturas.get(capturaId)
    if (!c) return null
    const parvada = c.parvada_id ? catalogo?.parvadas.find((p) => p.id === c.parvada_id)?.codigo : null
    const area = c.area_id ? catalogo?.areas.find((a) => a.id === c.area_id)?.nombre : null
    return [parvada, area].filter(Boolean).join(', ') || null
  }
  const campoDe = (capturaId: string, campo: string): CampoVista | undefined =>
    plantillaDe(capturaId)?.campos.find((x) => x.id === campo) as CampoVista | undefined
  const etiquetaCampo = (capturaId: string, campo: string): string => campoDe(capturaId, campo)?.etiqueta ?? campo.replaceAll('_', ' ')
  const sinRevisar = conflictos.filter((c) => !c.revisado_en).length

  return (
    <div className="flex flex-col gap-4 text-lg leading-snug">
      <p>Dos celulares anotaron un dato distinto en la misma captura. Se quedó el que se anotó más tarde: revisa que sea el correcto.</p>
      <p role="status" className="font-titulo text-xl font-extrabold text-noche">
        {sinRevisar === 0 ? 'Ya revisaste estos' : `${sinRevisar} por revisar`}
      </p>
      {errorMarcar ? <Aviso tipo="error" tamano="captura" titulo={errorMarcar} /> : null}
      <ul role="list" className="border-t-4 border-noche">
        {conflictos.map((c) => {
          const quedoA = mismo(c.valor_final, c.valor_a)
          const quedoB = mismo(c.valor_final, c.valor_b)
          const campo = campoDe(c.captura_id, c.campo)
          const valor = (v: unknown) => <SinCortar>{conUnidad(v, campo, catalogo)}</SinCortar>
          const etiqueta = etiquetaCampo(c.captura_id, c.campo)
          const celularA = textoCelular(c.dispositivo_a, c.dispositivo_b)
          const celularB = textoCelular(c.dispositivo_b, c.dispositivo_a)
          return (
            <li key={c.id} className="border-t-2 border-linea first:border-t-0">
              <article className="flex flex-col gap-3 py-4">
                <div>
                  <h3
                    ref={(el) => {
                      if (el) titulos.current.set(c.id, el)
                      else titulos.current.delete(c.id)
                    }}
                    tabIndex={-1}
                    className="scroll-mt-2 text-xl focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta"
                  >
                    {etiqueta}
                  </h3>
                  <p className="text-base text-tinta-2">
                    <SinCortar>{[nombreRutina(c.captura_id), lugarDe(c.captura_id)].filter(Boolean).join(', ')}</SinCortar>
                  </p>
                </div>
                {/* Primero lo que vale hoy, en grande; el otro dato queda como referencia. */}
                <dl className="flex flex-col gap-2">
                  <div>
                    <dt className="text-base text-tinta-2">
                      Quedó{quedoA ? celularA : quedoB ? celularB : ''}
                    </dt>
                    <dd className="font-titulo text-3xl leading-tight font-extrabold wrap-anywhere text-noche">{valor(c.valor_final)}</dd>
                  </div>
                  {quedoA ? null : (
                    <div>
                      <dt className="text-base text-tinta-2">No quedó{celularA}</dt>
                      <dd className="font-semibold wrap-anywhere">{valor(c.valor_a)}</dd>
                    </div>
                  )}
                  {quedoB ? null : (
                    <div>
                      <dt className="text-base text-tinta-2">No quedó{celularB}</dt>
                      <dd className="font-semibold wrap-anywhere">{valor(c.valor_b)}</dd>
                    </div>
                  )}
                </dl>
                <p className="text-base text-tinta-2">Pasó: {cuandoFue(c.ocurrido_en)}</p>
                {c.revisado_en ? (
                  <p className="flex items-start gap-2 text-base text-exito">
                    <Icono nombre="completo" className="mt-0.5 size-5 shrink-0" />
                    <span>
                      <span className="font-bold">Revisado</span> {cuandoFue(c.revisado_en)}
                    </span>
                  </p>
                ) : (
                  <Boton
                    tamano="captura"
                    variante="secundario"
                    ancho
                    ocupado={marcando === c.id}
                    textoOcupado="Guardando…"
                    onClick={() => marcarRevisado(c)}
                  >
                    <Icono nombre="palomita" className="size-6" />
                    Marcar revisado
                    <span className="sr-only">{`: ${etiqueta}`}</span>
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

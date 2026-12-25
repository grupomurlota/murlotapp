import { useMemo, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { Seccion } from '../../components/Seccion'
import { Selector } from '../../components/Selector'
import { enLista, plural } from '../../components/trenteraConteo'
import { fechaCorta } from '../../lib/dominio/fechas'
import {
  INDICADORES,
  cifraDeLaRed,
  compararCentro,
  compararRed,
  csvDelTablero,
  diasDeBitacora,
  fraseDeLaRed,
  nombreDelCsv,
  textoDe,
  type CentroRed,
  type ClaveIndicador,
  type IndicadoresRed,
  type RutinasRed,
  type SemanaRed,
} from '../../lib/mando/tablero'
import { tieneAlgunRol, type RolApp } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { CampoOpciones } from '../admin/Campos'
import { AreasRed } from './AreasRed'
import { CajaChicaRed } from './CajaChicaRed'
import { DatosDeLas } from './DatosDeLas'
import { IndicadoresDeCentro } from './IndicadoresDeCentro'
import { SinCentros } from './SinCentros'
import { TendenciaRed } from './TendenciaRed'
import type { Alerta, DatosEnPantalla, DatosMando } from './useDatosMando'
import { useTablero } from './useTablero'
import { PERIODOS, PERIODO_INICIAL, frasesSinPermiso, noSeMide, opcionesDeSemana, rutinasDeLaRed, textoCorte, veIndicador } from './vistaTablero'

/** Los que leen toda la caja chica (política `movimientos_caja_ver`, 0002). */
const ROLES_VEN_CAJA: readonly RolApp[] = ['direccion', 'administracion']

/** Las seis cifras de la red. Una alerta abierta de esos indicadores marca la cifra del centro. */
const CIFRAS: { clave: ClaveIndicador; alertas: Alerta['indicador'][] }[] = [
  { clave: 'aves', alertas: [] },
  { clave: 'huevo', alertas: [] },
  { clave: 'postura', alertas: ['postura_minima', 'caida_postura'] },
  { clave: 'mortalidad', alertas: ['mortalidad_diaria'] },
  { clave: 'rutinas', alertas: ['falta_captura'] },
  { clave: 'informes', alertas: [] },
]

/** Lo que falta para poder medirlo. No se rellena con estimaciones. */
const SIN_MEDIR = [
  ['Aves comprometidas', 'Falta registrar los pedidos.'],
  ['Consumo contra el estándar', 'Falta la tabla de parámetros por edad.'],
  ['Entregas completas y a tiempo', 'Faltan los pedidos con su fecha.'],
  ['Costo por huevo, por ave y de logística', 'Falta registrar los costos.'],
  ['Sobrevivencia en granjas de clientes y prospectos', 'Falta el módulo de clientes.'],
] as const

/** Mando → Indicadores: cómo va la red por semana (RF-MAN-03, RF-MAN-09). `?corte=2026-12-12&semanas=26`. */
export function TodaLaRed({ mando }: { mando: DatosEnPantalla }) {
  const [parametros, setParametros] = useSearchParams()
  const opciones = opcionesDeSemana(fechaHoyMexico())
  // Por omisión, la última completa: la que va en curso siempre parece peor.
  const corte = opciones.find((o) => o.corte === parametros.get('corte'))?.corte ?? opciones[1]!.corte
  const periodo = PERIODOS.find((p) => String(p) === parametros.get('semanas')) ?? PERIODO_INICIAL
  const tablero = useTablero(corte, periodo)
  const { carga } = mando
  const { lectura } = tablero
  const actualizando = mando.actualizando || tablero.actualizando
  const recargar = () => {
    mando.recargar()
    tablero.recargar()
  }
  const ir = (cambio: { corte?: string; semanas?: string }) => setParametros({ corte, semanas: String(periodo), ...cambio }, { replace: true, preventScrollReset: true })

  // La base todavía no trae estas cifras: queda el detalle por centro, como antes.
  if (lectura.estado === 'no_existe') return <IndicadoresDeCentro mando={mando} codigo={null} />
  if (carga.estado === 'listo' && carga.datos.centros.length === 0 && (lectura.estado !== 'listo' || lectura.red.centros.length === 0)) return <SinCentros />

  const controles = (
    <div className="flex flex-col gap-4 md:flex-row md:flex-wrap md:items-end md:gap-x-8">
      <div className="w-full max-w-md">
        <CampoOpciones id="tablero-semana" etiqueta="Semana" obligatorio value={corte} onChange={(e) => ir({ corte: e.target.value })}>
          {opciones.map((o) => (
            <option key={o.corte} value={o.corte}>
              {o.texto}
            </option>
          ))}
        </CampoOpciones>
      </div>
      <Selector
        etiqueta="Periodo de la tendencia"
        etiquetaVisible
        valor={String(periodo)}
        onCambio={(semanas) => ir({ semanas })}
        opciones={PERIODOS.map((p) => ({ valor: String(p), etiqueta: `${p} semanas` }))}
      />
    </div>
  )
  if (carga.estado === 'error' || lectura.estado === 'error') {
    return (
      <div className="flex flex-col gap-6">
        {controles}
        <Aviso
          tipo="error"
          titulo="No se pudieron leer los indicadores"
          accion={
            <Boton variante="enlace" onClick={recargar} ocupado={actualizando} textoOcupado="Leyendo…">
              Reintentar
            </Boton>
          }
        >
          {carga.estado === 'error' ? carga.mensaje : 'Revisa tu conexión e inténtalo de nuevo.'}
        </Aviso>
      </div>
    )
  }
  if (carga.estado === 'cargando' || lectura.estado === 'cargando') {
    return (
      <div className="flex flex-col gap-6">
        {controles}
        <Cargando texto="Cargando indicadores…" />
      </div>
    )
  }
  return (
    <Tablero key={`${corte}|${periodo}`} datos={carga.datos} lectura={lectura} corte={corte} controles={controles}>
      <DatosDeLas leido={carga.datos.leido} actualizando={actualizando} fallo={mando.fallo || tablero.fallo} alActualizar={recargar} />
    </Tablero>
  )
}

interface PropsTablero {
  datos: DatosMando
  lectura: Extract<ReturnType<typeof useTablero>['lectura'], { estado: 'listo' }>
  corte: string
  controles: ReactNode
  /** La hora de los datos. */
  children: ReactNode
}

function Tablero({ datos, lectura, corte, controles, children }: PropsTablero) {
  const { roles } = useSesion()
  const { red } = lectura
  const rutinas = useMemo(
    // Un centro inactivo no viene en `datos`: ahí deciden los permisos del informe, que son de los mismos roles.
    () => rutinasDeLaRed(lectura, datos.catalogo, (c) => datos.centros.find((r) => r.centro.id === c.id)?.veRutinas ?? !c.sin_permiso.includes('informe')),
    [lectura, datos],
  )
  const semana = red.semanas.find((s) => s.corte === corte) ?? red.semanas.at(-1)!
  const arrancados = red.centros.filter((c) => c.arrancado)
  const sinPermiso = frasesSinPermiso(red, rutinas)
  const nombres = new Map([...datos.centros.map((c) => [c.centro.id, c.centro.nombre] as const), ...red.centros.map((c) => [c.id, c.nombre] as const)])
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <p className="max-w-prose font-titulo text-2xl leading-tight font-extrabold text-balance text-noche lg:text-3xl">{frase(red, semana, datos.alertas)}</p>
        {children}
      </div>
      {controles}
      {arrancados.length > 0 ? <CifrasDeLaRed red={red} semana={semana} rutinas={rutinas} /> : null}
      {sinPermiso.length > 0 ? (
        <Aviso tipo="info">
          {sinPermiso.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </Aviso>
      ) : null}
      <PorCentro red={red} semana={semana} rutinas={rutinas} datos={datos} />
      {arrancados.length > 0 ? <TendenciaRed red={red} rutinas={rutinas} /> : null}
      <AreasRed red={red} semana={semana} alertas={datos.alertas} />
      {tieneAlgunRol(roles, ROLES_VEN_CAJA) ? <CajaChicaRed centros={[...nombres].map(([id, nombre]) => ({ id, nombre }))} hoy={datos.hoy} vuelta={lectura} /> : null}
      <Seccion titulo="Todavía no se mide" className="gap-1">
        <ListaFilas>
          {SIN_MEDIR.map(([que, falta]) => (
            <FilaLista key={que} titulo={que} detalle={falta} />
          ))}
        </ListaFilas>
      </Seccion>
      {arrancados.length > 0 ? (
        <div className="flex flex-col items-start gap-2">
          <Boton variante="secundario" onClick={() => descargar(csvDelTablero(red, rutinas), nombreDelCsv(red))}>
            Descargar tabla
          </Boton>
          <p className="max-w-prose text-base text-tinta-2">
            Archivo CSV para hoja de cálculo, con {plural(red.semanas.length, 'semana', 'semanas')} de cada centro.
            {tieneAlgunRol(roles, ROLES_VEN_CAJA) ? ' No lleva la caja chica.' : ''}
          </p>
        </div>
      ) : null}
    </div>
  )
}

function frase(red: IndicadoresRed, semana: SemanaRed, alertas: readonly Alerta[]): string {
  const arrancados = red.centros.filter((c) => c.arrancado)
  if (arrancados.length === 0) return 'Ningún centro usa la app todavía.'
  // Sin permiso de producción, «no hay datos» sería falso.
  if (arrancados.every((c) => c.sin_permiso.includes('produccion'))) return `Semana del ${textoCorte(semana.corte)}.`
  return fraseDeLaRed(red, semana.corte, alertas)
}

function descargar(texto: string, nombre: string) {
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }))
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombre
  document.body.append(enlace)
  enlace.click()
  enlace.remove()
  // Safari todavía lo está leyendo al terminar el toque.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

const REJILLA = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-x-5 gap-y-4'

/** Cifra con su nombre arriba y sus notas abajo. */
function Cifra({ nombre, valor, grande = false, children }: { nombre: string; valor: string; grande?: boolean; children?: ReactNode }) {
  const tamano = grande ? (/\d/.test(valor) ? 'text-3xl' : 'text-2xl') : /\d/.test(valor) ? 'text-xl' : 'text-lg'
  return (
    <div className="min-w-0">
      <dt className="text-base leading-snug font-bold">{nombre}</dt>
      <dd className={`font-titulo leading-tight font-extrabold text-noche tabular-nums ${tamano}`}>{valor}</dd>
      {children}
    </div>
  )
}

const Nota = ({ children }: { children: ReactNode }) => <dd className="text-base leading-snug text-pretty text-tinta-2">{children}</dd>

function CifrasDeLaRed({ red, semana, rutinas }: { red: IndicadoresRed; semana: SemanaRed; rutinas: RutinasRed }) {
  const { corte, en_curso } = semana
  const cifras = CIFRAS.map(({ clave }) => ({ clave, cifra: cifraDeLaRed(red, clave, corte, rutinas) }))
    // Lo que el rol no ve en ningún centro se dice aparte.
    .filter(({ cifra }) => cifra.conDato.length + cifra.sinDato.length > 0 || cifra.sinPermiso.length === 0)
  if (cifras.length === 0) return null
  const dias = diasDeBitacora(red, corte)
  return (
    <Seccion
      titulo="Toda la red"
      detalle={`Semana del ${textoCorte(corte)}${en_curso ? `, en curso, ${semana.dias} de 7 días. Se compara cuando termine.` : ', contra la semana anterior'}`}
    >
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-x-8 gap-y-5 pt-1">
        {cifras.map(({ clave, cifra }) => {
          if (clave === 'informes' && en_curso) {
            return (
              <Cifra key={clave} grande nombre={INDICADORES[clave].nombre} valor="Todavía no">
                <Nota>Se firman el sábado {fechaCorta(corte)}</Nota>
              </Cifra>
            )
          }
          const { actual, texto } = compararRed(red, clave, corte, rutinas)
          const faltan = cifra.sinDato.filter((nombre) => !red.centros.some((c) => c.nombre === nombre && noSeMide(c, clave)))
          return (
            <Cifra key={clave} grande nombre={INDICADORES[clave].nombre} valor={textoDe(clave, cifra.medida)}>
              {en_curso || actual === null ? null : <Nota>{texto}</Nota>}
              {clave === 'huevo' && dias.posibles > 0 ? (
                <Nota>
                  Con bitácora: {dias.dias} de {plural(dias.posibles, 'día', 'días')}
                </Nota>
              ) : null}
              {actual !== null && faltan.length > 0 ? <Nota>Sin dato de {enLista(faltan)}</Nota> : null}
              {cifra.sinPermiso.length > 0 ? <Nota>No incluye {enLista(cifra.sinPermiso)}: tu rol no lo ve</Nota> : null}
            </Cifra>
          )
        })}
      </dl>
    </Seccion>
  )
}

function PorCentro({ red, semana, rutinas, datos }: { red: IndicadoresRed; semana: SemanaRed; rutinas: RutinasRed; datos: DatosMando }) {
  const deLaSemana = datos.alertas.filter((a) => a.estado === 'abierta' && a.fecha >= semana.desde && a.fecha <= semana.hasta)
  return (
    <Seccion titulo="Por centro" detalle="Las marcas son alertas abiertas de esa semana" className="gap-1">
      <ul role="list">
        {red.centros.map((c) => (
          <li key={c.id} className="flex flex-col gap-2 border-t-2 border-linea py-4">
            <Centro red={red} centro={c} semana={semana} rutinas={rutinas} alertas={deLaSemana.filter((a) => a.centro_id === c.id)} conDetalle={datos.centros.some((r) => r.centro.id === c.id)} />
          </li>
        ))}
      </ul>
    </Seccion>
  )
}

interface PropsCentro {
  red: IndicadoresRed
  centro: CentroRed
  semana: SemanaRed
  rutinas: RutinasRed
  /** Abiertas, de este centro y de esa semana. */
  alertas: readonly Alerta[]
  /** Se puede abrir su detalle de 14 días. */
  conDetalle: boolean
}

function Centro({ red, centro, semana, rutinas, alertas, conDetalle }: PropsCentro) {
  const [parametros] = useSearchParams()
  const { corte, en_curso } = semana
  const suya = centro.semanas.find((s) => s.corte === corte)
  if (!centro.arrancado || !suya) {
    return (
      <>
        <h3 className="text-xl">{centro.nombre}</h3>
        <p className="text-base text-tinta-2">{centro.arrancado ? 'Todavía no usaba la app esa semana' : 'Todavía no usa la app'}</p>
      </>
    )
  }
  const criticas = alertas.filter((a) => a.severidad === 'critica').length
  const visibles = CIFRAS.filter(({ clave }) => veIndicador(centro, clave, rutinas))
  const detalle = new URLSearchParams(parametros)
  detalle.set('centro', centro.codigo)
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-xl">{centro.nombre}</h3>
        {alertas.length > 0 ? (
          <Insignia
            estado={criticas > 0 ? 'alerta' : 'aviso'}
            texto={criticas > 0 ? plural(criticas, 'alerta crítica', 'alertas críticas') : plural(alertas.length, 'aviso', 'avisos')}
          />
        ) : null}
      </div>
      {visibles.length > 0 ? (
        <dl className={REJILLA}>
          {visibles.map(({ clave, alertas: indicadores }) => {
            const suyas = alertas.filter((a) => indicadores.includes(a.indicador))
            const critica = suyas.some((a) => a.severidad === 'critica')
            const nombre = clave === 'informes' ? 'Informe' : INDICADORES[clave].nombre
            const { actual, anterior } = compararCentro(red, centro, clave, corte, rutinas)
            // Sin aves en el centro no hay nada que capturar: no es un dato que falte.
            const noAplica = INDICADORES[clave].bloque === 'produccion' && suya.produccion === null
            const sinMedir = noSeMide(centro, clave)
            const valor = clave === 'informes' ? (en_curso ? 'Todavía no' : suya.informe?.firmado ? 'Firmado' : 'Sin firma') : noAplica ? 'No aplica' : sinMedir ? 'No se mide' : textoDe(clave, actual)
            return (
              <Cifra key={clave} nombre={nombre} valor={valor}>
                {suyas.length > 0 ? (
                  <dd className={`flex items-center gap-1 text-base font-bold ${critica ? 'text-error' : 'text-tinta'}`}>
                    <Icono nombre="alertas" className="size-4 shrink-0" />
                    {critica ? 'Crítica' : 'Aviso'}
                  </dd>
                ) : null}
                {sinMedir ? <Nota>Su recolección no pide cuántas aves hay</Nota> : null}
                {clave !== 'informes' && !en_curso && anterior !== null ? <Nota>Antes {textoDe(clave, anterior)}</Nota> : null}
                {clave === 'informes' && suya.informe?.firmado && suya.informe.a_tiempo === false ? <Nota>Después del sábado</Nota> : null}
              </Cifra>
            )
          })}
        </dl>
      ) : null}
      {conDetalle ? (
        <div className="flex flex-wrap gap-x-6">
          <EnlaceBoton variante="enlace" to={`/mando/indicadores?${detalle}`}>
            <span>
              Ver sus últimos 14 días <span className="sr-only">en {centro.nombre}</span>
            </span>
          </EnlaceBoton>
          {alertas.length > 0 ? (
            <EnlaceBoton variante="enlace" to={`/mando/alertas?${new URLSearchParams({ centro: centro.codigo })}`}>
              <span>
                Ver sus alertas <span className="sr-only">de {centro.nombre}</span>
              </span>
            </EnlaceBoton>
          ) : null}
        </div>
      ) : null}
    </>
  )
}

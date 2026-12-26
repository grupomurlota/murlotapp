import { useState, type ReactNode } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { SinCortar } from '../../components/SinCortar'
import { Selector } from '../../components/Selector'
import { enLista, plural } from '../../components/trenteraConteo'
import { fechaCorta } from '../../lib/dominio/fechas'
import type { CumplimientoDia } from '../../lib/mando/cumplimiento'
import { nombreCentro } from '../../lib/nombreCentro'
import { tieneAlgunRol, type RolApp } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { DatosDeLas } from './DatosDeLas'
import { conUnidad } from './formatoAlertas'
import { SinCentros } from './SinCentros'
import { VisitasDeCentro } from './VisitasDeCentro'
import type { Alerta, DatosEnPantalla, DatosMando, ResumenCentro } from './useDatosMando'
import { DIAS_INDICADORES, useIndicadoresDia, type FilaIndicador } from './useIndicadoresDia'

/** Los nombres de quien visita solo los ven ellos y el responsable del centro (visitas_centro_ver de 0049). */
const ROLES_VEN_VISITAS: readonly RolApp[] = ['mvz', 'direccion']

const n = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 })

const conPosturaDe = (filas: readonly FilaIndicador[]) => filas.filter((f) => f.porcentaje_postura !== null && f.porcentaje_postura !== undefined)

/** ¿Se sabe cuántas gallinas hay detrás de cada postura? Una base anterior no trae la columna. */
const sabeGallinas = (conPostura: readonly FilaIndicador[]) => conPostura.every((f) => f.hembras !== null && f.hembras !== undefined)

/**
 * Postura del centro en un día: cada parvada pesa según sus gallinas presentes. Si de alguna no se sabe
 * cuántas tiene, promedio simple.
 */
function posturaDelCentro(filas: readonly FilaIndicador[]): number | null {
  const suyas = conPosturaDe(filas)
  if (suyas.length === 0) return null
  const gallinas = sabeGallinas(suyas) ? suyas.reduce((s, f) => s + Number(f.hembras), 0) : 0
  const promedio =
    gallinas > 0
      ? suyas.reduce((s, f) => s + Number(f.porcentaje_postura) * Number(f.hembras), 0) / gallinas
      : suyas.reduce((s, f) => s + Number(f.porcentaje_postura), 0) / suyas.length
  return Math.round(10 * promedio) / 10
}

/** Suma por centro y día (mortalidad sobre aves presentes de todas sus parvadas; postura según sus gallinas). */
function resumirDia(filas: readonly FilaIndicador[]) {
  const aves = filas.reduce((s, f) => s + (Number(f.aves) || 0), 0)
  const muertas = filas.reduce((s, f) => s + (Number(f.mortalidad) || 0), 0)
  const alimento = filas.reduce((s, f) => s + (Number(f.alimento_kg) || 0), 0)
  return {
    aves,
    mortalidad: aves > 0 ? Math.round((10000 * muertas) / aves) / 100 : null,
    postura: posturaDelCentro(filas),
    alimento: filas.length ? alimento : null,
  }
}

interface Props {
  mando: DatosEnPantalla
  /** Código del centro con el que abre. Sin él, el primero. */
  codigo: string | null
  /** A dónde regresa. Sin él, esta es la única vista de Indicadores. */
  regreso?: string
}

/**
 * Los últimos 14 días de cada centro, con mortalidad y postura primero. Fuente: las bitácoras R-01 y R-02
 * capturadas en los centros.
 */
export function IndicadoresDeCentro({ mando, codigo, regreso }: Props) {
  const dia = useIndicadoresDia()
  const { carga } = mando
  const actualizando = mando.actualizando || dia.actualizando
  // Las dos lecturas van juntas: si solo se repite una, la tabla mezcla datos de dos horas.
  const recargar = () => {
    mando.recargar()
    dia.recargar()
  }
  if (carga.estado === 'error' || (dia.filas === null && dia.fallo)) {
    return (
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
    )
  }
  if (carga.estado === 'cargando' || dia.filas === null) return <Cargando texto="Cargando indicadores…" />
  const { datos } = carga
  if (datos.centros.length === 0) return <SinCentros />
  return (
    <div className="flex flex-col gap-6">
      <div className="-mt-3">
        {regreso ? (
          <EnlaceBoton variante="enlace" to={regreso}>
            <Icono nombre="atras" className="size-5" />
            Toda la red
          </EnlaceBoton>
        ) : null}
        <DatosDeLas leido={datos.leido} actualizando={actualizando} fallo={mando.fallo || dia.fallo} alActualizar={recargar} />
      </div>
      <Indicadores datos={datos} filas={dia.filas} codigo={codigo} regreso={regreso} />
    </div>
  )
}

function Indicadores({ datos, filas, codigo, regreso }: { datos: DatosMando; filas: FilaIndicador[]; codigo: string | null; regreso?: string }) {
  const { roles } = useSesion()
  const [elegido, setElegido] = useState(() => datos.centros.find((c) => c.centro.codigo === codigo)?.centro.id ?? null)
  const resumen = datos.centros.find((c) => c.centro.id === elegido) ?? datos.centros[0]!
  const suyas = filas.filter((f) => f.centro_id === resumen.centro.id)
  // Quien captura en un centro ve sus bitácoras aunque su rol no incluya el cumplimiento.
  const hayTabla = resumen.veRutinas || suyas.length > 0
  return (
    <>
      {datos.centros.length > 1 ? (
        <Selector
          etiqueta="Centro"
          valor={resumen.centro.id}
          onCambio={setElegido}
          opciones={datos.centros.map((c) => ({ valor: c.centro.id, etiqueta: c.centro.nombre }))}
        />
      ) : null}
      {hayTabla && !resumen.veRutinas ? <Aviso tipo="info">Tu rol no incluye ver el cumplimiento de rutinas de {resumen.centro.nombre}.</Aviso> : null}
      {hayTabla ? (
        <TablaCentro resumen={resumen} filas={suyas} datos={datos} />
      ) : (
        <EstadoVacio
          nota={`Tu rol no incluye el detalle diario de ${nombreCentro(resumen.centro.nombre)}`}
          detalle="Si lo necesitas, pide a quien administra la app que revise tus roles."
          accion={
            regreso ? (
              <EnlaceBoton variante="secundario" to={regreso}>
                Ver toda la red
              </EnlaceBoton>
            ) : null
          }
        />
      )}
      {tieneAlgunRol(roles, ROLES_VEN_VISITAS) ? <VisitasDeCentro key={resumen.centro.id} centroId={resumen.centro.id} hoy={datos.hoy} /> : null}
    </>
  )
}

function TablaCentro({ resumen, filas, datos }: { resumen: ResumenCentro; filas: FilaIndicador[]; datos: DatosMando }) {
  const dias = resumen.dias.slice(-DIAS_INDICADORES).reverse()
  const posturas = conPosturaDe(filas)
  const conPostura = posturas.length > 0
  const suyas = datos.alertas.filter((a) => a.centro_id === resumen.centro.id)
  const fueraDe = (indicador: Alerta['indicador'], fecha: string) => suyas.filter((a) => a.indicador === indicador && a.fecha === fecha)
  const titulo = `${nombreCentro(resumen.centro.nombre)}, últimos ${DIAS_INDICADORES} días`
  const columnas = conPostura ? 3 : 2
  const cabeza = 'py-2 pl-3 text-right align-bottom font-bold'
  return (
    <Seccion titulo={titulo} detalle={filas.length > 0 ? lectura(dias.map((d) => d.fecha), fueraDe, conPostura) : 'En estos días no hay datos de aves.'}>
      {/* Con letra muy grande en celular la tabla se desliza sola, no toda la página. */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-base tabular-nums">
          <caption className="sr-only">{titulo}</caption>
          <thead>
            <tr className="border-b-2 border-noche">
              <th scope="col" className="py-2 text-left align-bottom font-bold md:w-[14%]">
                Día
              </th>
              <th scope="col" className={`${cabeza} md:w-[22%]`}>
                Mortalidad
              </th>
              {conPostura ? (
                <th scope="col" className={`${cabeza} md:w-[22%]`}>
                  Postura
                </th>
              ) : null}
              <th scope="col" className={`${cabeza} hidden md:table-cell`}>
                Aves
              </th>
              <th scope="col" className={`${cabeza} hidden md:table-cell`}>
                Alimento
              </th>
              {resumen.veRutinas ? (
                <th scope="col" className={`${cabeza} hidden md:table-cell`}>
                  Rutinas
                </th>
              ) : null}
            </tr>
          </thead>
          {dias.map((d) => {
            const r = resumirDia(filas.filter((f) => f.fecha === d.fecha))
            const rutinas = resumen.veRutinas ? textoRutinas(d, resumen.arranque) : null
            const celda = 'pt-2.5 pb-1 pl-3 text-right align-top md:pb-2.5'
            return (
              // En celular cada día ocupa dos renglones: arriba mortalidad y postura; abajo lo demás.
              <tbody key={d.fecha} className="border-b-2 border-linea">
                <tr>
                  <th scope="row" className="pt-2.5 pb-1 text-left align-top font-bold md:pb-2.5">
                    <span className="whitespace-nowrap">{fechaCorta(d.fecha)}</span>
                    {d.fecha === datos.hoy ? <span className="font-normal text-tinta-2"> (hoy)</span> : null}
                  </th>
                  <td className={celda}>
                    <Medida valor={r.mortalidad} alertas={fueraDe('mortalidad_diaria', d.fecha)} />
                  </td>
                  {conPostura ? (
                    <td className={celda}>
                      <Medida valor={r.postura} alertas={[...fueraDe('postura_minima', d.fecha), ...fueraDe('caida_postura', d.fecha)]} />
                    </td>
                  ) : null}
                  <td className={`${celda} hidden md:table-cell`}>{r.aves ? n.format(r.aves) : <SinDato />}</td>
                  <td className={`${celda} hidden md:table-cell`}>{r.alimento === null ? <SinDato /> : `${n.format(r.alimento)} kg`}</td>
                  {rutinas ? <td className={`${celda} hidden md:table-cell`}>{rutinas}</td> : null}
                </tr>
                <tr className="md:hidden">
                  <td colSpan={columnas} className="pb-2.5 text-tinta-2">
                    {[
                      r.aves ? plural(r.aves, 'ave', 'aves').replace(String(r.aves), n.format(r.aves)) : null,
                      r.alimento === null ? null : `${n.format(r.alimento)} kg de alimento`,
                      rutinas ? (/^\d/.test(rutinas) ? rutinas.replace(/^\d+ de \d+/, '$& rutinas') : rutinas.toLowerCase()) : null,
                    ]
                      .filter(Boolean)
                      .join(', ')
                      .replace(/^\p{Ll}/u, (letra) => letra.toUpperCase())}
                  </td>
                </tr>
              </tbody>
            )
          })}
        </table>
      </div>
      <p className="max-w-prose text-base text-tinta-2">
        {conPostura || filas.length === 0 ? '' : 'En estos días no hay datos de postura. '}
        Datos de las bitácoras de reproductoras y de crecimiento. La mortalidad es sobre todas las aves presentes del centro ese día
        {conPostura ? (sabeGallinas(posturas) ? ', y en la postura cada parvada cuenta según sus gallinas presentes' : ' y la postura es el promedio de sus parvadas') : ''}.
        «Crítica» y «Aviso» marcan los días en que una parvada se salió de su límite
        {conPostura ? '; en postura, también cuando bajó de más contra su promedio de los 7 días anteriores' : ''}.
      </p>
    </Seccion>
  )
}

function textoRutinas(d: CumplimientoDia, arranque: string | null): string {
  if (arranque === null || d.fecha < arranque) return 'Antes del arranque'
  if (d.esperadas === 0) return 'Sin rutinas'
  return `${d.hechas} de ${d.esperadas}${d.tardias > 0 ? `, ${d.tardias} después de su día` : ''}`
}

const SinDato = () => <span className="text-tinta-2">Sin dato</span>

/** Cifra del centro y, si una parvada se salió de su límite ese día, cuál y cuánto. */
function Medida({ valor, alertas }: { valor: number | null; alertas: Alerta[] }): ReactNode {
  if (valor === null) return <SinDato />
  const critica = alertas.some((a) => a.severidad === 'critica')
  const peores = alertas.filter((a) => (critica ? a.severidad === 'critica' : true))
  return (
    <>
      <span className={peores.length > 0 ? 'font-bold' : ''}>{n.format(valor)} %</span>
      {peores.length > 0 ? (
        <span className="block leading-snug">
          <span className={`flex items-center justify-end gap-1 font-bold ${critica ? 'text-error' : 'text-tinta'}`}>
            <Icono nombre="alertas" className="size-4 shrink-0" />
            {critica ? 'Crítica' : 'Aviso'}
          </span>
          {peores.map((a) => (
            <span key={a.clave} className="block text-pretty">
              <SinCortar>{a.lugar ?? 'Una parvada'}</SinCortar> {a.indicador === 'caida_postura' ? 'bajó ' : ''}
              <span className="whitespace-nowrap">{conUnidad(a.valor, a.indicador)}</span>
            </span>
          ))}
        </span>
      ) : null}
    </>
  )
}

/** Una frase con lo que hay que ver en la tabla: qué días se salió algo de su límite. */
function lectura(fechas: string[], fueraDe: (i: Alerta['indicador'], fecha: string) => Alerta[], conPostura: boolean): string {
  const dias = (...indicadores: Alerta['indicador'][]) => fechas.filter((f) => indicadores.some((i) => fueraDe(i, f).length > 0))
  const frase = (que: string, suyos: string[]) => (suyos.length ? `${que} fuera de límite ${suyos.length === 1 ? 'el' : 'los días'} ${enLista([...suyos].reverse().map(fechaCorta))}` : '')
  const partes = [frase('Mortalidad', dias('mortalidad_diaria')), conPostura ? frase('Postura', dias('postura_minima', 'caida_postura')) : ''].filter(Boolean)
  return partes.length ? `${partes.join('. ')}.` : `Ningún día con mortalidad ${conPostura ? 'ni postura ' : ''}fuera de límite.`
}

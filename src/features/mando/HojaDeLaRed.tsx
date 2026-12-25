import { useMemo, type ReactNode } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { Insignia } from '../../components/Insignia'
import { Seccion } from '../../components/Seccion'
import { enLista, plural } from '../../components/trenteraConteo'
import { fechaCorta } from '../../lib/dominio/fechas'
import { INDICADORES, cifraDeLaRed, compararCentro, compararRed, diasDeBitacora, medidaDelCentro, textoDe, type CentroRed, type ClaveIndicador, type IndicadoresRed, type Medida, type RutinasRed, type SemanaRed } from '../../lib/mando/tablero'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { fechaYHora } from '../centros/formatoHora'
import { numerosPegados } from '../centros/operacion/textos'
import { EncabezadoImpreso, Imprimir } from '../informe/Papel'
import { textoSemana } from '../informe/textos'
import { useTituloAlImprimir } from '../informe/useTituloAlImprimir'
import { Cifra, Nota } from './CifraRed'
import { SinCentros } from './SinCentros'
import type { DatosReportes } from './useDatosMando'
import { useTablero, type LecturaTablero } from './useTablero'
import { frasesSinPermiso, noAplica, noSeMide, quienesNoEntran, rutinasQueVe, textoBitacoras, veIndicador } from './vistaTablero'

/** Las que llevan la semana anterior, en este orden. Las firmas van aparte. */
const CIFRAS: ClaveIndicador[] = ['aves', 'huevo', 'postura', 'mortalidad', 'rutinas']

/** Las que solo algunos centros tienen: van en un renglón corrido y solo si hay dato. */
const TAMBIEN: ClaveIndicador[] = ['nacimiento', 'crecimiento', 'vacunas', 'acopio', 'entregas']

/** En papel, las cinco cifras siempre en el mismo lugar: se comparan de arriba abajo. */
const REJILLA = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-x-5 gap-y-4 print:grid-cols-5 print:gap-x-4 print:gap-y-1'

interface Props {
  datos: DatosReportes
  /** El sábado en que se entregan los informes. */
  corte: string
  /** Lo que se ve si la base todavía no trae las cifras de la red. */
  siNoExiste: ReactNode
}

/** Reportes, lo primero: quién firmó, quién falta y las cifras de la semana. Son las de `indicadores_red`; aquí no se calcula nada. */
export function HojaDeLaRed({ datos, corte, siNoExiste }: Props) {
  // Dos semanas: la que se ve y la anterior, para comparar. Con cada lectura nueva del Mando se piden otra vez.
  const { lectura, recargar, actualizando, fallo } = useTablero(corte, 2, datos)
  const reintento = (
    <Boton variante="enlace" onClick={recargar} ocupado={actualizando} textoOcupado="Leyendo…">
      Volver a intentar
    </Boton>
  )
  if (lectura.estado === 'no_existe') return siNoExiste
  if (lectura.estado === 'cargando') return <Cargando texto="Abriendo la hoja de la red…" />
  if (lectura.estado === 'error') {
    return (
      <Aviso tipo="error" titulo="No se pudieron leer las cifras de la red" accion={reintento}>
        Revisa tu conexión e inténtalo de nuevo.
      </Aviso>
    )
  }
  if (lectura.red.centros.length === 0) return <SinCentros />
  return (
    <>
      {fallo ? (
        <Aviso tipo="error" titulo="No se pudieron actualizar las cifras" className="print:hidden" accion={reintento}>
          Lo que ves es de antes.
        </Aviso>
      ) : null}
      <Hoja datos={datos} lectura={lectura} corte={corte} />
    </>
  )
}

function Hoja({ datos, lectura, corte }: { datos: DatosReportes; lectura: Extract<LecturaTablero, { estado: 'listo' }>; corte: string }) {
  const { red } = lectura
  const rutinas = useMemo(() => rutinasQueVe(lectura, datos), [lectura, datos])
  const semana = red.semanas.find((s) => s.corte === corte) ?? red.semanas.at(-1)!
  const sinPermiso = frasesSinPermiso(red, rutinas)
  useTituloAlImprimir(`Informe de la red, ${corte}`)
  return (
    // En papel va a tres cuartos (la letra queda en 9 puntos): así los cinco centros caben en una hoja carta.
    <div className="flex flex-col gap-6 print:gap-3 print:[zoom:0.75]">
      <EncabezadoImpreso />
      <Seccion titulo="La red en una hoja" detalle={`Centros CIIDENNA. ${textoSemana(semana.desde, semana.hasta)}, semana ${semana.semana_iso}.`} className="print:gap-1.5">
        <Firmas red={red} corte={corte} />
        <p className="max-w-prose text-base text-tinta-2 print:max-w-none">{`Cifras leídas el ${fechaYHora(lectura.leido)}. Si algo cambió después de una firma, aquí ya cuenta; el informe del centro dice qué cambió.`}</p>
        {sinPermiso.map((t) => (
          <p key={t} className="text-base">
            {t}
          </p>
        ))}
        <Imprimir />
      </Seccion>
      <Seccion titulo="Toda la red" className="print:gap-1.5">
        <DeLaRed red={red} semana={semana} rutinas={rutinas} />
      </Seccion>
      <Seccion titulo="Por centro" detalle="«Antes» es la semana anterior." className="gap-1 print:gap-0.5">
        <ul role="list">
          {red.centros.map((c) => (
            <li key={c.id} className="flex flex-col gap-2 border-t-2 border-linea py-4 print:gap-0.5 print:py-1.5">
              <Centro red={red} centro={c} corte={corte} rutinas={rutinas} conInforme={datos.centros.some((r) => r.centro.id === c.id && r.veRutinas)} />
            </li>
          ))}
        </ul>
      </Seccion>
    </div>
  )
}

/** Los que ya usaban la app esa semana: a los demás no se les pide firma. */
function Firmas({ red, corte }: { red: IndicadoresRed; corte: string }) {
  const informes = red.centros.flatMap((c) => {
    const informe = c.semanas.find((s) => s.corte === corte)?.informe
    return informe ? [{ nombre: c.nombre, firmado: informe.firmado }] : []
  })
  const faltan = informes.filter((i) => !i.firmado).map((i) => i.nombre)
  const firmados = informes.length - faltan.length
  const texto =
    informes.length === 0
      ? 'Ningún centro usaba la app esa semana.'
      : faltan.length === 0
        ? `${informes.length === 1 ? 'Firmó el único centro' : `Firmaron los ${informes.length} centros`} que usaban la app esa semana.`
        : `${firmados === 0 ? 'Todavía no firma nadie' : `${firmados === 1 ? 'Firmó' : 'Firmaron'} ${firmados} de ${plural(informes.length, 'centro', 'centros')}`}. ${faltan.length === 1 ? 'Falta' : 'Faltan'} ${enLista(faltan)}.`
  return <p className="max-w-prose font-titulo text-xl leading-tight font-extrabold text-balance text-noche print:max-w-none">{texto}</p>
}

const tambien = (medida: (clave: ClaveIndicador) => Medida | null) =>
  TAMBIEN.flatMap((clave) => {
    const m = medida(clave)
    return m ? [`${INDICADORES[clave].nombre}: ${textoDe(clave, m)}`] : []
  })
/** «Bitácoras hechas: 6 de 7. Nacimiento: 78 %.» */
const enFrases = (partes: string[]) => numerosPegados(partes.filter(Boolean).map((p) => `${p}.`).join(' ')).replace(/(\d) %/g, '$1\u00a0%')
const conBitacora = (dias: number, posibles: number) => (posibles > 0 ? textoBitacoras({ dias, posibles }) : '')

function DeLaRed({ red, semana: { corte }, rutinas }: { red: IndicadoresRed; semana: SemanaRed; rutinas: RutinasRed }) {
  const cifras = CIFRAS.map((clave) => ({ clave, cifra: cifraDeLaRed(red, clave, corte, rutinas) }))
  const dias = diasDeBitacora(red, corte)
  // En su columna angosta serían siete renglones y la hoja no cabría en una página.
  const dePostura = cifras.flatMap(({ clave, cifra }) => (clave === 'postura' ? quienesNoEntran(red, clave, corte, cifra) : []))
  const resto = enFrases([dePostura.length > 0 ? `Postura: ${dePostura.join('; ').replace(/(^|; )[NS]/g, (inicio) => inicio.toLowerCase())}` : '', conBitacora(dias.dias, dias.posibles), ...tambien((clave) => cifraDeLaRed(red, clave, corte).medida)])
  return (
    <>
      <dl className={REJILLA}>
        {cifras.map(({ clave, cifra }) => {
          const { actual, texto } = compararRed(red, clave, corte, rutinas)
          return (
            <Cifra key={clave} nombre={INDICADORES[clave].nombre} valor={textoDe(clave, cifra.medida)}>
              {actual === null ? null : <Nota>{texto}</Nota>}
              {(clave === 'postura' ? [] : quienesNoEntran(red, clave, corte, cifra)).map((t) => (
                <Nota key={t}>{t}</Nota>
              ))}
              {cifra.sinPermiso.length > 0 ? <Nota>No incluye {enLista(cifra.sinPermiso)}: tu rol no lo ve</Nota> : null}
            </Cifra>
          )
        })}
      </dl>
      {resto ? <p className="text-base text-tinta-2">{resto}</p> : null}
    </>
  )
}

interface PropsCentro {
  red: IndicadoresRed
  centro: CentroRed
  corte: string
  rutinas: RutinasRed
  /** Se puede abrir su informe. */
  conInforme: boolean
}

function Centro({ red, centro, corte, rutinas, conInforme }: PropsCentro) {
  const suya = centro.semanas.find((s) => s.corte === corte)
  if (!suya) {
    return (
      <>
        <h3 className="text-xl">{centro.nombre}</h3>
        <p className="text-base text-tinta-2">{centro.arrancado ? 'Todavía no usaba la app esa semana' : 'Todavía no usa la app'}</p>
      </>
    )
  }
  const { produccion, informe } = suya
  const resto = enFrases([produccion ? conBitacora(produccion.dias_bitacora, produccion.dias_posibles) : '', ...tambien((clave) => medidaDelCentro(red, centro, clave, corte))])
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-xl">{centro.nombre}</h3>
        {informe ? <Insignia estado={informe.firmado ? 'completo' : 'pendiente'} texto={textoFirma(informe)} /> : null}
      </div>
      <dl className={REJILLA}>
        {CIFRAS.filter((clave) => veIndicador(centro, clave, rutinas)).map((clave) => {
          const { actual, anterior } = compararCentro(red, centro, clave, corte, rutinas)
          const valor = noAplica(centro, clave, corte) ? 'No aplica' : noSeMide(centro, clave) ? 'No se mide' : textoDe(clave, actual)
          return (
            <Cifra key={clave} nombre={INDICADORES[clave].nombre} valor={valor}>
              {anterior === null ? null : <Nota>Antes {textoDe(clave, anterior)}</Nota>}
            </Cifra>
          )
        })}
      </dl>
      {resto ? <p className="text-base text-tinta-2">{resto}</p> : null}
      {conInforme ? (
        <div className="print:hidden">
          <EnlaceBoton variante="enlace" to={`/mando/reportes?${new URLSearchParams({ centro: centro.codigo, corte })}`}>
            <span>
              Ver su informe <span className="sr-only">de {centro.nombre}</span>
            </span>
          </EnlaceBoton>
        </div>
      ) : null}
    </>
  )
}

function textoFirma({ firmado, firmado_en, a_tiempo }: NonNullable<CentroRed['semanas'][number]['informe']>): string {
  if (!firmado) return 'Falta la firma'
  const cuando = firmado_en ? `Firmado el ${fechaCorta(fechaHoyMexico(new Date(firmado_en)))}` : 'Firmado'
  return a_tiempo === false ? `${cuando}, después del sábado` : cuando
}

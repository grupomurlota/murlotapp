import type { ReactNode } from 'react'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Insignia } from '../../components/Insignia'
import { enLista, plural } from '../../components/trenteraConteo'
import { fechaCorta } from '../../lib/dominio/fechas'
import { cifraDeLaRed, compararCentro, compararRed, textoDe, type CentroRed, type ClaveIndicador, type IndicadoresRed, type SemanaCentro, type SemanaRed } from '../../lib/mando/tablero'
import { diasDeAlimento } from '../centros/operacion/alimento'
import { numerosPegados } from '../centros/operacion/textos'
import { Plegable } from './Plegable'
import type { Alerta } from './useDatosMando'

interface Props {
  red: IndicadoresRed
  semana: SemanaRed
  /** Las abiertas de hoy, de toda la red. */
  alertas: readonly Alerta[]
}

const n = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 })
const cuantos = (x: number, uno: string, varios: string) => plural(x, uno, varios).replace(String(x), n.format(x))

/** Un renglón por centro; una alerta abierta se dice con su ícono y su palabra. */
interface Renglon {
  centro: CentroRed
  valor?: string
  lineas: (string | null)[]
  alerta?: Alerta
  /** Hay algo pendiente aunque no sea una alerta: el área empieza abierta. */
  urge?: boolean
}

function Area({ titulo, detalle, renglones, total }: { titulo: string; detalle?: string; renglones: Renglon[]; total?: { valor?: string; lineas: (string | null)[] } }) {
  if (renglones.length === 0) return null
  const cuerpo = (lineas: (string | null)[], alerta?: Alerta): ReactNode => (
    <>
      {lineas.filter(Boolean).map((l) => (
        <span key={l} className="block">
          {numerosPegados(l!)}
        </span>
      ))}
      {alerta ? <Insignia estado={alerta.severidad === 'critica' ? 'alerta' : 'aviso'} texto={alerta.severidad === 'critica' ? 'Crítica' : 'Aviso'} /> : null}
    </>
  )
  const unico = renglones.length === 1 ? renglones[0] : null
  const [de, valor] = unico ? [unico.centro.nombre, unico.valor] : ['Toda la red', total?.valor]
  return (
    <Plegable titulo={titulo} resumen={valor ? `${de}: ${valor}` : null} abierto={renglones.some((r) => r.alerta || r.urge)}>
      {detalle ? <p className="pb-2 text-base text-tinta-2">{detalle}</p> : null}
      <ListaFilas>
        {renglones.map((r) => (
          <FilaLista key={r.centro.id} titulo={r.centro.nombre} valor={r.valor} detalle={cuerpo(r.lineas, r.alerta)} />
        ))}
        {total && renglones.length > 1 ? <FilaLista titulo="Toda la red" valor={total.valor} detalle={cuerpo(total.lineas)} /> : null}
      </ListaFilas>
    </Plegable>
  )
}

/** Un renglón por centro con lo de cada área. Lo que el centro no tiene, o el rol no ve, no sale; lo segundo se dice arriba. */
export function AreasRed({ red, semana, alertas }: Props) {
  const { corte } = semana
  const centros = red.centros.flatMap((centro) => {
    const suya = centro.semanas.find((s) => s.corte === corte)
    return suya ? [{ centro, suya }] : []
  })
  const contra = (clave: ClaveIndicador, centro?: CentroRed) => {
    const c = centro ? compararCentro(red, centro, clave, corte) : compararRed(red, clave, corte)
    return c.actual === null || c.anterior === null || semana.en_curso ? null : c.texto
  }
  const deLaRed = (clave: ClaveIndicador) => textoDe(clave, cifraDeLaRed(red, clave, corte).medida)
  const alertaDe = (centro: CentroRed, indicador: Alerta['indicador'], deEstaSemana: boolean) =>
    alertas.find((a) => a.centro_id === centro.id && a.indicador === indicador && a.estado === 'abierta' && (!deEstaSemana || (a.fecha >= semana.desde && a.fecha <= semana.hasta)))
  const renglones = (hacer: (centro: CentroRed, suya: SemanaCentro) => Omit<Renglon, 'centro'> | null): Renglon[] =>
    centros.flatMap(({ centro, suya }) => {
      const r = hacer(centro, suya)
      return r ? [{ centro, ...r }] : []
    })

  return (
    <>
      <Area
        titulo="Incubación"
        detalle="Aves nacidas de los huevos que se incubaron"
        renglones={renglones((centro, { incubacion: i }) => {
          if (!i) return null
          if (i.lotes === 0) return { lineas: ['No nació ningún lote'] }
          const cargados = i.huevos_cargados === null ? '' : ` de ${cuantos(i.huevos_cargados, 'huevo cargado', 'huevos cargados')}`
          return {
            valor: textoDe('nacimiento', i.nacimiento_num === null || !i.nacimiento_den ? null : { num: i.nacimiento_num, den: i.nacimiento_den }),
            lineas: [`${cuantos(i.lotes, 'lote', 'lotes')}: ${i.nacidos === null ? 'sin dato de nacidos' : cuantos(i.nacidos, 'ave nacida', 'aves nacidas')}${cargados}`, contra('nacimiento', centro)],
            alerta: alertaDe(centro, 'nacimiento_minimo', true),
          }
        })}
        total={{ valor: deLaRed('nacimiento'), lineas: [contra('nacimiento')] }}
      />
      <Area
        titulo="Crecimiento"
        detalle="Aves al cierre de la semana"
        renglones={renglones((centro, { crecimiento: c }) => {
          const pronto = centro.al_dia.cumplen_12_semanas ?? []
          if (!c) return null
          return {
            valor: textoDe('crecimiento', c.aves === null ? null : { num: c.aves, den: null }),
            lineas: [
              c.mortalidad_acumulada_num === null || !c.mortalidad_acumulada_den
                ? null
                : `Mortalidad acumulada: ${textoDe('mortalidad_acumulada', { num: c.mortalidad_acumulada_num, den: c.mortalidad_acumulada_den })}`,
              contra('crecimiento', centro),
              pronto.length > 0
                ? `Cumplen 12 semanas en las próximas cuatro: ${enLista(pronto.map((p) => `${p.codigo} el ${fechaCorta(p.fecha)} (${cuantos(p.aves, 'ave', 'aves')})`))}`
                : null,
            ],
          }
        })}
        total={{ valor: deLaRed('crecimiento'), lineas: [`Mortalidad acumulada: ${deLaRed('mortalidad_acumulada')}`, contra('crecimiento')] }}
      />
      <Area
        titulo="Sanidad"
        detalle="Vacunas que tocaban en la semana. A tiempo: a más tardar 7 días después de su fecha"
        renglones={renglones((_, { sanidad: s }) => {
          if (!s) return null
          if (s.tocaban === 0) return { lineas: ['No tocaba ninguna vacuna'] }
          const resto = [
            s.tarde > 0 ? `${s.tarde} tarde` : '',
            s.atrasadas > 0 ? plural(s.atrasadas, 'vencida', 'vencidas') : '',
            s.sin_registro > 0 ? `${s.sin_registro} sin registro` : '',
            s.por_aplicar > 0 ? `${s.por_aplicar} por aplicar` : '',
          ].filter(Boolean)
          const yaTocaban = s.tocaban - s.por_aplicar
          return { urge: s.atrasadas > 0, valor: yaTocaban > 0 ? `${s.a_tiempo} de ${yaTocaban}` : undefined, lineas: [yaTocaban > 0 ? 'A tiempo' : null, resto.length > 0 ? `${yaTocaban > 0 ? 'Lo demás: ' : ''}${enLista(resto)}` : null] }
        })}
        total={{ valor: deLaRed('vacunas'), lineas: ['A tiempo'] }}
      />
      <Area
        titulo="Bodega"
        detalle="Para cuántos días alcanza el alimento que hay hoy"
        renglones={renglones((centro, { produccion: p }) => {
          const a = centro.al_dia.dias_alimento
          if (!a) return null
          const dias = diasDeAlimento(a.existencia_kg, a.consumo_diario_kg)
          return {
            valor: dias === null ? 'Sin dato' : plural(dias, 'día', 'días'),
            lineas: [
              a.existencia_kg === null ? null : `Hay ${n.format(a.existencia_kg)} kg`,
              p?.alimento_kg === null || p?.alimento_kg === undefined ? null : `En la semana se sirvieron ${n.format(p.alimento_kg)} kg`,
            ],
            alerta: alertaDe(centro, 'dias_alimento_minimo', false),
          }
        })}
      />
      <Area
        titulo="Acopio y entregas"
        renglones={renglones((centro, { logistica: { acopio, entregas, vehiculos } }) => {
          if (!acopio && !entregas && !vehiculos) return null
          const merma = acopio && acopio.merma_num !== null && acopio.merma_den ? `, merma ${textoDe('merma', { num: acopio.merma_num, den: acopio.merma_den })}` : ''
          const antes = contra('acopio', centro)
          return {
            lineas: [
              acopio
                ? acopio.recepciones === 0
                  ? 'Acopio: sin recepciones'
                  : `Acopio: ${acopio.piezas === null ? 'sin dato de piezas' : cuantos(acopio.piezas, 'pieza', 'piezas')} en ${plural(acopio.recepciones, 'recepción', 'recepciones')}${merma}${antes ? `. ${antes}` : ''}`
                : null,
              entregas ? (entregas.hechas === 0 ? 'Entregas: ninguna' : `Entregas: ${entregas.hechas}, ${entregas.con_incidencia === 0 ? 'sin incidencias' : `${entregas.con_incidencia} con incidencia`}`) : null,
              vehiculos ? (vehiculos.salidas === 0 ? 'Vehículos: sin salidas' : `Vehículos: ${plural(vehiculos.salidas, 'salida', 'salidas')}${vehiculos.km === null ? '' : `, ${n.format(vehiculos.km)} km`}`) : null,
            ],
          }
        })}
        total={{
          lineas: (['acopio', 'entregas', 'vehiculos'] as const).map((b) =>
            centros.some(({ suya }) => suya.logistica[b]) ? `${{ acopio: 'Acopio', entregas: 'Entregas', vehiculos: 'Vehículos' }[b]}: ${deLaRed(b === 'vehiculos' ? 'km' : b)}` : null,
          ),
        }}
      />
    </>
  )
}

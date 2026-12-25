import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Seccion } from '../../components/Seccion'
import { fechaCorta, sumarDiasFecha } from '../../lib/dominio/fechas'
import { INDICADORES, bloqueDe, tendencia, textoDe, type CentroRed, type ClaveIndicador, type IndicadoresRed, type PuntoTendencia, type RutinasRed } from '../../lib/mando/tablero'
import { CampoOpciones } from '../admin/Campos'
import { noAplica, noSeMide, textoCorte, topeDeEscala, tramosConDato, veIndicador } from './vistaTablero'

interface Props {
  red: IndicadoresRed
  rutinas: RutinasRed
}

/** El valor de un punto ya viene redondeado: se escribe con su unidad. */
const textoValor = (clave: ClaveIndicador, valor: number | null) =>
  textoDe(clave, valor === null ? null : INDICADORES[clave].tipo === 'porcentaje' ? { num: valor, den: 100 } : { num: valor, den: null })

/** Una gráfica chica por centro, todas con la misma escala, de un indicador elegido. */
export function TendenciaRed({ red, rutinas }: Props) {
  const id = useId()
  const [elegida, setElegida] = useState<ClaveIndicador>('postura')
  // La semana que se señala, en todas las gráficas a la vez. Nula: la última.
  const [senalada, setSenalada] = useState<number | null>(null)
  const centros = red.centros.filter((c) => c.arrancado)
  // Una cuenta («2 de 3») no hace tendencia; lo que nadie capturó o el rol no ve, tampoco se ofrece.
  const claves = (Object.keys(INDICADORES) as ClaveIndicador[]).filter(
    (k) => INDICADORES[k].tipo !== 'cuenta' && centros.some((c) => tendencia(red, k, c, rutinas).some((p) => p.valor !== null)),
  )
  const clave = claves.includes(elegida) ? elegida : claves[0]
  if (!clave) {
    return (
      <Seccion titulo="Tendencia por semana">
        <p className="text-base text-tinta-2">Todavía no hay datos para una tendencia.</p>
      </Seccion>
    )
  }
  const suyos = centros
    .filter((c) => veIndicador(c, clave, rutinas) && !noSeMide(c, clave))
    .map((c) => ({ centro: c, puntos: tendencia(red, clave, c, rutinas) }))
  const conDatos = suyos.filter((s) => s.puntos.some((p) => p.valor !== null))
  // Un centro sin acopio, o uno sin gallinas que pongan, no tiene un dato que falte: no se nombra.
  const leFalta = (c: CentroRed) => clave === 'rutinas' || c.semanas.some((x) => bloqueDe(clave, x) && !noAplica(c, clave, x.corte))
  const sinDatos = suyos.filter((s) => !conDatos.includes(s) && leFalta(s.centro)).map((s) => s.centro.nombre)
  const tope = topeDeEscala(clave, conDatos.map((s) => s.puntos))
  const { nombre } = INDICADORES[clave]
  return (
    <Seccion titulo="Tendencia por semana" detalle={`Las gráficas van de 0 a ${textoValor(clave, tope)}. Tócalas para ver cada semana.`} className="relative">
      <div className="max-w-md">
        <CampoOpciones id={`${id}-indicador`} etiqueta="Indicador" obligatorio value={clave} onChange={(e) => setElegida(e.target.value as ClaveIndicador)}>
          {claves.map((k) => (
            <option key={k} value={k}>
              {INDICADORES[k].nombre}
            </option>
          ))}
        </CampoOpciones>
      </div>
      <ul role="list" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-x-10 gap-y-6 pt-2">
        {conDatos.map(({ centro, puntos }) => (
          <li key={centro.id} className="min-w-0">
            <Grafica clave={clave} centro={centro.nombre} puntos={puntos} tope={tope} senalada={senalada ?? puntos.length - 1} alSenalar={setSenalada} />
          </li>
        ))}
      </ul>
      {sinDatos.length > 0 ? <p className="text-base text-tinta-2">Sin dato en estas semanas: {sinDatos.join(', ')}.</p> : null}
      {/* Lo mismo que las gráficas, para el lector de pantalla. El marco oculto evita que la tabla ensanche la página. */}
      <div className="sr-only">
        <table>
          <caption>{nombre} por semana y centro</caption>
          <thead>
            <tr>
              <th scope="col">Semana</th>
              {conDatos.map((s) => (
                <th key={s.centro.id} scope="col">
                  {s.centro.nombre}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {red.semanas.map((s, i) => (
              <tr key={s.corte}>
                <th scope="row">
                  {textoCorte(s.corte)}
                  {s.en_curso ? ', en curso' : ''}
                </th>
                {conDatos.map((c) => (
                  <td key={c.centro.id}>{textoValor(clave, c.puntos[i]!.valor)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Seccion>
  )
}

/* El dibujo mide 320 × 96 y se estira al ancho que haya; los textos van fuera para que crezcan con la letra. */
const ANCHO = 320
const ALTO = 96
const MARGEN = 7

interface PropsGrafica {
  clave: ClaveIndicador
  centro: string
  puntos: PuntoTendencia[]
  tope: number
  senalada: number
  /** Nulo: vuelve a la última. */
  alSenalar: (i: number | null) => void
}

function Grafica({ clave, centro, puntos, tope, senalada, alSenalar }: PropsGrafica) {
  const ultimo = puntos.length - 1
  const x = (i: number) => (ultimo === 0 ? ANCHO / 2 : MARGEN + (i * (ANCHO - 2 * MARGEN)) / ultimo)
  const y = (valor: number) => ALTO - MARGEN - (Math.min(valor, tope) / tope) * (ALTO - 2 * MARGEN)
  const activo = puntos[senalada]!
  const semana = `${textoCorte(activo.corte)}${activo.en_curso ? ', en curso' : ''}`
  const valor = textoValor(clave, activo.valor)
  const donde = (e: PointerEvent<HTMLDivElement>) => {
    const caja = e.currentTarget.getBoundingClientRect()
    if (caja.width === 0) return
    const px = ((e.clientX - caja.left) / caja.width) * ANCHO
    alSenalar(Math.max(0, Math.min(ultimo, Math.round(((px - MARGEN) / (ANCHO - 2 * MARGEN)) * ultimo))))
  }
  const alTeclear = (e: KeyboardEvent) => {
    const a = { ArrowLeft: senalada - 1, ArrowDown: senalada - 1, ArrowRight: senalada + 1, ArrowUp: senalada + 1, Home: 0, End: ultimo }[e.key]
    if (a === undefined) return
    e.preventDefault()
    alSenalar(Math.max(0, Math.min(ultimo, a)))
  }
  const linea = (indices: number[]) => indices.map((i, n) => `${n === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(puntos[i]!.valor!).toFixed(1)}`).join(' ')
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="font-sans text-lg font-bold text-tinta">{centro}</h3>
        <p className="font-titulo text-xl font-extrabold text-noche tabular-nums">{valor}</p>
      </div>
      <p className="text-base text-tinta-2">{semana}</p>
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${INDICADORES[clave].nombre} de ${centro}, semana`}
        aria-valuemin={1}
        aria-valuemax={puntos.length}
        aria-valuenow={senalada + 1}
        aria-valuetext={`${semana}: ${valor}`}
        onKeyDown={alTeclear}
        onPointerDown={donde}
        onPointerMove={donde}
        onPointerLeave={(e) => (e.pointerType === 'mouse' ? alSenalar(null) : undefined)}
        // Deslizar hacia arriba o abajo sigue moviendo la página.
        className="cursor-crosshair touch-pan-y focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta"
      >
        <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} aria-hidden="true" className="block h-auto w-full text-murlota">
          <g className="stroke-linea" strokeWidth="1">
            <line x1="0" x2={ANCHO} y1={y(tope)} y2={y(tope)} vectorEffect="non-scaling-stroke" />
            <line x1="0" x2={ANCHO} y1={y(tope / 2)} y2={y(tope / 2)} vectorEffect="non-scaling-stroke" />
            <line x1="0" x2={ANCHO} y1={y(0)} y2={y(0)} vectorEffect="non-scaling-stroke" />
          </g>
          <line x1={x(senalada)} x2={x(senalada)} y1={y(tope)} y2={y(0)} className="stroke-noche" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          {tramosConDato(puntos).map((tramo) => {
            // El tramo que llega a la semana en curso va punteado: todavía no son 7 días.
            const abierto = tramo.length > 1 && puntos[tramo.at(-1)!]!.en_curso
            const firme = abierto ? tramo.slice(0, -1) : tramo
            return (
              <g key={tramo[0]} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
                {firme.length > 1 ? <path data-tramo="completo" d={linea(firme)} vectorEffect="non-scaling-stroke" /> : null}
                {abierto ? <path data-tramo="en_curso" d={linea(tramo.slice(-2))} strokeDasharray="4 5" vectorEffect="non-scaling-stroke" /> : null}
                {tramo.length === 1 ? <circle cx={x(tramo[0]!)} cy={y(puntos[tramo[0]!]!.valor!)} r="3" fill="currentColor" stroke="none" /> : null}
              </g>
            )
          })}
          {activo.valor === null ? null : (
            <circle cx={x(senalada)} cy={y(activo.valor)} r="5" strokeWidth="2" className={activo.en_curso ? 'fill-costal stroke-murlota' : 'fill-murlota stroke-costal'} />
          )}
        </svg>
      </div>
      <p aria-hidden="true" className="flex flex-wrap justify-between gap-x-3 text-base text-tinta-2">
        <span>{fechaCorta(sumarDiasFecha(puntos[0]!.corte, -1))}</span>
        <span>{fechaCorta(sumarDiasFecha(puntos[ultimo]!.corte, -1))}</span>
      </p>
    </div>
  )
}

import type { CSSProperties, MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Icono } from '../../components/Icono'
import { Insignia, type EstadoInsignia } from '../../components/Insignia'
import { enLista } from '../../components/trenteraConteo'
import { nombreCentro } from '../../lib/nombreCentro'
import { ampliarZona, ANCHO_ZONA, PAIS, posicionCentro, RADIO, type Posicion, type Zona } from './geografia'
import { Plegable } from './Plegable'
import { semaforoCentro, type Semaforo } from './semaforo'
import type { CentroRed, DatosMando } from './useDatosMando'

/** El color del ícono de cada punto; sobre costal, igual que `Insignia`. */
const COLOR: Record<EstadoInsignia, string> = {
  pendiente: 'text-tinta-2',
  aviso: 'text-tinta',
  enviado: 'text-exito',
  completo: 'text-exito',
  alerta: 'text-error',
}

interface CentroEnMapa {
  centro: CentroRed
  semaforo: Semaforo
  /** A sus indicadores. Nulo en un centro sin usar: Indicadores todavía no lo tiene. */
  ruta: string | null
}

type Ubicado = CentroEnMapa & { posicion: Posicion }

/**
 * Mapa de la red (RF-MAN-01): la silueta del país para ubicarse y un recuadro ampliado con un punto por
 * centro, su nombre y el mismo semáforo de la lista de abajo, que es la alternativa en texto.
 * SUPUESTO: en celular empieza plegado y su renglón ya dice cómo está la red; así no empuja a los centros.
 */
export function MapaRed({ datos }: { datos: Pick<DatosMando, 'centros' | 'sinUsar'> }) {
  const enMapa: CentroEnMapa[] = [
    ...datos.centros.map((r) => ({
      centro: r.centro,
      semaforo: semaforoCentro(r),
      ruta: `/mando/indicadores?${new URLSearchParams({ centro: r.centro.codigo })}`,
    })),
    // Los que no usan la app también son de la red: van con el semáforo de «sin arrancar».
    ...datos.sinUsar.map((centro) => ({ centro, semaforo: semaforoCentro({ alertasAbiertas: [], veRutinas: true, arranque: null, dias: [] }), ruta: null })),
  ]
  const ubicados: Ubicado[] = []
  const sinLugar: string[] = []
  for (const c of enMapa) {
    const posicion = posicionCentro(c.centro)
    if (posicion) ubicados.push({ ...c, posicion })
    else sinLugar.push(c.centro.nombre)
  }
  const soloEstado = ubicados.filter((c) => c.posicion.soloEstado).map((c) => c.centro.nombre)
  const zona = ampliarZona(ubicados.map((c) => c.posicion.lonLat))
  return (
    <Plegable titulo="Mapa de la red" resumen={resumenSemaforo(enMapa)}>
      <div className="@container flex flex-col gap-3 pt-2 pb-1">
        {zona ? <Dibujo zona={zona} centros={ubicados} /> : null}
        <div className="flex flex-col gap-1 text-base text-pretty text-tinta-2">
          {zona ? <p>El recuadro del país, ampliado. Los puntos son aproximados.</p> : null}
          {soloEstado.length > 0 ? <p>Al centro de su estado, porque no se reconoce su municipio: {enLista(soloEstado)}.</p> : null}
          {sinLugar.length > 0 ? <p>Sin lugar en el mapa, porque falta su estado o no se reconoce: {enLista(sinLugar)}.</p> : null}
        </div>
      </div>
    </Plegable>
  )
}

const GRAVEDAD: Record<EstadoInsignia, number> = { alerta: 0, aviso: 1, enviado: 2, completo: 2, pendiente: 3 }

/** «1 crítico, 1 al día, 3 por arrancar»: lo grave primero. */
function resumenSemaforo(centros: readonly CentroEnMapa[]): string {
  const cuentas = new Map<string, number>()
  for (const { semaforo } of [...centros].sort((a, b) => GRAVEDAD[a.semaforo.estado] - GRAVEDAD[b.semaforo.estado])) cuentas.set(semaforo.texto, (cuentas.get(semaforo.texto) ?? 0) + 1)
  return [...cuentas].map(([texto, n]) => `${n} ${n > 1 && texto === 'Crítico' ? 'críticos' : texto.toLowerCase()}`).join(', ')
}

function Dibujo({ zona, centros }: { zona: Zona; centros: readonly Ubicado[] }) {
  const { recuadro } = zona
  return (
    <div className="flex flex-col items-start gap-x-10 gap-y-4 @min-[42rem]:flex-row @min-[42rem]:items-center">
      <svg viewBox={`0 0 ${PAIS.ancho} ${PAIS.alto}`} aria-hidden="true" className="h-auto w-full max-w-120 min-w-0 @min-[42rem]:flex-1">
        <path d={PAIS.trazo} className="fill-murlota" />
        <rect x={recuadro.x} y={recuadro.y} width={recuadro.ancho} height={recuadro.alto} className="fill-costal/30 stroke-noche" strokeWidth={3} />
      </svg>
      {/* Todo en rem: el renglón y la línea crecen juntos con la letra. Si no caben lado a lado, los nombres
          bajan y cada punto cambia su línea por un número. */}
      <div className="flex w-full min-w-0 flex-col @min-[20rem]:flex-row @min-[42rem]:w-auto">
        <svg
          viewBox={`0 0 ${ANCHO_ZONA} ${zona.alto}`}
          aria-hidden="true"
          style={{ width: `${ANCHO_ZONA / 16}rem` }}
          className="h-auto max-w-full shrink-0 self-start border-2 border-noche"
        >
          <path d={zona.trazo} className="fill-murlota" />
          <g className="hidden stroke-noche @min-[20rem]:inline" strokeWidth={2}>
            {zona.renglones.map(({ indice, punto, fin }) => (
              <line key={indice} x1={punto.x} y1={punto.y} x2={fin.x} y2={fin.y} />
            ))}
          </g>
          {zona.renglones.map(({ indice, punto }, i) => (
            <PuntoCentro key={indice} c={centros[indice]!} x={punto.x} y={punto.y} numero={i + 1} />
          ))}
        </svg>
        <ul
          role="list"
          style={{ '--alto': `${zona.alto / 16}rem` } as CSSProperties}
          className="min-w-0 flex-1 @min-[20rem]:grid @min-[20rem]:h-(--alto) @min-[20rem]:auto-rows-fr @min-[42rem]:w-52 @min-[42rem]:flex-none"
        >
          {zona.renglones.map(({ indice }, i) => (
            <Renglon key={indice} c={centros[indice]!} numero={i + 1} />
          ))}
        </ul>
      </div>
    </div>
  )
}

/** Tocar el punto hace lo mismo que su nombre. El teclado y el lector de pantalla usan el nombre. */
function PuntoCentro({ c, x, y, numero }: { c: Ubicado; x: number; y: number; numero: number }) {
  const navegar = useNavigate()
  const { ruta } = c
  const abrir = (e: MouseEvent) => {
    if (ruta && e.button === 0) void navegar(ruta)
  }
  const lado = 18
  return (
    <g onClick={abrir} data-punto={c.centro.codigo} className={`${COLOR[c.semaforo.estado]} ${ruta ? 'cursor-pointer' : ''}`}>
      <circle cx={x} cy={y} r={RADIO} className="fill-costal stroke-noche" strokeWidth={2} />
      <svg x={x - lado / 2} y={y - lado / 2 - (c.semaforo.icono === 'alertas' ? 1.5 : 0)} width={lado} height={lado} viewBox="0 0 24 24" className="hidden @min-[20rem]:inline">
        <Icono nombre={c.semaforo.icono} className="" />
      </svg>
      <text x={x} y={y + 5.5} textAnchor="middle" className="fill-tinta text-[16px] font-bold @min-[20rem]:hidden">
        {numero}
      </text>
    </g>
  )
}

function Renglon({ c, numero }: { c: Ubicado; numero: number }) {
  const nombre = c.centro.nombre.trim()
  const completo = nombreCentro(nombre)
  const contenido = (
    <>
      <span className={`block text-base leading-tight font-bold wrap-anywhere @min-[20rem]:line-clamp-1 ${c.ruta ? 'text-enlace underline' : 'text-tinta'}`}>
        <span aria-hidden="true" className="@min-[20rem]:hidden">
          {numero}.{' '}
        </span>
        {completo === nombre ? null : <span className="sr-only">CIIDENNA </span>}
        {nombre}
        <span className="sr-only">: </span>
      </span>
      <Insignia estado={c.semaforo.estado} texto={c.semaforo.texto} icono={c.semaforo.icono} />
    </>
  )
  const clases = 'flex min-h-14 flex-col items-start justify-center gap-0.5 px-2 @min-[20rem]:h-full'
  return (
    <li className="min-w-0">
      {c.ruta ? (
        <Link to={c.ruta} className={`${clases} hover:bg-pulpa/40 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-tinta`}>
          {contenido}
          <span className="sr-only">. Ver indicadores</span>
        </Link>
      ) : (
        <div className={clases}>{contenido}</div>
      )}
    </li>
  )
}

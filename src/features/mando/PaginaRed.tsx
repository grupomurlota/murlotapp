import type { ReactNode } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { Seccion } from '../../components/Seccion'
import { Trentera } from '../../components/Trentera'
import { enLista, plural } from '../../components/trenteraConteo'
import { fechaConAnio, fechaLarga } from '../../lib/dominio/fechas'
import { nombreCentro } from '../../lib/nombreCentro'
import { tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { ROLES_ATIENDEN } from './atencion'
import { DatosDeLas } from './DatosDeLas'
import { FilaAlerta } from './FilaAlerta'
import { textoMedicion } from './formatoAlertas'
import { agruparAlertas, cifraGrupo, cuandoGrupo, fraseRed, motivoAlertas, tituloEnCentro } from './gruposAlertas'
import { MapaRed } from './MapaRed'
import { porArrancar, semaforoCentro } from './semaforo'
import { useDatosMando, type DatosMando, type ResumenCentro } from './useDatosMando'

/** Cuántas alertas se adelantan en Red; las demás están en Alertas. */
const PRIMERAS = 3

/** Mando → Red (RF-MAN-01, RF-MAN-02): una frase con el estado de la red, el mapa, los centros y lo que va primero. */
export function PaginaRed() {
  const { carga, recargar, actualizando, fallo } = useDatosMando()
  if (carga.estado === 'cargando') {
    return (
      <SinDatos>
        <Cargando texto="Cargando la red…" />
      </SinDatos>
    )
  }
  if (carga.estado === 'error') {
    return (
      <SinDatos>
        <Aviso
          tipo="error"
          titulo="No se pudo leer la red"
          accion={
            <Boton variante="enlace" onClick={recargar} ocupado={actualizando} textoOcupado="Leyendo…">
              Reintentar
            </Boton>
          }
        >
          {carga.mensaje}
        </Aviso>
      </SinDatos>
    )
  }
  const { datos } = carga
  if (datos.centros.length === 0) {
    return (
      <SinDatos lista>
        <EstadoVacio nota="No tienes centros a la vista" detalle="Pide a quien administra la app que revise tus roles." />
      </SinDatos>
    )
  }
  return (
    <div data-recorrido-lista="red" className="flex flex-col gap-8">
      <Red datos={datos} />
      <DatosDeLas leido={datos.leido} actualizando={actualizando} fallo={fallo} alActualizar={recargar} />
    </div>
  )
}

interface PropsSinDatos {
  /** La red ya se leyó (y no hay centros). Cargando o con error, no. */
  lista?: boolean
  children: ReactNode
}

/** El marco no pone título en Red: sin datos para la frase, se llama por su nombre. */
function SinDatos({ lista = false, children }: PropsSinDatos) {
  return (
    <div data-recorrido-lista={lista ? 'red' : undefined} className="flex flex-col gap-5">
      <h1 className="text-3xl lg:text-4xl">Red de centros</h1>
      {children}
    </div>
  )
}

function Red({ datos }: { datos: DatosMando }) {
  const { roles } = useSesion()
  const atiende = tieneAlgunRol(roles, ROLES_ATIENDEN)
  const nombres = new Map(datos.centros.map((c) => [c.centro.id, c.centro.nombre]))
  const abiertas = datos.alertas.filter((a) => a.estado === 'abierta')
  const criticas = abiertas.filter((a) => a.severidad === 'critica')
  const primeras = agruparAlertas(criticas.length > 0 ? criticas : abiertas).slice(0, PRIMERAS)
  const verbo = atiende ? 'Atender' : 'Ver'
  // Quien no ve rutinas ni alertas no debe leer que no las hay.
  const sinVista = abiertas.length === 0 && datos.centros.every((c) => !c.veRutinas)
  // La trentera que señala el recorrido: la del primer centro que ya la dibuja.
  const conTrentera = datos.centros.findIndex(dibujaTrentera)
  return (
    <>
      {/* Con letra grande el botón baja de renglón en lugar de salirse de la pantalla. */}
      <div className="flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:gap-x-8">
        <div data-recorrido="red-frase" className="flex min-w-0 flex-col gap-1 lg:flex-[1_1_20rem]">
          <h1 className="text-3xl lg:text-4xl">{sinVista ? 'Red de centros' : fraseRed(abiertas, nombres)}</h1>
          <p className="text-base text-tinta-2 first-letter:uppercase lg:text-lg">
            {fechaLarga(datos.hoy)}. {rutinasDeHoy(datos.centros)}
          </p>
        </div>
        {abiertas.length > 0 ? (
          <EnlaceBoton to="/mando/alertas" data-recorrido="red-alertas" tamano="captura" className="max-w-full self-stretch sm:self-start sm:px-10 lg:shrink-0 lg:self-center">
            {verbo} alertas
            <Icono nombre="siguiente" className="size-5" />
          </EnlaceBoton>
        ) : null}
      </div>

      <MapaRed datos={datos} />

      <div className={`grid gap-x-10 gap-y-8 ${datos.centros.length > 1 ? 'xl:grid-cols-2' : ''}`}>
        {datos.centros.map((r, i) => (
          <SeccionCentro key={r.centro.id} r={r} datos={datos} senala={{ semaforo: i === 0, trentera: i === conTrentera }} />
        ))}
      </div>

      {primeras.length > 0 ? (
        <Seccion titulo="Primero estas" className="gap-0">
          <ul role="list">
            {primeras.map((g) => (
              <FilaAlerta
                key={g.id}
                a={`/mando/alertas?${new URLSearchParams({ alerta: g.id })}`}
                verbo={verbo}
                titulo={tituloEnCentro(g, nombres.get(g.centro_id) ?? 'el centro')}
                detalle={g.indicador === 'falta_captura' ? textoMedicion(g.peor) : (g.peor.lugar ?? '')}
                masDetalle={cuandoGrupo(g, datos.hoy)}
                {...cifraGrupo(g)}
                textoAccion={verbo}
              />
            ))}
          </ul>
        </Seccion>
      ) : null}

      {datos.sinUsar.length > 0 ? (
        <p className="-mb-4 text-base text-tinta-2">Sin usar la app todavía: {enLista(datos.sinUsar.map((c) => c.nombre))}.</p>
      ) : null}
    </>
  )
}

/** «Hoy van 2 de 8 rutinas enviadas.», sumando los centros cuyas rutinas puede ver. */
function rutinasDeHoy(centros: readonly ResumenCentro[]): string {
  const visibles = centros.filter((c) => c.veRutinas)
  if (visibles.length === 0) return ''
  const esperadas = visibles.reduce((s, c) => s + c.hoy.esperadas, 0)
  if (esperadas === 0) return 'Hoy no toca ninguna rutina.'
  const hechas = visibles.reduce((s, c) => s + c.hoy.hechas, 0)
  return `Hoy ${hechas === 1 ? 'va' : 'van'} ${hechas} de ${esperadas} ${esperadas === 1 ? 'rutina enviada' : 'rutinas enviadas'}.`
}

/** Por qué el centro está como está, en una frase. */
function motivo(r: ResumenCentro, hoy: string): string {
  if (r.alertasAbiertas.length > 0) return motivoAlertas(r.alertasAbiertas, hoy)
  if (!r.veRutinas) return 'Tu rol no incluye ver el cumplimiento de rutinas de este centro.'
  if (porArrancar(r)) {
    return r.arranque
      ? `Arranca con la app el ${fechaConAnio(r.arranque)}. Desde ese día se cuentan sus rutinas.`
      : 'Todavía no captura rutinas. Se empiezan a contar con la primera, o desde la fecha de arranque que pongas en Administración.'
  }
  const ayer = r.dias[r.dias.length - 2]
  if (ayer && ayer.faltantes > 0) return `Ayer ${ayer.faltantes === 1 ? 'faltó' : 'faltaron'} ${ayer.faltantes} de ${plural(ayer.esperadas, 'rutina', 'rutinas')}`
  return 'Sin alertas abiertas'
}

/** Sin permiso para ver sus rutinas, o antes de arrancar, el centro no lleva trentera. */
const dibujaTrentera = (r: ResumenCentro) => r.veRutinas && !porArrancar(r)

interface PropsSeccionCentro {
  r: ResumenCentro
  datos: DatosMando
  /** Partes de este centro que señala el recorrido. */
  senala?: { semaforo?: boolean; trentera?: boolean }
}

function SeccionCentro({ r, datos, senala }: PropsSeccionCentro) {
  const s = semaforoCentro(r)
  const nombre = nombreCentro(r.centro.nombre)
  const criticas = r.alertasAbiertas.filter((a) => a.severidad === 'critica').length
  const abiertas = r.alertasAbiertas.length
  // La cuenta dice más que «Crítico» o «Atención», y conserva el ícono.
  const estado = criticas > 0 ? plural(criticas, 'crítica', 'críticas') : abiertas > 0 ? plural(abiertas, 'aviso', 'avisos') : s.texto
  const consulta = new URLSearchParams({ centro: r.centro.codigo })
  const semaforo = <Insignia estado={s.estado} texto={estado} icono={s.icono} />
  const trentera = <Trentera variante="mes" dias={r.dias.map((d) => d.estado)} hoy />
  return (
    <Seccion
      titulo={nombre}
      accion={
        senala?.semaforo ? (
          <span data-recorrido="red-semaforo" className="inline-flex">
            {semaforo}
          </span>
        ) : (
          semaforo
        )
      }
    >
      <p className="text-base text-pretty text-tinta">{motivo(r, datos.hoy)}</p>
      {dibujaTrentera(r) ? (
        <>
          {/* Tres columnas mientras quepan sus palabras; con letra grande, dos o una. */}
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,5.2em),1fr))] gap-x-3 gap-y-2 pt-1">
            <Cifra valor={r.hoy.esperadas === 0 ? 'Ninguna' : `${r.hoy.hechas} de ${r.hoy.esperadas}`} texto={r.hoy.esperadas === 0 ? 'rutina hoy' : 'rutinas hoy'} />
            <Cifra
              valor={r.porcentajeSemana === null ? 'Sin dato' : `${r.porcentajeSemana} %`}
              texto={datos.semanaPasada ? 'semana pasada' : 'semana, hasta ayer'}
              nota={r.tardiasSemana > 0 ? `${plural(r.tardiasSemana, 'capturada', 'capturadas')} después` : undefined}
            />
            <Cifra valor={String(abiertas)} texto={abiertas === 1 ? 'alerta abierta' : 'alertas abiertas'} />
          </dl>
          {senala?.trentera ? <div data-recorrido="red-trentera">{trentera}</div> : trentera}
        </>
      ) : null}
      <div className="flex flex-wrap gap-x-6">
        {abiertas > 0 ? (
          <EnlaceBoton variante="enlace" to={`/mando/alertas?${consulta}`}>
            <span>
              {abiertas === 1 ? 'Ver su alerta' : `Ver sus ${abiertas} alertas`} <span className="sr-only">de {nombre}</span>
            </span>
          </EnlaceBoton>
        ) : null}
        <EnlaceBoton variante="enlace" to={`/mando/indicadores?${consulta}`}>
          <span>
            Ver indicadores <span className="sr-only">de {nombre}</span>
          </span>
        </EnlaceBoton>
      </div>
    </Seccion>
  )
}

/** Cifra grande con su explicación debajo (para el lector de pantalla, primero la explicación). */
function Cifra({ valor, texto, nota }: { valor: string; texto: string; nota?: string }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="text-base leading-snug text-tinta-2">
        {texto}
        {nota ? <span className="block">{nota}</span> : null}
      </dt>
      {/* «Ninguna» y «Sin dato» van más chicas: con el tamaño de la cifra se enciman a 320 px. */}
      <dd
        className={`flex min-h-8 items-end font-titulo leading-tight font-extrabold text-noche tabular-nums sm:min-h-9 ${/\d/.test(valor) ? 'text-2xl sm:text-3xl' : 'text-lg sm:text-2xl'}`}
      >
        {valor}
      </dd>
    </div>
  )
}

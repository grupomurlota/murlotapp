import { Link } from 'react-router'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { Tarjeta } from '../../components/Tarjeta'
import { Trentera } from '../../components/Trentera'
import { fechaConAnio, fechaCorta, fechaLarga } from '../../lib/dominio/fechas'
import { NOMBRE_INDICADOR, textoMedicion } from './formatoAlertas'
import { porArrancar, semaforoCentro } from './semaforo'
import { useDatosMando, type Alerta, type ResumenCentro } from './useDatosMando'

function Porcentaje({ valor }: { valor: number | null }) {
  return <>{valor === null ? 'Sin rutinas' : `${valor} %`}</>
}

function TarjetaCentro({ r }: { r: ResumenCentro }) {
  const s = semaforoCentro(r)
  return (
    <Tarjeta className="flex flex-col gap-4" aria-labelledby={`centro-${r.centro.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`centro-${r.centro.id}`} className="font-titulo text-2xl font-extrabold">
          {r.centro.nombre}
        </h2>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-base font-semibold ${s.clases}`}>
          <Icono nombre={s.icono} className="size-5" />
          {s.texto}
        </span>
      </div>
      {r.veRutinas ? (
        <RutinasCentro r={r} />
      ) : (
        <p className="text-base text-tinta-2">Tu rol no incluye ver el cumplimiento de rutinas de este centro.</p>
      )}
    </Tarjeta>
  )
}

/** Cumplimiento del centro: solo para quien puede ver sus rutinas. */
function RutinasCentro({ r }: { r: ResumenCentro }) {
  const sinArrancar = porArrancar(r)
  const criticas = r.alertasAbiertas.filter((a) => a.severidad === 'critica').length
  return (
    <>
      <dl className="grid grid-cols-3 gap-3">
        <div>
          <dt className="text-base text-tinta-2">Hoy</dt>
          <dd className="font-titulo text-2xl font-extrabold">
            {r.hoy.esperadas === 0 ? 'Sin rutinas' : `${r.hoy.hechas} de ${r.hoy.esperadas}`}
          </dd>
          {r.hoy.esperadas === 0 ? null : <dd className="text-base text-tinta-2">rutinas</dd>}
        </div>
        <div>
          <dt className="text-base text-tinta-2">Esta semana</dt>
          <dd className="font-titulo text-2xl font-extrabold">
            <Porcentaje valor={r.porcentajeSemana} />
          </dd>
          <dd className="text-base text-tinta-2">de lunes a hoy</dd>
        </div>
        <div>
          <dt className="text-base text-tinta-2">Alertas abiertas</dt>
          <dd className="font-titulo text-2xl font-extrabold">{r.alertasAbiertas.length}</dd>
          <dd className="text-base text-tinta-2">{criticas > 0 ? `${criticas} críticas` : 'sin críticas'}</dd>
        </div>
      </dl>
      <div className="flex flex-col items-center gap-2">
        <h3 className="self-start font-titulo text-lg font-semibold">Trentera del mes</h3>
        <Trentera variante="mes" dias={r.dias.map((d) => d.estado)} />
        <p className="self-start text-base text-tinta-2">
          Del {fechaCorta(r.dias[0]?.fecha)} al {fechaCorta(r.hoy.fecha)}. Un huevo por día: completo, parcial o faltante según las rutinas capturadas.
        </p>
        {sinArrancar ? (
          <p className="self-start text-base font-semibold text-tinta">
            {r.arranque
              ? `Este centro arranca con la app el ${fechaConAnio(r.arranque)}. Desde ese día se cuentan sus rutinas.`
              : 'Este centro todavía no captura rutinas. Se empiezan a contar con la primera, o desde la fecha de arranque que pongas en Administración.'}
          </p>
        ) : null}
      </div>
    </>
  )
}

function ListaAlertas({ alertas, centros }: { alertas: Alerta[]; centros: ResumenCentro[] }) {
  const nombre = new Map(centros.map((c) => [c.centro.id, c.centro.nombre]))
  if (alertas.length === 0) return <p className="text-base text-tinta-2">No hay alertas abiertas.</p>
  return (
    <ul className="flex flex-col divide-y divide-costal">
      {alertas.slice(0, 8).map((a) => (
        <li key={a.clave} className="flex flex-col gap-1 py-2 text-base">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">{NOMBRE_INDICADOR[a.indicador]}</span>
            {a.severidad === 'critica' ? <Insignia estado="alerta" texto="Crítica" /> : <Insignia estado="pendiente" texto="Aviso" />}
          </span>
          <span className="text-tinta-2">
            {nombre.get(a.centro_id)} · {a.lugar ? `${a.lugar} · ` : ''}
            {fechaCorta(a.fecha)}
          </span>
          <span>{textoMedicion(a)}</span>
        </li>
      ))}
    </ul>
  )
}

/** Mando → Red (RF-MAN-01, RF-MAN-02): los centros con su semáforo, cumplimiento y alertas abiertas. */
export function PaginaRed() {
  const { carga, recargar } = useDatosMando()
  if (carga.estado === 'cargando') return <Cargando texto="Cargando la red…" />
  if (carga.estado === 'error') {
    return (
      <EstadoVacio
        nota="No se pudo cargar la red"
        detalle={carga.mensaje}
        accion={
          <Boton onClick={recargar}>
            <Icono nombre="cambiar" className="size-5" />
            Reintentar
          </Boton>
        }
      />
    )
  }
  const { datos } = carga
  const abiertas = datos.alertas.filter((a) => a.estado === 'abierta')
  if (datos.centros.length === 0) return <EstadoVacio nota="No tienes centros a la vista" />
  return (
    <div className="flex flex-col gap-6">
      <p className="font-titulo text-xl font-semibold text-tinta-2 first-letter:uppercase">{fechaLarga(datos.hoy)}</p>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          {datos.centros.map((r) => (
            <TarjetaCentro key={r.centro.id} r={r} />
          ))}
        </div>
        <Tarjeta titulo={`Alertas abiertas (${abiertas.length})`} className="self-start">
          <ListaAlertas alertas={abiertas} centros={datos.centros} />
          <Link to="/mando/alertas" className="mt-3 inline-flex min-h-12 items-center gap-2 font-semibold text-boton underline">
            Ver y atender alertas
          </Link>
        </Tarjeta>
      </div>
    </div>
  )
}

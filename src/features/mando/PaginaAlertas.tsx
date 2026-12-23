import { useId, useState } from 'react'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { MensajeCampo } from '../../components/MensajeCampo'
import { fechaCorta } from '../../lib/dominio/fechas'
import { tieneAlgunRol, type RolApp } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { NOMBRE_INDICADOR, TEXTO_POR_DEFINIR, textoMedicion } from './formatoAlertas'
import { useDatosMando, type Alerta } from './useDatosMando'

/** Quién atiende alertas (política alertas_atencion_crear de 0008; la base lo vuelve a revisar). */
const ROLES_ATIENDEN: readonly RolApp[] = ['responsable_centro', 'mvz', 'direccion']

type Filtro = 'abiertas' | 'atendidas' | 'todas'

/**
 * Mando → Alertas (RF-MAN-04): lista por severidad con el umbral que se cruzó, la acción tomada y
 * quién la atendió. «Solo las que me tocan» filtra por el rol que recibe cada alerta.
 */
export function PaginaAlertas() {
  const { carga, recargar } = useDatosMando()
  const { roles } = useSesion()
  const [filtro, setFiltro] = useState<Filtro>('abiertas')
  const [soloMias, setSoloMias] = useState(false)
  const base = useId()

  if (carga.estado === 'cargando') return <Cargando texto="Cargando alertas…" />
  if (carga.estado === 'error') {
    return (
      <EstadoVacio
        nota="No se pudieron cargar las alertas"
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
  const nombres = new Map(datos.centros.map((c) => [c.centro.id, c.centro.nombre]))
  const visibles = datos.alertas
    .filter((a) => (filtro === 'abiertas' ? a.estado === 'abierta' : filtro === 'atendidas' ? a.estado !== 'abierta' : true))
    .filter((a) => !soloMias || a.roles_aviso.some((r) => roles.includes(r as RolApp)))
  const criticas = visibles.filter((a) => a.severidad === 'critica')
  const avisos = visibles.filter((a) => a.severidad === 'aviso')
  const atiende = tieneAlgunRol(roles, ROLES_ATIENDEN)

  return (
    <div className="flex flex-col gap-6">
      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="sr-only">Filtrar alertas</legend>
        {(
          [
            ['abiertas', 'Abiertas'],
            ['atendidas', 'Atendidas y cerradas'],
            ['todas', 'Todas'],
          ] as const
        ).map(([valor, texto]) => (
          <label
            key={valor}
            className={`inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border-2 px-4 text-base font-semibold ${filtro === valor ? 'border-boton bg-boton text-white' : 'border-tinta-2 bg-white'}`}
          >
            <input type="radio" name={`${base}-filtro`} value={valor} checked={filtro === valor} onChange={() => setFiltro(valor)} className="sr-only" />
            {filtro === valor ? <Icono nombre="completo" className="size-5" /> : null}
            {texto}
          </label>
        ))}
        <label className="ml-auto inline-flex min-h-12 cursor-pointer items-center gap-2 text-base">
          <input type="checkbox" checked={soloMias} onChange={(e) => setSoloMias(e.target.checked)} className="size-6" />
          Solo las que me tocan
        </label>
      </fieldset>

      {visibles.length === 0 ? (
        <EstadoVacio nota={filtro === 'abiertas' ? 'No hay alertas abiertas' : 'No hay alertas con este filtro'} />
      ) : (
        <>
          <GrupoAlertas titulo={`Críticas (${criticas.length})`} alertas={criticas} nombres={nombres} atiende={atiende} alGuardar={recargar} />
          <GrupoAlertas titulo={`Avisos (${avisos.length})`} alertas={avisos} nombres={nombres} atiende={atiende} alGuardar={recargar} />
        </>
      )}
      <p className="text-base text-tinta-2">
        Los umbrales son provisionales, por definir con el MVZ. Se cambian en Administración → Umbrales. Se revisan los últimos 14 días (7 para rutinas sin capturar).
      </p>
    </div>
  )
}

interface PropsGrupo {
  titulo: string
  alertas: Alerta[]
  nombres: Map<string, string>
  atiende: boolean
  alGuardar: () => void
}

function GrupoAlertas({ titulo, alertas, nombres, atiende, alGuardar }: PropsGrupo) {
  if (alertas.length === 0) return null
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-titulo text-2xl font-semibold">{titulo}</h2>
      <ul className="flex flex-col gap-3">
        {alertas.map((a) => (
          <TarjetaAlerta key={a.clave} alerta={a} centro={nombres.get(a.centro_id) ?? 'Centro'} atiende={atiende} alGuardar={alGuardar} />
        ))}
      </ul>
    </section>
  )
}

function TarjetaAlerta({ alerta: a, centro, atiende, alGuardar }: { alerta: Alerta; centro: string; atiende: boolean; alGuardar: () => void }) {
  const { cliente } = useSesion()
  const id = useId()
  const [abierto, setAbierto] = useState(false)
  const [accion, setAccion] = useState(a.accion ?? '')
  useSinGuardar(abierto && accion !== (a.accion ?? ''))
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const guardar = async (estado: 'atendida' | 'cerrada') => {
    if (!accion.trim()) {
      setError('Escribe qué se hizo.')
      document.getElementById(`${id}-accion`)?.focus()
      return
    }
    if (!cliente) return
    setGuardando(true)
    setError(null)
    const { error: e } = await cliente
      .from('alertas_atencion')
      .upsert({ clave: a.clave, centro_id: a.centro_id, indicador: a.indicador, estado, accion: accion.trim() }, { onConflict: 'clave' })
    setGuardando(false)
    if (e) {
      setError(e.code === '42501' ? 'No tienes permiso para atender alertas de este centro.' : 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.')
      return
    }
    setAbierto(false)
    alGuardar()
  }

  return (
    <li className={`flex flex-col gap-2 rounded-2xl border-l-8 bg-pulpa p-4 ${a.severidad === 'critica' ? 'border-granate' : 'border-yema'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-titulo text-xl font-semibold">{NOMBRE_INDICADOR[a.indicador]}</h3>
        <span className="flex flex-wrap gap-2">
          {a.severidad === 'critica' ? <Insignia estado="alerta" texto="Crítica" /> : <Insignia estado="pendiente" texto="Aviso" />}
          {a.estado === 'abierta' ? null : <Insignia estado="completo" texto={a.estado === 'cerrada' ? 'Cerrada' : 'Atendida'} />}
        </span>
      </div>
      <p className="text-base">
        <span className="font-semibold">{centro}</span>
        {a.lugar ? ` · ${a.lugar}` : ''} · {fechaCorta(a.fecha)}
      </p>
      <p className="text-base">{textoMedicion(a)}</p>
      {a.por_definir ? <p className="text-base text-tinta-2">{TEXTO_POR_DEFINIR}.</p> : null}
      {a.accion ? (
        <p className="text-base">
          <span className="font-semibold">Acción tomada:</span> {a.accion}
          {a.atendida_en ? <span className="text-tinta-2"> · {fechaCorta(a.atendida_en.slice(0, 10))}</span> : null}
        </p>
      ) : null}
      {atiende && a.estado !== 'cerrada' ? (
        abierto ? (
          <div className="flex flex-col gap-2">
            <label htmlFor={`${id}-accion`} className="text-lg font-semibold">
              Qué se hizo
            </label>
            <textarea
              id={`${id}-accion`}
              value={accion}
              onChange={(e) => setAccion(e.target.value)}
              rows={3}
              aria-invalid={error ? true : undefined}
              aria-describedby={`${id}-error`}
              className="rounded-xl border-2 border-tinta-2 bg-white p-3 text-lg"
            />
            <MensajeCampo id={`${id}-error`} tipo="error" mensajes={error ? [error] : []} />
            <div className="flex flex-wrap gap-2">
              <Boton onClick={() => void guardar('atendida')} disabled={guardando}>
                <Icono nombre="completo" className="size-5" />
                Marcar atendida
              </Boton>
              <Boton variante="secundario" onClick={() => void guardar('cerrada')} disabled={guardando}>
                Cerrar alerta
              </Boton>
              <Boton variante="secundario" onClick={() => setAbierto(false)} disabled={guardando}>
                Cancelar
              </Boton>
            </div>
          </div>
        ) : (
          <div>
            <Boton variante="secundario" onClick={() => setAbierto(true)}>
              {a.estado === 'abierta' ? 'Atender' : 'Actualizar o cerrar'}
            </Boton>
          </div>
        )
      ) : null}
    </li>
  )
}

import { useCallback, useEffect, useId, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { Insignia } from '../../components/Insignia'
import { MensajeCampo } from '../../components/MensajeCampo'
import { Tarjeta } from '../../components/Tarjeta'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { DESCRIPCION_INDICADOR, NOMBRE_INDICADOR, UNIDAD_INDICADOR } from '../mando/formatoAlertas'
import type { Indicador, Umbral } from '../mando/useDatosMando'

const ORDEN: Indicador[] = ['mortalidad_diaria', 'postura_minima', 'nacimiento_minimo', 'dias_alimento_minimo', 'falta_captura']

const ETAPAS: Record<string, string> = {
  iniciacion: 'iniciación',
  crecimiento: 'crecimiento',
  desarrollo: 'desarrollo',
  prepostura: 'prepostura',
  postura: 'postura',
  reproductora: 'reproductoras',
}

async function leer(cliente: SupabaseClient): Promise<{ umbrales: Umbral[]; centros: Map<string, string> } | string> {
  const [u, c] = await Promise.all([
    cliente.from('umbrales_alerta').select('*').order('severidad'),
    cliente.from('centros').select('id, nombre'),
  ])
  if (u.error || c.error) return 'No se pudieron cargar los umbrales. Revisa tu conexión.'
  return {
    umbrales: ((u.data ?? []) as Umbral[]).map((x) => ({ ...x, valor: Number(x.valor) })),
    centros: new Map(((c.data ?? []) as { id: string; nombre: string }[]).map((x) => [x.id, x.nombre])),
  }
}

/**
 * Administración → Umbrales (RF-ADM-04): los límites que disparan alertas. Provisionales hasta que
 * el MVZ los fije (P-035). Los cambian el MVZ y admin_app; Dirección los ve (la base lo vuelve a revisar).
 */
export function SeccionUmbrales({ cliente, puedeEditar }: { cliente: SupabaseClient; puedeEditar: boolean }) {
  const [datos, setDatos] = useState<{ umbrales: Umbral[]; centros: Map<string, string> } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const aplicar = useCallback((r: Awaited<ReturnType<typeof leer>>) => (typeof r === 'string' ? setError(r) : setDatos(r)), [])

  useEffect(() => {
    let activo = true
    leer(cliente).then((r) => activo && aplicar(r))
    return () => {
      activo = false
    }
  }, [cliente, aplicar])

  if (error) return <MensajeCampo id="umbrales-error" tipo="error" mensajes={[error]} />
  if (!datos) return <Cargando texto="Cargando umbrales…" />
  return (
    <div className="flex flex-col gap-6">
      <p className="text-base">
        Los valores marcados como provisionales son una propuesta inicial, por definir con el MVZ. Al confirmarlos dejan de mostrarse como provisionales en
        las alertas.
        {puedeEditar ? null : ' Solo el MVZ y quien administra la app pueden cambiarlos.'}
      </p>
      {ORDEN.map((indicador) => {
        const lista = datos.umbrales.filter((u) => u.indicador === indicador)
        if (lista.length === 0) return null
        return (
          <Tarjeta key={indicador} titulo={NOMBRE_INDICADOR[indicador]}>
            <p className="mb-3 text-base text-tinta-2">{DESCRIPCION_INDICADOR[indicador]}</p>
            <ul className="flex flex-col divide-y divide-costal">
              {lista.map((u) => (
                <FilaUmbral
                  key={u.id}
                  umbral={u}
                  centro={u.centro_id ? datos.centros.get(u.centro_id) : undefined}
                  cliente={cliente}
                  puedeEditar={puedeEditar}
                  alGuardar={() => void leer(cliente).then(aplicar)}
                />
              ))}
            </ul>
          </Tarjeta>
        )
      })}
    </div>
  )
}

function FilaUmbral({ umbral: u, centro, cliente, puedeEditar, alGuardar }: {
  umbral: Umbral
  centro?: string
  cliente: SupabaseClient
  puedeEditar: boolean
  alGuardar: () => void
}) {
  const id = useId()
  const [valor, setValor] = useState(String(u.valor))
  const [confirmado, setConfirmado] = useState(!u.por_definir)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [guardado, setGuardado] = useState(false)
  const unidad = UNIDAD_INDICADOR[u.indicador]
  const alcance = [u.etapa ? `Solo ${ETAPAS[u.etapa] ?? u.etapa}` : null, centro ? `Solo ${centro}` : 'Toda la red'].filter(Boolean).join(' · ')
  const cambiado = valor !== String(u.valor) || confirmado === u.por_definir
  useSinGuardar(puedeEditar && cambiado)

  const guardar = async () => {
    const n = Number(valor.replace(',', '.'))
    if (!Number.isFinite(n) || n < 0 || (unidad === '%' && n > 100)) {
      setError(unidad === '%' ? 'Escribe un porcentaje entre 0 y 100.' : 'Escribe un número mayor o igual a 0.')
      return
    }
    setGuardando(true)
    setError(null)
    const { error: e } = await cliente.from('umbrales_alerta').update({ valor: n, por_definir: !confirmado }).eq('id', u.id)
    setGuardando(false)
    if (e) {
      setError(e.code === '42501' ? 'No tienes permiso para cambiar umbrales.' : 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.')
      return
    }
    setGuardado(true)
    alGuardar()
  }

  return (
    <li className="flex flex-col gap-2 py-3 text-base">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">
          {u.severidad === 'critica' ? 'Crítica' : 'Aviso'} · {alcance}
        </span>
        {u.por_definir ? <Insignia estado="pendiente" texto="Provisional" /> : <Insignia estado="completo" texto="Confirmado" />}
      </div>
      {puedeEditar ? (
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-valor`} className="font-semibold">
              Valor ({unidad})
            </label>
            <input
              id={`${id}-valor`}
              inputMode="decimal"
              value={valor}
              onChange={(e) => {
                setValor(e.target.value)
                setGuardado(false)
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={`${id}-error`}
              className="min-h-12 w-32 rounded-xl border-2 border-tinta-2 bg-white px-3 text-lg"
            />
          </div>
          <label className="inline-flex min-h-12 items-center gap-2">
            <input
              type="checkbox"
              checked={confirmado}
              onChange={(e) => {
                setConfirmado(e.target.checked)
                setGuardado(false)
              }}
              className="size-6"
            />
            Confirmado por el MVZ
          </label>
          <Boton onClick={() => void guardar()} disabled={guardando || !cambiado}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </Boton>
          {guardado && !cambiado ? (
            <span role="status" className="font-semibold text-verde-texto">
              Guardado
            </span>
          ) : null}
        </div>
      ) : (
        <p>
          Valor: {u.valor} {unidad}
        </p>
      )}
      <MensajeCampo id={`${id}-error`} tipo="error" mensajes={error ? [error] : []} />
    </li>
  )
}

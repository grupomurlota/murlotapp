import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { MensajeCampo } from '../../components/MensajeCampo'
import { clasesCampo } from '../../components/estilosCampo'
import { nombreCentro } from '../../lib/nombreCentro'
import { useMargenBarra } from '../../lib/useMargenBarra'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { DESCRIPCION_INDICADOR, NOMBRE_INDICADOR, conUnidad, esIndicadorConocido } from '../mando/formatoAlertas'
import type { Umbral } from '../mando/useDatosMando'
import { AvisosGuardado, ErrorCarga } from './Avisos'
import { CampoCasilla } from './Campos'
import {
  NOMBRE_SEVERIDAD,
  agruparUmbrales,
  escritoDe,
  estaCambiado,
  leerNumero,
  nombreDelLimite,
  revisarGrupo,
  unidadDe,
  type Edicion,
  type GrupoUmbral,
} from './umbrales'

interface Datos {
  umbrales: Umbral[]
  centros: Map<string, string>
}

async function leer(cliente: SupabaseClient): Promise<Datos | string> {
  const [u, c] = await Promise.all([
    cliente.from('umbrales_alerta').select('*').order('severidad'),
    cliente.from('centros').select('id, nombre'),
  ])
  if (u.error || c.error) return 'No se pudieron cargar los umbrales. Revisa tu conexión.'
  return {
    umbrales: ((u.data ?? []) as Umbral[]).filter((x) => esIndicadorConocido(x.indicador)).map((x) => ({ ...x, valor: Number(x.valor) })),
    centros: new Map(((c.data ?? []) as { id: string; nombre: string }[]).map((x) => [x.id, x.nombre])),
  }
}

/**
 * Administración → Umbrales (RF-ADM-04): los límites que disparan alertas, en una sola tabla con una
 * barra para guardar. Provisionales hasta que el MVZ los fije (P-035). Los cambian el MVZ y admin_app;
 * Dirección los ve (la base lo vuelve a revisar).
 */
export function SeccionUmbrales({ cliente, puedeEditar }: { cliente: SupabaseClient; puedeEditar: boolean }) {
  const id = useId()
  const [datos, setDatos] = useState<Datos | null>(null)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  const [recargando, setRecargando] = useState(false)
  /** Solo lo que la persona cambió, por umbral. Lo demás se lee de la base. */
  const [ediciones, setEdiciones] = useState<ReadonlyMap<string, Edicion>>(new Map())
  const [errores, setErrores] = useState<ReadonlyMap<string, string>>(new Map())
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const titulo = useRef<HTMLHeadingElement>(null)
  /** La barra desaparece al guardar o descartar: su foco pasa al título. */
  const soltarBarra = useRef(false)
  const barra = useRef<HTMLDivElement>(null)

  const aplicar = useCallback((r: Datos | string) => {
    if (typeof r === 'string') return setErrorCarga(r)
    setErrorCarga(null)
    setDatos(r)
  }, [])

  useEffect(() => {
    let activo = true
    void leer(cliente).then((r) => activo && aplicar(r))
    return () => {
      activo = false
    }
  }, [cliente, aplicar])

  const cambiados = datos?.umbrales.filter((u) => estaCambiado(u, ediciones.get(u.id))) ?? []
  const conBarra = puedeEditar && cambiados.length > 0
  useSinGuardar(conBarra)
  useMargenBarra(barra, 'abajo', conBarra)

  useEffect(() => {
    if (!soltarBarra.current || cambiados.length > 0) return
    soltarBarra.current = false
    if (document.activeElement === document.body) titulo.current?.focus()
  })

  const recargar = async () => {
    setRecargando(true)
    aplicar(await leer(cliente))
    setRecargando(false)
  }

  if (!datos) {
    return errorCarga ? <ErrorCarga mensaje={errorCarga} ocupado={recargando} alReintentar={() => void recargar()} /> : <Cargando texto="Cargando umbrales…" />
  }
  const grupos = agruparUmbrales(datos.umbrales)
  const confirmados = datos.umbrales.filter((u) => !u.por_definir).length

  const editar = (u: Umbral, cambio: Partial<Edicion>) => {
    setEdiciones((antes) => new Map(antes).set(u.id, { ...escritoDe(u, antes.get(u.id)), ...cambio }))
    setErrores((antes) => {
      const quedan = new Map(antes)
      // El orden se revisa entre los dos: al corregir uno, el aviso del otro ya no vale.
      for (const x of grupos.find((g) => g.aviso?.id === u.id || g.critica?.id === u.id)?.limites ?? []) quedan.delete(x.id)
      return quedan
    })
    setError(null)
    setExito(null)
  }

  const guardar = async () => {
    const faltan = new Map(grupos.flatMap((g) => revisarGrupo(g, ediciones)))
    setErrores(faltan)
    setError(null)
    setExito(null)
    const primero = grupos.flatMap((g) => g.limites).find((u) => faltan.has(u.id))
    if (primero) {
      const campo = document.getElementById(`${id}-${primero.id}`)
      campo?.focus()
      // El mensaje sale debajo del campo y la barra crece: se acomoda el renglón completo cuando ya están.
      requestAnimationFrame(() => campo?.closest('li')?.scrollIntoView?.({ block: 'nearest' }))
      return
    }

    setGuardando(true)
    let guardados = 0
    const enviados = new Map<string, { valor: number; por_definir: boolean }>()
    let fallo: string | null = null
    for (const u of cambiados) {
      const enviada = escritoDe(u, ediciones.get(u.id))
      const nuevo = { valor: leerNumero(enviada.valor)!, por_definir: !enviada.confirmado }
      const { error: e } = await cliente.from('umbrales_alerta').update(nuevo).eq('id', u.id)
      if (e) {
        fallo = e.code === '42501' ? 'No tienes permiso para cambiar umbrales.' : 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.'
        break
      }
      guardados += 1
      enviados.set(u.id, nuevo)
      setDatos((antes) => antes && { ...antes, umbrales: antes.umbrales.map((x) => (x.id === u.id ? { ...x, ...nuevo } : x)) })
      // Si mientras se guardaba se escribió otra cosa en ese límite, sigue como cambio sin guardar.
      setEdiciones((antes) => {
        const ahora = antes.get(u.id)
        if (ahora && (ahora.valor !== enviada.valor || ahora.confirmado !== enviada.confirmado)) return antes
        const quedan = new Map(antes)
        quedan.delete(u.id)
        return quedan
      })
    }
    setGuardando(false)
    if (fallo) setError(guardados > 0 ? `Se ${guardados === 1 ? 'guardó 1 cambio' : `guardaron ${guardados} cambios`} y faltan los demás. ${fallo}` : fallo)
    else {
      soltarBarra.current = true
      setExito(guardados === 1 ? 'Guardamos el cambio.' : `Guardamos los ${guardados} cambios.`)
    }
    // Se vuelve a leer para quedar igual que la base; lo que falta por guardar no se toca.
    if (guardados === 0) return
    const r = await leer(cliente)
    aplicar(r)
    // Sin permiso la base no da error: simplemente no cambia nada. Que no se quede dicho que sí.
    const distinto = (u: Umbral) => {
      const e = enviados.get(u.id)
      return e !== undefined && (e.valor !== u.valor || e.por_definir !== u.por_definir)
    }
    if (typeof r !== 'string' && r.umbrales.some(distinto)) {
      setExito(null)
      setError('El cambio no quedó guardado. Revisa los valores: son los que están vigentes.')
    }
  }

  const descartar = () => {
    soltarBarra.current = true
    setEdiciones(new Map())
    setErrores(new Map())
    setError(null)
    setExito(null)
  }

  const cuantos = cambiados.length === 1 ? '1 cambio' : `${cambiados.length} cambios`
  return (
    <div className="flex flex-col gap-4">
      {errorCarga ? <ErrorCarga mensaje={errorCarga} ocupado={recargando} alReintentar={() => void recargar()} /> : null}
      <div className="flex max-w-3xl flex-col gap-1">
        <h2 ref={titulo} tabIndex={-1} className="text-2xl focus:outline-none">
          Límites que disparan alertas
        </h2>
        {datos.umbrales.length > 0 ? (
          <>
            <p className="text-base font-bold">
              {confirmados} de {datos.umbrales.length} confirmados por el MVZ
            </p>
            <p className="text-base text-tinta-2">
              {confirmados < datos.umbrales.length ? 'Los que faltan son una propuesta inicial y salen como provisionales en las alertas. ' : null}
              {puedeEditar ? 'Marca «Confirmado» cuando el MVZ haya fijado el límite.' : 'Solo el MVZ y quien administra la app pueden cambiarlos.'}
            </p>
          </>
        ) : null}
      </div>
      {/* Con cambios pendientes, el error va en la barra, junto a «Guardar». */}
      <AvisosGuardado error={cambiados.length === 0 ? error : null} exito={exito} />

      {grupos.length === 0 ? (
        <EstadoVacio nota="No hay límites que puedas ver" />
      ) : (
        <ul role="list" aria-label="Límites por indicador" className="border-t-4 border-noche [&>:first-child]:border-t-0">
          {grupos.map((g) => (
            <FilaIndicador
              key={g.clave}
              id={id}
              grupo={g}
              centro={g.centro_id ? datos.centros.get(g.centro_id) : undefined}
              puedeEditar={puedeEditar}
              ediciones={ediciones}
              errores={errores}
              editar={editar}
            />
          ))}
        </ul>
      )}

      {/* La región existe desde antes para que el lector de pantalla diga que hay algo sin guardar. */}
      <p role="status" className="sr-only">
        {conBarra ? `${cuantos} sin guardar` : ''}
      </p>
      {conBarra ? (
        <div ref={barra} className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t-2 border-noche bg-costal px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:mx-0 lg:px-0">
          {error ? <MensajeCampo id={`${id}-error`} tipo="error" tamano="normal" mensajes={[error]} /> : null}
          {errores.size > 0 ? (
            <p className="flex items-center gap-2 text-base font-bold text-error">
              <Icono nombre="error" className="size-5 shrink-0" />
              {errores.size === 1 ? 'Hay 1 límite por corregir.' : `Hay ${errores.size} límites por corregir.`}
            </p>
          ) : null}
          <div className="flex items-center gap-x-5">
            <Boton className="max-sm:flex-1" ocupado={guardando} textoOcupado="Guardando…" onClick={() => void guardar()}>
              Guardar {cuantos}
            </Boton>
            <Boton variante="enlace" disabled={guardando} onClick={descartar}>
              Descartar
            </Boton>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function FilaIndicador({ id, grupo: g, centro, puedeEditar, ediciones, errores, editar }: {
  id: string
  grupo: GrupoUmbral
  centro?: string
  puedeEditar: boolean
  ediciones: ReadonlyMap<string, Edicion>
  errores: ReadonlyMap<string, string>
  editar: (u: Umbral, cambio: Partial<Edicion>) => void
}) {
  // «Toda la red» es lo normal: solo se dice cuando el límite es de una etapa o de un centro.
  const partes = [g.etapa, g.centro_id ? (centro ? nombreCentro(centro) : 'un centro') : null].filter(Boolean)
  const alcance = partes.length > 0 ? `Solo ${partes.join(' en ')}` : undefined
  const mensajes = g.limites.filter((u) => errores.has(u.id))
  return (
    <li className="grid gap-x-10 gap-y-2 border-t-2 border-linea py-4 lg:grid-cols-[minmax(0,1fr)_25rem]">
      <div>
        <h3 className="font-sans text-lg font-bold leading-tight text-tinta">{NOMBRE_INDICADOR[g.indicador]}</h3>
        {alcance ? <p className="text-base font-bold leading-snug">{alcance}</p> : null}
        <p className="text-base leading-snug text-tinta-2">{DESCRIPCION_INDICADOR[g.indicador]}</p>
      </div>
      <div className="grid grid-cols-2 gap-x-4 sm:max-w-100">
        {(['aviso', 'critica'] as const).map((severidad) => {
          const u = g[severidad]
          if (!u) {
            return (
              <div key={severidad}>
                <p className="text-base font-bold">{NOMBRE_SEVERIDAD[severidad]}</p>
                <p className="flex min-h-12 items-center text-base text-tinta-2">Sin límite</p>
              </div>
            )
          }
          const campo = `${id}-${u.id}`
          const { valor, confirmado } = escritoDe(u, ediciones.get(u.id))
          const cual = nombreDelLimite(g, severidad, alcance)
          if (!puedeEditar) {
            return (
              <div key={severidad}>
                <p className="text-base font-bold">{NOMBRE_SEVERIDAD[severidad]}</p>
                <p className="font-titulo text-xl font-extrabold tabular-nums text-noche">{conUnidad(u.valor, u.indicador)}</p>
                <p className="text-base text-tinta-2">{u.por_definir ? 'Provisional' : 'Confirmado'}</p>
              </div>
            )
          }
          const unidad = unidadDe(u, valor)
          return (
            <div key={severidad} className="flex min-w-0 flex-col">
              <label htmlFor={campo} className="pb-1 text-base font-bold">
                {NOMBRE_SEVERIDAD[severidad]}
                <span className="sr-only">
                  . Valor en {unidad === '%' ? 'porcentaje' : unidad}, {cual}
                </span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  id={campo}
                  inputMode="decimal"
                  autoComplete="off"
                  value={valor}
                  onChange={(e) => editar(u, { valor: e.target.value })}
                  aria-invalid={errores.has(u.id) || undefined}
                  aria-describedby={errores.has(u.id) ? `${campo}-error` : undefined}
                  className={`${clasesCampo({ tamano: 'normal', conError: errores.has(u.id) })} max-w-20 text-lg! tabular-nums`}
                />
                <span aria-hidden="true" className="text-base text-tinta-2">
                  {unidad}
                </span>
              </div>
              <CampoCasilla
                etiqueta="Confirmado"
                deQue={`por el MVZ: ${cual}`}
                checked={confirmado}
                onChange={(e) => editar(u, { confirmado: e.target.checked })}
              />
            </div>
          )
        })}
        {mensajes.map((u) => (
          <div key={u.id} className="col-span-2">
            <MensajeCampo id={`${id}-${u.id}-error`} tipo="error" tamano="normal" mensajes={[errores.get(u.id)!]} />
          </div>
        ))}
      </div>
    </li>
  )
}

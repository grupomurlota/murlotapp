import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { Confirmar } from '../../components/Confirmar'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { MensajeCampo } from '../../components/MensajeCampo'
import { clasesCampo } from '../../components/estilosCampo'
import { nombreCentro } from '../../lib/nombreCentro'
import { useMargenBarra } from '../../lib/useMargenBarra'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { DESCRIPCION_INDICADOR, NOMBRE_INDICADOR, conUnidad, esIndicadorConocido } from '../mando/formatoAlertas'
import type { Umbral } from '../mando/useDatosMando'
import { AjusteVisitas } from './AjusteVisitas'
import { AvisosGuardado, ErrorCarga } from './Avisos'
import { CampoCasilla, CampoOpciones } from './Campos'
import {
  NOMBRE_SEVERIDAD,
  agruparUmbrales,
  cambioDe,
  claveMinimo,
  escritoDe,
  estaCambiado,
  mismoLimite,
  nombreDelLimite,
  nuevosDelCentro,
  pideMinimoAves,
  revisarGrupo,
  tieneLimitePropio,
  unidadDe,
  type CambioUmbral,
  type Edicion,
  type GrupoUmbral,
} from './umbrales'

interface Datos {
  umbrales: Umbral[]
  /** Los propios que se quitaron: no cuentan ni se ven, pero su renglón se reutiliza al volver a ponerlos. */
  quitados: Umbral[]
  centros: Map<string, string>
  /** A los que se les puede poner un límite propio: los no archivados, por nombre. */
  elegibles: { id: string; nombre: string }[]
}

async function leer(cliente: SupabaseClient): Promise<Datos | string> {
  const [u, c] = await Promise.all([
    cliente.from('umbrales_alerta').select('*').order('severidad'),
    cliente.from('centros').select('id, nombre, archivado_en'),
  ])
  if (u.error || c.error) return 'No se pudieron cargar los umbrales. Revisa tu conexión.'
  const centros = (c.data ?? []) as { id: string; nombre: string; archivado_en?: string | null }[]
  const conocidos = ((u.data ?? []) as Umbral[]).filter((x) => esIndicadorConocido(x.indicador)).map((x) => ({ ...x, valor: Number(x.valor) }))
  return {
    umbrales: conocidos.filter((x) => x.activo),
    quitados: conocidos.filter((x) => !x.activo),
    centros: new Map(centros.map((x) => [x.id, x.nombre])),
    elegibles: centros.filter((x) => !x.archivado_en).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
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
  /** Renglón recién creado: el foco pasa a su nombre cuando ya se ve. */
  const porEnfocar = useRef<string | null>(null)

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

  useEffect(() => {
    if (!porEnfocar.current) return
    const renglon = document.getElementById(`${id}-${porEnfocar.current}`)
    if (!renglon) return
    porEnfocar.current = null
    renglon.focus()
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
  // Lo apagado no avisa: no hay valor que confirmar.
  const encendidos = datos.umbrales.filter((u) => !u.apagado)
  const confirmados = encendidos.filter((u) => !u.por_definir).length

  const editar = (u: Umbral, cambio: Partial<Edicion>) => {
    setEdiciones((antes) => new Map(antes).set(u.id, { ...escritoDe(u, antes.get(u.id)), ...cambio }))
    setErrores((antes) => {
      const quedan = new Map(antes)
      // El orden se revisa entre los dos: al corregir uno, el aviso del otro ya no vale.
      for (const x of grupos.find((g) => g.aviso?.id === u.id || g.critica?.id === u.id)?.limites ?? []) {
        quedan.delete(x.id)
        quedan.delete(claveMinimo(x))
      }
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
    const primero = grupos.flatMap((g) => g.limites.flatMap((u) => [u.id, claveMinimo(u)])).find((clave) => faltan.has(clave))
    if (primero) {
      const campo = document.getElementById(`${id}-${primero}`)
      campo?.focus()
      // El mensaje sale debajo del campo y la barra crece: se acomoda el renglón completo cuando ya están.
      requestAnimationFrame(() => campo?.closest('li')?.scrollIntoView?.({ block: 'nearest' }))
      return
    }

    setGuardando(true)
    let guardados = 0
    const enviados = new Map<string, CambioUmbral>()
    let fallo: string | null = null
    for (const u of cambiados) {
      const enviada = escritoDe(u, ediciones.get(u.id))
      const nuevo = cambioDe(u, enviada)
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
        if (ahora && (Object.keys(enviada) as (keyof Edicion)[]).some((k) => ahora[k] !== enviada[k])) return antes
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
      return e !== undefined && (Object.keys(e) as (keyof CambioUmbral)[]).some((k) => e[k] !== u[k])
    }
    if (typeof r !== 'string' && r.umbrales.some(distinto)) {
      setExito(null)
      setError('El cambio no quedó guardado. Revisa los valores: son los que están vigentes.')
    }
  }

  /** Regresa lo que salió mal, para decirlo junto al botón. */
  const crearPropio = async (g: GrupoUmbral, centroId: string): Promise<string | null> => {
    setError(null)
    setExito(null)
    // Uno que se quitó sigue en la base, inactivo: se vuelve a usar ese renglón y lo demás se crea.
    const nuevos = nuevosDelCentro(g, centroId).map((n) => ({ ...n, id: datos.quitados.find((q) => mismoLimite(q, n))?.id }))
    const porCrear = nuevos.filter((n) => !n.id).map(({ id: _sinId, ...n }) => n)
    const tabla = () => cliente.from('umbrales_alerta')
    let e = porCrear.length > 0 ? (await tabla().insert(porCrear)).error : null
    for (const { id: suId, ...n } of nuevos) if (!e && suId) e = (await tabla().update(n).eq('id', suId)).error
    // 23505: alguien más lo creó mientras tanto. Se vuelve a leer para que se vea.
    if (e && e.code !== '23505') {
      return e.code === '42501' ? 'No tienes permiso para cambiar umbrales.' : 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.'
    }
    const r = await leer(cliente)
    if (typeof r !== 'string') {
      const creado = agruparUmbrales(r.umbrales).find((x) => x.centro_id === centroId && x.indicador === g.indicador && x.etapa === g.etapa)
      if (!creado) {
        // Alguien más lo quitó mientras tanto: con lo recién leído, el siguiente intento ya lo encuentra.
        aplicar(r)
        return 'El límite no quedó guardado. Inténtalo de nuevo.'
      }
      porEnfocar.current = creado.clave
    }
    aplicar(r)
    setExito(e ? 'Ese centro ya tenía su límite propio.' : 'Creamos el límite propio. Ahora puedes cambiarlo o apagarlo solo para ese centro.')
    return null
  }

  /** Los dos renglones a la vez, o ninguno. No se borran: con `activo` en falso manda el de la red. */
  const quitarPropio = async (g: GrupoUmbral): Promise<string | null> => {
    setError(null)
    setExito(null)
    const ids = g.limites.map((u) => u.id)
    const { data, error: e } = await cliente.from('umbrales_alerta').update({ activo: false }).in('id', ids).select('id')
    if (e) return e.code === '42501' ? 'No tienes permiso para cambiar umbrales.' : 'No se pudo quitar. Revisa tu conexión e inténtalo de nuevo.'
    // Sin permiso la base no da error: simplemente no cambia nada.
    if ((data ?? []).length === 0) return 'No tienes permiso para cambiar umbrales.'
    // Lo que se había escrito en él ya no aplica, ni si después se vuelve a poner.
    setEdiciones((antes) => new Map([...antes].filter(([clave]) => !ids.includes(clave))))
    setErrores((antes) => new Map([...antes].filter(([clave]) => !g.limites.some((u) => clave === u.id || clave === claveMinimo(u)))))
    // Su renglón desaparece: el foco pasa al de la red, que es el que manda ahora.
    porEnfocar.current = `${g.indicador}|${g.limites[0]?.etapa ?? ''}|`
    setDatos((antes) => antes && { ...antes, umbrales: antes.umbrales.filter((u) => !ids.includes(u.id)), quitados: [...antes.quitados, ...g.limites.map((u) => ({ ...u, activo: false }))] })
    setExito('Quitamos el límite propio. Ese centro ya usa el de la red.')
    return null
  }

  const descartar = () => {
    soltarBarra.current = true
    setEdiciones(new Map())
    setErrores(new Map())
    setError(null)
    setExito(null)
  }

  const porCorregir = datos.umbrales.filter((u) => errores.has(u.id) || errores.has(claveMinimo(u))).length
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
              {confirmados} de {encendidos.length} confirmados por el MVZ
            </p>
            <p className="text-base text-tinta-2">
              {confirmados < encendidos.length ? 'Los que faltan son una propuesta inicial y salen como provisionales en las alertas. ' : null}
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
              // Solo a partir del límite de la red (o de una etapa en toda la red).
              paraPropio={puedeEditar && g.centro_id === null ? datos.elegibles.filter((c) => !tieneLimitePropio(g, c.id, datos.umbrales)) : []}
              crearPropio={crearPropio}
              quitarPropio={quitarPropio}
            />
          ))}
        </ul>
      )}

      <AjusteVisitas cliente={cliente} puedeEditar={puedeEditar} />

      {/* La región existe desde antes para que el lector de pantalla diga que hay algo sin guardar. */}
      <p role="status" className="sr-only">
        {conBarra ? `${cuantos} sin guardar` : ''}
      </p>
      {conBarra ? (
        <div ref={barra} className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t-2 border-noche bg-costal px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:mx-0 lg:px-0">
          {error ? <MensajeCampo id={`${id}-error`} tipo="error" tamano="normal" mensajes={[error]} /> : null}
          {porCorregir > 0 ? (
            <p className="flex items-center gap-2 text-base font-bold text-error">
              <Icono nombre="error" className="size-5 shrink-0" />
              {porCorregir === 1 ? 'Hay 1 límite por corregir.' : `Hay ${porCorregir} límites por corregir.`}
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

function FilaIndicador({ id, grupo: g, centro, puedeEditar, ediciones, errores, editar, paraPropio, crearPropio, quitarPropio }: {
  id: string
  grupo: GrupoUmbral
  centro?: string
  puedeEditar: boolean
  ediciones: ReadonlyMap<string, Edicion>
  errores: ReadonlyMap<string, string>
  editar: (u: Umbral, cambio: Partial<Edicion>) => void
  /** Centros que todavía no tienen su propio límite de esto. */
  paraPropio: Datos['elegibles']
  crearPropio: (g: GrupoUmbral, centroId: string) => Promise<string | null>
  /** Regresa lo que salió mal. */
  quitarPropio: (g: GrupoUmbral) => Promise<string | null>
}) {
  // «Toda la red» es lo normal: solo se dice cuando el límite es de una etapa o de un centro.
  const partes = [g.etapa, g.centro_id ? (centro ? nombreCentro(centro) : 'un centro') : null].filter(Boolean)
  const alcance = partes.length > 0 ? `Solo ${partes.join(' en ')}` : undefined
  const mensajes = g.limites.flatMap((u) => [u.id, claveMinimo(u)]).filter((clave) => errores.has(clave))
  return (
    <li className="@container grid gap-x-10 gap-y-2 border-t-2 border-linea py-4 lg:grid-cols-[minmax(0,1fr)_25rem]">
      <div>
        <h3 id={`${id}-${g.clave}`} tabIndex={-1} className="font-sans text-lg font-bold leading-tight text-tinta focus:outline-none">
          {NOMBRE_INDICADOR[g.indicador]}
        </h3>
        {alcance ? <p className="text-base font-bold leading-snug">{alcance}</p> : null}
        <p className="text-base leading-snug text-tinta-2">{DESCRIPCION_INDICADOR[g.indicador]}</p>
        {puedeEditar && g.limites.some(pideMinimoAves) ? (
          <p className="text-base leading-snug text-tinta-2">Con 0 aves, avisa desde la primera muerta que pase el porcentaje.</p>
        ) : null}
        {paraPropio.length > 0 ? <LimitePropio id={`${id}-propio-${g.clave}`} grupo={g} alcance={alcance} centros={paraPropio} crear={crearPropio} /> : null}
        {puedeEditar && g.centro_id !== null ? <QuitarPropio grupo={g} alcance={alcance} centro={centro ? nombreCentro(centro) : 'ese centro'} quitar={quitarPropio} /> : null}
      </div>
      {/* Con letra muy grande en celular, Aviso y Crítica van uno debajo del otro. */}
      <div className="grid grid-cols-2 gap-x-4 @max-3xs:grid-cols-1 @max-3xs:gap-y-5 sm:max-w-100">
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
          const { valor, confirmado, apagado, minimoAves } = escritoDe(u, ediciones.get(u.id))
          const conMinimo = !apagado && pideMinimoAves(u)
          const cual = nombreDelLimite(g, severidad, alcance)
          if (!puedeEditar) {
            return (
              <div key={severidad}>
                <p className="text-base font-bold">{NOMBRE_SEVERIDAD[severidad]}</p>
                {apagado ? (
                  <p className="text-base text-tinta-2">Sin alerta</p>
                ) : (
                  <>
                    <p className="font-titulo text-xl font-extrabold tabular-nums text-noche">{conUnidad(u.valor, u.indicador)}</p>
                    <p className="text-base text-tinta-2">{u.por_definir ? 'Provisional' : 'Confirmado'}</p>
                    {conMinimo && u.minimo_aves! > 0 ? (
                      <p className="text-base text-tinta-2">Desde {u.minimo_aves === 1 ? '1 ave muerta' : `${u.minimo_aves} aves muertas`} en 3 días</p>
                    ) : null}
                  </>
                )}
              </div>
            )
          }
          const unidad = unidadDe(u, valor)
          return (
            <div key={severidad} className="flex min-w-0 flex-col">
              {apagado ? (
                <>
                  <p className="pb-1 text-base font-bold">{NOMBRE_SEVERIDAD[severidad]}</p>
                  <p className="flex min-h-12 items-center text-base text-tinta-2">Sin alerta</p>
                </>
              ) : (
                <>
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
                </>
              )}
              {/* Si la base todavía no sabe apagar límites, no se ofrece. */}
              {u.apagado === undefined ? null : (
                <CampoCasilla etiqueta="Avisar" deQue={`por el límite: ${cual}`} checked={!apagado} onChange={(e) => editar(u, { apagado: !e.target.checked })} />
              )}
              {apagado ? null : (
                <CampoCasilla
                  etiqueta="Confirmado"
                  deQue={`por el MVZ: ${cual}`}
                  checked={confirmado}
                  onChange={(e) => editar(u, { confirmado: e.target.checked })}
                />
              )}
              {conMinimo ? (
                <>
                  <label htmlFor={`${id}-${claveMinimo(u)}`} className="pt-1 pb-1 text-base leading-snug">
                    Desde cuántas aves muertas en 3 días<span className="sr-only">: {cual}</span>
                  </label>
                  <input
                    id={`${id}-${claveMinimo(u)}`}
                    inputMode="numeric"
                    autoComplete="off"
                    value={minimoAves}
                    onChange={(e) => editar(u, { minimoAves: e.target.value })}
                    aria-invalid={errores.has(claveMinimo(u)) || undefined}
                    aria-describedby={errores.has(claveMinimo(u)) ? `${id}-${claveMinimo(u)}-error` : undefined}
                    className={`${clasesCampo({ tamano: 'normal', conError: errores.has(claveMinimo(u)) })} mt-auto max-w-20 text-lg! tabular-nums`}
                  />
                </>
              ) : null}
            </div>
          )
        })}
        {mensajes.map((clave) => (
          <div key={clave} className="col-span-full">
            <MensajeCampo id={`${id}-${clave}-error`} tipo="error" tamano="normal" mensajes={[errores.get(clave)!]} />
          </div>
        ))}
      </div>
    </li>
  )
}

/** El centro deja su límite propio y vuelve a usar el de la red. */
function QuitarPropio({ grupo, alcance, centro, quitar }: { grupo: GrupoUmbral; alcance?: string; centro: string; quitar: (g: GrupoUmbral) => Promise<string | null> }) {
  const boton = useRef<HTMLButtonElement>(null)
  const [confirmando, setConfirmando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const deQue = [NOMBRE_INDICADOR[grupo.indicador], alcance].filter(Boolean).join(', ').toLowerCase()
  if (!confirmando) {
    return (
      <Boton ref={boton} variante="enlace" className="self-start" onClick={() => setConfirmando(true)}>
        <span>
          Quitar límite propio<span className="sr-only">: {deQue}</span>
        </span>
      </Boton>
    )
  }
  return (
    <Confirmar
      pregunta="¿Quitar este límite propio?"
      textoConfirmar="Sí, quitar"
      ocupado={ocupado}
      textoOcupado="Quitando…"
      error={error}
      disparador={boton}
      alConfirmar={() => {
        setOcupado(true)
        setError(null)
        void quitar(grupo).then((fallo) => {
          setOcupado(false)
          setError(fallo)
        })
      }}
      alCancelar={() => {
        setConfirmando(false)
        setError(null)
      }}
    >
      {centro} volverá a usar el límite de la red.
    </Confirmar>
  )
}

/** Del límite de la red nace uno para un solo centro, igual al de la red; después se cambia o se apaga en su renglón. */
function LimitePropio({ id, grupo, alcance, centros, crear }: {
  id: string
  grupo: GrupoUmbral
  alcance?: string
  centros: Datos['elegibles']
  crear: (g: GrupoUmbral, centroId: string) => Promise<string | null>
}) {
  const [abierto, setAbierto] = useState(false)
  const [centroId, setCentroId] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const deQue = [NOMBRE_INDICADOR[grupo.indicador], alcance].filter(Boolean).join(', ').toLowerCase()

  const enviar = async () => {
    if (!centroId) {
      setError('Elige un centro.')
      document.getElementById(id)?.focus()
      return
    }
    setError(null)
    setOcupado(true)
    const fallo = await crear(grupo, centroId)
    setOcupado(false)
    if (fallo) return setError(fallo)
    setCentroId('')
    setAbierto(false)
  }

  return (
    <div className="flex flex-col gap-2">
      <Boton variante="enlace" className="self-start" aria-expanded={abierto} disabled={ocupado} onClick={() => { setAbierto(!abierto); setError(null) }}>
        <span>
          Poner un límite propio para un centro<span className="sr-only">: {deQue}</span>
        </span>
      </Boton>
      {abierto ? (
        <div className="flex max-w-100 flex-col gap-3 pb-2">
          <CampoOpciones
            id={id}
            etiqueta="Centro"
            obligatorio
            ayuda="Nace igual al de la red. Después lo cambias o lo apagas solo para ese centro."
            errores={error ? [error] : []}
            value={centroId}
            disabled={ocupado}
            onChange={(e) => { setCentroId(e.target.value); setError(null) }}
          >
            <option value="">Elige un centro</option>
            {centros.map((c) => (
              <option key={c.id} value={c.id}>
                {nombreCentro(c.nombre)}
              </option>
            ))}
          </CampoOpciones>
          <Boton variante="secundario" className="self-start" ocupado={ocupado} textoOcupado="Creando…" onClick={() => void enviar()}>
            Crear límite propio
          </Boton>
        </div>
      ) : null}
    </div>
  )
}

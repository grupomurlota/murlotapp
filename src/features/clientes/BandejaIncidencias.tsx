import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Link, useSearchParams } from 'react-router'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { ListaFilas } from '../../components/FilaLista'
import { Icono } from '../../components/Icono'
import { SeccionPlegada } from '../../components/SeccionPlegada'
import { Selector } from '../../components/Selector'
import { clasesBoton } from '../../components/estilosBoton'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { AvisosGuardado, ErrorCarga } from '../admin/Avisos'
import { useCarga } from '../admin/useCarga'
import { useAlVolver } from '../casos/useAlVolver'
import { CasoIncidencia } from './CasoIncidencia'
import { CERRADOS_QUE_SE_VEN, cargarBandeja, categoriasQueRegistra, estaAbierto, type Caso } from './datosCasos'
import type { Cliente } from './datosClientes'
import type { AvisoCambio } from './datosSolicitudes'
import { FilaCaso } from './FilaCaso'
import { ObjetivosRespuesta } from './ObjetivosRespuesta'
import { RegistrarCaso } from './RegistrarCaso'
import { avisoDeRegistro } from './useRegistro'

interface Props {
  cliente: SupabaseClient
  organizaciones: readonly Cliente[]
  /** Ya se publicó el aviso de privacidad: sin él, la base no registra casos. */
  hayAviso: boolean
}

type Filtro = 'abiertos' | 'contestar' | 'mios' | 'resueltos' | 'cerrados'

/**
 * Mando → Clientes → Incidencias (RF-MAN-05): los casos que esta persona puede ver, primero lo que nadie ha contestado,
 * y registrar uno a petición de un cliente (RF-POR-04).
 * El caso abierto va en la dirección (`&caso=<id>`), junto a lo que ya traiga la página.
 */
export function BandejaIncidencias({ cliente, organizaciones, hayAviso }: Props) {
  const { sesion, membresias } = useSesion()
  const uid = sesion?.user.id
  const [parametros, setParametros] = useSearchParams()
  const cargar = useCallback(() => cargarBandeja(cliente), [cliente])
  const { datos, cargando, error, recargar } = useCarga(cargar)
  useAlVolver(recargar)
  const [filtro, setFiltro] = useState<Filtro>('abiertos')
  const casoId = parametros.get('caso')
  const [registrando, setRegistrando] = useState(false)
  /** El que se acaba de registrar: al abrir otro, deja de verse. */
  const [aviso, setAviso] = useState<(AvisoCambio & { de: string }) | null>(null)
  const disparador = useRef<HTMLButtonElement>(null)

  // Al abrir un caso o volver a la lista, el enlace que se tocó desaparece: el foco pasa a lo nuevo.
  const vista = useRef<HTMLDivElement>(null)
  const anterior = useRef(casoId)
  useEffect(() => {
    if (anterior.current === casoId) return
    anterior.current = casoId
    if (document.activeElement === document.body) vista.current?.focus({ preventScroll: true })
  }, [casoId])

  if (!datos) return error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : <Cargando texto="Cargando casos…" />

  const enlace = (id: string | null) => {
    const p = new URLSearchParams(parametros)
    if (id) p.set('caso', id)
    else p.delete('caso')
    return { search: `?${p}` }
  }
  const nombreDe = (c: Caso) => organizaciones.find((o) => o.id === c.organizacion_id)?.nombre ?? 'Cliente'
  const listas: Record<Filtro, Caso[]> = {
    abiertos: datos.casos.filter(estaAbierto),
    contestar: datos.casos.filter((c) => c.espera_respuesta),
    mios: datos.casos.filter((c) => c.asignada_a === uid && estaAbierto(c)),
    resueltos: datos.casos.filter((c) => c.estado === 'resuelta'),
    cerrados: datos.casos.filter((c) => c.estado === 'cerrada'),
  }
  const caso = datos.casos.find((c) => c.id === casoId)
  const recien = aviso?.de === casoId ? aviso : null
  const categorias = categoriasQueRegistra(membresias)
  const esDireccion = membresias.some((m) => m.rol === 'direccion' && !m.centro_id)

  return (
    <div ref={vista} tabIndex={-1} className="flex flex-col gap-6 focus:outline-none">
      {error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : null}
      {casoId ? (
        <>
          <Link to={enlace(null)} className={`${clasesBoton({ variante: 'enlace' })} -mt-3 -mb-6 self-start`}>
            <Icono nombre="atras" className="size-5" />
            Volver a los casos
          </Link>
          <AvisosGuardado error={recien?.error ?? null} exito={recien?.exito} />
          {caso ? (
            <CasoIncidencia key={caso.id} cliente={cliente} caso={caso} bandeja={datos} titulo={nombreDe(caso)} alCambiar={recargar} />
          ) : recien && cargando ? (
            <Cargando texto="Cargando el caso…" />
          ) : recien && error ? null : (
            <EstadoVacio nota="No encontramos este caso" detalle="Puede que se haya cerrado hace tiempo o que no tengas permiso para verlo." />
          )}
        </>
      ) : registrando ? (
        <RegistrarCaso
          cliente={cliente}
          clientes={organizaciones.filter((o) => o.activa)}
          categorias={categorias}
          alRegistrar={(nuevo) => {
            setRegistrando(false)
            setAviso({ ...avisoDeRegistro(nuevo, `Registramos el caso ${nuevo.folio}. Falta contestarlo.`), de: nuevo.id })
            recargar()
            setParametros(enlace(nuevo.id).search)
          }}
          alCancelar={() => setRegistrando(false)}
          disparador={disparador}
        />
      ) : (
        <>
          {categorias.length === 0 ? null : hayAviso ? (
            <Boton ref={disparador} className="self-start" onClick={() => setRegistrando(true)}>
              <Icono nombre="sumar" className="size-5" />
              Registrar un caso
            </Boton>
          ) : (
            <p className="text-base text-tinta-2">Para registrar casos, falta que Dirección publique el aviso de privacidad.</p>
          )}
          {datos.casos.length === 0 ? (
            <EstadoVacio vacia nota="Aún no hay casos" detalle="Aquí llegan los problemas que los clientes reportan en su portal." />
          ) : (
            <>
              <Selector
                etiqueta="Casos que se ven"
                opciones={[
                  { valor: 'abiertos', etiqueta: 'Abiertos', cuenta: listas.abiertos.length },
                  { valor: 'contestar', etiqueta: 'Por contestar', cuenta: listas.contestar.length },
                  { valor: 'mios', etiqueta: 'Los que atiendo', cuenta: listas.mios.length },
                  { valor: 'resueltos', etiqueta: 'Resueltos', cuenta: listas.resueltos.length },
                  { valor: 'cerrados', etiqueta: 'Cerrados' },
                ]}
                valor={filtro}
                onCambio={setFiltro}
              />
              {listas[filtro].length > 0 ? (
                <ListaFilas fuerte aria-label="Casos">
                  {listas[filtro].map((c) => (
                    <FilaCaso key={c.id} caso={c} bandeja={datos} a={enlace(c.id)} titulo={nombreDe(c)} />
                  ))}
                </ListaFilas>
              ) : (
                <p className="text-lg leading-snug">No hay ninguno.</p>
              )}
              {filtro === 'cerrados' && listas.cerrados.length === CERRADOS_QUE_SE_VEN ? (
                <p className="text-base text-tinta-2">Se ven los últimos {CERRADOS_QUE_SE_VEN}.</p>
              ) : null}
            </>
          )}
          {esDireccion ? (
            <SeccionPlegada titulo="Tiempo objetivo" detalle="Cuánto puede tardar la primera respuesta. El cliente no lo ve.">
              <ObjetivosRespuesta cliente={cliente} objetivos={datos.objetivos} alGuardar={recargar} />
            </SeccionPlegada>
          ) : null}
        </>
      )}
    </div>
  )
}

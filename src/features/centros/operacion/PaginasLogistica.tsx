import type { ReactNode } from 'react'
import { EnlaceBoton } from '../../../components/Boton'
import { EstadoVacio } from '../../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../../components/FilaLista'
import { Icono } from '../../../components/Icono'
import { Insignia } from '../../../components/Insignia'
import { Seccion } from '../../../components/Seccion'
import { DIAS_HISTORIAL_OPERACION } from '../../../lib/offline/operacion'
import { tieneAlgunRol } from '../../../lib/supabase/roles'
import { useSesion } from '../../../lib/supabase/sesionContexto'
import { urlCaptura } from '../captura/logica'
import { Cifra } from './Cifra'
import { numero, porciento } from './formato'
import { ListaCorta } from './ListaCorta'
import { fechaCorta, unir } from './textos'
import { useOperacionActiva } from './useOperacionActiva'

/** Quién captura vehículos, entregas y acopio (roles_captura de R-14, R-15 y R-16). */
const ROLES_LOGISTICA = ['logistica'] as const

const EN_EL_PERIODO = `Últimos ${DIAS_HISTORIAL_OPERACION} días.`

/** «Registrar …»: lo principal de estas pantallas, solo para logística. */
function BotonRegistrar({ codigo, ancho = true, children }: { codigo: string; ancho?: boolean; children: ReactNode }) {
  return (
    <EnlaceBoton to={urlCaptura(codigo)} tamano="captura" ancho={ancho}>
      <Icono nombre="sumar" className="size-6" />
      {children}
    </EnlaceBoton>
  )
}

/** Vehículos del centro con su último kilometraje y las salidas recientes (RF-CEN-12). */
export function PaginaVehiculos() {
  const { catalogo, aviso, avisoOperacion, operacion } = useOperacionActiva()
  const { roles } = useSesion()
  if (aviso || !catalogo) return <>{aviso}</>
  if (avisoOperacion || !operacion) return <>{avisoOperacion}</>
  const registra = tieneAlgunRol(roles, ROLES_LOGISTICA)
  const vehiculos = operacion.vehiculos.filter((v) => v.activo)
  const km = new Map(operacion.ultimoKm.map((k) => [k.vehiculo.trim().toLowerCase(), k]))
  const salidas = operacion.salidas.slice(0, 20)
  if (vehiculos.length === 0 && salidas.length === 0) {
    return <EstadoVacio vacia nota="Aún no hay vehículos" detalle="Pide a quien administra la app que agregue los de tu centro." />
  }

  return (
    <div className="flex flex-col gap-8">
      {vehiculos.length > 0 ? (
        <Seccion titulo={vehiculos.length === 1 ? '1 vehículo' : `${vehiculos.length} vehículos`} detalle={registra ? 'Toca uno para registrar su salida.' : undefined}>
          <ListaFilas>
            {vehiculos.map((v) => {
              const ultimo = km.get(v.nombre.trim().toLowerCase())
              const abierta = salidas.find((s) => s.vehiculo?.trim().toLowerCase() === v.nombre.trim().toLowerCase() && s.km_final === null)
              return (
                <FilaLista
                  key={v.id}
                  a={registra ? urlCaptura('R-14', { vehiculo: v.nombre, ...(abierta ? {} : { km_inicial: ultimo ? String(ultimo.km) : undefined }) }) : undefined}
                  verbo={registra ? 'Registrar salida de' : undefined}
                  titulo={v.nombre}
                  detalle={v.placas ?? 'Sin placas'}
                  masDetalle={
                    <>
                      <span className="block">{ultimo ? `Kilometraje del ${fechaCorta(ultimo.fecha)}` : 'Sin kilometraje'}</span>
                      {abierta ? (
                        <span className="mt-1 block">
                          <Insignia estado="pendiente" icono="abasto" texto="En ruta" />
                        </span>
                      ) : null}
                    </>
                  }
                  valor={ultimo ? <Cifra numero={numero(ultimo.km)} unidad="km" /> : undefined}
                />
              )
            })}
          </ListaFilas>
        </Seccion>
      ) : null}
      <Seccion titulo="Salidas recientes" detalle={EN_EL_PERIODO}>
        {salidas.length === 0 ? (
          <p className="text-base text-tinta-2">Sin salidas registradas.</p>
        ) : (
          <ListaCorta
            nombre="salidas"
            filas={salidas.map((s) => (
              <FilaLista
                key={s.id}
                titulo={s.destino ?? 'Sin destino'}
                detalle={unir(s.vehiculo ?? 'vehículo sin nombre', fechaCorta(s.fecha))}
                masDetalle={s.km_recorridos === null ? 'Falta registrar el regreso' : undefined}
                valor={s.km_recorridos === null ? undefined : <Cifra numero={numero(s.km_recorridos)} unidad="km" />}
              />
            ))}
          />
        )}
      </Seccion>
    </div>
  )
}

/** Entregas a clientes, CEDIS u otros centros (RF-CEN-12). */
export function PaginaEntregas() {
  const { catalogo, aviso, avisoOperacion, operacion } = useOperacionActiva()
  const { roles } = useSesion()
  if (aviso || !catalogo) return <>{aviso}</>
  if (avisoOperacion || !operacion) return <>{avisoOperacion}</>
  const registra = tieneAlgunRol(roles, ROLES_LOGISTICA)
  const entregas = operacion.entregas.slice(0, 30)
  if (entregas.length === 0) {
    return (
      <EstadoVacio
        vacia
        nota="Aún no hay entregas"
        detalle={registra ? 'Registra la primera al entregar.' : 'Las registra logística.'}
        accion={registra ? <BotonRegistrar codigo="R-15" ancho={false}>Registrar entrega</BotonRegistrar> : undefined}
      />
    )
  }
  return (
    <div className="flex flex-col gap-8">
      {registra ? <BotonRegistrar codigo="R-15">Registrar entrega</BotonRegistrar> : null}
      <Seccion titulo="Entregas recientes" detalle={EN_EL_PERIODO}>
        <ListaCorta
          nombre="entregas"
          visibles={8}
          filas={entregas.map((e) => (
            <FilaLista
              key={e.id}
              titulo={e.destino ?? 'Sin destino'}
              detalle={e.productos ?? 'Productos sin dato'}
              masDetalle={
                <>
                  <span className="block">{unir(fechaCorta(e.fecha), e.recibio ? `recibió ${e.recibio}` : 'sin nombre de quien recibió')}</span>
                  {e.incidencias ? (
                    <span className="mt-1 block">
                      <Insignia estado="alerta" texto={`Incidencia: ${e.incidencias}`} />
                    </span>
                  ) : null}
                </>
              }
            />
          ))}
        />
      </Seccion>
    </div>
  )
}

/** Recepciones de acopio por productor, con su % de merma (RF-CEN-13). */
export function PaginaAcopio() {
  const { catalogo, aviso, avisoOperacion, operacion } = useOperacionActiva()
  const { roles } = useSesion()
  if (aviso || !catalogo) return <>{aviso}</>
  if (avisoOperacion || !operacion) return <>{avisoOperacion}</>
  const registra = tieneAlgunRol(roles, ROLES_LOGISTICA)
  const recepciones = operacion.acopio
  if (recepciones.length === 0) {
    return (
      <EstadoVacio
        vacia
        nota="Aún no hay recepciones"
        detalle={registra ? 'Registra la primera al recibir huevo de un productor.' : 'Las registra logística.'}
        accion={registra ? <BotonRegistrar codigo="R-16" ancho={false}>Registrar recepción</BotonRegistrar> : undefined}
      />
    )
  }
  const porProductor = new Map<string, { piezas: number; merma: number; veces: number }>()
  for (const r of recepciones) {
    const clave = r.productor ?? 'Sin productor'
    const p = porProductor.get(clave) ?? { piezas: 0, merma: 0, veces: 0 }
    p.piezas += r.total_piezas ?? 0
    p.merma += r.merma ?? 0
    p.veces += 1
    porProductor.set(clave, p)
  }
  const productores = [...porProductor.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es-MX'))
  return (
    <div className="flex flex-col gap-8">
      {registra ? <BotonRegistrar codigo="R-16">Registrar recepción</BotonRegistrar> : null}
      <Seccion titulo="Por productor" detalle={`${EN_EL_PERIODO} La merma es el huevo roto, picado o frágil.`}>
        <ListaFilas>
          {productores.map(([nombre, p]) => (
            <FilaLista
              key={nombre}
              titulo={nombre}
              detalle={`${numero(p.piezas)} piezas en ${p.veces} ${p.veces === 1 ? 'entrega' : 'entregas'}`}
              valor={<Cifra numero={porciento(p.piezas > 0 ? (p.merma / p.piezas) * 100 : null)} unidad="merma" />}
            />
          ))}
        </ListaFilas>
      </Seccion>
      <Seccion titulo="Recepciones recientes">
        <ListaCorta
          nombre="recepciones"
          filas={recepciones.slice(0, 15).map((r) => (
            <FilaLista
              key={r.id}
              titulo={r.productor ?? 'Sin productor'}
              detalle={`${r.total_piezas === null ? 'Piezas sin dato' : `${numero(r.total_piezas)} piezas`}, ${fechaCorta(r.fecha)}`}
              valor={<Cifra numero={porciento(r.porcentaje_merma)} unidad="merma" />}
            />
          ))}
        />
      </Seccion>
    </div>
  )
}

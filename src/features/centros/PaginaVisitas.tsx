import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { ListaFilas } from '../../components/FilaLista'
import { Icono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { DIAS_VISITAS, diaDeVisita, type VisitaCentro } from '../../lib/dominio/visitasCentro'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { encolarSalida, useVisitasCentro } from '../../lib/offline/visitasCentro'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { FilaVisita } from './FilaVisita'
import { horaDe } from './formatoHora'
import { useCatalogoActivo } from './useCatalogoActivo'

export const QUIEN_VE_VISITAS = 'Estos nombres solo los ven el responsable del centro, el MVZ y Dirección.'

/** Visitas al centro (RF-CEN-19): quién está adentro y quién entró en los últimos días. Sirve sin señal. */
export function PaginaVisitas() {
  const { centro, aviso } = useCatalogoActivo()
  const { sesion, persona } = useSesion()
  const enLinea = useEnLinea()
  const { state, pathname } = useLocation()
  const navegar = useNavigate()
  const hoy = fechaHoyMexico()
  const { visitas, diasOtraGranja, descargado, cargando, error, reintentar } = useVisitasCentro(centro?.id ?? null, hoy)
  const [salida, setSalida] = useState<{ texto: string } | null>(null)
  const [guardando, setGuardando] = useState<string | null>(null)
  const [fallo, setFallo] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  const listo = salida?.texto ?? ((state as { visita?: true } | null)?.visita ? 'Entrada guardada' : null)
  // Se vino del formulario, o el renglón cambió de lugar: el foco pasa a la confirmación.
  useEffect(() => caja.current?.focus(), [salida])
  if (aviso || !centro) return <>{aviso}</>

  // Solo las de hoy: anotar otro día una salida sería inventar la hora.
  const adentro = visitas.filter((v) => !v.salio_en && diaDeVisita(v) === hoy)
  const demas = visitas.filter((v) => !adentro.includes(v))

  const salir = async (v: VisitaCentro) => {
    if (guardando) return
    setGuardando(v.id)
    setFallo(false)
    try {
      await encolarSalida(v, sesion?.user?.id ?? persona?.id ?? null)
      setSalida({ texto: `Salida guardada a las ${horaDe(new Date().toISOString())}` })
    } catch {
      setFallo(true)
    }
    setGuardando(null)
  }

  return (
    <div className="flex flex-col gap-6">
      {listo ? (
        <div ref={caja} tabIndex={-1} className="scroll-mt-2 focus:outline-none">
          <Aviso
            tipo="exito"
            tamano="captura"
            titulo={listo}
            onCerrar={() => {
              setSalida(null)
              void navegar(pathname, { replace: true })
            }}
          >
            {enLinea ? null : 'Se envía sola al volver la señal.'}
          </Aviso>
        </div>
      ) : null}
      <EnlaceBoton to="/centros/visitas/nueva" tamano="captura" ancho>
        <Icono nombre="sumar" className="size-6" />
        Registrar visita
      </EnlaceBoton>
      {fallo ? <Aviso tipo="error" tamano="captura" titulo="No se pudo guardar en tu celular. Inténtalo de nuevo." /> : null}
      {error ? (
        <Aviso
          tipo="atencion"
          tamano="captura"
          titulo="No pudimos actualizar las visitas"
          accion={
            <Boton variante="enlace" onClick={reintentar}>
              Reintentar
            </Boton>
          }
        >
          Ves lo que hay guardado en tu celular.
        </Aviso>
      ) : null}

      {adentro.length > 0 ? (
        <Seccion titulo="Adentro ahora">
          <ListaFilas>
            {adentro.map((v) => (
              <FilaVisita key={v.id} visita={v} hoy={hoy} pide={diasOtraGranja} adentro>
                <Boton variante="secundario" tamano="captura" ancho ocupado={guardando === v.id} textoOcupado="Guardando…" onClick={() => void salir(v)}>
                  <span>
                    Registrar salida <span className="sr-only">de {v.nombre}</span>
                  </span>
                </Boton>
              </FilaVisita>
            ))}
          </ListaFilas>
        </Seccion>
      ) : null}
      {demas.length > 0 ? (
        <Seccion titulo={`Últimos ${DIAS_VISITAS} días`}>
          <ListaFilas>
            {demas.map((v) => (
              <FilaVisita key={v.id} visita={v} hoy={hoy} pide={null} />
            ))}
          </ListaFilas>
        </Seccion>
      ) : null}
      {visitas.length > 0 ? null : cargando ? (
        <Cargando texto="Descargando las visitas…" />
      ) : descargado ? (
        <EstadoVacio vacia nota="Sin visitas registradas" detalle="Aquí se anota quién entra al centro y si se desinfectó." />
      ) : null}
      {!descargado && !enLinea ? <p className="text-lg leading-snug text-tinta-2">Con señal verás las demás visitas.</p> : null}
      <p className="text-base text-tinta-2">{QUIEN_VE_VISITAS}</p>
    </div>
  )
}

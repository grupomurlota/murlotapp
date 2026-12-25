import { Aviso } from '../../components/Aviso'
import { EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { ListaFilas } from '../../components/FilaLista'
import { Seccion } from '../../components/Seccion'
import { TarjetaRutina } from '../../components/TarjetaRutina'
import { fechaLarga } from '../../lib/dominio/fechas'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { DIAS_ATRAS, diasConFaltantes } from './diasAnteriores'
import { cuandoFue } from './formatoHora'
import { useCapturasDeDias } from './useCapturasDeDias'
import { useCatalogoActivo } from './useCatalogoActivo'

/**
 * Días anteriores: lo que faltó capturar en los últimos días, del más reciente al más antiguo. Funciona sin señal
 * con lo guardado en el celular; entonces dice de cuándo es, porque otro celular pudo haber capturado.
 */
export function PaginaDiasAnteriores() {
  const { centro, catalogo, aviso, errorSincronizacion } = useCatalogoActivo()
  const { roles } = useSesion()
  const enLinea = useEnLinea()
  const hoy = fechaHoyMexico()
  const locales = useCapturasDeDias(centro?.id ?? null, hoy)
  if (aviso || !catalogo || !centro) return <>{aviso}</>
  if (!locales) return <Cargando texto="Leyendo lo guardado en tu celular…" />

  const dias = diasConFaltantes(catalogo, centro, hoy, roles, locales)
  const copia =
    !enLinea || errorSincronizacion ? (
      <Aviso tipo="info" icono="sinSenal" tamano="captura" titulo={`Esta lista es de ${cuandoFue(catalogo.sincronizadoEn)}.`}>
        Algo pudo haberse capturado después en otro celular.
      </Aviso>
    ) : null

  if (dias.length === 0) {
    return (
      <div className="flex flex-col gap-2">
        {copia}
        <EstadoVacio
          vacia
          nota="Nada pendiente de otros días"
          detalle={`No te falta capturar ninguna rutina de los últimos ${DIAS_ATRAS} días.`}
          accion={
            <EnlaceBoton to="/centros/hoy" tamano="captura">
              Volver a Hoy
            </EnlaceBoton>
          }
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-lg leading-snug">
        Esto faltó en los últimos {DIAS_ATRAS} días. Lo que captures cuenta para su día y queda como capturado después.
      </p>
      {copia}
      {dias.map(({ fecha, rutinas }) => (
        <Seccion key={fecha} titulo={<span className="inline-block first-letter:uppercase">{fechaLarga(fecha)}</span>}>
          <ListaFilas>
            {rutinas.map((r, i) => (
              <li key={r.id}>
                <TarjetaRutina nombre={r.nombre} lugar={r.lugar} estado={r.estado} a={`/centros/capturar/${r.id}`} sinLinea={i === 0} />
              </li>
            ))}
          </ListaFilas>
        </Seccion>
      ))}
    </div>
  )
}

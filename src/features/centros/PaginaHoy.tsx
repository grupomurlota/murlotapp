import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { TarjetaRutina } from '../../components/TarjetaRutina'
import { Trentera } from '../../components/Trentera'
import { contarDia, type EstadoHuevo } from '../../components/trenteraConteo'
import { diaDeLaSemana, fechaLarga } from '../../lib/dominio/fechas'
import type { ValoresCaptura } from '../../lib/routines/tipos'
import { validarCaptura } from '../../lib/routines/validar'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { aPlantillaMotor, valoresDesdeDatos } from './captura/logica'
import { combinarEstado, huevoDe, type EstadoTarjeta } from './estadoHoy'
import { rutinasDeHoy } from './rutinasCentro'
import { useCapturasDelDia, type CapturaDelDia } from './useCapturasDelDia'
import { useCatalogoActivo } from './useCatalogoActivo'

/** La charola se va llenando de izquierda a derecha: primero lo enviado, luego borradores, al final lo pendiente. */
const ORDEN_HUEVO: Record<EstadoHuevo, number> = { alerta: 0, enviado: 1, borrador: 2, vacio: 3 }

/**
 * Hoy (RF-CEN-02): qué me toca y qué falta. Trentera del día arriba y lista de rutinas con hora
 * sugerida. Funciona sin señal con lo guardado en el celular.
 */
export function PaginaHoy() {
  const { centro, catalogo, aviso } = useCatalogoActivo()
  const { roles } = useSesion()
  const hoy = fechaHoyMexico()
  // Lo capturado en este celular hoy (borradores, por enviar y enviadas), en vivo.
  const locales = useCapturasDelDia(centro?.id ?? null, hoy)
  if (aviso || !catalogo || !centro) return <>{aviso}</>

  const dia = diaDeLaSemana(hoy)
  const actividad = catalogo.planSemanal.find((p) => p.dia_semana === dia)?.actividad ?? null
  // Solo las rutinas que tu rol captura (roles_captura), igual que revisa la base al guardar.
  const porTarea = new Map<string, CapturaDelDia>()
  for (const l of locales ?? []) if (l.captura.tareaId) porTarea.set(l.captura.tareaId, l)
  const rutinas = rutinasDeHoy(catalogo, centro, hoy, roles).map((r) => {
    const local = porTarea.get(r.id)
    const estado: EstadoTarjeta = combinarEstado(r.estado, local?.captura.estado)
    // Avisos de validación (por ejemplo, «igual que ayer») de lo ya capturado: huevo yema en la trentera.
    // SUPUESTO: las alertas por umbral del MVZ llegan con el bloque 4.
    const conAviso =
      local !== undefined &&
      local.captura.estado !== 'borrador' &&
      validarCaptura(aPlantillaMotor(r.plantilla), valoresDesdeDatos(local.captura.datos), {
        ayer: local.ayer ? (valoresDesdeDatos(local.ayer) as ValoresCaptura) : undefined,
      }).avisos.length > 0
    return { ...r, estadoTarjeta: estado, conAviso }
  })
  const huevos = rutinas.map((r) => huevoDe(r.estadoTarjeta, r.conAviso)).sort((a, b) => ORDEN_HUEVO[a] - ORDEN_HUEVO[b])
  const conteo = contarDia(huevos)
  const faltan = conteo.total - conteo.enviadas
  const porEnviar = rutinas.filter((r) => r.estadoTarjeta === 'por_enviar').length

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="titulo-dia" className="flex flex-col gap-1">
        <p className="font-titulo text-xl font-semibold text-tinta-2">{centro.nombre}</p>
        <h2 id="titulo-dia" className="font-titulo text-3xl font-extrabold leading-tight first-letter:uppercase">
          {fechaLarga(hoy)}
        </h2>
        {actividad ? (
          <p className="mt-2 inline-flex items-center gap-2 self-start rounded-xl bg-pulpa px-3 py-2 text-lg">
            <Icono nombre="hoy" className="size-6 shrink-0" />
            <span>
              Hoy toca: <span className="font-semibold">{actividad}</span>
            </span>
          </p>
        ) : null}
      </section>

      {rutinas.length === 0 ? (
        <EstadoVacio
          nota="Hoy no tienes rutinas programadas"
          detalle="Si algo pasa en tu centro, captúralo desde Capturar."
          accion={
            <EnlaceBoton to="/centros/capturar" tamano="captura">
              <Icono nombre="capturar" className="size-6 shrink-0" />
              Ir a Capturar
            </EnlaceBoton>
          }
        />
      ) : (
        <>
          <section aria-labelledby="titulo-trentera" className="flex flex-col items-center gap-2">
            <h2 id="titulo-trentera" className="sr-only">
              Trentera del día
            </h2>
            <Trentera variante="dia" huevos={huevos} />
            {faltan > 0 ? (
              <p className="text-lg font-semibold">
                {faltan === 1 ? 'Te falta 1 rutina por enviar' : `Te faltan ${faltan} rutinas por enviar`}
              </p>
            ) : null}
            {porEnviar > 0 ? (
              <p className="inline-flex items-center gap-2 text-lg">
                <Icono nombre="pendiente" className="size-6 shrink-0" />
                {porEnviar === 1
                  ? '1 rutina guardada en tu celular; se envía sola.'
                  : `${porEnviar} rutinas guardadas en tu celular; se envían solas.`}
              </p>
            ) : null}
          </section>

          <section aria-labelledby="titulo-rutinas" className="flex flex-col gap-3">
            <h2 id="titulo-rutinas" className="font-titulo text-2xl font-semibold">
              Tus rutinas de hoy
            </h2>
            <ul className="flex flex-col gap-3">
              {rutinas.map((r) => (
                <li key={r.id}>
                  <TarjetaRutina
                    codigo={r.codigo}
                    nombre={r.nombre}
                    lugar={r.lugar}
                    horaSugerida={r.horaSugerida}
                    estado={r.estadoTarjeta}
                    conAviso={r.conAviso}
                    a={`/centros/capturar/${r.id}`}
                  />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}

import { EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { ListaFilas } from '../../components/FilaLista'
import { Icono } from '../../components/Icono'
import { SinCortar } from '../../components/SinCortar'
import { TarjetaRutina } from '../../components/TarjetaRutina'
import { Trentera } from '../../components/Trentera'
import { plural, type EstadoHuevoDia } from '../../components/trenteraConteo'
import { diaDeLaSemana, fechaLarga, sumarDiasFecha } from '../../lib/dominio/fechas'
import { estaCerrada, type Incidencia } from '../../lib/dominio/incidencias'
import { corteDelInforme } from '../../lib/dominio/informe'
import { loteEnElCelular, lotesPorAtender } from '../../lib/dominio/incubacion'
import { plantillaPorId } from '../../lib/offline/cache'
import { useDatosPorRevisar } from '../../lib/offline/datosRevisados'
import { esDe } from '../../lib/offline/db'
import type { ValoresCaptura } from '../../lib/routines/tipos'
import { validarCaptura } from '../../lib/routines/validar'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { AvisosHoy, type AvisoHoy } from './AvisosHoy'
import { aPlantillaMotor, valoresDesdeDatos } from './captura/logica'
import { cubiertaPorLaOtra, desdeCuando, diasConFaltantes } from './diasAnteriores'
import { combinarEstado, elegirCapturaDeTarea, faltaCapturar, huevoDe, momentoCorto, ordenarRutinas, type EstadoTarjeta } from './estadoHoy'
import { idFirma, RUTINA_INFORME, rutaInforme, useEstadoFirma } from './firmaInforme'
import { horaDe } from './formatoHora'
import { buscarPlantilla, puedeCapturar, rutinasDeHoy, type RutinaDeHoy } from './rutinasCentro'
import { useCapturasDeDias } from './useCapturasDeDias'
import { useCapturasDelDia, type CapturaDelDia } from './useCapturasDelDia'
import { useCatalogoActivo } from './useCatalogoActivo'
import { useOperacionCentro, type Operacion } from '../../lib/offline/operacion'
import { usePendientesCentro } from '../../lib/offline/pendientesCentro'
import { tieneAlgunRol } from '../../lib/supabase/roles'
import { tocaContar } from './operacion/conteo'
import { avisosLotes } from './operacion/textos'
import { useCapturasDeLotes } from './operacion/useCapturasDeLotes'
import { ROLES_FIRMAN_INFORME, ROLES_INCUBACION, ROLES_VACUNA, ROLES_VEN_PENDIENTES } from './permisosCentros'

/** La charola se va llenando de izquierda a derecha: lo enviado, lo que sigue en el celular, lo empezado y lo que falta. */
const ORDEN_HUEVO: Record<EstadoHuevoDia, number> = { alerta: 0, enviado: 1, por_enviar: 2, con_error: 3, borrador: 4, vacio: 5 }

interface RutinaVista extends RutinaDeHoy {
  estadoTarjeta: EstadoTarjeta
  conAviso: boolean
  horaEnvio: string | null
}

/**
 * Hoy (RF-CEN-02): qué me toca y qué falta. La fecha, la trentera del día con el botón de lo que sigue
 * y la lista de rutinas. Funciona sin señal con lo guardado en el celular.
 */
export function PaginaHoy() {
  const { centro, catalogo, operacion, aviso } = useCatalogoActivo()
  const { roles, sesion } = useSesion()
  const hoy = fechaHoyMexico()
  // Lo capturado en este celular hoy (borradores, por enviar y enviadas), en vivo.
  const locales = useCapturasDelDia(centro?.id ?? null, hoy)
  const deOtrosDias = useCapturasDeDias(centro?.id ?? null, hoy)
  const capturasDeLotes = useCapturasDeLotes()
  const firmaInforme = tieneAlgunRol(roles, ROLES_FIRMAN_INFORME)
  const corte = corteDelInforme(hoy)
  const estadoInforme = useEstadoFirma(firmaInforme ? (centro?.id ?? null) : null, corte, catalogo)
  const porRevisar = useDatosPorRevisar(operacion?.porRevisar ?? [])
  // Con señal, la refresca en segundo plano.
  useOperacionCentro(centro?.id ?? null, hoy)
  const { incidencias } = usePendientesCentro(tieneAlgunRol(roles, ROLES_VEN_PENDIENTES) ? (centro?.id ?? null) : null, hoy)

  const dia = diaDeLaSemana(hoy)
  const actividad = catalogo?.planSemanal.find((p) => p.dia_semana === dia)?.actividad?.trim() || null
  // El título va siempre, también mientras carga o si algo falta: es el único h1 de la pantalla.
  const encabezado = (
    <header className="flex flex-col gap-0.5">
      <h1 className="text-[1.75rem] leading-[1.1] first-letter:uppercase">{fechaLarga(hoy)}</h1>
      {actividad ? <p className="text-lg leading-snug text-tinta-2">Hoy toca {enMinuscula(actividad)}</p> : null}
    </header>
  )
  if (aviso || !catalogo || !centro) {
    return (
      <>
        {encabezado}
        {aviso}
      </>
    )
  }
  // Sin saber qué hay en el celular no se dice qué sigue: mandaría a empezar algo ya capturado.
  if (locales === null || capturasDeLotes === null) {
    return (
      <>
        {encabezado}
        <Cargando texto="Leyendo lo guardado en tu celular…" />
      </>
    )
  }

  // Una rutina puede tener varias capturas (una por área).
  const porTarea = new Map<string, CapturaDelDia[]>()
  for (const l of locales) {
    const id = l.captura.tareaId
    if (id) porTarea.set(id, [...(porTarea.get(id) ?? []), l])
  }
  const estadoDe = (id: string) =>
    combinarEstado(catalogo.tareas.find((t) => t.id === id)?.estado ?? 'pendiente', elegirCapturaDeTarea(porTarea.get(id) ?? [])?.captura.estado)
  // Solo las rutinas que tu rol captura (roles_captura), igual que revisa la base al guardar.
  const rutinas = ordenarRutinas(
    rutinasDeHoy(catalogo, centro, hoy, roles).map((r): RutinaVista => {
      const local = elegirCapturaDeTarea(porTarea.get(r.id) ?? [])
      // Avisos de validación (por ejemplo, «igual que ayer») de lo ya capturado, con la versión con la que se hizo.
      // SUPUESTO: las alertas por umbral del MVZ llegan con el bloque 4.
      const conAviso =
        local !== undefined &&
        local.captura.estado !== 'borrador' &&
        validarCaptura(aPlantillaMotor(plantillaPorId(catalogo, local.captura.plantillaId) ?? r.plantilla), valoresDesdeDatos(local.captura.datos), {
          ayer: local.ayer ? (valoresDesdeDatos(local.ayer) as ValoresCaptura) : undefined,
        }).avisos.length > 0
      const estadoTarjeta = combinarEstado(r.estado, local?.captura.estado)
      // El informe enviado con «No» sigue sin firma.
      const sinFirma = r.codigo === RUTINA_INFORME && estadoInforme === 'falta' && !faltaCapturar(estadoTarjeta)
      return {
        ...r,
        horaSugerida: momentoCorto(r.horaSugerida),
        estadoTarjeta: sinFirma ? 'pendiente' : estadoTarjeta,
        conAviso,
        // Solo se sabe la hora si se envió desde este celular.
        horaEnvio: horaDe(local?.captura.enviadaEn) || null,
      }
    })
      // El día en que una parvada cambia de módulo, la bitácora ya hecha cubre el día: con las dos, las muertes se restan dos veces.
      .filter((r) => !(faltaCapturar(r.estadoTarjeta) && cubiertaPorLaOtra(centro, hoy, r, estadoDe))),
  )
  const huevos = rutinas.map((r) => huevoDe(r.estadoTarjeta, r.conAviso)).sort((a, b) => ORDEN_HUEVO[a] - ORDEN_HUEVO[b])
  const faltan = rutinas.filter((r) => faltaCapturar(r.estadoTarjeta)).length
  const porEnviar = rutinas.filter((r) => r.estadoTarjeta === 'por_enviar').length
  const conError = rutinas.filter((r) => r.estadoTarjeta === 'con_error').length
  // Otra área que quedó a medias no le baja el estado a su rutina, pero no se envía sola: se dice aparte.
  const aMedias = rutinas
    .filter((r) => r.estadoTarjeta !== 'borrador')
    .flatMap((r) => (porTarea.get(r.id) ?? []).map((l) => l.captura))
    .filter((c) => c.estado === 'borrador' && esDe(c, sesion?.user?.id))
  // El botón lleva a lo que sigue por capturar; sin nada pendiente, a lo que no se pudo enviar.
  const sigue = rutinas.find((r) => faltaCapturar(r.estadoTarjeta)) ?? rutinas.find((r) => r.estadoTarjeta === 'con_error')

  const tieneIncubacion = catalogo.modulos.some((m) => m.tipo === 'incubacion' && m.activo)
  // Lo que ya se capturó en este celular no se vuelve a pedir, aunque falte enviarlo o descargarlo de vuelta.
  const lotes = (operacion?.lotes ?? []).map((l) => loteEnElCelular(l, capturasDeLotes.get(l.id), operacion?.sincronizadoEn ?? null).alEnviar)
  // El conteo de la bodega no es una rutina del día: no cuenta en el avance. Sin haber descargado nunca, no se sabe si ya se hizo.
  const inventario = buscarPlantilla(catalogo, centro, 'R-08')
  const faltaContar =
    inventario !== null &&
    puedeCapturar(inventario, roles) &&
    operacion !== null &&
    operacion.sincronizadoEn !== null &&
    tocaContar(catalogo.centro ?? centro, hoy, operacion, locales.map((l) => l.captura))
  // El sábado, la firma ya está en la lista. SUPUESTO: después se recuerda hasta el viernes; más tarde se firma desde Más.
  const desde = desdeCuando(catalogo, centro)
  const plantillaInforme = buscarPlantilla(catalogo, centro, RUTINA_INFORME)
  const faltaFirmar =
    corte < hoy &&
    (estadoInforme === 'falta' || estadoInforme === 'con_error') &&
    plantillaInforme !== null &&
    puedeCapturar(plantillaInforme, roles) &&
    desde !== null &&
    desde <= sumarDiasFecha(corte, -1) &&
    catalogo.tareas.find((t) => t.id === idFirma(centro.id, corte))?.estado !== 'omitida'
  const avisos = (
    <AvisosHoy
      avisos={[
        avisoVacunas(operacion?.calendario ?? [], tieneAlgunRol(roles, ROLES_VACUNA)),
        tieneIncubacion ? avisoIncubacion(lotes, hoy, tieneAlgunRol(roles, ROLES_INCUBACION)) : null,
        faltaFirmar ? avisoInforme(corte) : null,
        deOtrosDias ? avisoDiasAnteriores(diasConFaltantes(catalogo, centro, hoy, roles, deOtrosDias).reduce((n, d) => n + d.rutinas.length, 0)) : null,
        faltaContar ? AVISO_CONTEO : null,
        avisoPorRevisar(porRevisar?.length ?? 0),
        avisoPendientes(incidencias, hoy),
      ].filter((a) => a !== null)}
    />
  )

  if (rutinas.length === 0) {
    return (
      <div data-recorrido-lista="hoy" className="flex flex-col gap-2">
        {encabezado}
        {avisos}
        <EstadoVacio
          vacia
          nota="Hoy no tienes rutinas programadas"
          detalle="Si algo pasa en tu centro, captúralo desde Capturar."
          accion={
            <EnlaceBoton to="/centros/capturar" tamano="captura">
              Ir a Capturar
              <Icono nombre="siguiente" className="size-6" />
            </EnlaceBoton>
          }
        />
      </div>
    )
  }

  return (
    <div data-recorrido-lista="hoy" className="flex flex-col">
      {encabezado}

      {/* De orilla a orilla en el celular (el contenido lleva 16 px de margen). */}
      <section aria-labelledby="titulo-trentera" className="-mx-4 mt-3 flex flex-col gap-3 bg-pulpa px-4 pt-3.5 pb-4">
        {/* Lo que señala el recorrido, de orilla a orilla de la franja: sus márgenes no mueven nada. */}
        <div data-recorrido="hoy-trentera" className="-mx-4 -mt-3.5 flex flex-col gap-3 px-4 pt-3.5">
          <Trentera variante="dia" huevos={huevos} charola={false} resumen={false} celebrar={aMedias.length === 0} />
          <div className="flex flex-col gap-1">
            <h2 id="titulo-trentera" className="text-xl">
              {tituloAvance(faltan, rutinas.length, porEnviar, conError, aMedias.length)}
            </h2>
            {conError > 0 ? (
              <p className="flex items-start gap-1.5 text-base leading-snug font-bold text-tinta">
                <Icono nombre="alertas" className="size-5 shrink-0" />
                {conError === 1 ? '1 no se pudo enviar. Revísala en la lista.' : `${conError} no se pudieron enviar. Revísalas en la lista.`}
              </p>
            ) : null}
            {porEnviar > 0 ? (
              <p className="text-base leading-snug text-tinta">
                {porEnviar === 1
                  ? '1 guardada en tu celular, se envía sola.'
                  : `${porEnviar} guardadas en tu celular, se envían solas.`}
              </p>
            ) : null}
            {aMedias.length > 0 ? (
              <EnlaceBoton
                to={aMedias.length === 1 ? `/centros/capturas/${encodeURIComponent(aMedias[0].id)}` : '/centros/pendientes'}
                variante="enlace"
                sobre="pulpa"
                className="self-start"
              >
                <Icono nombre="capturar" className="size-5" />
                {aMedias.length === 1
                  ? '1 a medias en tu celular. Termínala para que se envíe.'
                  : `${aMedias.length} a medias en tu celular. Termínalas para que se envíen.`}
              </EnlaceBoton>
            ) : null}
          </div>
        </div>
        {sigue ? (
          <EnlaceBoton to={rutaDe(sigue, hoy)} data-recorrido="hoy-sigue" tamano="captura" ancho sobre="pulpa">
            <span className="min-w-0">
              {VERBO_BOTON[sigue.estadoTarjeta] ?? 'Capturar '}
              <SinCortar>{nombreCorto(sigue)}</SinCortar>
              {sigue.lugar ? <span className="sr-only">{`, ${sigue.nombre}`}</span> : null}
            </span>
            <Icono nombre="siguiente" className="size-6" />
          </EnlaceBoton>
        ) : null}
      </section>

      {avisos}

      <section aria-labelledby="titulo-rutinas">
        <h2 id="titulo-rutinas" className="sr-only">
          Tus rutinas de hoy
        </h2>
        <ListaFilas fuerte>
          {rutinas.map((r, i) => (
            <li key={r.id}>
              <TarjetaRutina
                nombre={r.nombre}
                lugar={r.lugar}
                horaSugerida={r.horaSugerida}
                horaEnvio={r.horaEnvio}
                estado={r.estadoTarjeta}
                conAviso={r.conAviso}
                a={rutaDe(r, hoy)}
                sinLinea={i === 0}
              />
            </li>
          ))}
        </ListaFilas>
      </section>
    </div>
  )
}

/** El informe del sábado se revisa antes de firmarlo; lo demás se captura de una vez. */
const rutaDe = (r: RutinaDeHoy, hoy: string) => (r.codigo === RUTINA_INFORME ? rutaInforme(hoy) : `/centros/capturar/${r.id}`)

const VERBO_BOTON: Partial<Record<EstadoTarjeta, string>> = { borrador: 'Seguir con ', con_error: 'Revisar ' }

/** «Te faltan 4 de 5 rutinas»; sin nada por capturar, lo dice sin confundirlo con que ya llegó todo. */
function tituloAvance(faltan: number, total: number, porEnviar: number, conError: number, aMedias: number): string {
  if (faltan > 0) {
    if (total === 1) return 'Te falta 1 rutina'
    return faltan === 1 ? `Te falta 1 de ${total} rutinas` : `Te faltan ${faltan} de ${total} rutinas`
  }
  if (conError > 0) return conError === 1 ? 'Te falta revisar 1 rutina' : `Te falta revisar ${conError} rutinas`
  if (aMedias > 0) return aMedias === 1 ? 'Te falta terminar 1 captura' : `Te falta terminar ${aMedias} capturas`
  return porEnviar > 0 ? 'Todo lo de hoy ya está capturado' : 'Todo lo de hoy ya se envió'
}

/** Cómo se llama en el botón: la parvada o el área; si es de todo el centro, la rutina. */
function nombreCorto(r: RutinaDeHoy): string {
  if (!r.lugar) return enMinuscula(r.nombre)
  return r.parvadaId ? (r.lugar.split(', ')[0] ?? r.lugar) : r.lugar
}

/** «Limpieza de corrales» → «limpieza de corrales», para seguir una frase. Las siglas se quedan igual. */
function enMinuscula(texto: string): string {
  return /^\p{Lu}\p{Ll}/u.test(texto) ? texto.charAt(0).toLocaleLowerCase('es-MX') + texto.slice(1) : texto
}

/** Vacunas vencidas o de hoy (RF-CEN-09): un renglón con ícono y palabra, no solo color. */
function avisoVacunas(calendario: Operacion['calendario'], registra: boolean): AvisoHoy | null {
  const vencidas = calendario.filter((v) => v.estado === 'vencida').length
  const hoy = calendario.filter((v) => v.estado === 'hoy').length
  if (vencidas === 0 && hoy === 0) return null
  const textoHoy = hoy === 1 ? '1 vacuna toca hoy' : `${hoy} vacunas tocan hoy`
  const textoVencidas = vencidas === 1 ? '1 vacuna vencida' : `${vencidas} vacunas vencidas`
  return {
    id: 'vacunas',
    icono: vencidas > 0 ? 'alertas' : 'jeringa',
    tono: vencidas > 0 ? 'error' : 'normal',
    titulo: vencidas > 0 ? textoVencidas : textoHoy,
    detalle: vencidas > 0 && hoy > 0 ? textoHoy : undefined,
    a: '/centros/vacunas',
    textoAccion: registra ? 'Registrar' : 'Ver',
  }
}

/** Lotes que hoy pasan a nacedora o nacen, y los atrasados (RF-CEN-11). Nunca en rojo: los días son un supuesto. */
function avisoIncubacion(lotes: Operacion['lotes'], hoy: string, registra: boolean): AvisoHoy | null {
  const cuenta = lotesPorAtender(lotes, hoy)
  const [titulo, ...demas] = avisosLotes(cuenta)
  if (!titulo) return null
  return {
    id: 'incubacion',
    icono: cuenta.atrasados.nacedora + cuenta.atrasados.nacimiento > 0 ? 'alertas' : 'incubadora',
    tono: 'normal',
    titulo,
    detalle: demas.join(', ') || undefined,
    a: '/centros/incubacion',
    textoAccion: registra ? 'Registrar' : 'Ver',
  }
}

const AVISO_CONTEO: AvisoHoy = {
  id: 'conteo',
  icono: 'inventario',
  tono: 'normal',
  titulo: 'Hoy toca contar la bodega',
  a: '/centros/inventario/conteo',
  textoAccion: 'Contar',
}

/** El informe del sábado que nadie ha firmado. También va en la bandeja de avisos (RF-AVI-01). */
function avisoInforme(corte: string): AvisoHoy {
  return {
    id: 'informe',
    icono: 'reportes',
    tono: 'normal',
    titulo: `Falta firmar el informe del ${fechaLarga(corte).split(' de ')[0]}`,
    a: rutaInforme(corte),
    textoAccion: 'Revisar',
  }
}

/** Lo que faltó capturar en los últimos días. No cambia el avance de hoy. */
function avisoDiasAnteriores(faltan: number): AvisoHoy | null {
  if (faltan === 0) return null
  return {
    id: 'dias_anteriores',
    icono: 'pendiente',
    tono: 'normal',
    titulo: faltan === 1 ? 'Falta 1 rutina de días anteriores' : `Faltan ${faltan} rutinas de días anteriores`,
    a: '/centros/dias-anteriores',
    textoAccion: 'Ver',
  }
}

/** Números que se repiten o que no cuadran (RF-CEN-07). No es una alerta: va en neutro. */
function avisoPorRevisar(cuantos: number): AvisoHoy | null {
  if (cuantos === 0) return null
  return {
    id: 'revisar',
    icono: 'cambiar',
    tono: 'normal',
    titulo: `${plural(cuantos, 'dato', 'datos')} por revisar`,
    detalle: 'Pueden estar bien. Solo échales un ojo.',
    a: '/centros/choques',
    textoAccion: 'Ver',
  }
}

/** Solo lo urgente o con la fecha vencida (RF-CEN-16). Los demás pendientes se ven en Más. */
function avisoPendientes(incidencias: Incidencia[], hoy: string): AvisoHoy | null {
  const abiertos = incidencias.filter((i) => !estaCerrada(i.estado))
  const urgentes = abiertos.filter((i) => i.prioridad === 'urgente').length
  const vencidos = abiertos.filter((i) => i.prioridad !== 'urgente' && i.para_el !== null && i.para_el < hoy).length
  if (urgentes === 0 && vencidos === 0) return null
  return {
    id: 'pendientes',
    icono: urgentes > 0 ? 'alertas' : 'lista',
    // SUPUESTO: uno urgente va con lo grave, para que no quede oculto detrás de los demás avisos.
    tono: urgentes > 0 ? 'error' : 'normal',
    titulo: urgentes > 0 ? plural(urgentes, 'pendiente urgente', 'pendientes urgentes') : `${plural(vencidos, 'pendiente', 'pendientes')} con la fecha vencida`,
    detalle: urgentes > 0 && vencidos > 0 ? `${vencidos} más con la fecha vencida` : undefined,
    a: '/centros/pendientes-centro',
    textoAccion: 'Ver',
  }
}

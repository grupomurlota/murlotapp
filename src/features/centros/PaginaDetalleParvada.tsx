import { useParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { Seccion } from '../../components/Seccion'
import { SinCortar } from '../../components/SinCortar'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { etiquetaEtapa, textoEdadSeguro } from '../../lib/dominio/parvadas'
import type { AvesParvada, CentroRed, MovimientoParvada, Operacion, VacunaCalendario } from '../../lib/offline/operacion'
import { nombreCentro } from '../../lib/nombreCentro'
import { tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import type { Parvada } from '../../lib/supabase/tipos'
import { usePantalla } from '../../lib/usePantalla'
import { urlCaptura } from './captura/logica'
import { AnularMovimiento } from './operacion/AnularMovimiento'
import { Cifra } from './operacion/Cifra'
import { NOMBRE_MOVIMIENTO, numero, porciento } from './operacion/formato'
import { ListaCorta } from './operacion/ListaCorta'
import { cuandoToca, fechaCorta, numerosPegados, porFechaQueToca, textoDiferencia, unir } from './operacion/textos'
import { useCapturasDeMovimientos } from './operacion/useCapturasDeMovimientos'
import { claveDosis, seMuestra, useDecisionesDeVacunas } from './operacion/useDecisionesDeVacunas'
import { useOperacionActiva } from './operacion/useOperacionActiva'
import { FilaVacuna, VacunasSinRegistro, type AccionesVacuna } from './operacion/VacunasFilas'
import { ROLES_MOVIMIENTO, ROLES_PARVADA, ROLES_VACUNA, ROLES_VEN_MOVIMIENTOS } from './permisosCentros'
import { puedeAclararVacunas, puedeContarYCerrar } from './rutinasCentro'

/**
 * Detalle de una parvada (RF-CEN-08): lo que hay que atender, aves de hoy, vacunas, movimientos y datos. Contar,
 * cerrar y anular aparecen cuando la rutina de movimientos guardada en el celular ya los conoce.
 */
export function PaginaDetalleParvada() {
  const { id } = useParams()
  const { catalogo, centro, aviso, operacion, hoy } = useOperacionActiva()
  const { roles, sesion, persona } = useSesion()
  const locales = useCapturasDeMovimientos(centro?.id ?? null)
  const decisiones = useDecisionesDeVacunas(operacion?.sincronizadoEn)
  const parvada = catalogo?.parvadas.find((p) => p.id === id)
  // La clave es el título de la barra (h1).
  usePantalla({ titulo: parvada?.codigo })
  if (aviso || !catalogo || !centro) return <>{aviso}</>
  if (!parvada) {
    return (
      <EstadoVacio
        nota="No encontramos esta parvada en tu centro"
        detalle="Puede ser de otro centro o ya no estar activa."
        accion={
          <EnlaceBoton to="/centros/parvadas" variante="secundario">
            Ver las parvadas
          </EnlaceBoton>
        }
      />
    )
  }

  const linea = catalogo.lineas.find((l) => l.id === parvada.linea_id)
  const areas = new Map(catalogo.areas.map((a) => [a.id, a.nombre]))
  let nacimiento = parvada.fecha_nacimiento
  try {
    nacimiento = fechaConAnio(parvada.fecha_nacimiento)
  } catch {
    // Se muestra la fecha tal cual si no tiene el formato esperado.
  }
  const aves = operacion?.aves.find((a) => a.parvada_id === parvada.id) ?? null
  /** Una junta que trajo aves a esta parvada. Se anula desde la otra. */
  const llegaron = (m: MovimientoParvada) => m.tipo === 'juntar' && m.parvada_destino_id === parvada.id
  // Por su fecha: anular uno viejo no lo sube al principio.
  const movimientos = (operacion?.movimientos ?? [])
    .filter((m) => m.parvada_id === parvada.id || llegaron(m))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || horaDe(b) - horaDe(a))
  const cerrada = !parvada.activa && Boolean(parvada.cerrada_en)
  const conConteo = puedeContarYCerrar(catalogo, centro)
  const mueve = tieneAlgunRol(roles, ROLES_MOVIMIENTO)
  const ofreceCerrar = conConteo && mueve && parvada.activa && aves !== null && !aves.aproximado && aves.hembras_actuales + aves.machos_actuales === 0
  const anula = conConteo && mueve && locales !== null
  const lugares: Lugares = { areas, parvadas: catalogo.parvadas, centros: operacion?.centrosRed ?? [] }
  // Mientras la separación que la creó no llegue, el servidor no conoce esta parvada.
  const sinCrear = (operacion?.movimientos ?? []).some((m) => m.id === parvada.id && m.sinEnviar && !m.anulado)
  const cierresSinEnviar = movimientos.filter((m) => m.tipo === 'cierre' && m.sinEnviar)
  // El plan de vacunas llega con la descarga: el de una recién separada o reabierta puede faltar todavía.
  // Una recién dada de alta llega primero en el catálogo: mientras no traiga sus aves, tampoco se sabe de su plan.
  const planPorLlegar = !operacion?.sincronizadoEn || aves === null || sinCrear || cierresSinEnviar.some((m) => m.anulado)
  const registraVacuna = tieneAlgunRol(roles, ROLES_VACUNA)
  const acciones: AccionesVacuna = { registra: registraVacuna, aclara: puedeAclararVacunas(catalogo, centro), decisiones }
  const vacunas = (operacion?.calendario ?? []).filter((v) => v.parvada_id === parvada.id && seMuestra(v, registraVacuna)).sort(porFechaQueToca)
  const pendientes = vacunas.filter((v) => v.estado === 'vencida' || v.estado === 'hoy' || v.estado === 'proxima')
  const aplicadas = vacunas.filter((v) => v.estado === 'aplicada').slice(-4).reverse()
  const sinRegistro = vacunas.filter((v) => v.estado === 'sin_registro')
  const conRenglon = [...pendientes, ...aplicadas]
  // Lo que toca ahora: la vencida más vieja o, si no hay, la de hoy. Lo que ya se aplazó o aclaró en este celular, no.
  const porAtender = pendientes.filter((v) => !decisiones.has(claveDosis(v)))
  const urgente = porAtender.find((v) => v.estado === 'vencida') ?? porAtender.find((v) => v.estado === 'hoy') ?? null

  const origen = catalogo.parvadas.find((p) => p.id === parvada.origen_parvada_id)
  const datos: [string, string][] = [
    ['Línea genética', linea ? `${linea.nombre}${linea.color_huevo ? ` (huevo ${linea.color_huevo.toLowerCase()})` : ''}` : 'Sin línea'],
    ['Nacimiento', nacimiento],
    ['Lote de origen', parvada.lote_origen ?? 'Sin dato'],
    ...(origen ? [['Se separó de', origen.codigo] as [string, string]] : []),
    ['Destino', parvada.destino === 'cliente' ? 'Cliente' : 'Propia'],
  ]

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <p className="text-lg leading-snug">
          <span className="block font-bold">{`${etiquetaEtapa(parvada.etapa)}, ${numerosPegados(textoEdadSeguro(parvada.fecha_nacimiento, hoy))}`}</span>
          <span className="block text-tinta-2">
            <SinCortar>{(parvada.area_id && areas.get(parvada.area_id)) || 'Sin área'}</SinCortar>
          </span>
        </p>
        {cerrada ? <Cerrada parvada={parvada} aves={aves} /> : null}
        {conConteo && parvada.activa && (aves?.sin_cuadrar ?? 0) > 0 ? <SinCuadrar aves={aves?.sin_cuadrar ?? 0} cuenta={mueve} vacia={ofreceCerrar} /> : null}
        {ofreceCerrar ? (
          <EnlaceBoton to={urlCaptura('R-07', { parvada: parvada.id, tipo: 'cierre' })} tamano="captura" ancho>
            Cerrar parvada
          </EnlaceBoton>
        ) : urgente ? (
          <LoQueToca vacuna={urgente} registra={registraVacuna} />
        ) : null}
        <CifrasAves parvada={parvada} aves={aves} conConteo={conConteo} />
        {mueve && !cerrada ? (
          <div className="flex flex-col gap-2">
            <EnlaceBoton to={urlCaptura('R-07', { parvada: parvada.id, de_corral: parvada.area_id })} variante="secundario" tamano="captura" ancho className="px-1!">
              <Icono nombre="cambiar" className="size-6" />
              Registrar movimiento
            </EnlaceBoton>
            {conConteo ? (
              <EnlaceBoton to={urlCaptura('R-07', { parvada: parvada.id, tipo: 'conteo' })} variante="secundario" tamano="captura" ancho>
                <Icono nombre="gallina" className="size-6" />
                Contar aves
              </EnlaceBoton>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* El plan de vacunas solo trae parvadas activas: en una cerrada no hay qué mostrar. */}
      {cerrada ? null : (
        <Seccion titulo="Vacunas">
          {vacunas.length === 0 ? (
            <p className="text-base text-tinta-2">{planPorLlegar ? 'Con señal verás aquí sus vacunas.' : 'Sin vacunas en el plan para esta parvada.'}</p>
          ) : conRenglon.length > 0 ? (
            <ListaFilas>
              {conRenglon.map((v) => (
                <FilaVacuna key={v.plan_id} vacuna={v} acciones={acciones} />
              ))}
            </ListaFilas>
          ) : null}
          {registraVacuna ? (
            <EnlaceBoton to={urlCaptura('R-05', { parvada: parvada.id })} variante="secundario" tamano="captura" ancho>
              <Icono nombre="jeringa" className="size-6" />
              {pendientes.length > 0 ? 'Registrar otra vacuna' : 'Registrar vacuna'}
            </EnlaceBoton>
          ) : null}
        </Seccion>
      )}

      <Seccion titulo="Movimientos">
        {anula && cerrada && cierresSinEnviar.some((m) => !m.anulado) ? (
          <p className="text-base">El cierre todavía no se envía. Cuando llegue podrás anularlo.</p>
        ) : anula && cerrada && movimientos.some((m) => m.tipo !== 'cierre' && !m.anulado && !llegaron(m)) ? (
          <p className="text-base">Para anular otro movimiento, anula primero el cierre.</p>
        ) : null}
        {movimientos.length === 0 ? (
          <p className="text-base text-tinta-2">
            {tieneAlgunRol(roles, ROLES_VEN_MOVIMIENTOS) ? 'Sin traslados, salidas ni descartes registrados.' : 'Los movimientos los lleva el responsable del centro.'}
          </p>
        ) : (
          <ListaCorta
            nombre="movimientos"
            filas={movimientos.map((m) => {
              const recibidas = llegaron(m)
              const otra = catalogo.parvadas.find((p) => p.id === m.parvada_id)?.codigo ?? 'otra parvada'
              const nombre = recibidas ? `Llegaron de ${otra}` : (NOMBRE_MOVIMIENTO[m.tipo ?? ''] ?? m.tipo ?? 'Movimiento')
              return (
                <FilaLista
                  key={m.id}
                  titulo={nombre}
                  detalle={recibidas ? undefined : detalleDe(m, lugares)}
                  masDetalle={
                    m.anulado ? (
                      <>
                        <span className="block">{fechaCorta(m.fecha)}</span>
                        <Insignia estado="pendiente" icono="cerrar" texto={m.sinEnviar ? 'Anulado, por enviar' : 'Anulado'} />
                      </>
                    ) : m.sinEnviar ? (
                      `${fechaCorta(m.fecha)}, por enviar`
                    ) : (
                      fechaCorta(m.fecha)
                    )
                  }
                  valor={m.aves === null ? undefined : <Cifra numero={numero(m.aves)} unidad={m.aves === 1 ? 'ave' : 'aves'} />}
                >
                  {recibidas && anula && !m.anulado ? <p className="text-base">{`Se anula desde ${otra}.`}</p> : null}
                  {/* Con la parvada cerrada, las aves que regresaran se quedarían en 0. */}
                  {anula && !recibidas && (!m.sinEnviar || m.anulado) && (!cerrada || m.tipo === 'cierre') ? (
                    <AnularMovimiento
                      movimiento={m}
                      nombre={nombre}
                      centroId={centro.id}
                      autorId={sesion?.user?.id ?? persona?.id ?? null}
                      conError={locales.anulacionConError.has(m.id)}
                      nuevaCerrada={catalogo.parvadas.some((p) => p.id === m.id && !p.activa)}
                      nuevaConCapturas={m.tipo === 'separar' && (locales.conCapturas.has(m.id) || yaTieneCapturas(m.id, operacion))}
                    />
                  ) : null}
                </FilaLista>
              )
            })}
          />
        )}
      </Seccion>

      {cerrada ? null : <VacunasSinRegistro vacunas={sinRegistro} acciones={acciones} plegada />}

      <Seccion titulo="Datos">
        <dl>
          {datos.map(([etiqueta, valor]) => (
            <div key={etiqueta} className="flex flex-wrap justify-between gap-x-4 border-t-2 border-linea py-2.5 text-base">
              <dt className="text-tinta-2">{etiqueta}</dt>
              {/* Con letra grande el dato baja de renglón en lugar de partirse letra por letra. */}
              <dd className="max-w-full grow basis-[min-content] text-right font-bold break-words text-balance">
                <SinCortar>{valor}</SinCortar>
              </dd>
            </div>
          ))}
        </dl>
        {!tieneAlgunRol(roles, ROLES_PARVADA) ? null : sinCrear ? (
          <p className="text-base text-tinta-2">Podrás editar sus datos cuando se envíe el movimiento que la separó.</p>
        ) : (
          <EnlaceBoton to={`/centros/parvadas/${parvada.id}/editar`} variante="secundario" tamano="captura" ancho>
            <Icono nombre="lapiz" className="size-6" />
            Editar datos
          </EnlaceBoton>
        )}
      </Seccion>
    </div>
  )
}

const horaDe = (m: MovimientoParvada): number => Date.parse(m.capturado_inicial_en ?? m.capturado_en ?? '') || 0

/** ¿Lo descargado ya trae algo de esa parvada? La base no deja anular la separación que la creó. */
function yaTieneCapturas(parvadaId: string, operacion: Operacion | null): boolean {
  return (
    (operacion?.movimientos ?? []).some((m) => !m.anulado && (m.parvada_id === parvadaId || m.parvada_destino_id === parvadaId)) ||
    Boolean(operacion?.aves.find((a) => a.parvada_id === parvadaId)?.ultima_bitacora)
  )
}

/** Una parvada cerrada, y si después llegaron registros que mueven su cuenta: no la reabren ni se le pide un conteo. */
function Cerrada({ parvada, aves }: { parvada: Parvada; aves: AvesParvada | null }) {
  return (
    <>
      <div className="text-lg leading-snug">
        <p className="font-bold">{`Cerrada el ${fechaConAnio(parvada.cerrada_en ?? '')}`}</p>
        {parvada.motivo_cierre ? <p className="wrap-anywhere text-tinta-2">{parvada.motivo_cierre}</p> : null}
      </div>
      {(aves?.saldo_hembras ?? 0) !== 0 || (aves?.saldo_machos ?? 0) !== 0 ? (
        <Aviso tipo="atencion" titulo="Llegaron registros con fecha posterior al cierre. Si la parvada sigue, anula el cierre." />
      ) : null}
    </>
  )
}

/** Se registraron más salidas o muertas que las aves que había. `vacia`: en la app ya no queda ninguna y se puede cerrar. */
function SinCuadrar({ aves, cuenta, vacia }: { aves: number; cuenta: boolean; vacia: boolean }) {
  const faltan = aves === 1 ? 'Falta 1 ave por cuadrar.' : `Faltan ${numero(aves)} aves por cuadrar.`
  const que = vacia ? 'Si ya no queda ninguna, cierra la parvada; si quedan, haz un conteo.' : cuenta ? 'Haz un conteo.' : 'Pide un conteo a tu responsable.'
  return <Aviso tipo="atencion" titulo={`${faltan} ${que}`} />
}

/** Cifras grandes con su etiqueta abajo. Sin el cálculo del servidor solo se sabe con cuántas empezó. */
function CifrasAves({ parvada: p, aves, conConteo }: { parvada: Parvada; aves: AvesParvada | null; conConteo: boolean }) {
  const conMachos = p.machos_iniciales > 0 || (aves?.machos_actuales ?? 0) > 0
  const [muertasH, muertasM] = [aves?.mortalidad_hembras_acumulada ?? null, aves?.mortalidad_machos_acumulada ?? null]
  const muertas = muertasH === null || muertasM === null ? null : muertasH + muertasM
  const porcentaje = aves?.porcentaje_mortalidad_acumulada ?? null
  // Con las que llegaron de otra parvada puede haber más que al inicio: «306, de 110» confunde.
  const de = (hoy: number, inicio: number) => (hoy > inicio ? '' : `, de\u00a0${numero(inicio)}`)
  // En una cerrada, lo último que fijó las aves fue el cierre: no se llama conteo.
  const conteo = conConteo && p.activa ? aves?.ultimo_conteo_fecha : null
  const diferencia = textoDiferencia(aves?.ultimo_conteo_diferencia)
  const cifras: { clave: string; cifra: number; de: string; grande?: boolean }[] = aves
    ? [
        { clave: 'h', cifra: aves.hembras_actuales, de: `hembras hoy${de(aves.hembras_actuales, p.hembras_iniciales)}`, grande: true },
        ...(conMachos ? [{ clave: 'm', cifra: aves.machos_actuales, de: `machos hoy${de(aves.machos_actuales, p.machos_iniciales)}`, grande: true }] : []),
        // Quien solo ve las aves de hoy recibe nulo lo demás: no se muestra.
        ...(muertas === null ? [] : [{ clave: 'x', cifra: muertas, de: `muertas desde el inicio${porcentaje === null ? '' : `, ${porciento(porcentaje)}`}` }]),
        ...(aves.salidas_acumuladas === null ? [] : [{ clave: 's', cifra: aves.salidas_acumuladas, de: 'en salidas y descartes' }]),
      ]
    : [
        { clave: 'h', cifra: p.hembras_iniciales, de: 'hembras al inicio', grande: true },
        ...(conMachos ? [{ clave: 'm', cifra: p.machos_iniciales, de: 'machos al inicio', grande: true }] : []),
      ]
  return (
    <div className="flex flex-col gap-2">
      <dl aria-label="Aves" className="flex flex-wrap gap-x-4 gap-y-3">
        {/* Dos por renglón; con letra grande, una. */}
        {cifras.map((c) => (
          <div key={c.clave} className={`flex min-w-[min(100%,7rem)] flex-col-reverse justify-end ${c.grande && !conMachos ? 'basis-full' : 'flex-[1_1_40%]'}`}>
            <dt className="text-base leading-snug text-tinta-2">{c.de}</dt>
            <dd className={`font-titulo font-extrabold leading-tight text-noche ${c.grande ? 'text-4xl' : 'text-2xl'}`}>{numero(c.cifra)}</dd>
          </div>
        ))}
      </dl>
      {conteo ? <p className="text-base">{`Conteo del ${fechaCorta(conteo)}${diferencia ? `: ${diferencia}` : ''}`}</p> : null}
      {!aves ? <p className="text-base text-tinta-2">Con señal se calculan las aves de hoy.</p> : null}
      {aves?.aproximado ? <p className="text-base text-tinta-2">Número aproximado. Se recalcula al enviar.</p> : null}
    </div>
  )
}

/** La vacuna vencida o de hoy, con el único botón amarillo de la pantalla. */
function LoQueToca({ vacuna: v, registra }: { vacuna: VacunaCalendario; registra: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      <p>
        <Insignia estado={v.estado === 'vencida' ? 'alerta' : 'aviso'} texto={`${v.nombre}: ${cuandoToca(v).toLowerCase()}`} />
      </p>
      {registra ? (
        <EnlaceBoton to={urlCaptura('R-05', { parvada: v.parvada_id, vacuna: v.vacuna, via: v.via })} tamano="captura" ancho>
          <Icono nombre="jeringa" className="size-6" />
          Registrar {v.nombre}
        </EnlaceBoton>
      ) : null}
    </div>
  )
}

interface Lugares {
  areas: ReadonlyMap<string, string>
  parvadas: readonly Parvada[]
  centros: readonly CentroRed[]
}

/** Lo que distingue a cada movimiento: a dónde fueron las aves, con quién o cuánto cambió la cuenta. */
function detalleDe(m: MovimientoParvada, { areas, parvadas, centros }: Lugares): string | undefined {
  const de = areas.get(m.de_area_id ?? '')
  const codigo = (id: string | null | undefined) => parvadas.find((p) => p.id === id)?.codigo
  switch (m.tipo) {
    case 'separar':
      return codigo(m.id) ? `Parvada nueva: ${codigo(m.id)}` : undefined
    case 'juntar':
      return codigo(m.parvada_destino_id) ? `Con ${codigo(m.parvada_destino_id)}` : undefined
    case 'salida_cliente':
      return m.cliente_granja ?? 'Cliente'
    case 'salida_centro': {
      const centro = centros.find((c) => c.id === m.centro_destino_id)
      return centro ? `A ${nombreCentro(centro.nombre)}` : undefined
    }
    case 'cierre':
      return m.motivo ?? undefined
    case 'conteo':
      return unir(textoDiferencia(m.diferencia), m.motivo) || undefined
    case 'entrada':
      return undefined
    case 'traslado':
    case 'sexado':
      // Desde la versión 2, el sexado ya no cambia de corral.
      if (m.tipo === 'sexado' && !m.a_area_id) return unir(textoDiferencia(m.diferencia)) || undefined
      return unir(`de ${de ?? 'otro corral'} a ${areas.get(m.a_area_id ?? '') ?? 'otro corral'}`)
    default:
      return `De ${de ?? 'su corral'}`
  }
}

import { useParams } from 'react-router'
import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { Seccion } from '../../components/Seccion'
import { SinCortar } from '../../components/SinCortar'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { etiquetaEtapa, textoEdadSeguro } from '../../lib/dominio/parvadas'
import type { AvesParvada, MovimientoParvada, VacunaCalendario } from '../../lib/offline/operacion'
import { tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import type { Parvada } from '../../lib/supabase/tipos'
import { usePantalla } from '../../lib/usePantalla'
import { urlCaptura } from './captura/logica'
import { Cifra } from './operacion/Cifra'
import { NOMBRE_MOVIMIENTO, numero } from './operacion/formato'
import { ListaCorta } from './operacion/ListaCorta'
import { cuandoToca, fechaCorta, numerosPegados, unir } from './operacion/textos'
import { useOperacionActiva } from './operacion/useOperacionActiva'
import { FilaVacuna, VacunasSinRegistro } from './operacion/VacunasFilas'
import { ROLES_MOVIMIENTO, ROLES_PARVADA, ROLES_VACUNA } from './permisosCentros'

/** Detalle de una parvada (RF-CEN-08): aves de hoy, la vacuna que toca, movimientos y datos. */
export function PaginaDetalleParvada() {
  const { id } = useParams()
  const { catalogo, aviso, operacion, hoy } = useOperacionActiva()
  const { roles } = useSesion()
  const parvada = catalogo?.parvadas.find((p) => p.id === id)
  // La clave es el título de la barra (h1).
  usePantalla({ titulo: parvada?.codigo })
  if (aviso || !catalogo) return <>{aviso}</>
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
  const movimientos = (operacion?.movimientos ?? []).filter((m) => m.parvada_id === parvada.id)
  const registraVacuna = tieneAlgunRol(roles, ROLES_VACUNA)
  const vacunas = (operacion?.calendario ?? []).filter((v) => v.parvada_id === parvada.id && (registraVacuna || v.estado !== 'sin_registro'))
  const pendientes = vacunas.filter((v) => v.estado === 'vencida' || v.estado === 'hoy' || v.estado === 'proxima')
  const aplicadas = vacunas.filter((v) => v.estado === 'aplicada').slice(-4).reverse()
  const sinRegistro = vacunas.filter((v) => v.estado === 'sin_registro')
  const conRenglon = [...pendientes, ...aplicadas]
  // Lo que toca ahora: la vencida más vieja o, si no hay, la de hoy.
  const urgente = pendientes.find((v) => v.estado === 'vencida') ?? pendientes.find((v) => v.estado === 'hoy') ?? null

  const datos: [string, string][] = [
    ['Línea genética', linea ? `${linea.nombre}${linea.color_huevo ? ` (huevo ${linea.color_huevo.toLowerCase()})` : ''}` : 'Sin línea'],
    ['Nacimiento', nacimiento],
    ['Lote de origen', parvada.lote_origen ?? 'Sin dato'],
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
        <CifrasAves parvada={parvada} aves={aves} />
        {urgente ? <LoQueToca vacuna={urgente} registra={registraVacuna} /> : null}
        {tieneAlgunRol(roles, ROLES_MOVIMIENTO) ? (
          <EnlaceBoton to={urlCaptura('R-07', { parvada: parvada.id, de_corral: parvada.area_id })} variante="secundario" tamano="captura" ancho>
            <Icono nombre="cambiar" className="size-6" />
            Registrar movimiento
          </EnlaceBoton>
        ) : null}
      </div>

      <Seccion titulo="Vacunas">
        {vacunas.length === 0 ? (
          <p className="text-base text-tinta-2">{operacion?.sincronizadoEn ? 'Sin vacunas en el plan para esta parvada.' : 'Con señal verás aquí sus vacunas.'}</p>
        ) : conRenglon.length > 0 ? (
          <ListaFilas>
            {conRenglon.map((v) => (
              <FilaVacuna key={v.plan_id} vacuna={v} registra={registraVacuna} />
            ))}
          </ListaFilas>
        ) : null}
        <VacunasSinRegistro vacunas={sinRegistro} nivel={3} />
        {registraVacuna ? (
          <EnlaceBoton to={urlCaptura('R-05', { parvada: parvada.id })} variante="secundario" tamano="captura" ancho>
            <Icono nombre="jeringa" className="size-6" />
            {pendientes.length > 0 ? 'Registrar otra vacuna' : 'Registrar vacuna'}
          </EnlaceBoton>
        ) : null}
      </Seccion>

      <Seccion titulo="Movimientos">
        {movimientos.length === 0 ? (
          <p className="text-base text-tinta-2">Sin traslados, salidas ni descartes registrados.</p>
        ) : (
          <ListaCorta
            nombre="movimientos"
            filas={movimientos.map((m) => (
              <FilaLista
                key={m.id}
                titulo={NOMBRE_MOVIMIENTO[m.tipo ?? ''] ?? m.tipo ?? 'Movimiento'}
                detalle={lugarDe(m, areas)}
                masDetalle={m.sinEnviar ? `${fechaCorta(m.fecha)}, por enviar` : fechaCorta(m.fecha)}
                valor={<Cifra numero={numero(m.aves)} unidad={m.aves === 1 ? 'ave' : 'aves'} />}
              />
            ))}
          />
        )}
      </Seccion>

      <Seccion titulo="Datos">
        <dl>
          {datos.map(([etiqueta, valor]) => (
            <div key={etiqueta} className="flex justify-between gap-x-4 border-t-2 border-linea py-2.5 text-base">
              <dt className="shrink-0 text-tinta-2">{etiqueta}</dt>
              <dd className="min-w-0 text-right font-bold wrap-anywhere text-balance">
                <SinCortar>{valor}</SinCortar>
              </dd>
            </div>
          ))}
        </dl>
        {tieneAlgunRol(roles, ROLES_PARVADA) ? (
          <EnlaceBoton to={`/centros/parvadas/${parvada.id}/editar`} variante="secundario" tamano="captura" ancho>
            <Icono nombre="lapiz" className="size-6" />
            Editar datos
          </EnlaceBoton>
        ) : null}
      </Seccion>
    </div>
  )
}

/** Cifras grandes con su etiqueta abajo. Sin el cálculo del servidor solo se sabe con cuántas empezó. */
function CifrasAves({ parvada: p, aves }: { parvada: Parvada; aves: AvesParvada | null }) {
  const conMachos = p.machos_iniciales > 0 || (aves?.machos_actuales ?? 0) > 0
  const [muertasH, muertasM] = [aves?.mortalidad_hembras_acumulada ?? null, aves?.mortalidad_machos_acumulada ?? null]
  const muertas = muertasH === null || muertasM === null ? null : muertasH + muertasM
  const cifras: { clave: string; cifra: number; de: string; grande?: boolean }[] = aves
    ? [
        { clave: 'h', cifra: aves.hembras_actuales, de: `hembras hoy, de\u00a0${numero(p.hembras_iniciales)}`, grande: true },
        ...(conMachos ? [{ clave: 'm', cifra: aves.machos_actuales, de: `machos hoy, de\u00a0${numero(p.machos_iniciales)}`, grande: true }] : []),
        // Quien solo ve las aves de hoy recibe nulo lo demás: no se muestra.
        ...(muertas === null ? [] : [{ clave: 'x', cifra: muertas, de: 'muertas desde el inicio' }]),
        ...(aves.salidas_acumuladas === null ? [] : [{ clave: 's', cifra: aves.salidas_acumuladas, de: 'en salidas y descartes' }]),
      ]
    : [
        { clave: 'h', cifra: p.hembras_iniciales, de: 'hembras al inicio', grande: true },
        ...(conMachos ? [{ clave: 'm', cifra: p.machos_iniciales, de: 'machos al inicio', grande: true }] : []),
      ]
  return (
    <div className="flex flex-col gap-2">
      <dl aria-label="Aves" className="grid grid-cols-2 gap-x-4 gap-y-3">
        {cifras.map((c) => (
          <div key={c.clave} className={`flex flex-col-reverse justify-end ${c.grande && !conMachos ? 'col-span-2' : ''}`}>
            <dt className="text-base leading-snug text-tinta-2">{c.de}</dt>
            <dd className={`font-titulo font-extrabold leading-tight text-noche ${c.grande ? 'text-4xl' : 'text-2xl'}`}>{numero(c.cifra)}</dd>
          </div>
        ))}
      </dl>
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

function lugarDe(m: MovimientoParvada, areas: Map<string, string>): string {
  const de = areas.get(m.de_area_id ?? '')
  if (m.tipo === 'traslado' || m.tipo === 'sexado') return unir(`de ${de ?? 'otro corral'} a ${areas.get(m.a_area_id ?? '') ?? 'otro corral'}`)
  if (m.tipo === 'salida_cliente') return m.cliente_granja ?? 'Cliente'
  return `De ${de ?? 'su corral'}`
}

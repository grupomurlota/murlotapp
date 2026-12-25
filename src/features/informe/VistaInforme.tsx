import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { FotoEvidencia } from '../../components/FotoEvidencia'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { Seccion } from '../../components/Seccion'
import { SinCortar } from '../../components/SinCortar'
import { enLista, plural } from '../../components/trenteraConteo'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { etiquetaEtapa } from '../../lib/dominio/parvadas'
import { iphoneInstalado } from '../../lib/instalar'
import {
  diferenciasInforme,
  ordenarAreas,
  type AreaInforme,
  type ContenidoInforme,
  type FaltantesSemana,
  type FirmaInforme,
  type InformeSemanal,
  type LogisticaInforme,
  type LoteInforme,
  type ObservacionInforme,
  type ParvadaInforme,
  type RutinaFaltante,
  type VacunaPendienteInforme,
} from '../../lib/mando/informe'
import { nombreCentro } from '../../lib/nombreCentro'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { fechaYHora } from '../centros/formatoHora'
import { diasDeAlimento } from '../centros/operacion/alimento'
import { numero, numero1 } from '../centros/operacion/formato'
import { cuandoToca, fechaCorta, unir } from '../centros/operacion/textos'
import { useModoDemo } from '../demo/contextoDemo'
import {
  agruparCambios,
  agruparFaltantes,
  agruparSinRegistro,
  BASE_NACIMIENTO,
  ESTADO_LOTE,
  NOMBRE_CLASE,
  nombreMovimiento,
  porcentaje,
  textoAves,
  textoDias,
  textoMovimiento,
  textoOrigen,
  textoProducto,
  textoSemana,
} from './textos'

interface Props {
  informe: InformeSemanal
  /** De `faltantesDeLaSemana`. Nulo si no se pueden calcular: el apartado no aparece. */
  faltantes: FaltantesSemana | null
  /** `al_pedir`: no se descarga ninguna hasta tocar «Ver fotos» (Centros). */
  fotos: 'al_pedir' | 'automaticas'
}

/**
 * El informe semanal de un centro, solo para leer. Firmado, enseña la copia que se firmó y aparte lo que cambió después;
 * sin firma, las cifras de hoy. Solo trae los apartados que el centro tiene, y lo que el rol no puede ver ni se menciona:
 * la base no lo manda. No tiene botón amarillo: ese es de la pantalla que la usa.
 */
export function VistaInforme({ informe, faltantes, fotos }: Props) {
  const { actual, firma } = informe
  const c = firma?.contenido ?? actual
  const { semana, al_dia: alDia } = c
  const tiene = (apartado: ContenidoInforme['apartados'][number]) => c.apartados.includes(apartado)
  const cambios = useMemo(() => (firma?.contenido ? agruparCambios(diferenciasInforme(firma.contenido, actual)) : []), [firma, actual])

  const areas = ordenarAreas(semana.areas)
  const conDatos = areas.filter(tieneAlgo)
  const sinDatos = areas.filter((a) => !tieneAlgo(a))

  const rutas = areas.flatMap((a) => (a.foto ? [a.foto.ruta] : []))
  const [pedidas, setPedidas] = useState(false)
  const verFotos = fotos === 'automaticas' || pedidas
  const [terminadas, setTerminadas] = useState<ReadonlySet<string>>(new Set())
  /** Cada foto pedida ya se ve, o ya se supo que no se va a ver. */
  const fotosListas = !verFotos || rutas.every((r) => terminadas.has(r))
  const alTerminar = (ruta: string) => setTerminadas((antes) => (antes.has(ruta) ? antes : new Set(antes).add(ruta)))
  const alternarFotos = () => {
    setPedidas(!pedidas)
    // Al ocultarlas se sueltan: si se vuelven a pedir, se bajan otra vez.
    setTerminadas(new Set())
  }
  const centro = nombreCentro(c.centro.nombre)
  useTituloAlImprimir(`Informe semanal, ${centro}, ${c.corte}`)

  return (
    <div className="flex flex-col gap-8">
      <EncabezadoImpreso centro={centro} />
      <Seccion titulo={textoSemana(c.desde, c.hasta)} detalle={`Semana ${c.semana_iso}. Se entrega el ${fechaConAnio(c.corte)}.`}>
        <EstadoFirma firma={firma} />
        <p className="text-base text-tinta-2">{`Datos hasta el ${fechaYHora(c.calculado_en)}.`}</p>
        {firma && !firma.contenido ? <Aviso tipo="atencion" titulo="Se firmó sin copia guardada; estas cifras son las de hoy." /> : null}
        {fotos === 'al_pedir' && rutas.length > 0 ? <PedirFotos cuantas={rutas.length} abiertas={pedidas} alTocar={alternarFotos} /> : null}
        <Imprimir listas={fotosListas} sinFotos={rutas.length > 0 && !verFotos} />
      </Seccion>

      {cambios.length > 0 ? (
        <Seccion titulo="Cambió después de la firma" detalle="Lo de abajo es lo que se firmó. Esto es lo que hoy sería distinto.">
          <ListaFilas>
            {cambios.map(({ lugar, textos }) => (
              <Renglon key={lugar} titulo={lugar}>
                {textos.map((t, i) => (
                  <p key={i}>{t}</p>
                ))}
              </Renglon>
            ))}
          </ListaFilas>
        </Seccion>
      ) : null}

      {conDatos.map((a) => (
        <Area key={a.area_id ?? 'sin-area'} area={a} verFotos={verFotos} alTerminar={alTerminar} />
      ))}
      {sinDatos.length > 0 ? (
        <Seccion titulo={conDatos.length > 0 ? 'Otras áreas' : 'Áreas'}>
          <p className="text-base wrap-anywhere">{`Sin limpieza registrada esta semana: ${enLista(sinDatos.map((a) => a.nombre))}.`}</p>
        </Seccion>
      ) : null}
      {semana.observaciones_centro.length > 0 ? (
        <Seccion titulo="Observaciones del centro">
          <Observaciones de={semana.observaciones_centro} />
        </Seccion>
      ) : null}

      {tiene('incubacion') ? (
        <Seccion titulo="Incubación y nacimientos">
          {semana.incubacion.length === 0 ? <Vacio>Sin cargas, pasos a nacedora ni nacimientos esta semana.</Vacio> : semana.incubacion.map((l) => <Lote key={l.captura_id} lote={l} />)}
        </Seccion>
      ) : null}

      {tiene('bodega') ? <Bodega contenido={c} /> : null}

      {tiene('vacunas') ? (
        <Seccion titulo="Vacunas">
          <h3 className="text-lg">Aplicadas esta semana</h3>
          {semana.vacunas.length === 0 ? (
            <Vacio>Ninguna vacuna aplicada esta semana.</Vacio>
          ) : (
            <ListaFilas>
              {semana.vacunas.map((v) => (
                <FilaLista
                  key={`${v.parvada_id}|${v.vacuna}|${v.fecha}|${v.declarada}`}
                  icono="palomita"
                  titulo={v.nombre}
                  detalle={unir(v.parvada_codigo, fechaCorta(v.fecha), v.aves_vacunadas === null ? null : textoCuantasAves(v.aves_vacunadas), v.declarada ? 'según el centro, sin foto' : null)}
                />
              ))}
            </ListaFilas>
          )}
          <PorAplicar vacunas={alDia.vacunas_pendientes} />
        </Seccion>
      ) : null}

      {tiene('movimientos') ? (
        <Seccion titulo="Movimientos de aves">
          {semana.movimientos.length === 0 ? (
            <Vacio>Sin movimientos de aves esta semana.</Vacio>
          ) : (
            <ListaFilas>
              {semana.movimientos.map((m) => (
                <FilaLista key={m.captura_id} titulo={nombreMovimiento(m.tipo)} detalle={textoMovimiento(m)} />
              ))}
            </ListaFilas>
          )}
        </Seccion>
      ) : null}

      <Logistica logistica={semana.logistica ?? {}} />
      {faltantes ? <Faltantes faltantes={faltantes} arrancado={informe.arranque !== null && informe.arranque <= c.hasta} /> : null}
      <Firma firma={firma} />
    </div>
  )
}

/* ------------------------------------------------------------------------------------------
 * Piezas
 * ---------------------------------------------------------------------------------------- */

const textoCuantasAves = (n: number) => (n === 1 ? '1 ave' : `${numero(n)} aves`)

function Vacio({ children }: { children: ReactNode }) {
  return <p className="text-base text-tinta-2">{children}</p>
}

/** Renglón de lectura con varias líneas debajo del título. */
function Renglon({ titulo, children }: { titulo: ReactNode; children: ReactNode }) {
  return (
    <li className="flex min-w-0 flex-col gap-0.5 border-t-2 border-linea py-2.5 text-base leading-snug wrap-anywhere">
      <p className="text-lg leading-tight font-bold">
        <SinCortar>{titulo}</SinCortar>
      </p>
      {children}
    </li>
  )
}

function Datos({ children }: { children: ReactNode }) {
  return <dl className="text-base">{children}</dl>
}

interface PropsDato {
  etiqueta: string
  valor: string
  /** El mismo dato de la semana anterior. Sin él no se compara. */
  anterior?: string
  nota?: string | null
}

/** Una cifra y, en palabras, la de la semana anterior. Con letra grande baja de renglón antes que salirse. */
function Dato({ etiqueta, valor, anterior, nota }: PropsDato) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-t-2 border-linea py-2">
      <dt className="min-w-0 flex-[1_1_8ch] text-tinta-2">{etiqueta}</dt>{' '}
      <dd className="ml-auto min-w-0 text-right wrap-anywhere">
        <span className="font-titulo text-xl leading-tight font-extrabold tabular-nums text-noche">{valor}</span>
        {anterior === undefined ? null : (
          <>
            <span className="sr-only">,</span> <span className="block tabular-nums text-tinta-2">{`semana anterior ${anterior.replace('Sin dato', 'sin dato')}`}</span>
          </>
        )}
        {nota ? <span className="block text-tinta-2"> {nota}</span> : null}
      </dd>
    </div>
  )
}

function EstadoFirma({ firma }: { firma: FirmaInforme | null }) {
  if (!firma) {
    return (
      <p>
        <Insignia estado="pendiente" texto="Sin firma" />
      </p>
    )
  }
  const despues = firma.llegaron_despues
  return (
    <div className="flex flex-col gap-1 text-base">
      <p className="wrap-anywhere">
        <Insignia estado="completo" texto={firma.nombre ? `Firmado por ${firma.nombre}` : 'Firmado'} />
      </p>
      <p>{unir(fechaYHora(firma.firmado_en))}</p>
      {despues > 0 ? <p>{despues === 1 ? 'Después de revisarlo llegó o cambió 1 captura de la semana.' : `Después de revisarlo llegaron o cambiaron ${numero(despues)} capturas de la semana.`}</p> : null}
    </div>
  )
}

function PedirFotos({ cuantas, abiertas, alTocar }: { cuantas: number; abiertas: boolean; alTocar: () => void }) {
  const enLinea = useEnLinea()
  // Si ya se pidieron, el botón se queda: quitarlo perdería el lugar de quien usa teclado o lector de pantalla.
  if (!enLinea && !abiertas) {
    return (
      <p className="flex items-start gap-2 text-base text-tinta-2">
        <Icono nombre="sinSenal" className="mt-0.5 size-5 shrink-0" />
        Las fotos se ven con señal.
      </p>
    )
  }
  return (
    <Boton variante="secundario" tamano="captura" aria-pressed={abiertas} onClick={alTocar} className="self-start print:hidden">
      <Icono nombre={abiertas ? 'ocultar' : 'camara'} className="size-6" />
      {abiertas ? 'Ocultar fotos' : `Ver fotos (${cuantas})`}
    </Boton>
  )
}

/** En pantalla el centro lo dice el marco, que no se imprime. */
function EncabezadoImpreso({ centro }: { centro: string }) {
  const modoDemo = useModoDemo()
  return (
    <div className="hidden print:block">
      <p className="font-titulo text-3xl leading-tight font-extrabold text-noche">{`Informe semanal, ${centro}`}</p>
      {modoDemo ? <p className="text-base">Demostración: datos inventados.</p> : null}
    </div>
  )
}

/** El navegador propone el título de la página como nombre del PDF. También si se imprime desde su menú. */
function useTituloAlImprimir(titulo: string) {
  useEffect(() => {
    let previo: string | null = null
    const antes = () => {
      previo ??= document.title
      document.title = titulo
    }
    const despues = () => {
      if (previo !== null) document.title = previo
      previo = null
    }
    window.addEventListener('beforeprint', antes)
    window.addEventListener('afterprint', despues)
    return () => {
      window.removeEventListener('beforeprint', antes)
      window.removeEventListener('afterprint', despues)
      despues()
    }
  }, [titulo])
}

/** Imprime lo que está a la vista; espera a que las fotos terminen de llegar para que no salgan huecos. */
function Imprimir({ listas, sinFotos }: { listas: boolean; sinFotos: boolean }) {
  const enLinea = useEnLinea()
  if (!enLinea) return null
  // SUPUESTO: la app instalada en iPhone no abre la impresión. No se ha probado en un iPhone.
  if (iphoneInstalado()) return <p className="text-base text-tinta-2 print:hidden">Para imprimirlo o guardarlo en PDF, abre la app en Safari o en una computadora.</p>
  return (
    <div className="flex flex-col items-start gap-1 print:hidden">
      <Boton variante="secundario" ocupado={!listas} textoOcupado="Preparando fotos…" onClick={() => window.print()}>
        Imprimir o guardar PDF
      </Boton>
      {sinFotos ? <p className="text-base text-tinta-2">Las fotos solo salen si están a la vista.</p> : null}
    </div>
  )
}

/* ------------------------------------------------------------------------------------------
 * Áreas
 * ---------------------------------------------------------------------------------------- */

const conHuevo = (a: AreaInforme) => a.huevo_area !== null || a.huevo_area_anterior !== null || a.dias_huevo_area + a.dias_huevo_area_anterior > 0

function tieneAlgo(a: AreaInforme): boolean {
  return a.parvadas.length + a.labores.length + a.observaciones.length > 0 || a.foto !== null || conHuevo(a)
}

function Area({ area: a, verFotos, alTerminar }: { area: AreaInforme; verFotos: boolean; alTerminar: (ruta: string) => void }) {
  const foto = a.foto
  return (
    <Seccion titulo={a.nombre}>
      {a.parvadas.map((p) => (
        <Parvada key={p.parvada_id} parvada={p} modulo={a.modulo} />
      ))}
      {/* En ponedoras el huevo se junta por área, no por parvada. */}
      {conHuevo(a) || (a.modulo === 'ponedora' && a.parvadas.length > 0) ? (
        <div className="flex flex-col gap-1">
          <h3 className="text-lg">Recolección de huevo</h3>
          <p className="text-base">{textoDias(a.dias_huevo_area, a.dias_huevo_area_anterior, 'registro')}</p>
          <Datos>
            <Dato etiqueta="Huevo" valor={numero(a.huevo_area)} anterior={numero(a.huevo_area_anterior)} />
          </Datos>
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <h3 className="text-lg">Limpieza</h3>
        {a.labores.length === 0 ? (
          <Vacio>Sin limpieza registrada esta semana</Vacio>
        ) : (
          <ul role="list" className="text-base">
            {a.labores.map((l) => (
              <li key={l.captura_id} className="py-1 wrap-anywhere">
                {unir(fechaCorta(l.fecha), l.tipo ?? 'Sin tipo', l.producto)}
              </li>
            ))}
          </ul>
        )}
        {foto ? (
          <figure className="flex flex-col gap-1">
            <FotoEvidencia key={foto.ruta} ruta={foto.ruta} alt={`Limpieza de ${a.nombre}, ${fechaCorta(foto.fecha)}`} cargar={verFotos} alTerminar={() => alTerminar(foto.ruta)} />
            <figcaption className="text-base text-tinta-2">{verFotos ? `Después de la limpieza, ${fechaCorta(foto.fecha)}` : `Con foto del ${fechaCorta(foto.fecha)}`}</figcaption>
          </figure>
        ) : null}
      </div>
      {a.observaciones.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h3 className="text-lg">Observaciones</h3>
          <Observaciones de={a.observaciones} />
        </div>
      ) : null}
    </Seccion>
  )
}

function Parvada({ parvada: p, modulo }: { parvada: ParvadaInforme; modulo: string | null }) {
  // En crecimiento no se pregunta por huevo, y en ponedoras la parvada no lleva bitácora: «Sin dato» diría que faltó.
  const pone = modulo === 'reproductora' || p.huevo !== null || p.huevo_anterior !== null
  const conBitacora = modulo !== 'ponedora' || p.dias_bitacora + p.dias_bitacora_anterior > 0
  return (
    <div className="flex flex-col gap-1 break-inside-avoid">
      <h3 className="text-xl">
        <SinCortar>{p.codigo}</SinCortar>
      </h3>
      <p className="text-base">{unir(etiquetaEtapa(p.etapa), conBitacora ? textoDias(p.dias_bitacora, p.dias_bitacora_anterior, 'bitácora') : null)}</p>
      <Datos>
        <Dato etiqueta="Aves al terminar la semana" valor={textoAves(p.hembras, p.machos)} />
        {conBitacora ? <Dato etiqueta="Mortalidad" valor={numero(p.mortalidad)} anterior={numero(p.mortalidad_anterior)} /> : null}
        {p.salidas > 0 ? <Dato etiqueta="Salidas de aves" valor={numero(p.salidas)} /> : null}
        {pone ? (
          <>
            <Dato etiqueta="Huevo" valor={numero(p.huevo)} anterior={numero(p.huevo_anterior)} />
            <Dato etiqueta="Postura" valor={porcentaje(p.postura)} anterior={porcentaje(p.postura_anterior)} />
            <Dato etiqueta="Huevo incubable" valor={porcentaje(p.incubable)} anterior={porcentaje(p.incubable_anterior)} />
          </>
        ) : null}
      </Datos>
    </div>
  )
}

function Observaciones({ de }: { de: readonly ObservacionInforme[] }) {
  return (
    <ul role="list" className="text-base">
      {de.map((o, i) => (
        <li key={i} className="border-t-2 border-linea py-2 leading-snug wrap-anywhere">
          <p className="text-tinta-2">{textoOrigen(o.fecha, o.codigo)}</p>
          <p>{o.texto}</p>
        </li>
      ))}
    </ul>
  )
}

/* ------------------------------------------------------------------------------------------
 * Lo demás de la semana
 * ---------------------------------------------------------------------------------------- */

function Lote({ lote: l }: { lote: LoteInforme }) {
  return (
    <div className="flex flex-col gap-1 break-inside-avoid">
      <h3 className="text-lg">{l.linea ?? 'Lote sin línea'}</h3>
      <p className="text-base">{ESTADO_LOTE[l.estado]}</p>
      <Datos>
        <Dato etiqueta="Huevos cargados" valor={numero(l.huevos_ingresados)} nota={l.fecha_ingreso ? fechaCorta(l.fecha_ingreso) : null} />
        {l.fecha_nacedora ? <Dato etiqueta="Pasó a nacedora" valor={fechaCorta(l.fecha_nacedora)} /> : null}
        {l.estado === 'eclosionado' ? (
          <>
            <Dato etiqueta="Nacidos vivos" valor={numero(l.nacidos_vivos)} nota={l.fecha_eclosion ? fechaCorta(l.fecha_eclosion) : null} />
            <Dato etiqueta="Nacimiento" valor={porcentaje(l.porcentaje_nacimiento)} nota={l.porcentaje_nacimiento !== null && l.base_nacimiento ? BASE_NACIMIENTO[l.base_nacimiento] : null} />
          </>
        ) : null}
      </Datos>
    </div>
  )
}

/** Las vencidas y las próximas, una por una. Las que nadie registró hace semanas, juntas por parvada: pueden ser decenas. */
function PorAplicar({ vacunas }: { vacunas: readonly VacunaPendienteInforme[] }) {
  const hoy = fechaHoyMexico()
  const porAplicar = vacunas.filter((v) => v.estado !== 'sin_registro')
  const sinRegistro = agruparSinRegistro(vacunas.filter((v) => v.estado === 'sin_registro'))
  return (
    <>
      <h3 className="text-lg">Por aplicar</h3>
      {porAplicar.length === 0 ? (
        <Vacio>Ninguna pendiente hasta una semana después de la entrega.</Vacio>
      ) : (
        <ListaFilas>
          {porAplicar.map((v) => {
            // La base cuenta contra la entrega: antes de ella, la de hoy todavía está a tiempo.
            const estado = v.estado === 'vencida' && v.fecha_efectiva >= hoy ? 'hoy' : v.estado
            return (
              <FilaLista
                key={`${v.parvada_id}|${v.vacuna}|${v.fecha_programada}`}
                icono={estado === 'vencida' ? 'alertas' : 'hoy'}
                tono={estado === 'vencida' ? 'error' : 'normal'}
                titulo={v.nombre}
                detalle={v.parvada_codigo}
                masDetalle={cuandoToca({ ...v, estado })}
              />
            )
          })}
        </ListaFilas>
      )}
      {sinRegistro.length > 0 ? (
        <>
          <h3 className="text-lg">Sin registro</h3>
          <p className="text-base">Pasó su fecha y no se sabe si se aplicaron.</p>
          <ListaFilas>
            {sinRegistro.map((g) => (
              <FilaLista key={g.clave} icono="pendiente" titulo={g.codigo} detalle={g.cuales} masDetalle={g.cuando} />
            ))}
          </ListaFilas>
        </>
      ) : null}
    </>
  )
}

function Bodega({ contenido: { semana, al_dia: alDia, calculado_en } }: { contenido: ContenidoInforme }) {
  const alimento = alDia.dias_alimento
  const dias = diasDeAlimento(alimento?.existencia_kg, alimento?.consumo_diario_kg)
  return (
    <Seccion titulo="Bodega">
      {semana.bodega.length === 0 ? (
        <Vacio>Sin movimientos ni conteos esta semana.</Vacio>
      ) : (
        <ListaFilas>
          {semana.bodega.map((p) => (
            <FilaLista
              key={`${p.producto}|${p.unidad}`}
              titulo={p.producto}
              detalle={textoProducto(p)}
              masDetalle={p.conteo === null ? null : `Conteo del ${fechaCorta(p.conteo_fecha)}: ${numero1(p.conteo)}\u00a0${p.unidad}`}
            />
          ))}
        </ListaFilas>
      )}
      {alDia.existencias.length > 0 || alimento ? (
        <div className="flex flex-col gap-1">
          <h3 className="text-lg">Existencias</h3>
          <p className="text-base text-tinta-2">{unir(fechaYHora(calculado_en))}</p>
          <Datos>
            {alDia.existencias.map((e) => (
              <Dato key={`${e.producto}|${e.unidad}`} etiqueta={e.producto} valor={`${numero1(e.existencia)}\u00a0${e.unidad}`} />
            ))}
            {alimento ? <Dato etiqueta="Alcanza el alimento" valor={dias === null ? 'Sin dato' : plural(dias, 'día', 'días')} /> : null}
          </Datos>
        </div>
      ) : null}
    </Seccion>
  )
}

/** Solo totales. Una llave que falta está oculta para quien lee, y una nula no la tiene el centro: ninguna se menciona. */
function Logistica({ logistica: { acopio, entregas, vehiculos } }: { logistica: LogisticaInforme }) {
  return (
    <>
      {acopio ? (
        <Seccion titulo="Acopio">
          <Datos>
            <Dato etiqueta="Recepciones" valor={numero(acopio.recepciones)} />
            <Dato etiqueta="Piezas" valor={numero(acopio.piezas)} anterior={numero(acopio.piezas_anterior)} />
            {acopio.por_clase.map((k) => (
              <Dato key={k.clase} etiqueta={NOMBRE_CLASE[k.clase]} valor={numero(k.piezas)} />
            ))}
            <Dato etiqueta="Merma" valor={numero(acopio.merma_piezas)} nota={acopio.merma_porcentaje === null ? null : `${porcentaje(acopio.merma_porcentaje)} de las piezas`} />
          </Datos>
        </Seccion>
      ) : null}
      {entregas ? (
        <Seccion titulo="Entregas">
          <Datos>
            <Dato etiqueta="Hechas" valor={numero(entregas.hechas)} anterior={numero(entregas.hechas_anterior)} />
            <Dato etiqueta="Con incidencia" valor={numero(entregas.con_incidencia)} />
          </Datos>
        </Seccion>
      ) : null}
      {vehiculos ? (
        <Seccion titulo="Vehículos">
          <Datos>
            <Dato etiqueta="Salidas" valor={numero(vehiculos.salidas)} />
            <Dato etiqueta="Recorrido" valor={vehiculos.km === null ? 'Sin dato' : `${numero1(vehiculos.km)}\u00a0km`} />
          </Datos>
        </Seccion>
      ) : null}
    </>
  )
}

/* ------------------------------------------------------------------------------------------
 * Rutinas y firma
 * ---------------------------------------------------------------------------------------- */

function Faltantes({ faltantes: { faltan, omitidas, porEnviar, hoySinContar }, arrancado }: { faltantes: FaltantesSemana; arrancado: boolean }) {
  return (
    <Seccion titulo="Rutinas que faltaron">
      {!arrancado ? (
        <Vacio>El centro todavía no usaba la app esta semana.</Vacio>
      ) : faltan.length === 0 ? (
        <Vacio>No faltó ninguna.</Vacio>
      ) : (
        <>
          <p className="text-base">{faltan.length === 1 ? 'Faltó 1 rutina.' : `Faltaron ${numero(faltan.length)} rutinas.`}</p>
          <ListaRutinas de={faltan} />
        </>
      )}
      {hoySinContar ? <p className="text-base">Las rutinas de hoy todavía no se cuentan.</p> : null}
      {omitidas.length > 0 ? (
        <>
          <h3 className="text-lg">No se hicieron, con motivo</h3>
          <ListaRutinas de={omitidas} />
        </>
      ) : null}
      {porEnviar.length > 0 ? (
        <>
          <h3 className="text-lg">Por enviar desde este celular</h3>
          <ListaRutinas de={porEnviar} />
        </>
      ) : null}
    </Seccion>
  )
}

function ListaRutinas({ de }: { de: readonly RutinaFaltante[] }) {
  return (
    <ListaFilas>
      {agruparFaltantes(de).map((g) => (
        <FilaLista key={g.clave} titulo={g.nombre} detalle={g.detalle} />
      ))}
    </ListaFilas>
  )
}

function Firma({ firma }: { firma: FirmaInforme | null }) {
  const faltaban = firma?.rutinas_faltantes ?? 0
  return (
    <Seccion titulo="Comentario y firma">
      {firma ? (
        <ListaFilas>
          <Renglon titulo="Comentario">
            <p>{firma.comentario?.trim() || 'Sin comentario'}</p>
          </Renglon>
          {firma.motivo_faltantes?.trim() || faltaban > 0 ? (
            <Renglon titulo="Por qué faltaron rutinas">
              <p>{firma.motivo_faltantes?.trim() || 'Sin motivo escrito'}</p>
              {faltaban > 0 ? <p className="text-tinta-2">{`Al firmar ${faltaban === 1 ? 'faltaba 1 rutina' : `faltaban ${numero(faltaban)} rutinas`}.`}</p> : null}
            </Renglon>
          ) : null}
          <Renglon titulo="Firma">
            <p>{unir(firma.nombre ?? 'Sin nombre', fechaYHora(firma.firmado_en))}</p>
          </Renglon>
        </ListaFilas>
      ) : (
        <Vacio>Todavía no se firma.</Vacio>
      )}
    </Seccion>
  )
}

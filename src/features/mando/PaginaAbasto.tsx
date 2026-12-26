import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Insignia } from '../../components/Insignia'
import { Seccion } from '../../components/Seccion'
import { SeccionPlegada } from '../../components/SeccionPlegada'
import { enLista, plural } from '../../components/trenteraConteo'
import { fechaCorta } from '../../lib/dominio/fechas'
import { nombreEstado } from '../../lib/dominio/incidencias'
import {
  aPedir, avisosDeCentros, conUnidad, consolidar, csvDeAbasto, fraseDeAbasto, haceCuanto, nombresDeCentros, pedirDeCentro, sobrantes, SUPONE_LO_MISMO, textoEnCamino, textoMotivo, textoPedir, textoQueda, textoQuizaLlego, textoSobrantes, textoUso, tituloDeLista,
  type AbastoRed, type AjusteAbasto, type CentroAbasto, type GrupoAbasto, type ProductoAbasto, type VacunaAbasto,
} from '../../lib/mando/abasto'
import { descargarCsv } from '../../lib/mando/csv'
import { nombreCentro } from '../../lib/nombreCentro'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { ROLES_CAMBIAN_ABASTO, ROLES_CAMBIAN_FRASCOS, ROLES_VEN_INSUMOS, tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { CampoOpciones } from '../admin/Campos'
import { diasDeAlimento, semaforoDias } from '../centros/operacion/alimento'
import { numerosPegados } from '../centros/operacion/textos'
import { Imprimir } from '../informe/Papel'
import { useTituloAlImprimir } from '../informe/useTituloAlImprimir'
import { AjustarAbasto, YA_LLEGO } from './AjustarAbasto'
import { haySinGuardar, type BorradorAbasto } from './borradorAbasto'
import { DatosDeLas } from './DatosDeLas'
import { ListaDeCompra } from './ListaDeCompra'
import { Plegable } from './Plegable'
import { guardarAbasto, useAbasto, type CambioAbasto } from './useAbasto'

const TODA_LA_RED = 'todos'
const NADA = <p className="text-base text-tinta-2">Nada por ahora.</p>

/**
 * Mando → Abasto (RF-MAN-06): qué hay que pedir para cuatro semanas y de dónde sale, las vacunas por aplicar, lo que
 * piden los centros y los clientes, y las existencias. `?centro=VER`. Lo que el rol no ve no se dibuja.
 */
export function PaginaAbasto() {
  const { carga, recargar, actualizando, fallo } = useAbasto()
  const hora = carga.estado === 'listo' ? <DatosDeLas leido={carga.datos.leido} actualizando={actualizando} fallo={fallo} alActualizar={recargar} /> : null
  return (
    <>
      <h1 className="mb-5 text-[min(1.875rem,10.4vw)] leading-tight lg:text-4xl print:hidden">Abasto</h1>
      {carga.estado === 'cargando' ? <Cargando texto="Cargando el abasto…" /> : null}
      {carga.estado === 'error' ? (
        <Aviso
          tipo="error"
          titulo="No se pudo leer el abasto"
          accion={
            <Boton variante="enlace" onClick={recargar} ocupado={actualizando} textoOcupado="Leyendo…">
              Reintentar
            </Boton>
          }
        >
          {carga.mensaje}
        </Aviso>
      ) : null}
      {carga.estado === 'listo' ? (
        carga.datos.abasto ? (
          <Abasto datos={carga.datos.abasto} recargar={recargar}>
            {hora}
          </Abasto>
        ) : (
          <div className="flex flex-col gap-8">
            <EstadoVacio nota="Todavía no está listo" detalle="Aquí vas a ver las existencias de cada centro y lo que hace falta pedir. Mientras tanto, si a un centro le queda poco alimento, sale en Alertas." />
            {hora}
          </div>
        )
      ) : null}
    </>
  )
}

/** De qué es un ajuste: un producto o una vacuna de un centro. */
type DeQue = { centro_id: string } & ({ insumo_id: string } | { vacuna: string })
const claveDe = (q: DeQue) => `${q.centro_id}|${'insumo_id' in q ? q.insumo_id : q.vacuna}`

interface OpcionesCambiar {
  de: DeQue
  nombre: string
  ajuste: AjusteAbasto
  unidad: string
  propuesta: number | null
}
/** Dibuja «Cambiar» y, al tocarlo, el formulario. */
type Cambiar = (opciones: OpcionesCambiar) => ReactNode

function Abasto({ datos, recargar, children }: { datos: AbastoRed; recargar: () => void; children: ReactNode }) {
  const { cliente, roles } = useSesion()
  const enLinea = useEnLinea()
  const base = useId()
  const [parametros, setParametros] = useSearchParams()
  /** Un formulario a la vez: así hay un solo botón amarillo. */
  const [abierto, setAbierto] = useState<string | null>(null)
  // Lo escrito sigue aquí aunque se abra otro renglón, se pliegue su parte o cambie el centro.
  const [borradores, setBorradores] = useState<Record<string, BorradorAbasto>>({})
  const [guardando, setGuardando] = useState<string | null>(null)
  const [fallas, setFallas] = useState<Record<string, string | null>>({})
  const [guardado, setGuardado] = useState<string | null>(null)
  const enfocar = useRef<string | null>(null)
  // Un guardado termina cuando termina: para entonces pudo abrirse otro renglón.
  const abiertoAhora = useRef(abierto)
  useLayoutEffect(() => {
    abiertoAhora.current = abierto
  })

  const elegido = datos.centros.find((c) => c.codigo === parametros.get('centro')) ?? null
  const centroId = elegido?.id ?? null
  const nombres = nombresDeCentros(datos)
  const nombreDe = (id: string | null) => (id ? nombres.get(id) : undefined) ?? 'Centro por definir'
  const deEsteCentro = <T extends { centro_id: string | null }>(lista: T[]) => lista.filter((x) => !centroId || x.centro_id === centroId)
  const consolidado = consolidar(datos, centroId)
  const vacunas = datos.vacunas && deEsteCentro(datos.vacunas)
  const centros = datos.centros.filter((c) => !centroId || c.id === centroId)
  const cambiaTodo = tieneAlgunRol(roles, ROLES_CAMBIAN_ABASTO)
  const cambiaFrascos = tieneAlgunRol(roles, ROLES_CAMBIAN_FRASCOS)
  const titulo = tituloDeLista(datos, centroId)
  useTituloAlImprimir(titulo)

  const ajustes = new Map<string, AjusteAbasto>([...datos.productos, ...(datos.vacunas ?? [])].map((x) => [claveDe(x), x]))
  useSinGuardar(Object.entries(borradores).some(([clave, b]) => haySinGuardar(b, ajustes.get(clave))))

  // Lo que se tocó desaparece al guardar o cancelar: el foco pasa a lo que lo reemplaza.
  useEffect(() => {
    if (!enfocar.current) return
    const elemento = document.getElementById(enfocar.current)
    enfocar.current = null
    elemento?.focus()
  })
  const idAviso = `${base}-guardado`
  const idBoton = (clave: string) => `${base}-cambiar-${clave}`
  const olvidar = (clave: string) => {
    setBorradores((b) => Object.fromEntries(Object.entries(b).filter(([c]) => c !== clave)))
    setFallas((f) => ({ ...f, [clave]: null }))
  }

  const guardar = async (de: DeQue, nombre: string, cambios: Pick<CambioAbasto, 'cantidad' | 'nota' | 'en_camino'>, queda: string) => {
    if (!cliente || guardando) return
    const clave = claveDe(de)
    setGuardando(clave)
    setGuardado(null)
    const error = await guardarAbasto(cliente, { ...('insumo_id' in de ? { centro_id: de.centro_id, insumo_id: de.insumo_id } : { centro_id: de.centro_id, vacuna: de.vacuna }), ...cambios })
    setGuardando(null)
    if (error) return setFallas((f) => ({ ...f, [clave]: error }))
    olvidar(clave)
    setGuardado(`${nombre}, ${nombreDe(de.centro_id)}: ${queda}`)
    // Si mientras tanto se abrió otro, no se le cierra ni se le quita el foco: el aviso se lee solo.
    if (abiertoAhora.current === clave || abiertoAhora.current === null) {
      setAbierto(null)
      enfocar.current = idAviso
    }
    recargar()
  }

  const cambiar: Cambiar = ({ de, nombre, ajuste, unidad, propuesta }) => {
    const vacuna = 'vacuna' in de
    if (!(vacuna ? cambiaFrascos : cambiaTodo)) return null
    const clave = claveDe(de)
    const estaAbierto = abierto === clave
    const sinGuardar = !estaAbierto && haySinGuardar(borradores[clave], ajuste)
    return (
      <div>
        <div className="flex flex-wrap items-center gap-x-4">
          <Boton
            id={idBoton(clave)}
            variante="enlace"
            aria-expanded={estaAbierto}
            onClick={() => {
              setAbierto(estaAbierto ? null : clave)
              setGuardado(null)
            }}
          >
            <span>
              Cambiar{' '}
              <span className="sr-only">
                {nombre}, {nombreDe(de.centro_id)}
              </span>
            </span>
          </Boton>
          {sinGuardar ? <Insignia estado={fallas[clave] ? 'alerta' : 'pendiente'} icono={fallas[clave] ? 'error' : 'lapiz'} texto={fallas[clave] ? 'No se guardó' : 'Cambios sin guardar'} /> : null}
        </div>
        {estaAbierto ? (
          <AjustarAbasto
            id={`${base}-${clave}`}
            ajuste={ajuste}
            unidad={unidad}
            propuesta={propuesta}
            vacuna={vacuna}
            marcaEnCamino={cambiaTodo}
            borrador={borradores[clave] ?? {}}
            onBorrador={(b) => setBorradores((previos) => ({ ...previos, [clave]: b }))}
            guardando={guardando === clave}
            error={fallas[clave] ?? null}
            alGuardar={(cambios, queda) => void guardar(de, nombre, cambios, queda)}
            alCancelar={() => {
              olvidar(clave)
              setAbierto(null)
              enfocar.current = idBoton(clave)
            }}
          />
        ) : null}
      </div>
    )
  }

  const cambiarProducto = (p: ProductoAbasto) => cambiar({ de: { centro_id: p.centro_id, insumo_id: p.insumo_id }, nombre: p.nombre, ajuste: p, unidad: p.unidad, propuesta: p.propuesta })
  /** Lo que va en camino y quizá ya se contó. El botón no sale con algo escrito sin guardar: se perdería. */
  const quizaLlego = (p: ProductoAbasto) => {
    const texto = textoQuizaLlego(p)
    if (!texto) return null
    const clave = claveDe(p)
    const falla = fallas[clave]
    return (
      <div className="flex flex-col items-start gap-2 pt-1">
        <Lineas textos={[texto]} />
        {cambiaTodo && abierto !== clave && !haySinGuardar(borradores[clave], p) ? (
          <>
            {falla ? (
              <Aviso tipo="error" titulo="No se pudo guardar">
                {falla}
              </Aviso>
            ) : null}
            <Boton
              variante="secundario"
              ocupado={guardando === clave}
              textoOcupado="Guardando…"
              onClick={() => void guardar({ centro_id: p.centro_id, insumo_id: p.insumo_id }, p.nombre, { en_camino: null }, YA_LLEGO)}
            >
              <span>
                Ya llegó{' '}
                <span className="sr-only">
                  {p.nombre}, {nombreDe(p.centro_id)}
                </span>
              </span>
            </Boton>
          </>
        ) : null}
      </div>
    )
  }
  const deCentro = (p: ProductoAbasto) => <EnCentro key={p.centro_id} datos={datos} producto={p} centro={nombreDe(p.centro_id)} quizaLlego={quizaLlego(p)} cambiar={cambiarProducto(p)} />
  const avisos = avisosDeCentros(centros)
  const hayLista = datos.productos.length > 0 || Boolean(datos.vacunas?.length)

  return (
    <>
      <div className="flex flex-col gap-8 print:hidden">
        <div className="flex flex-col gap-4">
          <p className="max-w-prose font-titulo text-2xl leading-tight font-extrabold text-balance text-noche lg:text-3xl">{numerosPegados(fraseDeAbasto(consolidado, Boolean(vacunas?.length)))}</p>
          {children}
          {datos.centros.length > 1 ? (
            <div className="max-w-md">
              <CampoOpciones
                id={`${base}-centro`}
                etiqueta="Centro"
                obligatorio
                value={elegido?.codigo ?? TODA_LA_RED}
                onChange={(e) => setParametros(e.target.value === TODA_LA_RED ? {} : { centro: e.target.value }, { replace: true, preventScrollReset: true })}
              >
                <option value={TODA_LA_RED}>Toda la red</option>
                {datos.centros.map((c) => (
                  <option key={c.id} value={c.codigo}>
                    {nombreCentro(c.nombre)}
                  </option>
                ))}
              </CampoOpciones>
            </div>
          ) : null}
          {enLinea ? null : (
            <Aviso tipo="atencion" icono="sinSenal" titulo="Sin conexión" anunciar>
              Aquí se guarda solo con conexión. Lo que escribas se queda en la pantalla hasta que vuelva.
            </Aviso>
          )}
          {guardado ? (
            <div id={idAviso} tabIndex={-1} className="scroll-mt-2 focus:outline-none">
              <Aviso tipo="exito" titulo={numerosPegados(guardado)} onCerrar={() => setGuardado(null)} />
            </div>
          ) : null}
          {avisos.length > 0 || datos.por_ligar > 0 ? (
            <Aviso tipo="info">
              {avisos.map((t) => (
                <p key={t}>{t}</p>
              ))}
              {datos.por_ligar > 0 ? (
                <p>
                  {datos.por_ligar === 1 ? '1 nombre por ligar no entra.' : `${datos.por_ligar} nombres por ligar no entran.`}{' '}
                  {tieneAlgunRol(roles, ROLES_VEN_INSUMOS) ? (
                    <Link to="/mando/administracion/productos" className="inline-flex min-h-12 items-center font-bold text-enlace underline underline-offset-4">
                      Ver en Productos
                    </Link>
                  ) : null}
                </p>
              ) : null}
            </Aviso>
          ) : null}
        </div>

        <Seccion titulo="Qué pedir" detalle={`Lo que cada centro usa en cuatro semanas, menos lo que tiene y lo que va en camino. ${SUPONE_LO_MISMO}`} className="gap-1">
          {consolidado.pedir.length === 0
            ? NADA
            : consolidado.pedir.map((g) => (
                <GrupoProducto key={g.insumo_id} grupo={g} resumen={`Pedir ${textoPedir(g.pedir, g.unidad, g.bultos)}`} nota={textoSobrantes(sobrantes(datos, g.insumo_id), g.unidad)}>
                  {g.renglones.map(deCentro)}
                </GrupoProducto>
              ))}
        </Seccion>
        {consolidado.faltan.length > 0 ? (
          <SeccionPlegada titulo="Faltan datos" detalle={`${plural(consolidado.faltan.length, 'renglón', 'renglones')} sin propuesta. Cada uno dice qué falta.`}>
            <ul role="list">
              {consolidado.faltan.map((p) => (
                <Renglon key={claveDe(p)} titulo={`${p.nombre}, ${nombreDe(p.centro_id)}`}>
                  <Lineas textos={[textoMotivo(p, nombreDe(p.centro_id)), textoUso(p), textoEnCamino(p, p.unidad), p.nota && `Nota: ${p.nota}`]} />
                  {quizaLlego(p)}
                  {cambiarProducto(p)}
                </Renglon>
              ))}
            </ul>
          </SeccionPlegada>
        ) : null}
        {consolidado.noHaceFalta.length > 0 ? (
          <SeccionPlegada titulo="No hace falta pedir" detalle={plural(consolidado.noHaceFalta.length, 'producto', 'productos')}>
            {consolidado.noHaceFalta.map((g) => (
              <GrupoProducto key={g.insumo_id} grupo={g} resumen="Nada que pedir">
                {g.renglones.map(deCentro)}
              </GrupoProducto>
            ))}
          </SeccionPlegada>
        ) : null}

        {vacunas ? (
          <Seccion titulo="Vacunas de las próximas cuatro semanas" className="gap-1">
            {vacunas.length === 0 ? (
              NADA
            ) : (
              <ul role="list">
                {vacunas.map((v) => (
                  <Vacuna key={claveDe(v)} vacuna={v} centro={nombreDe(v.centro_id)}>
                    {cambiar({ de: { centro_id: v.centro_id, vacuna: v.vacuna }, nombre: v.nombre, ajuste: v, unidad: 'frascos', propuesta: null })}
                  </Vacuna>
                ))}
              </ul>
            )}
            <p className="max-w-prose pt-2 text-base text-tinta-2">
              Solo las parvadas que ya existen. El plan de vacunación es provisional, por definir con el MVZ. No incluye las que llevan más de 28 días sin registro.
            </p>
          </Seccion>
        ) : null}

        {datos.pedidos ? (
          <Seccion titulo="Lo que piden los centros" detalle="No se suma a la propuesta. Si lo vas a comprar, ajusta la cantidad del producto.">
            <Lista vacia={deEsteCentro(datos.pedidos).length === 0}>
              {deEsteCentro(datos.pedidos).map((p) => (
                <FilaLista
                  key={p.id}
                  titulo={p.texto}
                  detalle={numerosPegados([p.cantidad, nombreDe(p.centro_id), nombreEstado(p.categoria, p.estado)].filter(Boolean).join('. '))}
                  masDetalle={numerosPegados([p.para_el ? `Para el ${fechaCorta(p.para_el)}` : null, p.dias_abierta === 0 ? 'Se anotó hoy' : `Hace ${plural(p.dias_abierta, 'día', 'días')}`].filter(Boolean).join('. '))}
                  accion={p.prioridad === 'urgente' ? <Insignia estado="alerta" texto="Urgente" /> : undefined}
                />
              ))}
            </Lista>
            <EnlaceBoton variante="enlace" to="/mando/pendientes?tipo=todos&toca=compras" className="self-start">
              Atender en Pendientes
            </EnlaceBoton>
          </Seccion>
        ) : null}

        {datos.clientes ? (
          <Seccion titulo="Lo que aceptaron los clientes" detalle="No se suma a la propuesta: revisa si sale de una bodega o hay que comprarlo.">
            <Lista vacia={deEsteCentro(datos.clientes).length === 0}>
              {deEsteCentro(datos.clientes).map((c) => (
                <FilaLista
                  key={`${c.solicitud_id}|${c.producto}`}
                  titulo={numerosPegados(`${c.producto}: ${conUnidad(c.cantidad, c.unidad)}`)}
                  detalle={numerosPegados([c.folio, nombreDe(c.centro_id), c.fecha ? `Para el ${fechaCorta(c.fecha)}` : 'Sin fecha'].join('. '))}
                />
              ))}
            </Lista>
            <EnlaceBoton variante="enlace" to="/mando/clientes?parte=solicitudes" className="self-start">
              Ver solicitudes de clientes
            </EnlaceBoton>
          </Seccion>
        ) : null}

        <Seccion titulo="Existencias por centro" className="gap-1">
          {centros.map((c) => (
            <ExistenciasDeCentro key={c.id} centro={c} productos={datos.productos.filter((p) => p.centro_id === c.id)} hoy={datos.hoy} />
          ))}
          <p className="pt-2 text-base text-tinta-2">Las existencias no restan el alimento servido desde el conteo. Los días que alcanza sí lo restan: salen de las mismas cifras que la propuesta.</p>
        </Seccion>

        {hayLista ? (
          <div className="flex flex-col items-start gap-3">
            <div className="flex flex-wrap items-start gap-3">
              <Imprimir />
              <Boton variante="secundario" onClick={() => descargarCsv(csvDeAbasto(datos, centroId), `${titulo}.csv`)}>
                Descargar lista
              </Boton>
            </div>
            <p className="max-w-prose text-base text-tinta-2">La lista es un archivo CSV para hoja de cálculo. No lleva precios ni lo que piden los centros y los clientes.</p>
          </div>
        ) : null}
      </div>
      <ListaDeCompra datos={datos} centroId={centroId} />
    </>
  )
}

function Lista({ vacia, children }: { vacia: boolean; children: ReactNode }) {
  return vacia ? NADA : <ListaFilas>{children}</ListaFilas>
}

/** Los renglones de detalle que sí tienen algo que decir. */
function Lineas({ textos }: { textos: (string | null | undefined | false)[] }) {
  return textos
    .filter((t): t is string => Boolean(t))
    .map((t) => (
      <p key={t} className="max-w-prose text-base leading-snug text-tinta-2 wrap-anywhere">
        {numerosPegados(t)}
      </p>
    ))
}

function Renglon({ titulo, insignia, children }: { titulo: string; insignia?: ReactNode; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-1 border-t-2 border-linea py-3">
      <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-lg leading-tight font-bold wrap-anywhere">
        <span className="min-w-0">{numerosPegados(titulo)}</span>
        {insignia}
      </p>
      {children}
    </li>
  )
}

/** `nota`: lo que vale para todos los centros y se dice una sola vez. */
function GrupoProducto({ grupo, resumen, nota = null, children }: { grupo: GrupoAbasto; resumen: string; nota?: string | null; children: ReactNode }) {
  const sinDato = grupo.sinDato.length > 0 ? `. Sin contar a ${enLista(grupo.sinDato)}` : ''
  const texto = numerosPegados(`${resumen}${sinDato}`)
  return (
    <div className="border-t-2 border-linea first:border-t-0">
      <Plegable nivel={3} titulo={grupo.nombre} resumen={texto}>
        {/* Plegado lo dice el resumen; abierto, aquí. */}
        <p className="pb-2 text-lg leading-snug font-bold">{texto}</p>
        {nota ? (
          <div className="pb-2">
            <Lineas textos={[nota]} />
          </div>
        ) : null}
        <ul role="list">{children}</ul>
      </Plegable>
    </div>
  )
}

/** Lo de un producto en un centro: cuánto pedir y de dónde sale. */
function EnCentro({ datos, producto: p, centro, quizaLlego, cambiar }: { datos: AbastoRed; producto: ProductoAbasto; centro: string; quizaLlego: ReactNode; cambiar: ReactNode }) {
  const pedir = aPedir(p)!
  return (
    <Renglon titulo={pedir > 0 ? `${centro}: pedir ${pedirDeCentro(p)}` : `${centro}: no hace falta`}>
      <Lineas
        textos={[
          p.cantidad !== null && `Ajustada. ${p.propuesta === null ? textoMotivo(p, centro) : `La app propone ${conUnidad(p.propuesta, p.unidad)}.`}`,
          p.nota && `Nota: ${p.nota}`,
          textoUso(p),
          textoQueda(p, datos.hoy),
          textoEnCamino(p, p.unidad),
        ]}
      />
      {quizaLlego}
      {cambiar}
    </Renglon>
  )
}

function Vacuna({ vacuna: v, centro, children }: { vacuna: VacunaAbasto; centro: string; children: ReactNode }) {
  return (
    <Renglon
      titulo={`${v.nombre}, ${centro}: ${v.aves === null ? '' : `${conUnidad(v.aves, 'aves')}, `}desde el ${fechaCorta(v.desde)}`}
      insignia={v.vencidas > 0 ? <Insignia estado="alerta" texto={plural(v.vencidas, 'vencida', 'vencidas')} /> : null}
    >
      <Lineas
        textos={[
          v.aves === null && 'Falta saber cuántas aves hay.',
          v.dosis > 1 && `Suma ${v.dosis} aplicaciones.`,
          v.cantidad === null ? 'Frascos: por definir con el MVZ.' : `Pedir ${conUnidad(v.cantidad, 'frascos')}.`,
          textoEnCamino(v, 'frascos'),
          v.nota && `Nota: ${v.nota}`,
        ]}
      />
      {children}
    </Renglon>
  )
}

/** Lo contado en un centro. Sin conteo no hay cifras. */
function ExistenciasDeCentro({ centro: c, productos, hoy }: { centro: CentroAbasto; productos: ProductoAbasto[]; hoy: string }) {
  const conteo = c.ultimo_conteo ? `Contó ${haceCuanto(c.ultimo_conteo, hoy)}` : 'No ha contado su bodega en los últimos cuatro meses'
  const alcanza = (p: ProductoAbasto) => (p.categoria === 'alimento' ? diasDeAlimento(p.disponible, p.uso?.diario) : null)
  // El alimento que se acaba primero: juntar las etapas escondería la que ya casi no tiene.
  const primero = productos.flatMap((p) => (alcanza(p) === null ? [] : [{ nombre: p.nombre, dias: alcanza(p)! }])).sort((a, b) => a.dias - b.dias)[0]
  const sinDias = !primero && productos.some((p) => p.categoria === 'alimento' && p.motivo !== 'sin_permiso')
  const detalle = (p: ProductoAbasto) => {
    const dias = alcanza(p)
    return [p.conteo_fecha ? `Contado ${haceCuanto(p.conteo_fecha, hoy)}` : 'Sin contar', dias === null ? '' : `Alcanza para ${plural(dias, 'día', 'días')}`].filter(Boolean).join('. ')
  }
  return (
    <div className="border-t-2 border-linea first:border-t-0">
      <Plegable
        nivel={3}
        titulo={nombreCentro(c.nombre)}
        resumen={numerosPegados(conteo)}
        insignia={primero ? <Insignia estado={semaforoDias(primero.dias).estado} texto={`${primero.nombre}, ${plural(primero.dias, 'día', 'días')}: ${semaforoDias(primero.dias).palabra.toLowerCase()}`} /> : null}
      >
        <p className="pb-2 text-base text-tinta-2">{numerosPegados(conteo)}</p>
        {sinDias ? <p className="pb-2 text-base text-tinta-2">Días de alimento: sin dato.</p> : null}
        {productos.length > 0 ? (
          <ListaFilas>
            {productos.map((p) => (
              <FilaLista
                key={p.insumo_id}
                titulo={p.nombre}
                detalle={numerosPegados(detalle(p))}
                valor={p.existencia === null ? undefined : numerosPegados(conUnidad(p.existencia, p.unidad))}
              />
            ))}
          </ListaFilas>
        ) : null}
      </Plegable>
    </div>
  )
}

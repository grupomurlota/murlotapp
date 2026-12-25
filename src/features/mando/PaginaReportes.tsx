import { useEffect, useRef, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Selector } from '../../components/Selector'
import { sumarDiasFecha } from '../../lib/dominio/fechas'
import { corteDelInforme } from '../../lib/dominio/informe'
import { nombreCentro } from '../../lib/nombreCentro'
import { CampoOpciones } from '../admin/Campos'
import { corteDeRuta } from '../centros/firmaInforme'
import { DatosDeLas } from './DatosDeLas'
import { HojaDeLaRed } from './HojaDeLaRed'
import { InformeDeCentro } from './InformeDeCentro'
import { useDatosReportes, type DatosReportes } from './useDatosMando'
import { textoOpcion } from './vistaTablero'

/** Cuántas semanas ofrece la lista. */
const CORTES = 8

/**
 * Mando → Reportes (RF-CEN-15, RF-MAN-03): la red en una hoja o, con `?centro=VER`, el informe de ese centro.
 * `?corte=2026-12-19`. Van una a la vez porque el navegador imprime toda la página: así cada una sale sola.
 */
export function PaginaReportes() {
  const { carga, recargar, actualizando, fallo } = useDatosReportes()
  const [parametros] = useSearchParams()
  const elegido = carga.estado === 'listo' ? centroElegido(carga.datos, parametros.get('centro')) : undefined
  return (
    <>
      <h1 className="mb-5 text-[min(1.875rem,10.4vw)] leading-tight lg:text-4xl print:hidden">{elegido ? `Informe de ${nombreCentro(elegido.centro.nombre)}` : 'Reportes'}</h1>
      {carga.estado === 'cargando' ? <Cargando texto="Cargando reportes…" /> : null}
      {carga.estado === 'error' ? (
        <Aviso
          tipo="error"
          titulo="No se pudieron leer los reportes"
          accion={
            <Boton variante="enlace" onClick={recargar} ocupado={actualizando} textoOcupado="Leyendo…">
              Volver a intentar
            </Boton>
          }
        >
          {carga.mensaje}
        </Aviso>
      ) : null}
      {carga.estado === 'listo' ? (
        <Reportes datos={carga.datos}>
          <DatosDeLas leido={carga.datos.leido} actualizando={actualizando} fallo={fallo} alActualizar={recargar} />
        </Reportes>
      ) : null}
    </>
  )
}

/** Quien ve las rutinas de un centro es quien puede leer su informe: son los mismos roles. */
const conInforme = (datos: DatosReportes) => datos.centros.filter((c) => c.veRutinas)
const centroElegido = (datos: DatosReportes, codigo: string | null) => conInforme(datos).find((c) => c.centro.codigo === codigo)

/** Arriba, lo que vale para toda la página (la hora y la semana); abajo, cada hoja. `children`: la hora de los datos. */
function Reportes({ datos, children }: { datos: DatosReportes; children: ReactNode }) {
  const [parametros, setParametros] = useSearchParams()
  const codigo = parametros.get('centro')
  const contenido = useRef<HTMLDivElement>(null)
  const anterior = useRef(codigo)
  // De la red al centro y de regreso no cambia la ruta: el enlace que se tocó ya no está y el foco se perdería.
  useEffect(() => {
    if (anterior.current === codigo) return
    anterior.current = codigo
    if (document.activeElement === document.body) contenido.current?.focus({ preventScroll: true })
  }, [codigo])
  const centros = conInforme(datos)
  if (centros.length === 0) return <EstadoVacio nota="No tienes informes a la vista" detalle="Pide a quien administra la app que revise tus roles." />

  // El viernes todavía no se abre el de mañana: la semana no ha terminado.
  const ultimo = corteDelInforme(datos.hoy)
  const corte = corteDeRuta(parametros.get('corte'), datos.hoy, ultimo) ?? ultimo
  const cortes = Array.from({ length: CORTES }, (_, i) => sumarDiasFecha(ultimo, -7 * i))
  if (!cortes.includes(corte)) cortes.push(corte)
  const elegido = centroElegido(datos, codigo)
  const ir = (cambio: { centro?: string; corte?: string }) => setParametros({ ...(elegido ? { centro: elegido.centro.codigo } : {}), corte, ...cambio }, { replace: true, preventScrollReset: true })
  const { centro } = elegido ?? centros.find((c) => c.arranque !== null) ?? centros[0]!
  const deCentro = (
    <div className="flex flex-col gap-6">
      {centros.length > 1 ? (
        <div className="print:hidden">
          <Selector etiqueta="Centro" valor={centro.codigo} onCambio={(codigo) => ir({ centro: codigo })} opciones={centros.map((c) => ({ valor: c.centro.codigo, etiqueta: c.centro.nombre }))} />
        </div>
      ) : null}
      <InformeDeCentro key={`${centro.id}|${corte}`} datos={datos} centro={centro} corte={corte} />
    </div>
  )

  return (
    <div ref={contenido} tabIndex={-1} className="flex flex-col gap-6 focus:outline-none">
      <div className="-mt-3 flex flex-col gap-4 print:hidden">
        {children}
        <div className="max-w-md">
          <CampoOpciones id="reportes-semana" etiqueta="Semana" obligatorio value={corte} onChange={(e) => ir({ corte: e.target.value })}>
            {cortes.map((c) => (
              <option key={c} value={c}>
                {textoOpcion(c, datos.hoy)}
              </option>
            ))}
          </CampoOpciones>
        </div>
        {elegido ? (
          <EnlaceBoton variante="enlace" to={`/mando/reportes?${new URLSearchParams({ corte })}`} className="self-start">
            <Icono nombre="atras" className="size-5" />
            La red en una hoja
          </EnlaceBoton>
        ) : null}
      </div>
      {elegido ? deCentro : <HojaDeLaRed key={corte} datos={datos} corte={corte} siNoExiste={deCentro} />}
    </div>
  )
}

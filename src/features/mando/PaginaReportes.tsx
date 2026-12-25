import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Selector } from '../../components/Selector'
import { fechaCorta, sumarDiasFecha } from '../../lib/dominio/fechas'
import { corteDelInforme, rangoDelInforme } from '../../lib/dominio/informe'
import { CampoOpciones } from '../admin/Campos'
import { corteDeRuta } from '../centros/firmaInforme'
import { DatosDeLas } from './DatosDeLas'
import { InformeDeCentro } from './InformeDeCentro'
import { useDatosMando, type DatosMando } from './useDatosMando'

/** Cuántas semanas ofrece la lista. */
const CORTES = 8

/** Mando → Reportes (RF-MAN-08): el informe semanal de cada centro. `?centro=VER&corte=2026-12-19`. */
export function PaginaReportes() {
  const { carga, recargar, actualizando, fallo } = useDatosMando()
  return (
    <>
      <h1 className="mb-5 text-3xl lg:text-4xl print:hidden">Reportes</h1>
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

/** Arriba, lo que vale para toda la página (la hora y la semana); abajo, cada hoja. `children`: la hora de los datos. */
function Reportes({ datos, children }: { datos: DatosMando; children: ReactNode }) {
  const [parametros, setParametros] = useSearchParams()
  // Quien ve las rutinas de un centro es quien puede leer su informe: son los mismos roles.
  const centros = datos.centros.filter((c) => c.veRutinas)
  if (centros.length === 0) return <EstadoVacio nota="No tienes informes a la vista" detalle="Pide a quien administra la app que revise tus roles." />

  // El viernes todavía no se abre el de mañana: la semana no ha terminado.
  const ultimo = corteDelInforme(datos.hoy)
  const corte = corteDeRuta(parametros.get('corte'), datos.hoy, ultimo) ?? ultimo
  const cortes = Array.from({ length: CORTES }, (_, i) => sumarDiasFecha(ultimo, -7 * i))
  if (!cortes.includes(corte)) cortes.push(corte)
  const { centro } = centros.find((c) => c.centro.codigo === parametros.get('centro')) ?? centros.find((c) => c.arranque !== null) ?? centros[0]!
  const ir = (cambio: { centro?: string; corte?: string }) => setParametros({ centro: centro.codigo, corte, ...cambio }, { replace: true, preventScrollReset: true })

  return (
    <div className="flex flex-col gap-6">
      <div className="-mt-3 flex flex-col gap-4 print:hidden">
        {children}
        <div className="max-w-md">
          <CampoOpciones id="reportes-semana" etiqueta="Semana" obligatorio value={corte} onChange={(e) => ir({ corte: e.target.value })}>
            {cortes.map((c) => {
              const { desde, hasta } = rangoDelInforme(c)
              return (
                <option key={c} value={c}>
                  {`${fechaCorta(desde)} a ${fechaCorta(hasta)} de ${hasta.slice(0, 4)}`}
                </option>
              )
            })}
          </CampoOpciones>
        </div>
      </div>
      <div className="flex flex-col gap-6">
        {centros.length > 1 ? (
          <div className="print:hidden">
            <Selector etiqueta="Centro" valor={centro.codigo} onCambio={(codigo) => ir({ centro: codigo })} opciones={centros.map((c) => ({ valor: c.centro.codigo, etiqueta: c.centro.nombre }))} />
          </div>
        ) : null}
        <InformeDeCentro key={`${centro.id}|${corte}`} datos={datos} centro={centro} corte={corte} />
      </div>
    </div>
  )
}

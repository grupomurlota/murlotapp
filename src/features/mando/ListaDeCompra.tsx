import { enLista } from '../../components/trenteraConteo'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { aPedir, conUnidad, consolidar, nombresDeCentros, pedirDeCentro, SUPONE_LO_MISMO, textoMotivo, textoPedir, type AbastoRed } from '../../lib/mando/abasto'
import { EncabezadoImpreso } from '../informe/Papel'

const CELDA = 'border-t border-tinta-2 py-1 pr-3 text-left align-top font-normal'
const TABLA = 'w-full border-collapse text-base'

function Encabezados({ columnas }: { columnas: string[] }) {
  return (
    <thead>
      <tr>
        {columnas.map((c) => (
          <th key={c} scope="col" className="py-1 pr-3 text-left align-bottom font-bold">
            {c}
          </th>
        ))}
      </tr>
    </thead>
  )
}

/** Solo en papel: la lista completa, sin importar qué está plegado en la pantalla. Sin montos ni lo que piden centros y clientes. */
export function ListaDeCompra({ datos, centroId }: { datos: AbastoRed; centroId: string | null }) {
  const nombres = nombresDeCentros(datos)
  const { pedir, faltan, noHaceFalta } = consolidar(datos, centroId)
  // Lo que ya va en camino sale aunque no haya más que pedir.
  const grupos = [...pedir, ...noHaceFalta.filter((g) => g.enCamino > 0)]
  const vacunas = (datos.vacunas ?? []).filter((v) => !centroId || v.centro_id === centroId)
  return (
    <div className="hidden flex-col gap-4 print:flex">
      <div>
        <EncabezadoImpreso titulo="Lista de compra" />
        <p className="text-base">
          {centroId ? nombres.get(centroId) : 'Toda la red'}, {fechaConAnio(datos.hoy)}. Para cuatro semanas.
        </p>
        <p className="text-base">{SUPONE_LO_MISMO}</p>
      </div>
      {grupos.length > 0 ? (
        <table className={TABLA}>
          <Encabezados columnas={['Producto', 'Centro', 'A pedir', 'En camino', 'Nota']} />
          {grupos.map((g) => (
            <tbody key={g.insumo_id} className="break-inside-avoid">
              {g.renglones.map((p, i) => (
                <tr key={p.centro_id}>
                  {i === 0 ? (
                    <th scope="rowgroup" rowSpan={g.renglones.length + (centroId ? 0 : 1)} className={`${CELDA} font-bold!`}>
                      {g.nombre}
                    </th>
                  ) : null}
                  <td className={CELDA}>{nombres.get(p.centro_id)}</td>
                  <td className={CELDA}>{aPedir(p)! > 0 ? pedirDeCentro(p) : 'Nada'}</td>
                  <td className={CELDA}>{p.en_camino === null ? '' : conUnidad(p.en_camino, p.unidad)}</td>
                  <td className={CELDA}>{p.nota}</td>
                </tr>
              ))}
              {centroId ? null : (
                <tr className="font-bold">
                  <td className={`${CELDA} font-bold!`}>Total</td>
                  <td className={`${CELDA} font-bold!`}>{textoPedir(g.pedir, g.unidad, g.bultos)}</td>
                  <td className={`${CELDA} font-bold!`}>{g.enCamino > 0 ? conUnidad(g.enCamino, g.unidad) : ''}</td>
                  <td className={CELDA}>{g.sinDato.length > 0 ? `Sin contar a ${enLista(g.sinDato)}` : ''}</td>
                </tr>
              )}
            </tbody>
          ))}
        </table>
      ) : (
        <p className="text-base">Sin productos que pedir.</p>
      )}
      {vacunas.length > 0 ? (
        <section>
          <h2 className="text-xl">Vacunas</h2>
          <table className={TABLA}>
            <Encabezados columnas={['Vacuna', 'Centro', 'Aves por vacunar', 'Frascos', 'En camino', 'Nota']} />
            <tbody>
              {vacunas.map((v) => (
                <tr key={`${v.centro_id}|${v.vacuna}`}>
                  <td className={CELDA}>{v.nombre}</td>
                  <td className={CELDA}>{nombres.get(v.centro_id)}</td>
                  <td className={CELDA}>{v.aves === null ? 'Falta saber cuántas' : conUnidad(v.aves, 'aves')}</td>
                  <td className={CELDA}>{v.cantidad === null ? 'Por definir con el MVZ' : conUnidad(v.cantidad, 'frascos')}</td>
                  <td className={CELDA}>{v.en_camino === null ? '' : conUnidad(v.en_camino, 'frascos')}</td>
                  <td className={CELDA}>{v.nota}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
      {faltan.length > 0 ? (
        <section>
          <h2 className="text-xl">Faltan datos</h2>
          <ul className="text-base">
            {faltan.map((p) => (
              <li key={`${p.centro_id}|${p.insumo_id}`}>
                {p.nombre}, {nombres.get(p.centro_id)}: {textoMotivo(p, nombres.get(p.centro_id)!)}
                {p.en_camino === null ? '' : ` En camino: ${conUnidad(p.en_camino, p.unidad)}.`}
                {p.nota ? ` Nota: ${p.nota}` : ''}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

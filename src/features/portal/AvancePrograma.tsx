import type { ReactNode } from 'react'
import { FilaLista } from '../../components/FilaLista'
import { Seccion } from '../../components/Seccion'
import { plural } from '../../components/trenteraConteo'
import { ListaCorta } from '../centros/operacion/ListaCorta'
import { numero, porciento } from '../centros/operacion/formato'
import type { AvanceDePrograma, MedicionGranjas } from './programasPortal'

/** El avance de un programa, sin hablarle a nadie de «tú» ni de «usted»: lo usan el portal y el Mando. */
export function AvancePrograma({ programa: { avance, metas, municipios, meses_6, meses_12 } }: { programa: AvanceDePrograma }) {
  return (
    <>
      <Seccion titulo="Avance">
        <dl>
          <Meta nombre="Granjas entregadas" valor={avance.granjas_entregadas} meta={metas.granjas} />
          <Meta nombre="Aves entregadas" valor={avance.aves_entregadas} meta={metas.aves} />
          <Meta nombre="Capacitaciones" valor={avance.capacitaciones} meta={metas.capacitaciones} />
          <Dato nombre="Beneficiarios">{numero(avance.beneficiarios)}</Dato>
          <Dato nombre="Granjas visitadas">{numero(avance.granjas_visitadas)}</Dato>
          <Dato nombre="Visitas a granjas">{numero(avance.visitas)}</Dato>
          <Dato nombre="Asistentes a capacitaciones">{numero(avance.asistentes)}</Dato>
        </dl>
      </Seccion>
      <GranjasConAves meses_6={meses_6} meses_12={meses_12} />
      <Seccion titulo="Municipios">
        {municipios.length === 0 ? (
          <p className="text-lg leading-snug">Todavía no hay beneficiarios registrados.</p>
        ) : (
          <ListaCorta
            enPapel
            nombre="municipios"
            filas={municipios.map((m) => (
              <FilaLista
                key={m.municipio ?? ''}
                titulo={m.municipio ?? 'Otros municipios'}
                detalle={`${plural(m.beneficiarios, 'beneficiario', 'beneficiarios')}, ${plural(m.granjas_entregadas, 'granja entregada', 'granjas entregadas')}`}
              />
            ))}
          />
        )}
      </Seccion>
    </>
  )
}

/** Cuántas granjas siguen con aves. Es lo que se midió, no una promesa. */
export function GranjasConAves({ meses_6, meses_12 }: Pick<AvanceDePrograma, 'meses_6' | 'meses_12'>) {
  return (
    <Seccion titulo="Granjas que siguen con aves" detalle="Lo que se encontró en las visitas">
      <Medicion meses={6} medicion={meses_6} />
      <Medicion meses={12} medicion={meses_12} />
    </Seccion>
  )
}

function Medicion({ meses, medicion: m }: { meses: number; medicion: MedicionGranjas | null }) {
  return (
    <div className="flex flex-col gap-1 border-t-2 border-linea pt-2.5 text-lg leading-snug">
      <h3 className="text-xl">A los {meses} meses</h3>
      {m && m.medidas > 0 ? (
        <>
          <p>
            Granjas con aves en la visita de los {meses} meses: <strong>{`${numero(m.activas)} de ${numero(m.medidas)} medidas`}</strong>
          </p>
          {m.aves_entregadas > 0 ? (
            <p>
              Aves vivas donde se contaron: <strong>{`${numero(m.aves_vivas)} de ${numero(m.aves_entregadas)} entregadas`}</strong>
            </p>
          ) : null}
        </>
      ) : (
        <p>Todavía no hay suficientes granjas medidas.</p>
      )}
      {m && m.cumplen > m.medidas ? <p className="text-base text-tinta-2">{`${plural(m.cumplen, 'granja ya cumplió', 'granjas ya cumplieron')} ${meses} meses.`}</p> : null}
    </div>
  )
}

/** Renglón de un `dl`: el nombre y su dato. */
export function Dato({ nombre, debajo, children }: { nombre: string; debajo?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 border-t-2 border-linea py-2.5 text-lg leading-snug">
      <dt className="text-tinta-2">{nombre}</dt>
      {/* Con letra grande el dato baja de renglón en lugar de partirse letra por letra. */}
      <dd className="max-w-full grow basis-[min-content] text-right font-bold break-words text-balance">{children}</dd>
      {debajo}
    </div>
  )
}

/** Sin meta solo se dice cuántos van. La barra repite lo que ya dice el texto. */
function Meta({ nombre, valor, meta }: { nombre: string; valor: number; meta: number | null }) {
  if (!meta) return <Dato nombre={nombre}>{numero(valor)}</Dato>
  const parte = Math.floor((100 * valor) / meta)
  return (
    <Dato
      nombre={nombre}
      debajo={
        <dd className="mt-1.5 flex basis-full flex-col gap-1">
          <span aria-hidden="true" className="block h-3 border-2 border-noche">
            <span className="block h-full bg-murlota" style={{ width: `${Math.min(100, parte)}%` }} />
          </span>
          <span className="text-base text-tinta-2">{porciento(parte)} de la meta</span>
        </dd>
      }
    >
      {`${numero(valor)} de ${numero(meta)}`}
    </Dato>
  )
}

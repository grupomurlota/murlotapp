import type { ReactNode } from 'react'
import { FilaLista } from '../../components/FilaLista'
import { Icono } from '../../components/Icono'
import { diaYMes } from '../../lib/dominio/datosPorRevisar'
import { avisoDiasOtraGranja, diaDeVisita, diasDesdeOtraGranja, textoOtraGranja, type VisitaCentro } from '../../lib/dominio/visitasCentro'
import { horaDe } from './formatoHora'

interface Props {
  visita: VisitaCentro
  hoy: string
  /** Los días que pide el MVZ. Nulo: sin definir, y no se dice nada. */
  pide: number | null
  /** Está entre las de «Adentro ahora»: el día ya se sabe. */
  adentro?: boolean
  /** Falta por enviar. */
  children?: ReactNode
}

/** Una visita al centro (RF-CEN-19): el dato, sin juzgarlo. La usan Centros y Mando. */
export function FilaVisita({ visita: v, hoy, pide, adentro = false, children }: Props) {
  const entro = horaDe(v.entro_en)
  const aviso = avisoDiasOtraGranja(diasDesdeOtraGranja(v), pide)
  return (
    <FilaLista
      titulo={v.nombre}
      nivel={3}
      detalle={adentro ? `Entró a las ${entro}` : `${diaYMes(diaDeVisita(v))}, ${v.salio_en ? `de ${entro} a ${horaDe(v.salio_en)}` : `entró a las ${entro}. Sin salida anotada`}`}
      masDetalle={
        <>
          <span className="block">Viene de {v.viene_de}</span>
          <span className="flex items-start gap-1.5">
            <Icono nombre={v.desinfeccion ? 'palomita' : 'cerrar'} className="mt-0.5 size-5 shrink-0" />
            {v.desinfeccion ? 'Se desinfectó' : 'No se desinfectó'}
          </span>
          <span className="block">{textoOtraGranja(v, hoy)}</span>
          {aviso ? <span className="block font-bold text-tinta">{aviso}</span> : null}
        </>
      }
    >
      {children}
    </FilaLista>
  )
}

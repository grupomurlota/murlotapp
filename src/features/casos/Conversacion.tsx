import { FotoEvidencia } from '../../components/FotoEvidencia'
import { BUCKET_PORTAL, type MensajeCaso } from '../../lib/dominio/casos'
import { t } from '../../lib/idioma/idioma'
import { cuandoFue } from '../centros/formatoHora'

interface Props<M extends MensajeCaso> {
  /** Del más viejo al más nuevo. */
  mensajes: M[]
  /** Quién lo escribió, como se lee en esa pantalla. */
  quien: (mensaje: M) => string
}

/** Lo que se han dicho el cliente y el equipo. */
export function Conversacion<M extends MensajeCaso>({ mensajes, quien }: Props<M>) {
  return (
    <ol role="list" className="flex flex-col gap-5">
      {mensajes.map((m) => (
        <li key={m.id} className={`flex flex-col gap-2 border-l-4 pl-3 ${m.del_cliente ? 'border-linea' : 'border-noche'}`}>
          <p className="leading-snug wrap-anywhere">
            <span className="text-lg font-bold">{quien(m)}</span> <span className="text-base text-tinta-2">{cuandoFue(m.enviado_en)}</span>
          </p>
          {m.texto ? <p className="text-lg leading-snug wrap-anywhere whitespace-pre-line">{m.texto}</p> : null}
          {m.fotos.map((ruta, i) => (
            <FotoEvidencia key={ruta} ruta={ruta} bucket={BUCKET_PORTAL} alt={t('Foto {n} de {quien}', { n: i + 1, quien: quien(m) })} cargar />
          ))}
        </li>
      ))}
    </ol>
  )
}

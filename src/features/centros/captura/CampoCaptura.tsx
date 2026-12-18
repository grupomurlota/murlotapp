import { CampoEleccion, type OpcionEleccion } from '../../../components/CampoEleccion'
import { CampoNumero } from '../../../components/CampoNumero'
import { CapturaFoto, type DatosFoto } from '../../../components/CapturaFoto'
import { MensajeCampo } from '../../../components/MensajeCampo'
import { describirCon } from '../../../components/describirCon'
import type { Campo, Plantilla, ValorCampo, ValoresCaptura } from '../../../lib/routines/tipos'
import { guiaFoto, idControl, sugerenciaDe, textoNumero, unidadVisible } from './logica'

export interface PropsCampoCaptura {
  plantilla: Plantilla
  campo: Campo
  valores: ValoresCaptura
  calculados: Record<string, number | null>
  ayer: ValoresCaptura | null
  errores: string[]
  avisos: string[]
  onCambio: (campoId: string, valor: ValorCampo) => void
  /** Parvadas y áreas del centro (desde la caché del celular). */
  parvadas: OpcionEleccion[]
  areas: OpcionEleccion[]
  datosFoto: Omit<DatosFoto, 'campoId'>
}

const CLASE_CAJA =
  'min-h-14 w-full scroll-mt-36 scroll-mb-24 rounded-xl border-2 bg-white px-3 py-2 text-lg text-tinta focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta'

/** Un campo de la plantilla según su tipo (docs/TECNICO-PILOTO.md §6). */
export function CampoCaptura({ plantilla, campo, valores, calculados, ayer, errores, avisos, onCambio, parvadas, areas, datosFoto }: PropsCampoCaptura) {
  const id = idControl(campo.id)
  const valor = valores[campo.id]
  const cambiar = (v: ValorCampo) => onCambio(campo.id, v)
  const comunes = { id, etiqueta: campo.etiqueta, ayuda: campo.ayuda, obligatorio: campo.obligatorio, errores, avisos }

  switch (campo.tipo) {
    case 'entero':
    case 'decimal':
      return (
        <CampoNumero
          {...comunes}
          valor={typeof valor === 'string' ? valor : typeof valor === 'number' ? String(valor) : ''}
          onCambio={cambiar}
          decimal={campo.tipo === 'decimal'}
          unidad={unidadVisible(plantilla, campo, valores)}
          min={campo.min}
          max={campo.max}
          sugerido={sugerenciaDe(ayer, campo.id)}
        />
      )
    case 'opcion':
    case 'opciones':
      return (
        <CampoEleccion
          {...comunes}
          modo={campo.tipo === 'opcion' ? 'una' : 'varias'}
          opciones={campo.opciones ?? []}
          valor={Array.isArray(valor) || typeof valor === 'string' ? valor : null}
          onCambio={cambiar}
        />
      )
    case 'booleano':
      return (
        <CampoEleccion
          {...comunes}
          modo="una"
          enLinea
          opciones={[
            { valor: 'si', etiqueta: 'Sí' },
            { valor: 'no', etiqueta: 'No' },
          ]}
          valor={valor === true ? 'si' : valor === false ? 'no' : null}
          onCambio={(v) => cambiar(v === 'si')}
        />
      )
    case 'parvada':
    case 'area': {
      const opciones = campo.tipo === 'parvada' ? parvadas : areas
      if (opciones.length === 0) {
        return (
          <div className="flex flex-col gap-2">
            <p className="text-xl font-semibold">{campo.etiqueta}</p>
            <MensajeCampo
              id={`${id}-error`}
              tipo="error"
              mensajes={[
                campo.tipo === 'parvada'
                  ? 'Tu centro no tiene parvadas activas guardadas en el celular. Abre la app con señal para descargarlas.'
                  : 'Tu centro no tiene áreas guardadas en el celular. Abre la app con señal para descargarlas.',
              ]}
            />
          </div>
        )
      }
      return <CampoEleccion {...comunes} modo="una" opciones={opciones} valor={typeof valor === 'string' ? valor : null} onCambio={cambiar} />
    }
    case 'texto': {
      const idAyuda = campo.ayuda ? `${id}-ayuda` : null
      const idError = errores.length > 0 ? `${id}-error` : null
      return (
        <div className="flex flex-col gap-2">
          <label htmlFor={id} className="text-xl font-semibold">
            {campo.etiqueta}
            {campo.obligatorio ? null : <span className="font-normal text-tinta-2"> (opcional)</span>}
          </label>
          {campo.ayuda ? (
            <p id={idAyuda ?? undefined} className="text-lg text-tinta-2">
              {campo.ayuda}
            </p>
          ) : null}
          <textarea
            id={id}
            rows={3}
            value={typeof valor === 'string' ? valor : ''}
            onChange={(e) => cambiar(e.target.value)}
            aria-invalid={errores.length > 0 || undefined}
            aria-describedby={describirCon(idAyuda, idError)}
            className={`${CLASE_CAJA} ${errores.length > 0 ? 'border-granate' : 'border-tinta-2'}`}
          />
          <MensajeCampo id={`${id}-error`} tipo="error" mensajes={errores} />
          <MensajeCampo id={`${id}-aviso`} tipo="aviso" mensajes={avisos} />
        </div>
      )
    }
    case 'fecha':
    case 'hora': {
      const idAyuda = campo.ayuda ? `${id}-ayuda` : null
      const idError = errores.length > 0 ? `${id}-error` : null
      return (
        <div className="flex flex-col gap-2">
          <label htmlFor={id} className="text-xl font-semibold">
            {campo.etiqueta}
            {campo.obligatorio ? null : <span className="font-normal text-tinta-2"> (opcional)</span>}
          </label>
          {campo.ayuda ? (
            <p id={idAyuda ?? undefined} className="text-lg text-tinta-2">
              {campo.ayuda}
            </p>
          ) : null}
          <input
            id={id}
            type={campo.tipo === 'fecha' ? 'date' : 'time'}
            value={typeof valor === 'string' ? valor : ''}
            onChange={(e) => cambiar(e.target.value)}
            aria-invalid={errores.length > 0 || undefined}
            aria-describedby={describirCon(idAyuda, idError)}
            className={`${CLASE_CAJA} ${errores.length > 0 ? 'border-granate' : 'border-tinta-2'}`}
          />
          <MensajeCampo id={`${id}-error`} tipo="error" mensajes={errores} />
          <MensajeCampo id={`${id}-aviso`} tipo="aviso" mensajes={avisos} />
        </div>
      )
    }
    case 'calculado':
      return (
        <div className="flex flex-col gap-1 rounded-xl bg-pulpa p-3">
          <span id={`${id}-etiqueta`} className="text-lg text-tinta-2">
            {campo.etiqueta} <span className="text-lg">(se calcula solo)</span>
          </span>
          <output id={id} tabIndex={-1} aria-labelledby={`${id}-etiqueta`} aria-live="polite" className="font-titulo text-3xl font-semibold">
            {textoNumero(calculados[campo.id], campo.unidad)}
          </output>
          {campo.ayuda ? <span className="text-lg text-tinta-2">{campo.ayuda}</span> : null}
          <MensajeCampo id={`${id}-error`} tipo="error" mensajes={errores} />
          <MensajeCampo id={`${id}-aviso`} tipo="aviso" mensajes={avisos} />
        </div>
      )
    case 'foto':
      return (
        <CapturaFoto
          id={id}
          etiqueta={campo.etiqueta}
          guia={guiaFoto(campo)}
          ayuda={campo.ayuda}
          obligatorio={campo.obligatorio}
          fotoId={typeof valor === 'string' && valor ? valor : null}
          onCambio={(f) => cambiar(f)}
          datos={{ ...datosFoto, campoId: campo.id }}
          errores={errores}
        />
      )
  }
}

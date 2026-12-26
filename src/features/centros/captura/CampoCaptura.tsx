import { CampoEleccion, type OpcionEleccion } from '../../../components/CampoEleccion'
import { CampoNumero } from '../../../components/CampoNumero'
import { CampoTexto } from '../../../components/CampoTexto'
import { CapturaFoto, type DatosFoto } from '../../../components/CapturaFoto'
import { MensajeCampo } from '../../../components/MensajeCampo'
import type { Campo, Plantilla, ValorCampo, ValoresCaptura } from '../../../lib/routines/tipos'
import { IndicacionFoto } from '../../recorrido/IndicacionFoto'
import { campoObligatorio } from '../../../lib/routines/validar'
import { CampoProducto } from './CampoProducto'
import { campoParvada, fotosDe, guiaFoto, idControl, ofreceIgualQueAyer, sugerenciaDe, textoNumero, unidadVisible, type ProductosBodega } from './logica'

export interface PropsCampoCaptura {
  plantilla: Plantilla
  campo: Campo
  valores: ValoresCaptura
  calculados: Record<string, number | null>
  ayer: ValoresCaptura | null
  /** La captura no es de hoy: «ayer» se dice «el día anterior». */
  deOtroDia?: boolean
  errores: string[]
  avisos: string[]
  onCambio: (campoId: string, valor: ValorCampo) => void
  /** Parvadas y áreas del centro (desde la caché del celular). */
  parvadas: OpcionEleccion[]
  areas: OpcionEleccion[]
  /** Los demás centros de la red. */
  centros?: OpcionEleccion[]
  /** Número que se ofrece con un toque («Todas: 498»). */
  atajo?: { texto: string; valor: number } | null
  /** Un dato que ya no se puede cambiar: se lee, con el porqué. */
  fijo?: { texto: string; motivo: string }
  /** Nulo en la vista previa: ahí no se toman fotos. */
  datosFoto: Omit<DatosFoto, 'campoId'> | null
  /** Productos de la bodega y qué hacer al poner uno, para un texto con catálogo. */
  productos?: ProductosBodega
  onProducto?: (campoId: string, nombre: string) => void
}

/** Un campo de la plantilla según su tipo (docs/TECNICO-PILOTO.md §6). */
export function CampoCaptura({ plantilla, campo, valores, calculados, ayer, deOtroDia, errores, avisos, onCambio, parvadas, areas, centros = [], atajo, fijo, datosFoto, productos, onProducto }: PropsCampoCaptura) {
  const id = idControl(campo.id)
  const valor = valores[campo.id]
  const cambiar = (v: ValorCampo) => onCambio(campo.id, v)
  const obligatorio = campoObligatorio(plantilla, campo, valores)
  const comunes = { id, etiqueta: campo.etiqueta, ayuda: campo.ayuda, obligatorio, errores, avisos }

  if (fijo) {
    return (
      <div id={id} tabIndex={-1} className="flex flex-col gap-1 text-lg leading-snug wrap-anywhere">
        <p className="font-bold">{campo.etiqueta}</p>
        <p>{fijo.texto}</p>
        <p className="text-base text-tinta-2">{fijo.motivo}</p>
      </div>
    )
  }

  if (campo.tipo === 'texto' && campo.catalogo && productos && onProducto) {
    return <CampoProducto {...comunes} valor={typeof valor === 'string' ? valor : ''} {...productos} onCambio={(nombre) => onProducto(campo.id, nombre)} />
  }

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
          bajoCero={campo.min === undefined || campo.min < 0}
          sugerido={sugerenciaDe(ayer, campo.id)}
          // Si la unidad se elige aparte (costales, kilos), «Ayer 49.6» solo no dice de qué.
          unidadSugerido={campo.unidad || !ayer ? undefined : unidadVisible(plantilla, campo, ayer)}
          deOtroDia={deOtroDia}
          ofrecerIgual={ofreceIgualQueAyer(campo.id)}
          atajo={atajo}
        />
      )
    case 'opcion':
    case 'opciones':
      return (
        <CampoEleccion
          {...comunes}
          modo={campo.tipo === 'opcion' ? 'una' : 'varias'}
          enLinea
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
    case 'area':
    case 'centro': {
      // Una parvada no se junta consigo misma: en el destino no sale la de la captura.
      const origen = campo.tipo === 'parvada' ? campoParvada(plantilla) : undefined
      const esDestino = origen !== undefined && origen.id !== campo.id
      const opciones = campo.tipo === 'area' ? areas : campo.tipo === 'centro' ? centros : esDestino ? parvadas.filter((p) => p.valor !== valores[origen.id]) : parvadas
      if (opciones.length === 0) {
        return (
          <div id={id} tabIndex={-1} className="flex scroll-mt-2 flex-col gap-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta">
            <p className="text-lg font-bold leading-snug">{campo.etiqueta}</p>
            <MensajeCampo
              id={`${id}-error`}
              tipo="error"
              mensajes={[
                campo.tipo === 'centro'
                  ? 'La lista de centros no está guardada en el celular. Abre la app con señal para descargarla.'
                  : campo.tipo === 'area'
                    ? 'Tu centro no tiene áreas guardadas en el celular. Abre la app con señal para descargarlas.'
                    : esDestino
                      ? 'No hay otra parvada activa en tu centro.'
                      : 'Tu centro no tiene parvadas activas guardadas en el celular. Abre la app con señal para descargarlas.',
              ]}
            />
          </div>
        )
      }
      return <CampoEleccion {...comunes} modo="una" opciones={opciones} valor={typeof valor === 'string' ? valor : null} onCambio={cambiar} />
    }
    case 'texto':
    case 'fecha':
    case 'hora': {
      // Un código es una palabra: con varios renglones parecía pedir una explicación.
      const esCodigo = campo.id === 'codigo_nuevo'
      return (
        <CampoTexto
          {...comunes}
          tipo={campo.tipo !== 'texto' ? campo.tipo : esCodigo ? 'texto' : 'multilinea'}
          {...(esCodigo ? { autoCapitalize: 'characters', autoComplete: 'off' } : {})}
          renglones={obligatorio ? 2 : 3}
          valor={typeof valor === 'string' ? valor : ''}
          onCambio={cambiar}
        />
      )
    }
    case 'calculado':
      return (
        <div className="flex flex-col gap-1 border-t-2 border-linea pt-3">
          {/* Con letra grande, si el número no cabe junto a la palabra más larga de su nombre, baja de renglón. */}
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span id={`${id}-etiqueta`} className="min-w-0 grow basis-[min-content] text-lg leading-snug">
              {campo.etiqueta} <span className="block text-base text-tinta-2">Se calcula solo</span>
            </span>
            <output
              id={id}
              tabIndex={-1}
              aria-labelledby={`${id}-etiqueta`}
              aria-live="polite"
              className="ml-auto text-right font-titulo text-2xl font-extrabold tabular-nums text-noche"
            >
              {textoNumero(calculados[campo.id], campo.unidad)}
            </output>
          </div>
          {campo.ayuda ? <span className="text-base leading-snug text-tinta-2">{campo.ayuda}</span> : null}
          <MensajeCampo id={`${id}-error`} tipo="error" mensajes={errores} />
          <MensajeCampo id={`${id}-aviso`} tipo="aviso" mensajes={avisos} />
        </div>
      )
    case 'foto': {
      if (!datosFoto) {
        return (
          <div id={id} tabIndex={-1} className="flex flex-col gap-1 text-lg leading-snug">
            <p className="font-bold">
              {campo.etiqueta} {campo.obligatorio ? null : <span className="font-normal text-tinta-2">(opcional)</span>}
            </p>
            {campo.ayuda ? <p className="text-base text-tinta-2">{campo.ayuda}</p> : null}
            <p className="text-tinta-2">Aquí no se toman fotos.</p>
            <MensajeCampo id={`${id}-error`} tipo="error" mensajes={errores} />
          </div>
        )
      }
      // Con varias fotos en el mismo paso, la indicación va una sola vez: en la primera.
      const primera = plantilla.campos.find((c) => c.tipo === 'foto' && c.paso === campo.paso)
      return (
        <div className="flex flex-col gap-3">
          {primera?.id === campo.id ? (
            <IndicacionFoto uid={datosFoto.tomadaPor} hayFoto={fotosDe(plantilla, valores).length > 0} />
          ) : null}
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
        </div>
      )
    }
  }
}

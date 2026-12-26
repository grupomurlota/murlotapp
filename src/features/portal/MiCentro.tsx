import { useCallback, useState } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista } from '../../components/FilaLista'
import { Seccion } from '../../components/Seccion'
import { Selector } from '../../components/Selector'
import { fechaCorta } from '../../lib/dominio/fechas'
import { rangoDelInforme } from '../../lib/dominio/informe'
import { nombreCentro } from '../../lib/nombreCentro'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useCarga } from '../admin/useCarga'
import { ListaCorta } from '../centros/operacion/ListaCorta'
import { numero, porciento } from '../centros/operacion/formato'
import { usePortal, useRevisarPortal } from './contextoPortal'
import type { MiCentroPortal, SemanaCentroPortal } from './tiposPortal'

const SEMANAS = 8

type CentroPortal = MiCentroPortal['centros'][number]

/** Sin denominador no hay nada que dividir: no es 0 %, es que no se sabe. */
const parte = (num: number | null, den: number | null) => porciento(num === null || !den ? null : (100 * num) / den)

/** Los renglones de una semana firmada. Lo que Dirección no encendió o el centro no tiene, no sale. */
function datosDeSemana({ aves, postura, incubacion, sanidad, bitacoras }: SemanaCentroPortal): [string, string][] {
  const datos: [string, string][] = []
  if (aves) datos.push(['Hembras', numero(aves.hembras)], ['Machos', numero(aves.machos)], ['Aves muertas', numero(aves.mortalidad)])
  if (postura) datos.push(['Postura', parte(postura.postura_num, postura.postura_den)])
  if (incubacion) datos.push(['Nacimiento', parte(incubacion.nacimiento_num, incubacion.nacimiento_den)])
  if (sanidad?.tocaban === 0) datos.push(['Vacunas', 'No tocaba ninguna'])
  else if (sanidad) {
    datos.push(['Vacunas que tocaban', numero(sanidad.tocaban)], ['Vacunas a tiempo', numero(sanidad.a_tiempo)], ['Vacunas atrasadas', numero(sanidad.atrasadas)])
  }
  if (bitacoras) {
    const { dias_bitacora: hechas, dias_posibles: posibles } = bitacoras
    datos.push(['Bitácoras hechas', posibles === 0 ? 'No tocaba ninguna' : posibles === null ? 'Sin dato' : `${numero(hechas ?? 0)} de ${numero(posibles)}`])
  }
  return datos
}

/** Inicio del socio: las semanas de su CIIDENNA que ya tienen el informe firmado (RF-POR-12). */
export function MiCentro() {
  const { cliente } = useSesion()
  const { organizacion } = usePortal()
  const revisar = useRevisarPortal()
  // Al volver la señal se pide otra vez.
  const enLinea = useEnLinea()
  const cargar = useCallback(async (): Promise<CentroPortal[]> => {
    if (!enLinea) throw new Error('Sin señal.')
    const { data, error } = await cliente!.rpc('portal_mi_centro', { p_org: organizacion.id, p_semanas: SEMANAS })
    if (error?.code === '42501') void revisar()
    if (error) throw error
    return (data as MiCentroPortal | null)?.centros ?? []
  }, [cliente, organizacion.id, revisar, enLinea])
  const { datos, cargando, error, recargar } = useCarga(cargar)
  const [elegido, setElegido] = useState<string | null>(null)
  const centro = datos?.find((c) => c.id === elegido) ?? datos?.[0]

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[1.75rem]">Mi centro</h1>
      {/* Con datos en pantalla y sin señal, la franja de arriba ya lo dice. */}
      {error && (enLinea || !datos) ? (
        <Aviso
          tipo="error"
          icono={enLinea ? undefined : 'sinSenal'}
          accion={
            enLinea ? (
              <Boton variante="enlace" onClick={recargar}>
                Intentar otra vez
              </Boton>
            ) : undefined
          }
        >
          {enLinea ? 'No pudimos traer los datos de su centro.' : 'Los datos de su centro aparecen cuando vuelva la señal.'}
        </Aviso>
      ) : null}
      {cargando && !datos ? <Cargando /> : null}
      {datos && !centro ? <EstadoVacio vacia nota="Aún no hay un centro" detalle="Cuando registremos el suyo, lo verá aquí." /> : null}
      {datos && datos.length > 1 && centro ? (
        <Selector
          etiqueta="Elija un centro"
          etiquetaVisible
          opciones={datos.map((c) => ({ valor: c.id, etiqueta: nombreCentro(c.nombre) }))}
          valor={centro.id}
          onCambio={setElegido}
        />
      ) : null}
      {centro ? <Centro key={centro.id} centro={centro} /> : null}
    </div>
  )
}

function Centro({ centro }: { centro: CentroPortal }) {
  const semanas = [...centro.semanas].sort((a, b) => b.corte.localeCompare(a.corte))
  // Al entrar se ve la más reciente que ya tiene cifras; las demás se abren al tocarlas.
  const [abierta, setAbierta] = useState(() => semanas.find((s) => s.firmado)?.corte ?? null)
  const sinBloques = centro.bloques.length === 0
  return (
    <Seccion titulo={nombreCentro(centro.nombre)} detalle={sinBloques || semanas.length === 0 ? undefined : 'Por semana, de sábado a viernes'}>
      {sinBloques ? (
        <EstadoVacio vacia nota="Aún no hay datos" detalle="Todavía no compartimos en el portal los datos de este centro." />
      ) : semanas.length === 0 ? (
        <EstadoVacio vacia nota="Aún no hay semanas" detalle="Las verá aquí cuando el centro empiece a usar la app." />
      ) : (
        <ListaCorta
          nombre="semanas"
          filas={semanas.map((s) => {
            const { desde, hasta } = rangoDelInforme(s.corte)
            const titulo = `${fechaCorta(desde)} a ${fechaCorta(hasta)}`
            if (!s.firmado) return <FilaLista key={s.corte} titulo={titulo} detalle="Todavía no está el informe de esta semana" />
            return (
              <FilaLista key={s.corte} titulo={titulo} abierta={abierta === s.corte} alTocar={() => setAbierta(abierta === s.corte ? null : s.corte)}>
                <DatosSemana semana={s} />
              </FilaLista>
            )
          })}
        />
      )}
    </Seccion>
  )
}

function DatosSemana({ semana }: { semana: SemanaCentroPortal }) {
  const datos = datosDeSemana(semana)
  if (datos.length === 0) return <p className="text-lg leading-snug">No hay datos de esta semana.</p>
  return (
    <dl>
      {datos.map(([etiqueta, valor]) => (
        <div key={etiqueta} className="flex flex-wrap justify-between gap-x-4 border-t-2 border-linea py-2.5 text-lg leading-snug">
          <dt className="text-tinta-2">{etiqueta}</dt>
          {/* Con letra grande el dato baja de renglón en lugar de partirse letra por letra. */}
          <dd className="max-w-full grow basis-[min-content] text-right font-bold break-words text-balance">{valor}</dd>
        </div>
      ))}
    </dl>
  )
}

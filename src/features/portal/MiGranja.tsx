import { useCallback, useState } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Seccion } from '../../components/Seccion'
import { Selector } from '../../components/Selector'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import type { PaqueteGranja } from '../../lib/supabase/tipos'
import { useCarga } from '../admin/useCarga'
import { ListaCorta } from '../centros/operacion/ListaCorta'
import { numero } from '../centros/operacion/formato'
import { usePortal, useRevisarPortal } from './contextoPortal'
import type { GranjaPortal, SeguimientoPortal } from './tiposPortal'

const NOMBRE_PAQUETE: Record<PaqueteGranja, string> = {
  autoconsumo: 'Autoconsumo',
  microempresarial: 'Microempresarial',
  miniempresarial: 'Miniempresarial',
  empresarial: 'Empresarial',
}

function edad(semanas: number): string {
  return semanas < 1 ? 'Menos de 1 semana' : semanas === 1 ? '1 semana' : `${numero(semanas)} semanas`
}

function tituloSeguimiento({ tipo, modalidad }: SeguimientoPortal): string {
  if (tipo === 'capacitacion') return 'Capacitación'
  return modalidad === 'remota' ? 'Visita a distancia' : modalidad === 'presencial' ? 'Visita en su granja' : 'Visita'
}

/** Inicio del productor: sus aves, sus visitas y capacitaciones. Lo que no se sabe no se muestra. */
export function MiGranja() {
  const { cliente } = useSesion()
  const { organizacion } = usePortal()
  const revisar = useRevisarPortal()
  // Al volver la señal se pide otra vez.
  const enLinea = useEnLinea()
  const cargar = useCallback(async (): Promise<GranjaPortal[]> => {
    if (!enLinea) throw new Error('Sin señal.')
    const { data, error } = await cliente!.rpc('portal_mi_granja', { p_org: organizacion.id })
    if (error?.code === '42501') void revisar()
    if (error) throw error
    return (data ?? []) as GranjaPortal[]
  }, [cliente, organizacion.id, revisar, enLinea])
  const { datos, cargando, error, recargar } = useCarga(cargar)
  const [elegida, setElegida] = useState<string | null>(null)
  const granja = datos?.find((g) => g.id === elegida) ?? datos?.[0]

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[1.75rem]">Mi granja</h1>
      <EnlaceBoton to="/portal/incidencias/nueva?categoria=sanitaria" tamano="captura" ancho>
        Algo pasa con mis aves
      </EnlaceBoton>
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
          {enLinea ? 'No pudimos traer los datos de su granja.' : 'Los datos de su granja aparecen cuando vuelva la señal.'}
        </Aviso>
      ) : null}
      {cargando && !datos ? <Cargando /> : null}
      {datos && !granja ? <EstadoVacio vacia nota="Aún no hay granjas" detalle="Cuando registremos la suya, la verá aquí." /> : null}
      {datos && datos.length > 1 && granja ? (
        <Selector
          etiqueta="Elija una granja"
          etiquetaVisible
          opciones={datos.map((g) => ({ valor: g.id, etiqueta: g.nombre }))}
          valor={granja.id}
          onCambio={setElegida}
        />
      ) : null}
      {granja ? <Granja key={granja.id} granja={granja} /> : null}
    </div>
  )
}

function Granja({ granja: g }: { granja: GranjaPortal }) {
  const datos: [string, string | null][] = [
    ['Aves entregadas', g.aves_entregadas === null ? null : numero(g.aves_entregadas)],
    ['Edad de las aves', g.semanas_edad === null ? null : edad(g.semanas_edad)],
    ['Fecha de entrega', g.fecha_entrega && fechaConAnio(g.fecha_entrega)],
    ['Paquete', NOMBRE_PAQUETE[g.paquete] ?? g.paquete],
    ['Centro que le atiende', g.centro],
  ]
  const seguimientos = [...g.seguimientos].sort((a, b) => b.fecha.localeCompare(a.fecha))
  return (
    <>
      <Seccion titulo={g.nombre} detalle={[g.municipio, g.estado].filter(Boolean).join(', ') || undefined}>
        <dl>
          {datos.map(([etiqueta, valor]) =>
            valor ? (
              <div key={etiqueta} className="flex flex-wrap justify-between gap-x-4 border-t-2 border-linea py-2.5 text-lg leading-snug">
                <dt className="text-tinta-2">{etiqueta}</dt>
                {/* Con letra grande el dato baja de renglón en lugar de partirse letra por letra. */}
                <dd className="max-w-full grow basis-[min-content] text-right font-bold break-words text-balance">{valor}</dd>
              </div>
            ) : null,
          )}
        </dl>
      </Seccion>
      {g.proximas_vacunas ? (
        <Seccion titulo="Próximas vacunas">
          {g.proximas_vacunas.length === 0 ? (
            <p className="text-lg leading-snug">No hay vacunas próximas.</p>
          ) : (
            <ListaFilas>
              {g.proximas_vacunas.map((v) => (
                <FilaLista key={`${v.nombre}-${v.fecha}`} icono="jeringa" titulo={v.nombre} detalle={fechaConAnio(v.fecha)} />
              ))}
            </ListaFilas>
          )}
        </Seccion>
      ) : null}
      <Seccion titulo="Visitas y capacitaciones">
        {seguimientos.length === 0 ? (
          <EstadoVacio vacia nota="Aún no hay visitas" detalle="Aquí verá cada una con lo que le recomendamos." />
        ) : (
          <ListaCorta
            nombre="visitas y capacitaciones"
            filas={seguimientos.map((s, i) => (
              <FilaLista key={i} titulo={tituloSeguimiento(s)} detalle={fechaConAnio(s.fecha)} masDetalle={s.tema}>
                {s.recomendaciones ? (
                  <p className="text-lg leading-snug wrap-anywhere whitespace-pre-line">
                    <span className="font-bold">Le recomendamos:</span> {s.recomendaciones}
                  </p>
                ) : null}
              </FilaLista>
            ))}
          />
        )}
      </Seccion>
    </>
  )
}

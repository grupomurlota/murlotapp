import { useState } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Seccion } from '../../components/Seccion'
import { Selector } from '../../components/Selector'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { fechaHoyMexico, type PaqueteGranja } from '../../lib/supabase/tipos'
import { ListaCorta } from '../centros/operacion/ListaCorta'
import { numero } from '../centros/operacion/formato'
import type { GranjaPortal, SeguimientoPortal } from './tiposPortal'
import { useGranjas } from './useGranjas'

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

/** Inicio del productor: sus aves, sus visitas y capacitaciones. Lo que no se sabe no se muestra. Sin señal, lo último que vio. */
export function MiGranja() {
  const { datos: vistas, cargando, error, recargar, enLinea } = useGranjas()
  const datos = vistas?.granjas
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
      {vistas?.vistasEn ? (
        <Aviso
          tipo="atencion"
          icono={enLinea ? undefined : 'sinSenal'}
          accion={
            enLinea && !cargando ? (
              <Boton variante="enlace" onClick={recargar}>
                Reintentar
              </Boton>
            ) : undefined
          }
        >
          {enLinea ? (cargando ? '' : 'No se pudo actualizar. ') : 'Sin conexión. '}
          {`Esto es lo que vimos el ${fechaConAnio(fechaHoyMexico(new Date(vistas.vistasEn)))}.`}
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

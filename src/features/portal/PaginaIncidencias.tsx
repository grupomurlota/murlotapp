import { useEffect, useEffectEvent } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { SeccionPlegada } from '../../components/SeccionPlegada'
import { plural } from '../../components/trenteraConteo'
import { NOMBRE_CATEGORIA_CASO } from '../../lib/dominio/casos'
import { cuandoFue } from '../centros/formatoHora'
import { ESTADO_PARA_CLIENTE, useIncidencias, type CasoPortal } from './incidenciasPortal'
import { ReporteSinEnviar } from './ReporteSinEnviar'
import { InsigniaEstadoCaso } from '../casos/InsigniaEstadoCaso'

/** Incidencias del cliente (RF-POR-04): reportar un problema y ver en qué va cada caso. */
export function PaginaIncidencias() {
  const { casos, nuevas, error, recargar, enLinea } = useIncidencias()
  // La lista llega con el portal: al volver aquí se pide otra vez, por si se acaba de reportar o cerrar un caso.
  const alEntrar = useEffectEvent(() => {
    if (casos || error) recargar()
  })
  useEffect(() => alEntrar(), [])
  const abiertos = casos?.filter((c) => c.estado !== 'cerrada') ?? []
  const cerrados = casos?.filter((c) => c.estado === 'cerrada') ?? []
  const fila = (c: CasoPortal) => <FilaCaso key={c.id} caso={c} nueva={nuevas.has(c.id)} />
  return (
    <div className="flex flex-col gap-5">
      <EnlaceBoton to="/portal/incidencias/nueva" tamano="captura" ancho>
        <Icono nombre="sumar" className="size-6" />
        Reportar un problema
      </EnlaceBoton>
      <ReporteSinEnviar />
      {/* Con casos en pantalla y sin señal, la franja de arriba ya lo dice. */}
      {error && (enLinea || !casos) ? (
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
          {enLinea ? 'No pudimos traer sus casos.' : 'Sus casos aparecen cuando vuelva la señal.'}
        </Aviso>
      ) : null}
      {!casos && !error ? <Cargando /> : null}
      {casos?.length === 0 ? <EstadoVacio vacia nota="Aún no hay casos" detalle="Si algo pasa con sus aves, su equipo o una entrega, repórtelo aquí." /> : null}
      {abiertos.length > 0 ? (
        <ListaFilas fuerte aria-label="Casos abiertos">
          {abiertos.map(fila)}
        </ListaFilas>
      ) : cerrados.length > 0 ? (
        <p className="text-lg leading-snug">No tiene casos abiertos.</p>
      ) : null}
      {cerrados.length > 0 ? (
        <SeccionPlegada titulo="Cerrados" detalle={plural(cerrados.length, 'caso', 'casos')}>
          <ListaFilas>{cerrados.map(fila)}</ListaFilas>
        </SeccionPlegada>
      ) : null}
    </div>
  )
}

function FilaCaso({ caso: c, nueva }: { caso: CasoPortal; nueva: boolean }) {
  return (
    <FilaLista
      a={`/portal/incidencias/${c.id}`}
      titulo={NOMBRE_CATEGORIA_CASO[c.categoria]}
      detalle={[c.granja, `Caso ${c.folio}`].filter(Boolean).join(', ')}
      masDetalle={
        <>
          {c.medio ? <span className="block">Registrado por Murlota a su petición</span> : null}
          <span className="block">Último mensaje: {cuandoFue(c.ultimo_en)}</span>
          <span className="mt-0.5 flex flex-wrap gap-x-4 gap-y-1">
            {nueva ? <Insignia estado="aviso" icono="campana" texto="Le respondieron" /> : null}
            <InsigniaEstadoCaso estado={c.estado} texto={ESTADO_PARA_CLIENTE[c.estado]} />
          </span>
        </>
      }
    />
  )
}

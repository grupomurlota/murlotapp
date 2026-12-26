import type { ComponentType } from 'react'
import { Link } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { clasesBoton } from '../../components/estilosBoton'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { plural } from '../../components/trenteraConteo'
import type { TipoCliente } from '../../lib/supabase/tipos'
import { useOtras } from './avisosPortal'
import { usePortal } from './contextoPortal'
import { useIncidencias } from './incidenciasPortal'
import { MiCentro } from './MiCentro'
import { MiGranja } from './MiGranja'
import { MiPrograma } from './MiPrograma'
import { MisPedidos } from './MisPedidos'
import { ReporteSinEnviar } from './ReporteSinEnviar'

/** Lo propio de cada tipo de cliente (RF-POR-01). Cada una dibuja su propio h1. */
const PANTALLAS: Record<TipoCliente, ComponentType> = {
  productor: MiGranja,
  empresa: MisPedidos,
  gobierno: MiPrograma,
  fundacion: MiPrograma,
  socio_ciidenna: MiCentro,
}

/** Inicio del portal, según el tipo de cliente. */
export function PaginaInicioPortal() {
  const { organizacion, elegir } = usePortal()
  const otras = useOtras()
  const { nuevas } = useIncidencias()
  const Pantalla = PANTALLAS[organizacion.tipo]
  return (
    <div data-recorrido-lista="portal" className="flex flex-col gap-6">
      {nuevas.size > 0 ? (
        <Aviso
          tipo="info"
          icono="campana"
          className="print:hidden"
          titulo="Le respondieron"
          accion={
            <Link to="/portal/incidencias" className={clasesBoton({ variante: 'enlace' })}>
              Ver sus casos
            </Link>
          }
        >
          {plural(nuevas.size, 'caso con respuesta nueva', 'casos con respuesta nueva')}
        </Aviso>
      ) : null}
      {otras.map((o) => (
        <Aviso
          key={o.id}
          tipo="info"
          icono="campana"
          className="print:hidden"
          titulo={`Hay avisos nuevos en ${o.nombre}`}
          accion={
            <Boton
              variante="enlace"
              onClick={() => {
                elegir(o.id)
                // El botón se va: el foco pasa a lo de la otra organización.
                document.getElementById('contenido')?.focus()
              }}
            >
              Cambiar a {o.nombre}
            </Boton>
          }
        />
      ))}
      <ReporteSinEnviar />
      <Pantalla key={organizacion.id} />
      {/* No caben en la barra: se abren desde aquí, con cualquier tipo de cliente. */}
      <ListaFilas fuerte className="print:hidden">
        <FilaLista a="/portal/cuenta" icono="cuenta" titulo="Cuenta" detalle="Contraseña, aviso de privacidad y salir" />
        <li data-recorrido="portal-ayuda">
          <FilaLista como="div" a="/portal/ayuda" icono="informacion" titulo="Ayuda" detalle="Dudas, recorrido e instalar la app" />
        </li>
      </ListaFilas>
    </div>
  )
}

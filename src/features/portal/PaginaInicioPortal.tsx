import type { ComponentType } from 'react'
import { Link } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { clasesBoton } from '../../components/estilosBoton'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { plural } from '../../components/trenteraConteo'
import type { TipoCliente } from '../../lib/supabase/tipos'
import { usePortal } from './contextoPortal'
import { useIncidencias } from './incidenciasPortal'
import { MiCentro } from './MiCentro'
import { MiGranja } from './MiGranja'
import { MiPrograma } from './MiPrograma'
import { MisPedidos } from './MisPedidos'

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
  const { organizacion } = usePortal()
  const { nuevas } = useIncidencias()
  const Pantalla = PANTALLAS[organizacion.tipo]
  return (
    <div className="flex flex-col gap-6">
      {nuevas.size > 0 ? (
        <Aviso
          tipo="info"
          icono="campana"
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
      <Pantalla key={organizacion.id} />
      {/* No cabe en la barra: se abre desde aquí, con cualquier tipo de cliente. */}
      <ListaFilas fuerte>
        <FilaLista a="/portal/cuenta" icono="cuenta" titulo="Cuenta" detalle="Contraseña, aviso de privacidad y salir" />
      </ListaFilas>
    </div>
  )
}

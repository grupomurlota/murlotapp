import { Link } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { clasesBoton } from '../../components/estilosBoton'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import type { NombreIcono } from '../../components/Icono'
import { plural } from '../../components/trenteraConteo'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { usePortal } from './contextoPortal'
import { useIncidencias } from './incidenciasPortal'
import { MiCentro } from './MiCentro'
import { MiGranja } from './MiGranja'

interface Parte {
  a: string
  icono: NombreIcono
  titulo: string
  detalle: string
}

/** Las secciones de la barra, para quien no tiene una pantalla propia de su tipo de cliente. */
const PARTES: Parte[] = [
  { a: '/portal/biblioteca', icono: 'reportes', titulo: 'Biblioteca', detalle: 'Manuales, formatos y preguntas frecuentes' },
  { a: '/portal/incidencias', icono: 'alertas', titulo: 'Incidencias', detalle: 'Reporte un problema y siga su caso' },
  { a: '/portal/solicitudes', icono: 'lista', titulo: 'Solicitudes', detalle: 'Pida productos y siga su entrega' },
]
/** No cabe en la barra: se abre desde aquí, con cualquier tipo de cliente. */
const CUENTA: Parte = { a: '/portal/cuenta', icono: 'cuenta', titulo: 'Cuenta', detalle: 'Contraseña, aviso de privacidad y salir' }

/** Inicio del portal, según el tipo de cliente. Cada una dibuja su propio h1. */
export function PaginaInicioPortal() {
  const { organizacion } = usePortal()
  const { nuevas } = useIncidencias()
  const conPantalla = organizacion.tipo === 'productor' || organizacion.tipo === 'socio_ciidenna'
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
      {organizacion.tipo === 'productor' ? (
        <MiGranja key={organizacion.id} />
      ) : organizacion.tipo === 'socio_ciidenna' ? (
        <MiCentro key={organizacion.id} />
      ) : (
        <Saludo />
      )}
      <ListaFilas fuerte>
        {(conPantalla ? [CUENTA] : [...PARTES, CUENTA]).map((p) => (
          <FilaLista key={p.a} {...p} />
        ))}
      </ListaFilas>
    </div>
  )
}

function Saludo() {
  const { persona } = useSesion()
  return (
    <div>
      <h1 className="text-[1.75rem] wrap-anywhere">{persona?.nombre ? `Hola, ${persona.nombre}` : 'Hola'}</h1>
      <p className="mt-2 text-lg leading-snug">Le damos la bienvenida al portal de Grupo Murlota.</p>
    </div>
  )
}

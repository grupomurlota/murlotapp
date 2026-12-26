import type { ComponentType } from 'react'
import { Link } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { clasesBoton } from '../../components/estilosBoton'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { t } from '../../lib/idioma/idioma'
import type { TipoCliente } from '../../lib/supabase/tipos'
import { useOtras } from './avisosPortal'
import { usePortal } from './contextoPortal'
import { useIncidencias } from './incidenciasPortal'
import { CambiarIdioma } from './CambiarIdioma'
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
          titulo={t('Le respondieron')}
          accion={
            <Link to="/portal/incidencias" className={clasesBoton({ variante: 'enlace' })}>
              {t('Ver sus casos')}
            </Link>
          }
        >
          {nuevas.size === 1 ? t('1 caso con respuesta nueva') : t('{n} casos con respuesta nueva', { n: nuevas.size })}
        </Aviso>
      ) : null}
      {otras.map((o) => (
        <Aviso
          key={o.id}
          tipo="info"
          icono="campana"
          className="print:hidden"
          titulo={t('Hay avisos nuevos en {nombre}', { nombre: o.nombre })}
          accion={
            <Boton
              variante="enlace"
              onClick={() => {
                elegir(o.id)
                // El botón se va: el foco pasa a lo de la otra organización.
                document.getElementById('contenido')?.focus()
              }}
            >
              {t('Cambiar a {nombre}', { nombre: o.nombre })}
            </Boton>
          }
        />
      ))}
      <ReporteSinEnviar />
      <Pantalla key={organizacion.id} />
      {/* No caben en la barra: se abren desde aquí, con cualquier tipo de cliente. */}
      <ListaFilas fuerte className="print:hidden">
        <FilaLista a="/portal/cuenta" icono="cuenta" titulo={t('Cuenta')} detalle={t('Contraseña, aviso de privacidad y salir')} />
        <li data-recorrido="portal-ayuda">
          <FilaLista como="div" a="/portal/ayuda" icono="informacion" titulo={t('Ayuda')} detalle={t('Dudas, recorrido e instalar la app')} />
        </li>
      </ListaFilas>
      {/* También aquí, para quien no puede leer el menú. */}
      <CambiarIdioma className="print:hidden" />
    </div>
  )
}

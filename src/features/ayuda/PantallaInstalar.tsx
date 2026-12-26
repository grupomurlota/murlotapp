import { EnlaceBoton } from '../../components/Boton'
import { MarcoAcceso } from '../acceso/MarcoAcceso'
import { InstalarApp } from './InstalarApp'

/** Instalar la app, sin pedir sesión: en iPhone conviene instalar antes de entrar. */
export function PantallaInstalar() {
  return (
    <MarcoAcceso titulo="Instalar la app">
      <InstalarApp principal />
      <EnlaceBoton to="/" variante="secundario">
        Volver
      </EnlaceBoton>
    </MarcoAcceso>
  )
}

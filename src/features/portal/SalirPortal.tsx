import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { MarcoAcceso } from '../acceso/MarcoAcceso'

/** «Salir» para clientes. Al salir se borra lo que el portal guardó en ese celular (`salir` de la sesión). */
export function SalirPortal() {
  const { salir } = useSesion()
  const navigate = useNavigate()
  const { key } = useLocation()
  const enLinea = useEnLinea()
  const [saliendo, setSaliendo] = useState(false)

  function confirmar() {
    setSaliendo(true)
    salir().catch(() => setSaliendo(false))
  }

  return (
    <MarcoAcceso titulo="¿Quiere salir?">
      <p className="text-lg leading-snug text-tinta">
        Se borra lo que el portal guardó en este celular. Para volver a entrar necesita su correo y su contraseña.
      </p>
      <div role="status">
        {enLinea ? null : (
          <Aviso tipo="atencion" icono="sinSenal">
            No tiene señal. Si sale, no podrá volver a entrar hasta tenerla.
          </Aviso>
        )}
      </div>
      <div className="flex flex-col gap-3">
        {/* El amarillo es lo que más conviene: sin señal, quedarse. */}
        <Boton variante={enLinea ? 'primario' : 'secundario'} tamano="captura" ancho onClick={confirmar} ocupado={saliendo} textoOcupado="Saliendo…">
          Salir
        </Boton>
        <Boton
          variante={enLinea ? 'secundario' : 'primario'}
          tamano="captura"
          ancho
          disabled={saliendo}
          // «default»: es la primera pantalla que se abrió, no hay a dónde regresar.
          onClick={() => void (key === 'default' ? navigate('/') : navigate(-1))}
        >
          Quedarme
        </Boton>
      </div>
    </MarcoAcceso>
  )
}

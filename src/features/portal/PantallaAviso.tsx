import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { MarcoAcceso } from '../acceso/MarcoAcceso'
import { EnlaceTelefono } from './EnlaceTelefono'
import type { AvisoPortal, ContactoPortal } from './tiposPortal'

interface Props {
  cliente: SupabaseClient
  aviso: AvisoPortal | null
  contacto: ContactoPortal | null
  revisar: () => Promise<boolean>
}

/** Aviso de privacidad por aceptar. «Acepto» va al final, después del texto completo; sin texto no aparece. */
export function PantallaAviso({ cliente, aviso, contacto, revisar }: Props) {
  const [ocupado, setOcupado] = useState(false)
  const [cambio, setCambio] = useState(false)
  const [error, setError] = useState(false)
  const texto = aviso?.texto?.trim()

  async function aceptar(version: number) {
    setOcupado(true)
    setCambio(false)
    setError(false)
    try {
      const { error: rechazo } = await cliente.rpc('portal_aceptar_aviso', { p_version: version })
      if (rechazo && rechazo.code !== '42501') throw rechazo
      // Aceptado, esta pantalla se va sola. Si se publicó otra versión, llega aquí y hay que leerla.
      if (!(await revisar())) throw new Error('No se pudo revisar el portal.')
      if (rechazo) {
        setCambio(true)
        window.scrollTo(0, 0)
      }
    } catch {
      setError(true)
    } finally {
      setOcupado(false)
    }
  }

  async function reintentar() {
    setOcupado(true)
    await revisar()
    setOcupado(false)
  }

  return (
    <MarcoAcceso titulo="Aviso de privacidad">
      {cambio ? (
        <Aviso tipo="error" titulo="El aviso cambió">
          Vuelva a leerlo antes de aceptarlo.
        </Aviso>
      ) : null}
      {aviso && texto ? (
        <>
          <p className="text-lg leading-snug text-tinta">Léalo antes de entrar. Al final puede aceptarlo.</p>
          <div className="border-y-2 border-linea py-4 text-lg leading-normal wrap-anywhere whitespace-pre-line text-tinta">{texto}</div>
          {error ? <Aviso tipo="error">No pudimos guardar su respuesta. Revise su señal y toque «Acepto» otra vez.</Aviso> : null}
          <Boton ancho tamano="captura" onClick={() => void aceptar(aviso.version)} ocupado={ocupado} textoOcupado="Guardando…">
            Acepto
          </Boton>
        </>
      ) : (
        <>
          <Aviso tipo="error">No pudimos mostrar el aviso completo. Sin leerlo no se puede aceptar.</Aviso>
          <Boton ancho tamano="captura" onClick={() => void reintentar()} ocupado={ocupado} textoOcupado="Revisando…">
            Intentar otra vez
          </Boton>
        </>
      )}
      {contacto ? (
        <div>
          <p className="text-lg leading-snug text-tinta">¿Tiene dudas? Llámenos.</p>
          <EnlaceTelefono contacto={contacto} />
        </div>
      ) : null}
      <EnlaceBoton to="/salir" variante="secundario" tamano="captura" ancho>
        Salir
      </EnlaceBoton>
    </MarcoAcceso>
  )
}

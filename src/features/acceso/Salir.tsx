import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Boton } from '../../components/Boton'
import { Icono, type NombreIcono } from '../../components/Icono'
import { detenerSincronizacion, reintentarAhora } from '../../lib/offline/sincronizar'
import { useEstadoCola, type EstadoCola } from '../../lib/offline/useEstadoCola'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { MarcoAcceso } from './MarcoAcceso'

interface Renglon {
  icono: NombreIcono
  texto: string
}

/** Lo guardado que se muestra, en singular o plural. «Por enviar» no incluye lo que tiene error. */
function renglones({ porEnviar, conError, borradores }: EstadoCola): Renglon[] {
  const sinError = porEnviar - conError
  const lista: Renglon[] = []
  if (sinError > 0) lista.push({ icono: 'pendiente', texto: `${sinError} por enviar` })
  if (conError > 0) lista.push({ icono: 'alertas', texto: `${conError} con error` })
  if (borradores > 0) lista.push({ icono: 'capturar', texto: `${borradores} ${borradores === 1 ? 'borrador' : 'borradores'}` })
  return lista
}

/**
 * Antes de cerrar la sesión en este celular muestra lo que sigue guardado de la persona y pide
 * confirmación. Salir no borra nada; al quedar sin sesión, la guarda lleva a /entrar.
 */
export function Salir() {
  const { sesion, salir } = useSesion()
  const navigate = useNavigate()
  const { key } = useLocation()
  const cola = useEstadoCola(sesion?.user?.id ?? null)
  const [saliendo, setSaliendo] = useState(false)
  const [enviando, setEnviando] = useState(false)

  // El conteo arranca el envío automático: se detiene al dejar esta pantalla. Centros lo vuelve a
  // arrancar al abrirse.
  useEffect(() => () => detenerSincronizacion(), [])

  const lista = renglones(cola)
  const enCurso = enviando || cola.enviando

  async function enviar() {
    setEnviando(true)
    try {
      await reintentarAhora()
    } catch {
      // Lo que no se pudo enviar sigue guardado y el conteo lo muestra.
    } finally {
      setEnviando(false)
    }
  }

  function confirmar() {
    setSaliendo(true)
    salir().catch(() => setSaliendo(false))
  }

  function quedarme() {
    // «default»: es la primera pantalla que se abrió, no hay a dónde regresar.
    void (key === 'default' ? navigate('/') : navigate(-1))
  }

  return (
    <MarcoAcceso titulo="¿Quieres salir?">
      <div role="status" className="flex flex-col gap-3 text-tinta">
        {!cola.contado ? (
          <p className="text-base">Revisando lo guardado en tu celular…</p>
        ) : lista.length === 0 ? (
          <p className="text-base">No tienes nada pendiente.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {lista.map((r) => (
              <li key={r.icono} className="flex items-center gap-2 text-lg font-semibold">
                <Icono nombre={r.icono} className="size-6 shrink-0" />
                <span>{r.texto}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {cola.porEnviar > 0 ? (
        <p className="text-base text-tinta">Se quedan guardadas en este celular y se envían cuando vuelvas a entrar aquí.</p>
      ) : null}
      {!cola.enLinea ? (
        <p className="text-base font-semibold text-tinta">No tienes señal. Si sales, no podrás volver a entrar hasta tenerla.</p>
      ) : null}
      <div className="flex flex-col gap-3">
        {cola.enLinea && cola.porEnviar > 0 ? (
          <Boton ancho onClick={() => void enviar()} disabled={enCurso || saliendo}>
            {enCurso ? 'Enviando…' : 'Enviar ahora'}
          </Boton>
        ) : null}
        <Boton variante="peligro" ancho onClick={confirmar} disabled={saliendo}>
          {saliendo ? 'Saliendo…' : 'Salir'}
        </Boton>
        <Boton variante="secundario" ancho onClick={quedarme}>
          Quedarme
        </Boton>
      </div>
    </MarcoAcceso>
  )
}

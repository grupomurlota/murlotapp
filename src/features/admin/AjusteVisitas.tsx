import { useEffect, useId, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Seccion } from '../../components/Seccion'
import { plural } from '../../components/trenteraConteo'
import { siExiste } from '../../lib/offline/operacion'
import { leerDiasOtraGranja } from '../../lib/offline/visitasCentro'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisosGuardado } from './Avisos'

/**
 * Cuántos días deben pasar desde otra granja con aves (RF-CEN-19). Nace vacío: lo define el MVZ y, mientras tanto, la app
 * solo dice hace cuántos días fue.
 */
export function AjusteVisitas({ cliente, puedeEditar }: { cliente: SupabaseClient; puedeEditar: boolean }) {
  const id = useId()
  /** `undefined`: no se ha leído, o la base todavía no lo tiene. */
  const [guardado, setGuardado] = useState<number | null | undefined>()
  const [escrito, setEscrito] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [malo, setMalo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  useEffect(() => {
    let activo = true
    siExiste<number | null | undefined>(leerDiasOtraGranja(cliente), undefined).then(
      (d) => activo && setGuardado(d),
      () => activo && setError('No se pudo leer lo de las visitas. Revisa tu conexión y vuelve a abrir esta pantalla.'),
    )
    return () => {
      activo = false
    }
  }, [cliente])
  const valor = escrito ?? (guardado ? String(guardado) : '')
  const cambio = guardado !== undefined && valor.trim() !== (guardado ? String(guardado) : '')
  useSinGuardar(cambio)
  if (guardado === undefined && !error) return null

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (ocupado) return
    const texto = valor.trim()
    const dias = texto === '' ? null : Number(texto)
    const mal = texto !== '' && (!/^\d+$/.test(texto) || dias! < 1 || dias! > 365)
    setMalo(mal)
    setError(null)
    setExito(null)
    if (mal) return document.getElementById(id)?.focus()
    setOcupado(true)
    const { error: fallo } = await cliente.from('ajustes_visitas').upsert({ id: true, dias_otra_granja: dias }, { onConflict: 'id' })
    setOcupado(false)
    if (fallo) return setError(fallo.code === '42501' ? 'No tienes permiso para cambiar esto.' : 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.')
    setGuardado(dias)
    setEscrito(null)
    setExito(dias === null ? 'Guardado: queda sin definir.' : `Guardado: ${plural(dias, 'día', 'días')} desde otra granja.`)
  }

  return (
    <Seccion titulo="Visitas al centro" className="mt-6">
      <AvisosGuardado error={error} exito={exito} />
      {guardado === undefined ? null : puedeEditar ? (
        <form noValidate onSubmit={(e) => void guardar(e)} className="flex max-w-100 flex-col items-start gap-3">
          <CampoTexto
            id={id}
            etiqueta="Días desde otra granja"
            obligatorio={false}
            tamano="normal"
            inputMode="numeric"
            autoComplete="off"
            ayuda="Lo que dejes vacío queda sin definir. Mientras tanto solo se dice hace cuántos días fue."
            valor={valor}
            onCambio={(v) => {
              setEscrito(v)
              setMalo(false)
              setExito(null)
            }}
            errores={malo ? ['Escribe un número entero de 1 a 365, o déjalo vacío.'] : []}
          />
          <Boton type="submit" variante="secundario" ocupado={ocupado} textoOcupado="Guardando…">
            Guardar
          </Boton>
        </form>
      ) : (
        <p className="text-base">
          <span className="font-bold">Días desde otra granja:</span> {guardado ?? 'Sin definir'}
        </p>
      )}
    </Seccion>
  )
}

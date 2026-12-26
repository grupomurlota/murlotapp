import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Seccion } from '../../components/Seccion'
import { sumarDiasFecha } from '../../lib/dominio/fechas'
import { entraHoy, frasesDeCambio } from '../../lib/routines/cambiosPlantilla'
import { plantillasDelDia } from '../../lib/routines/versiones'
import { fechaHoyMexico, type PlantillaRutinaFila } from '../../lib/supabase/tipos'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisosGuardado } from './Avisos'
import type { Mensaje } from './EditorRutina'
import { comoVersion, cuandoEntra, esDeOtraPersona, mensajeDeRutina, type Borrador, type DatosRutinas } from './usePlantillas'

const VACIO = 'Escribe por qué lo cambias.'

interface Props {
  cliente: SupabaseClient
  datos: DatosRutinas
  base: PlantillaRutinaFila
  borrador: Borrador
  alVolver: () => void
  /** Vuelve a leer la rutina y a su pantalla. Falso si no se pudo leer. */
  alTerminar: (mensaje: Mensaje) => Promise<boolean>
}

/** Último paso: qué cambia, por qué y cuándo entra. La base vuelve a armar la versión y a revisar el permiso. */
export function PublicarRutina({ cliente, datos, base, borrador, alVolver, alTerminar }: Props) {
  const [motivo, setMotivo] = useState('')
  const [faltaMotivo, setFaltaMotivo] = useState(false)
  const [publicando, setPublicando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const titulo = useRef<HTMLHeadingElement>(null)
  useEffect(() => titulo.current?.focus(), [])
  useSinGuardar(motivo !== '')

  const nombres = new Map(datos.centros.map((c) => [c.codigo, c.nombre]))
  const nueva = comoVersion(borrador.plantilla)
  const frases = frasesDeCambio(comoVersion(base), nueva, nombres)
  const hoy = fechaHoyMexico()
  const enUso = plantillasDelDia(datos.todas, hoy).find((p) => p.codigo === base.codigo) ?? base
  const desde = borrador.regresa_a && entraHoy(comoVersion(enUso), nueva) ? hoy : sumarDiasFecha(hoy, 1)

  const publicar = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!motivo.trim()) {
      setFaltaMotivo(true)
      document.getElementById('rutina-motivo')?.focus()
      return
    }
    setPublicando(true)
    const { data, error: fallo } = await cliente.rpc('publicar_plantilla', { p_edicion: borrador.id, p_visto: borrador.actualizado_en, p_motivo: motivo })
    if (fallo) {
      const mensaje = mensajeDeRutina(fallo)
      if (esDeOtraPersona(mensaje) && (await alTerminar({ error: mensaje }))) return
      setError(mensaje)
      setPublicando(false)
      return
    }
    const entra = cuandoEntra((data as { vigente_desde: string }).vigente_desde)
    if (!(await alTerminar({ exito: `Publicada. Entra ${entra}.` }))) setError('Se publicó, pero no pudimos volver a cargar la rutina. Abre otra vez la pestaña.')
  }

  return (
    <form noValidate onSubmit={(e) => void publicar(e)} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Boton variante="enlace" className="self-start" onClick={alVolver}>
          Volver a la rutina
        </Boton>
        <h2 ref={titulo} tabIndex={-1} className="text-2xl wrap-anywhere focus:outline-none">
          Publicar {base.nombre}
        </h2>
      </div>
      <Seccion titulo="Qué cambia">
        {frases.length > 0 ? (
          <ul role="list" className="flex list-disc flex-col gap-2 pl-5 text-lg leading-snug wrap-anywhere">
            {frases.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        ) : (
          <p className="text-lg">No hay cambios que publicar.</p>
        )}
      </Seccion>
      {frases.length > 0 ? (
        <>
          <CampoTexto
            id="rutina-motivo"
            etiqueta="¿Por qué lo cambias?"
            tipo="multilinea"
            renglones={2}
            tamano="normal"
            obligatorio
            maxLength={200}
            valor={motivo}
            onCambio={(v) => {
              setMotivo(v)
              setFaltaMotivo(false)
            }}
            errores={faltaMotivo ? [VACIO] : []}
          />
          <p className="text-base">
            Entra {cuandoEntra(desde)}. Cada celular la toma al abrir la app con señal. Lo que ya se capturó o está a medias se queda con sus preguntas de antes.
          </p>
          <AvisosGuardado error={error} />
          <Boton type="submit" ocupado={publicando} textoOcupado="Publicando…" className="self-start">
            Publicar
          </Boton>
        </>
      ) : null}
    </form>
  )
}

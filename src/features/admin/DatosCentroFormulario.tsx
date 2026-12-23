import { useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Tarjeta } from '../../components/Tarjeta'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisoError, AvisoExito } from './Avisos'
import { CampoCasilla, CampoTexto } from './Campos'
import { actualizarCentro, textoONulo } from './datosCatalogos'
import { mensajeErrorCatalogo } from './errores'
import type { CentroCatalogo } from './tipos'

interface Props {
  cliente: SupabaseClient
  centro: CentroCatalogo
  alGuardar: (centro: CentroCatalogo) => void
}

/**
 * Edición de los datos del centro (RF-ADM-01).
 * SUPUESTO: no hay alta de centros desde la app: la base solo acepta los cinco códigos de la red
 * (CDMX, VER, VCZ, TET, COL) y ya existen. El código y la zona horaria no se editan aquí.
 */
export function DatosCentroFormulario({ cliente, centro, alGuardar }: Props) {
  const [nombre, setNombre] = useState(centro.nombre)
  const [estado, setEstado] = useState(centro.estado ?? '')
  const [municipio, setMunicipio] = useState(centro.municipio ?? '')
  const [fechaArranque, setFechaArranque] = useState(centro.fecha_arranque?.slice(0, 10) ?? '')
  const [activo, setActivo] = useState(centro.activo)
  const [faltaNombre, setFaltaNombre] = useState(false)
  const [fechaInvalida, setFechaInvalida] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)
  // SUPUESTO: ningún centro se da de alta con más de dos años de anticipación.
  const anioMaximo = Number(fechaHoyMexico().slice(0, 4)) + 2

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    setExito(null)
    const nombreLimpio = nombre.trim()
    setFaltaNombre(nombreLimpio === '')
    // Una fecha a medio escribir llega vacía: sin esta revisión, guardar borraría la que ya estaba.
    // Un año mal escrito (0026 o 2062) contaría faltantes de más o apagaría los avisos.
    const campoFecha = evento.currentTarget.elements.namedItem('fecha_arranque')
    const v = campoFecha instanceof HTMLInputElement ? campoFecha.validity : null
    const invalida = v !== null && (v.badInput || v.rangeUnderflow || v.rangeOverflow)
    setFechaInvalida(invalida)
    if (nombreLimpio === '' || invalida) {
      setError(null)
      return
    }
    setGuardando(true)
    setError(null)
    try {
      const nuevo = await actualizarCentro(cliente, centro.id, {
        nombre: nombreLimpio,
        estado: textoONulo(estado),
        municipio: textoONulo(municipio),
        activo,
        fecha_arranque: textoONulo(fechaArranque),
      })
      alGuardar(nuevo)
      setTocado(false)
      setExito('Guardamos los datos del centro.')
    } catch (e) {
      setError(mensajeErrorCatalogo(e))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Tarjeta titulo="Datos del centro">
      <form onSubmit={guardar} onChange={() => setTocado(true)} noValidate className="flex flex-col gap-4" aria-label="Datos del centro">
        <div className="grid gap-4 md:grid-cols-3">
          <CampoTexto
            etiqueta="Nombre"
            obligatorio
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            error={faltaNombre ? 'Escribe el nombre del centro.' : undefined}
            maxLength={80}
          />
          <CampoTexto etiqueta="Estado" value={estado} onChange={(e) => setEstado(e.target.value)} maxLength={60} />
          <CampoTexto etiqueta="Municipio" value={municipio} onChange={(e) => setMunicipio(e.target.value)} maxLength={80} />
        </div>
        <div className="md:max-w-md">
          <CampoTexto
            etiqueta="Fecha de arranque"
            type="date"
            name="fecha_arranque"
            min="2026-01-01"
            max={`${anioMaximo}-12-31`}
            value={fechaArranque}
            onChange={(e) => setFechaArranque(e.target.value)}
            error={fechaInvalida ? `Escribe la fecha completa, entre 2026 y ${anioMaximo}, o bórrala.` : undefined}
            ayuda="Desde este día se cuentan las rutinas y se avisa si faltan. Vacía: desde la primera rutina capturada."
          />
        </div>
        <p className="text-base text-tinta-2">
          Código {centro.codigo} · Zona horaria {centro.zona_horaria}
        </p>
        <CampoCasilla etiqueta="Centro activo" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
        <AvisoError mensaje={error} />
        <AvisoExito mensaje={exito} />
        <Boton type="submit" className="self-start" disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar datos del centro'}
        </Boton>
      </form>
    </Tarjeta>
  )
}

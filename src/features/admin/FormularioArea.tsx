import { useState, type FormEvent } from 'react'
import { Boton } from '../../components/Boton'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisoError } from './Avisos'
import { CampoCasilla, CampoOpciones, CampoTexto } from './Campos'
import { ETIQUETAS_AREA, ETIQUETAS_MODULO, TIPOS_AREA, type Area, type DatosArea, type ModuloCentro } from './tipos'
import { validarArea, type ErroresArea } from './validaciones'

interface Props {
  /** Área a editar; sin ella es un alta. */
  area?: Area
  modulos: ModuloCentro[]
  error: string | null
  guardando: boolean
  alGuardar: (datos: DatosArea) => void
  alCancelar: () => void
}

export function FormularioArea({ area, modulos, error, guardando, alGuardar, alCancelar }: Props) {
  const [nombre, setNombre] = useState(area?.nombre ?? '')
  const [tipo, setTipo] = useState<string>(area?.tipo_area ?? '')
  const [moduloId, setModuloId] = useState(area?.modulo_id ?? '')
  const [capacidad, setCapacidad] = useState(area?.capacidad != null ? String(area.capacidad) : '')
  const [activa, setActiva] = useState(area?.activa ?? true)
  const [errores, setErrores] = useState<ErroresArea>({})
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)

  // Solo los módulos activos (y el que ya tenía el área, para no perderlo al editar).
  const opcionesModulo = modulos.filter((m) => m.activo || m.id === area?.modulo_id)

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    const resultado = validarArea({ nombre, tipo, moduloId, capacidad, activa })
    setErrores(resultado.errores)
    if (resultado.datos) alGuardar(resultado.datos)
  }

  const titulo = area ? `Editar ${area.nombre}` : 'Nueva área'
  return (
    <form onSubmit={enviar} onChange={() => setTocado(true)} noValidate aria-label={titulo} className="flex flex-col gap-4 rounded-xl border-2 border-boton bg-costal p-4">
      <h3 className="font-titulo text-xl font-semibold">{titulo}</h3>
      <div className="grid gap-4 md:grid-cols-2">
        <CampoTexto
          etiqueta="Nombre del área"
          obligatorio
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          error={errores.nombre}
          maxLength={60}
        />
        <CampoOpciones etiqueta="Tipo de área" obligatorio value={tipo} onChange={(e) => setTipo(e.target.value)} error={errores.tipo}>
          <option value="">Elige un tipo</option>
          {TIPOS_AREA.map((t) => (
            <option key={t} value={t}>
              {ETIQUETAS_AREA[t]}
            </option>
          ))}
        </CampoOpciones>
        <CampoOpciones
          etiqueta="Módulo"
          value={moduloId}
          onChange={(e) => setModuloId(e.target.value)}
          ayuda={opcionesModulo.length === 0 ? 'Activa primero un módulo si quieres ligar el área a uno.' : undefined}
        >
          {/* SUPUESTO: el módulo es opcional (por ejemplo, una bodega general del centro). */}
          <option value="">Sin módulo</option>
          {opcionesModulo.map((m) => (
            <option key={m.id} value={m.id}>
              {ETIQUETAS_MODULO[m.tipo] ?? m.tipo}
            </option>
          ))}
        </CampoOpciones>
        <CampoTexto
          etiqueta="Capacidad"
          inputMode="numeric"
          value={capacidad}
          onChange={(e) => setCapacidad(e.target.value)}
          error={errores.capacidad}
          ayuda="Aves, huevos o lugares que caben. Opcional."
        />
      </div>
      {area ? <CampoCasilla etiqueta="Área activa" checked={activa} onChange={(e) => setActiva(e.target.checked)} /> : null}
      <AvisoError mensaje={error} />
      <div className="flex flex-wrap gap-2">
        <Boton type="submit" disabled={guardando}>
          {guardando ? 'Guardando…' : area ? 'Guardar cambios' : 'Guardar área'}
        </Boton>
        <Boton variante="secundario" onClick={alCancelar} disabled={guardando}>
          Cancelar
        </Boton>
      </div>
    </form>
  )
}

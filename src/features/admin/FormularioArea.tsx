import { useId, useRef, useState, type FormEvent, type RefObject } from 'react'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Tarjeta } from '../../components/Tarjeta'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisosGuardado } from './Avisos'
import { CampoCasilla, CampoOpciones } from './Campos'
import { ETIQUETAS_AREA, ETIQUETAS_MODULO, TIPOS_AREA, type Area, type DatosArea, type ModuloCentro } from './tipos'
import { useConservarFoco, useFocoAlAbrir } from './useFocoFormulario'
import { validarArea, type ErroresArea } from './validaciones'

interface Props {
  /** Área a editar; sin ella es un alta. */
  area?: Area
  modulos: ModuloCentro[]
  error: string | null
  guardando: boolean
  alGuardar: (datos: DatosArea) => void
  alCancelar: () => void
  /** El botón que lo abrió: recibe el foco al cerrar. */
  disparador?: RefObject<HTMLElement | null>
  /** Falso si la persona está usando otra parte de la pantalla: solo hay un botón amarillo a la vez. */
  principal?: boolean
}

export function FormularioArea({ area, modulos, error, guardando, alGuardar, alCancelar, disparador, principal = true }: Props) {
  const id = useId()
  const formulario = useRef<HTMLFormElement>(null)
  const [nombre, setNombre] = useState(area?.nombre ?? '')
  const [tipo, setTipo] = useState<string>(area?.tipo_area ?? '')
  const [moduloId, setModuloId] = useState(area?.modulo_id ?? '')
  const [capacidad, setCapacidad] = useState(area?.capacidad != null ? String(area.capacidad) : '')
  const [activa, setActiva] = useState(area?.activa ?? true)
  const [errores, setErrores] = useState<ErroresArea>({})
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)
  useFocoAlAbrir(formulario, disparador)
  const recordarFoco = useConservarFoco(formulario, guardando)

  // Solo los módulos activos (y el que ya tenía el área, para no perderlo al editar).
  const opcionesModulo = modulos.filter((m) => m.activo || m.id === area?.modulo_id)

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    const resultado = validarArea({ nombre, tipo, moduloId, capacidad, activa })
    setErrores(resultado.errores)
    if (!resultado.datos) {
      const primero = resultado.errores.nombre ? 'nombre' : resultado.errores.tipo ? 'tipo' : 'capacidad'
      document.getElementById(`${id}-${primero}`)?.focus()
      return
    }
    recordarFoco()
    alGuardar(resultado.datos)
  }

  const titulo = area ? `Editar ${area.nombre}` : 'Nueva área'
  return (
    <Tarjeta titulo={titulo} nivel={3} como="div">
      <form ref={formulario} onSubmit={enviar} onChange={() => setTocado(true)} noValidate aria-label={titulo} className="flex flex-col gap-4">
        {/* Al guardar se cierra: mientras tanto no se puede escribir, para que nada se pierda. */}
        <fieldset disabled={guardando} className="flex min-w-0 flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <CampoTexto
              id={`${id}-nombre`}
              etiqueta="Nombre del área"
              obligatorio
              tamano="normal"
              valor={nombre}
              onCambio={setNombre}
              errores={errores.nombre ? [errores.nombre] : []}
              maxLength={60}
            />
            <CampoOpciones
              id={`${id}-tipo`}
              etiqueta="Tipo de área"
              obligatorio
              value={tipo}
              onChange={(e) => setTipo(e.target.value)}
              errores={errores.tipo ? [errores.tipo] : []}
            >
              <option value="">Elige un tipo</option>
              {TIPOS_AREA.map((t) => (
                <option key={t} value={t}>
                  {ETIQUETAS_AREA[t]}
                </option>
              ))}
            </CampoOpciones>
            <CampoOpciones
              id={`${id}-modulo`}
              etiqueta="Módulo"
              value={moduloId}
              onChange={(e) => setModuloId(e.target.value)}
              ayuda={opcionesModulo.length === 0 ? 'Activa primero un módulo si quieres ligar el área a uno.' : 'La parte del centro a la que pertenece.'}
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
              id={`${id}-capacidad`}
              etiqueta="Capacidad"
              tamano="normal"
              inputMode="numeric"
              autoComplete="off"
              valor={capacidad}
              onCambio={setCapacidad}
              errores={errores.capacidad ? [errores.capacidad] : []}
              ayuda="Aves, huevos o lugares que caben."
            />
          </div>
          {area ? <CampoCasilla etiqueta="Área activa" checked={activa} onChange={(e) => setActiva(e.target.checked)} /> : null}
        </fieldset>
        <AvisosGuardado error={error} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Boton type="submit" variante={principal ? 'primario' : 'secundario'} ocupado={guardando} textoOcupado="Guardando…">
            {area ? 'Guardar cambios' : 'Guardar área'}
          </Boton>
          <Boton variante="secundario" onClick={alCancelar} disabled={guardando}>
            Cancelar
          </Boton>
        </div>
      </form>
    </Tarjeta>
  )
}

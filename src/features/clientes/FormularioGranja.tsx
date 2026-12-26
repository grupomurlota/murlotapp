import { useId, useState, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { CampoTexto } from '../../components/CampoTexto'
import { nombreCentro } from '../../lib/nombreCentro'
import { fechaHoyMexico, type CentroResumen } from '../../lib/supabase/tipos'
import { CampoOpciones } from '../admin/Campos'
import { textoONulo } from '../admin/datosCatalogos'
import { nuevoId } from '../centros/captura/logica'
import { ESTADOS_GRANJA, PAQUETES, aEntero, fechaMal, guardarGranja, type DatosGranja, type Granja } from './datosClientes'
import { MarcoFormulario } from './MarcoFormulario'

interface Props {
  cliente: SupabaseClient
  organizacionId: string
  /** Es de un gobierno o una fundación: la granja es de un beneficiario. */
  dePrograma: boolean
  /** La que se edita; sin ella es un alta. */
  granja?: Granja
  centros: CentroResumen[]
  alGuardar: (guardada: Granja) => void
  alCancelar: () => void
  disparador: RefObject<HTMLElement | null>
}

type Campo = 'nombre' | 'paquete' | 'aves' | 'entrega' | 'nacimiento'
/** En el orden de la pantalla: el foco va al primero con error. */
const CAMPOS: readonly Campo[] = ['nombre', 'paquete', 'aves', 'entrega', 'nacimiento']
const FECHA_MINIMA = '2015-01-01'

/**
 * Alta y edición de una granja entregada.
 * SUPUESTO: se registra cuando las aves ya se entregaron, así que paquete, aves y fecha de entrega son obligatorios.
 */
export function FormularioGranja({ cliente, organizacionId, dePrograma, granja, centros, alGuardar, alCancelar, disparador }: Props) {
  const id = useId()
  const hoy = fechaHoyMexico()
  const [nueva] = useState(nuevoId)
  const [nombre, setNombre] = useState(granja?.nombre ?? '')
  const [paquete, setPaquete] = useState<DatosGranja['paquete'] | ''>(granja?.paquete ?? '')
  const [aves, setAves] = useState(granja?.aves_entregadas?.toString() ?? '')
  const [entrega, setEntrega] = useState(granja?.fecha_entrega ?? '')
  const [nacimiento, setNacimiento] = useState(granja?.fecha_nacimiento_aves ?? '')
  const [centroId, setCentroId] = useState(granja?.centro_id ?? '')
  const [municipio, setMunicipio] = useState(granja?.municipio ?? '')
  const [estado, setEstado] = useState(granja?.estado ?? '')
  const [estadoGranja, setEstadoGranja] = useState<DatosGranja['estado_granja']>(granja?.estado_granja ?? 'activa')
  const [errores, setErrores] = useState<Partial<Record<Campo, string>>>({})
  const deCampo = (campo: Campo) => (errores[campo] ? [errores[campo]] : [])

  function preparar(formulario: HTMLFormElement) {
    const cuantas = aEntero(aves)
    const mal: typeof errores = {}
    if (nombre.trim() === '') mal.nombre = 'Escribe cómo se llama la granja.'
    if (paquete === '') mal.paquete = 'Elige el paquete.'
    if (!cuantas) mal.aves = 'Escribe cuántas aves se entregaron, en número entero.'
    if (entrega === '' || fechaMal(formulario, 'entrega')) mal.entrega = 'Escribe la fecha completa. No puede ser después de hoy.'
    if (fechaMal(formulario, 'nacimiento')) mal.nacimiento = 'Escribe la fecha completa o bórrala. No puede ser después de hoy.'
    else if (nacimiento && entrega && nacimiento > entrega) mal.nacimiento = 'Las aves nacieron antes de entregarse. Revisa las dos fechas.'
    setErrores(mal)
    const primero = CAMPOS.find((c) => mal[c])
    if (primero || paquete === '' || !cuantas) {
      document.getElementById(`${id}-${primero}`)?.focus()
      return null
    }
    const datos: DatosGranja = {
      nombre: nombre.trim(),
      paquete,
      aves_entregadas: cuantas,
      fecha_entrega: entrega,
      fecha_nacimiento_aves: nacimiento || null,
      centro_id: centroId || null,
      municipio: textoONulo(municipio),
      estado: textoONulo(estado),
      estado_granja: estadoGranja,
    }
    return async () => alGuardar(await guardarGranja(cliente, granja?.id ?? nueva, organizacionId, datos, !granja))
  }

  return (
    <MarcoFormulario
      titulo={granja ? `Editar ${granja.nombre}` : 'Nueva granja'}
      textoGuardar={granja ? 'Guardar cambios' : 'Guardar granja'}
      preparar={preparar}
      alCancelar={alCancelar}
      disparador={disparador}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <CampoTexto
          id={`${id}-nombre`}
          etiqueta="Nombre de la granja"
          obligatorio
          tamano="normal"
          valor={nombre}
          onCambio={setNombre}
          errores={deCampo('nombre')}
          maxLength={120}
          ayuda={dePrograma ? 'Este cliente ve el nombre al reportar un problema. No pongas nombres de personas ni claves del padrón.' : undefined}
        />
        <CampoOpciones
          id={`${id}-paquete`}
          etiqueta="Paquete"
          obligatorio
          value={paquete}
          onChange={(e) => setPaquete(e.target.value as DatosGranja['paquete'] | '')}
          errores={deCampo('paquete')}
        >
          <option value="">Elige un paquete</option>
          {Object.entries(PAQUETES).map(([valor, texto]) => (
            <option key={valor} value={valor}>
              {texto}
            </option>
          ))}
        </CampoOpciones>
        <CampoTexto
          id={`${id}-aves`}
          etiqueta="Aves entregadas"
          obligatorio
          tamano="normal"
          inputMode="numeric"
          autoComplete="off"
          valor={aves}
          onCambio={setAves}
          errores={deCampo('aves')}
        />
        <CampoTexto
          id={`${id}-entrega`}
          name="entrega"
          etiqueta="Fecha de entrega"
          tipo="fecha"
          obligatorio
          tamano="normal"
          min={FECHA_MINIMA}
          max={hoy}
          valor={entrega}
          onCambio={setEntrega}
          errores={deCampo('entrega')}
        />
        <CampoTexto
          id={`${id}-nacimiento`}
          name="nacimiento"
          etiqueta="Fecha en que nacieron las aves"
          tipo="fecha"
          tamano="normal"
          min={FECHA_MINIMA}
          max={hoy}
          valor={nacimiento}
          onCambio={setNacimiento}
          errores={deCampo('nacimiento')}
          ayuda="De aquí sale la edad que ve el cliente. Sin ella, no se le muestra."
        />
        <CampoOpciones
          id={`${id}-centro`}
          etiqueta="Centro que la atiende"
          value={centroId}
          onChange={(e) => setCentroId(e.target.value)}
          ayuda="Su responsable y su logística podrán ver la granja."
        >
          <option value="">Sin centro</option>
          {centros
            .filter((c) => c.activo || c.id === granja?.centro_id)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {nombreCentro(c.nombre)}
              </option>
            ))}
        </CampoOpciones>
        <CampoTexto id={`${id}-municipio`} etiqueta="Municipio" tamano="normal" valor={municipio} onCambio={setMunicipio} maxLength={80} />
        <CampoTexto id={`${id}-estado`} etiqueta="Estado" tamano="normal" valor={estado} onCambio={setEstado} maxLength={60} />
        <CampoOpciones
          id={`${id}-situacion`}
          etiqueta="Cómo va la granja"
          obligatorio
          value={estadoGranja}
          onChange={(e) => setEstadoGranja(e.target.value as DatosGranja['estado_granja'])}
          ayuda="Solo lo ve el equipo, no el cliente."
        >
          {Object.entries(ESTADOS_GRANJA).map(([valor, texto]) => (
            <option key={valor} value={valor}>
              {texto}
            </option>
          ))}
        </CampoOpciones>
      </div>
    </MarcoFormulario>
  )
}

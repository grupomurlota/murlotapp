import { useId, useState, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { CampoTexto } from '../../components/CampoTexto'
import { CampoCasilla, CampoOpciones } from '../admin/Campos'
import { textoONulo } from '../admin/datosCatalogos'
import { nuevoId } from '../centros/captura/logica'
import { aEntero, fechaMal, type Cliente } from './datosClientes'
import { guardarPrograma, type DatosPrograma, type ProgramaEquipo } from './datosProgramas'
import { MarcoFormulario } from './MarcoFormulario'

interface Props {
  cliente: SupabaseClient
  /** El que se edita; sin él es uno nuevo. */
  programa?: ProgramaEquipo
  organizaciones: Cliente[]
  alGuardar: (id: string) => void
  alCancelar: () => void
  disparador: RefObject<HTMLElement | null>
}

type Campo = 'organizacion' | 'nombre' | 'inicio' | 'fin' | 'granjas' | 'aves' | 'capacitaciones'
/** En el orden de la pantalla: el foco va al primero con error. */
const CAMPOS: readonly Campo[] = ['organizacion', 'nombre', 'inicio', 'fin', 'granjas', 'aves', 'capacitaciones']
type Meta = Extract<Campo, 'granjas' | 'aves' | 'capacitaciones'>
const METAS: readonly [Meta, string][] = [
  ['granjas', 'Meta de granjas'],
  ['aves', 'Meta de aves'],
  ['capacitaciones', 'Meta de capacitaciones'],
]

/** Alta y edición de un programa. De quién es no cambia después. */
export function FormularioPrograma({ cliente, programa, organizaciones, alGuardar, alCancelar, disparador }: Props) {
  const id = useId()
  const [nuevo] = useState(nuevoId)
  const [organizacion, setOrganizacion] = useState('')
  const [nombre, setNombre] = useState(programa?.nombre ?? '')
  const [convenio, setConvenio] = useState(programa?.convenio ?? '')
  const [inicio, setInicio] = useState(programa?.inicio ?? '')
  const [fin, setFin] = useState(programa?.fin ?? '')
  const [metas, setMetas] = useState<Record<Meta, string>>({
    granjas: programa?.metas.granjas?.toString() ?? '',
    aves: programa?.metas.aves?.toString() ?? '',
    capacitaciones: programa?.metas.capacitaciones?.toString() ?? '',
  })
  const [cerrado, setCerrado] = useState(programa?.estado === 'cerrado')
  const [errores, setErrores] = useState<Partial<Record<Campo, string>>>({})
  const deCampo = (campo: Campo) => (errores[campo] ? [errores[campo]] : [])
  const elegibles = organizaciones.filter((o) => o.activa && (o.tipo === 'gobierno' || o.tipo === 'fundacion'))

  function preparar(formulario: HTMLFormElement) {
    const mal: typeof errores = {}
    if (!programa && organizacion === '') mal.organizacion = elegibles.length > 0 ? 'Elige de quién es.' : 'Primero da de alta al gobierno o a la fundación en Clientes.'
    if (nombre.trim() === '') mal.nombre = 'Escribe cómo se llama el programa.'
    if (inicio === '' || fechaMal(formulario, 'inicio')) mal.inicio = 'Escribe la fecha completa.'
    if (fechaMal(formulario, 'fin')) mal.fin = 'Escribe la fecha completa o bórrala.'
    else if (fin && inicio && fin < inicio) mal.fin = 'El programa termina después de empezar. Revisa las dos fechas.'
    for (const [meta] of METAS) if (metas[meta].trim() !== '' && !aEntero(metas[meta])) mal[meta] = 'Escribe un número entero mayor que cero, o déjalo vacío.'
    setErrores(mal)
    const primero = CAMPOS.find((c) => mal[c])
    if (primero) {
      document.getElementById(`${id}-${primero}`)?.focus()
      return null
    }
    const datos: DatosPrograma = {
      nombre: nombre.trim(),
      convenio: textoONulo(convenio),
      inicio,
      fin: fin || null,
      estado: cerrado ? 'cerrado' : 'activo',
      meta_granjas: aEntero(metas.granjas),
      meta_aves: aEntero(metas.aves),
      meta_capacitaciones: aEntero(metas.capacitaciones),
    }
    return async () => alGuardar((await guardarPrograma(cliente, programa?.id ?? nuevo, datos, programa ? null : organizacion)).id)
  }

  return (
    <MarcoFormulario
      titulo={programa ? 'Editar el programa' : 'Nuevo programa'}
      textoGuardar={programa ? 'Guardar cambios' : 'Guardar programa'}
      preparar={preparar}
      alCancelar={alCancelar}
      disparador={disparador}
    >
      <p className="max-w-prose text-base">El cliente ve en su portal el nombre, el convenio, las fechas y las metas. No pongas montos.</p>
      <div className="grid gap-4 md:grid-cols-2">
        {programa ? null : (
          <CampoOpciones id={`${id}-organizacion`} etiqueta="Gobierno o fundación" obligatorio value={organizacion} onChange={(e) => setOrganizacion(e.target.value)} errores={deCampo('organizacion')}>
            <option value="">Elige uno</option>
            {elegibles.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nombre}
              </option>
            ))}
          </CampoOpciones>
        )}
        <CampoTexto id={`${id}-nombre`} etiqueta="Nombre del programa" obligatorio tamano="normal" valor={nombre} onCambio={setNombre} errores={deCampo('nombre')} autoComplete="off" maxLength={200} />
        <CampoTexto id={`${id}-convenio`} etiqueta="Convenio" tamano="normal" valor={convenio} onCambio={setConvenio} ayuda="Su número o referencia." autoComplete="off" maxLength={100} />
        <CampoTexto id={`${id}-inicio`} name="inicio" etiqueta="Empieza" tipo="fecha" obligatorio tamano="normal" min="2015-01-01" valor={inicio} onCambio={setInicio} errores={deCampo('inicio')} />
        <CampoTexto id={`${id}-fin`} name="fin" etiqueta="Termina" tipo="fecha" tamano="normal" min="2015-01-01" valor={fin} onCambio={setFin} errores={deCampo('fin')} />
        {METAS.map(([meta, etiqueta]) => (
          <CampoTexto
            key={meta}
            id={`${id}-${meta}`}
            etiqueta={etiqueta}
            tamano="normal"
            inputMode="numeric"
            autoComplete="off"
            valor={metas[meta]}
            onCambio={(v) => setMetas((m) => ({ ...m, [meta]: v }))}
            errores={deCampo(meta)}
          />
        ))}
      </div>
      {programa ? <CampoCasilla etiqueta="Programa cerrado" checked={cerrado} onChange={(e) => setCerrado(e.target.checked)} /> : null}
    </MarcoFormulario>
  )
}

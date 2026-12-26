import { useId, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Seccion } from '../../components/Seccion'
import { plural } from '../../components/trenteraConteo'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { RenglonAcciones } from '../admin/RenglonAcciones'
import { nuevoId } from '../centros/captura/logica'
import { ListaCorta } from '../centros/operacion/ListaCorta'
import { aEntero, fechaMal } from './datosClientes'
import { guardarCapacitacion, problemaMunicipio, type Capacitacion, type Edicion } from './datosProgramas'
import { MarcoFormulario } from './MarcoFormulario'

interface Props {
  cliente: SupabaseClient
  programaId: string
  edicion: Edicion
  capacitaciones: Capacitacion[]
  puedeEditar: boolean
}

/** Las capacitaciones de un programa. El formulario va arriba de la lista. */
export function CapacitacionesPrograma({ capacitaciones, puedeEditar, ...comunes }: Props) {
  const { abierto, abrir } = comunes.edicion
  const elegida = capacitaciones.find((c) => abierto === `capacitacion:${c.id}`)
  return (
    <Seccion titulo="Capacitaciones">
      {elegida || abierto === 'capacitacion:nueva' ? <FormularioCapacitacion key={abierto} {...comunes} capacitacion={elegida} /> : null}
      {puedeEditar ? (
        <div>
          <Boton variante="secundario" disabled={abierto !== null} onClick={abrir('capacitacion:nueva')}>
            Registrar una capacitación
          </Boton>
        </div>
      ) : null}
      {capacitaciones.length === 0 ? (
        <p className="text-lg text-tinta-2">Todavía no hay capacitaciones.</p>
      ) : (
        <ListaCorta
          nombre="capacitaciones"
          filas={capacitaciones.map((c) => (
            <RenglonAcciones
              key={c.id}
              titulo={c.tema}
              detalle={[fechaConAnio(c.fecha), c.municipio, plural(c.asistentes, 'asistente', 'asistentes')].filter(Boolean).join(', ')}
              acciones={
                puedeEditar ? (
                  <Boton variante="enlace" disabled={abierto !== null} onClick={abrir(`capacitacion:${c.id}`)} aria-label={`Editar ${c.tema}, del ${fechaConAnio(c.fecha)}`}>
                    Editar
                  </Boton>
                ) : null
              }
            />
          ))}
        />
      )}
    </Seccion>
  )
}

type Campo = 'fecha' | 'tema' | 'municipio' | 'asistentes'
const CAMPOS: readonly Campo[] = ['fecha', 'tema', 'municipio', 'asistentes']

function FormularioCapacitacion({ cliente, programaId, edicion, capacitacion }: Omit<Props, 'capacitaciones' | 'puedeEditar'> & { capacitacion?: Capacitacion }) {
  const id = useId()
  const hoy = fechaHoyMexico()
  const [nueva] = useState(nuevoId)
  const [fecha, setFecha] = useState(capacitacion?.fecha ?? hoy)
  const [tema, setTema] = useState(capacitacion?.tema ?? '')
  const [municipio, setMunicipio] = useState(capacitacion?.municipio ?? '')
  const [asistentes, setAsistentes] = useState(capacitacion?.asistentes.toString() ?? '')
  const [errores, setErrores] = useState<Partial<Record<Campo, string>>>({})
  const deCampo = (campo: Campo) => (errores[campo] ? [errores[campo]] : [])

  function preparar(formulario: HTMLFormElement) {
    const cuantos = aEntero(asistentes)
    const mal: typeof errores = {}
    if (fecha === '' || fechaMal(formulario, 'fecha')) mal.fecha = 'Escribe la fecha completa. No puede ser después de hoy.'
    if (tema.trim() === '') mal.tema = 'Escribe de qué fue la capacitación.'
    mal.municipio = problemaMunicipio(municipio.trim()) ?? undefined
    if (!cuantos) mal.asistentes = 'Escribe cuántas personas asistieron, en número entero.'
    setErrores(mal)
    const primero = CAMPOS.find((c) => mal[c])
    if (primero || !cuantos) {
      document.getElementById(`${id}-${primero}`)?.focus()
      return null
    }
    const datos = { fecha, tema: tema.trim(), municipio: municipio.trim(), asistentes: cuantos }
    return async () => {
      await guardarCapacitacion(cliente, programaId, capacitacion?.id ?? nueva, datos, !capacitacion)
      edicion.listo('Guardamos la capacitación.')
    }
  }

  return (
    <MarcoFormulario
      titulo={capacitacion ? 'Editar la capacitación' : 'Nueva capacitación'}
      textoGuardar={capacitacion ? 'Guardar cambios' : 'Guardar capacitación'}
      preparar={preparar}
      alCancelar={edicion.cerrar}
      disparador={edicion.disparador}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <CampoTexto id={`${id}-fecha`} name="fecha" etiqueta="Fecha" tipo="fecha" obligatorio tamano="normal" min="2015-01-01" max={hoy} valor={fecha} onCambio={setFecha} errores={deCampo('fecha')} />
        <CampoTexto id={`${id}-tema`} etiqueta="Tema" obligatorio tamano="normal" valor={tema} onCambio={setTema} errores={deCampo('tema')} ayuda="El cliente lo lee. No pongas nombres de personas." autoComplete="off" maxLength={200} />
        <CampoTexto id={`${id}-municipio`} etiqueta="Municipio" obligatorio tamano="normal" valor={municipio} onCambio={setMunicipio} errores={deCampo('municipio')} autoComplete="off" />
        <CampoTexto id={`${id}-asistentes`} etiqueta="Asistentes" obligatorio tamano="normal" inputMode="numeric" valor={asistentes} onCambio={setAsistentes} errores={deCampo('asistentes')} autoComplete="off" />
      </div>
    </MarcoFormulario>
  )
}

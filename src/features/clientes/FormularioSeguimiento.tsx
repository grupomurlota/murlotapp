import { useId, useState, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { CampoTexto } from '../../components/CampoTexto'
import { Selector } from '../../components/Selector'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { textoONulo } from '../admin/datosCatalogos'
import { nuevoId } from '../centros/captura/logica'
import { MODALIDADES, aEntero, fechaMal, guardarSeguimiento, type DatosSeguimiento, type Granja, type Seguimiento } from './datosClientes'
import { MarcoFormulario } from './MarcoFormulario'

interface Props {
  cliente: SupabaseClient
  /** La granja es de un gobierno o una fundación, que en su portal solo ve conteos. */
  dePrograma: boolean
  granja: Granja
  /** El que se edita; sin él es un registro nuevo. */
  seguimiento?: Seguimiento
  alGuardar: (guardado: Seguimiento) => void
  alCancelar: () => void
  disparador: RefObject<HTMLElement | null>
}

type Campo = 'fecha' | 'tema' | 'vivas' | 'postura'
const CAMPOS: readonly Campo[] = ['fecha', 'tema', 'vivas', 'postura']

/** Una visita o una capacitación. El tema y las recomendaciones los lee el cliente, salvo un gobierno o una fundación. */
export function FormularioSeguimiento({ cliente, dePrograma, granja, seguimiento, alGuardar, alCancelar, disparador }: Props) {
  const id = useId()
  const [nuevo] = useState(nuevoId)
  const [tipo, setTipo] = useState<DatosSeguimiento['tipo']>(seguimiento?.tipo ?? 'visita')
  const [modalidad, setModalidad] = useState(seguimiento?.modalidad ?? 'presencial')
  const [fecha, setFecha] = useState(seguimiento?.fecha ?? fechaHoyMexico())
  const [tema, setTema] = useState(seguimiento?.tema ?? '')
  const [vivas, setVivas] = useState(seguimiento?.aves_vivas?.toString() ?? '')
  const [postura, setPostura] = useState(seguimiento?.aves_en_postura?.toString() ?? '')
  const [recomendaciones, setRecomendaciones] = useState(seguimiento?.recomendaciones ?? '')
  const [errores, setErrores] = useState<Partial<Record<Campo, string>>>({})
  const deCampo = (campo: Campo) => (errores[campo] ? [errores[campo]] : [])
  const esVisita = tipo === 'visita'

  function preparar(formulario: HTMLFormElement) {
    // En una capacitación no se cuentan aves.
    const avesVivas = esVisita ? aEntero(vivas) : null
    const enPostura = esVisita ? aEntero(postura) : null
    const mal: typeof errores = {}
    if (fecha === '' || fechaMal(formulario, 'fecha')) mal.fecha = 'Escribe la fecha completa. No puede ser después de hoy.'
    if (!esVisita && tema.trim() === '') mal.tema = 'Escribe de qué fue la capacitación.'
    if (esVisita && vivas.trim() !== '' && avesVivas === null) mal.vivas = 'Escribe un número entero o déjalo vacío.'
    if (esVisita && postura.trim() !== '' && enPostura === null) mal.postura = 'Escribe un número entero o déjalo vacío.'
    else if (avesVivas !== null && enPostura !== null && enPostura > avesVivas) mal.postura = 'No puede haber más aves en postura que aves vivas.'
    setErrores(mal)
    const primero = CAMPOS.find((c) => mal[c])
    if (primero) {
      document.getElementById(`${id}-${primero}`)?.focus()
      return null
    }
    const datos: DatosSeguimiento = {
      tipo,
      fecha,
      modalidad: esVisita ? modalidad : null,
      tema: textoONulo(tema),
      aves_vivas: avesVivas,
      aves_en_postura: enPostura,
      recomendaciones: textoONulo(recomendaciones),
    }
    return async () => alGuardar(await guardarSeguimiento(cliente, seguimiento?.id ?? nuevo, granja.id, datos, !seguimiento))
  }

  return (
    <MarcoFormulario
      titulo={seguimiento ? 'Editar el registro' : `Visita o capacitación de ${granja.nombre}`}
      textoGuardar={seguimiento ? 'Guardar cambios' : esVisita ? 'Guardar visita' : 'Guardar capacitación'}
      preparar={preparar}
      alCancelar={alCancelar}
      disparador={disparador}
    >
      <div className="flex flex-wrap gap-x-8 gap-y-4">
        <Selector
          etiqueta="Qué fue"
          etiquetaVisible
          opciones={[
            { valor: 'visita', etiqueta: 'Visita' },
            { valor: 'capacitacion', etiqueta: 'Capacitación' },
          ]}
          valor={tipo}
          onCambio={setTipo}
        />
        {esVisita ? (
          <Selector
            etiqueta="Cómo se hizo"
            etiquetaVisible
            opciones={[
              { valor: 'presencial', etiqueta: MODALIDADES.presencial },
              { valor: 'remota', etiqueta: MODALIDADES.remota },
            ]}
            valor={modalidad}
            onCambio={setModalidad}
          />
        ) : null}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <CampoTexto
          id={`${id}-fecha`}
          name="fecha"
          etiqueta="Fecha"
          tipo="fecha"
          obligatorio
          tamano="normal"
          min="2015-01-01"
          max={fechaHoyMexico()}
          valor={fecha}
          onCambio={setFecha}
          errores={deCampo('fecha')}
        />
        <CampoTexto
          id={`${id}-tema`}
          etiqueta="Tema"
          obligatorio={!esVisita}
          tamano="normal"
          valor={tema}
          onCambio={setTema}
          errores={deCampo('tema')}
          ayuda={dePrograma ? 'Solo lo ve el equipo.' : 'El cliente lo lee.'}
          maxLength={200}
        />
        {esVisita ? (
          <>
            <CampoTexto
              id={`${id}-vivas`}
              etiqueta="Aves vivas"
              tamano="normal"
              inputMode="numeric"
              autoComplete="off"
              valor={vivas}
              onCambio={setVivas}
              errores={deCampo('vivas')}
              ayuda="Solo lo ve el equipo."
            />
            <CampoTexto
              id={`${id}-postura`}
              etiqueta="Aves en postura"
              tamano="normal"
              inputMode="numeric"
              autoComplete="off"
              valor={postura}
              onCambio={setPostura}
              errores={deCampo('postura')}
              ayuda="Solo lo ve el equipo."
            />
          </>
        ) : null}
      </div>
      <CampoTexto
        id={`${id}-recomendaciones`}
        etiqueta={dePrograma ? 'Recomendaciones para la granja' : 'Recomendaciones para el cliente'}
        tipo="multilinea"
        tamano="normal"
        renglones={4}
        valor={recomendaciones}
        onCambio={setRecomendaciones}
        ayuda={
          dePrograma
            ? 'Este cliente no las ve en su portal.'
            : 'El cliente las lee tal como las escribas. No pongas notas internas, precios ni promesas de producción.'
        }
        maxLength={2000}
      />
    </MarcoFormulario>
  )
}

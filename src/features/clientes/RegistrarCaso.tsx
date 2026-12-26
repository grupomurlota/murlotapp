import { useId, useState, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { CampoEleccion } from '../../components/CampoEleccion'
import { CampoTexto } from '../../components/CampoTexto'
import { CATEGORIAS_CASO, LARGO_MENSAJE, NOMBRE_CATEGORIA_CASO, type CategoriaCaso, type UrgenciaCaso } from '../../lib/dominio/casos'
import { CampoOpciones } from '../admin/Campos'
import { nuevoId } from '../centros/captura/logica'
import { CamposCliente } from './CamposCliente'
import type { Cliente } from './datosClientes'
import { datosDeQuien, faltaDeQuien, sinElegir } from './deQuien'
import { MarcoFormulario } from './MarcoFormulario'
import { useRegistro, type Registrado } from './useRegistro'

interface Props {
  cliente: SupabaseClient
  /** Solo los activos. */
  clientes: readonly Cliente[]
  /** Las que atiende quien registra. */
  categorias: readonly CategoriaCaso[]
  alRegistrar: (caso: Registrado) => void
  alCancelar: () => void
  disparador: RefObject<HTMLElement | null>
}

/** Un caso a petición del cliente que llamó, escribió o recibió una visita (RF-POR-04). Sin fotos: van al contestar. */
export function RegistrarCaso({ cliente, clientes, categorias, alRegistrar, alCancelar, disparador }: Props) {
  const id = useId()
  const registrar = useRegistro(cliente, 'registrar_incidencia', 'incidencias_cliente')
  const [mensajeId] = useState(nuevoId)
  const [deQuien, setDeQuien] = useState(() => sinElegir(clientes))
  const [categoria, setCategoria] = useState<CategoriaCaso | ''>(categorias.length === 1 ? categorias[0]! : '')
  const [texto, setTexto] = useState('')
  const [urgencia, setUrgencia] = useState<UrgenciaCaso>('normal')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const deCampo = (campo: string) => (errores[campo] ? [errores[campo]] : [])

  function preparar() {
    // En el orden de la pantalla: el foco va al primero con error.
    const mal = faltaDeQuien(deQuien)
    if (categoria === '') mal.push(['categoria', 'Elige de qué se trata.'])
    if (texto.trim() === '') mal.push(['texto', 'Escribe qué contó el cliente.'])
    setErrores(Object.fromEntries(mal))
    if (mal[0]) {
      document.getElementById(`${id}-${mal[0][0]}`)?.focus()
      return null
    }
    return async () => alRegistrar(await registrar({ ...datosDeQuien(deQuien), categoria, urgencia, mensaje_id: mensajeId, texto: texto.trim() }))
  }

  return (
    <MarcoFormulario titulo="Registrar un caso" textoGuardar="Registrar el caso" preparar={preparar} alCancelar={alCancelar} disparador={disparador}>
      <CamposCliente id={id} cliente={cliente} clientes={clientes} valor={deQuien} onCambio={setDeQuien} errores={deCampo} />
      <CampoOpciones
        id={`${id}-categoria`}
        etiqueta="¿De qué se trata?"
        obligatorio
        value={categoria}
        onChange={(e) => setCategoria(e.target.value as CategoriaCaso)}
        ayuda={categorias.length < CATEGORIAS_CASO.length ? 'Solo puedes registrar lo que tú atiendes. Lo demás lo registra Comercial.' : undefined}
        errores={deCampo('categoria')}
      >
        <option value="">Elige una opción</option>
        {categorias.map((c) => (
          <option key={c} value={c}>
            {NOMBRE_CATEGORIA_CASO[c]}
          </option>
        ))}
      </CampoOpciones>
      <CampoTexto
        id={`${id}-texto`}
        etiqueta="¿Qué contó el cliente?"
        tipo="multilinea"
        obligatorio
        tamano="normal"
        renglones={5}
        maxLength={LARGO_MENSAJE}
        valor={texto}
        onCambio={setTexto}
        ayuda="El cliente lo lee en su portal tal como lo escribas."
        errores={deCampo('texto')}
      />
      <CampoEleccion
        id={`${id}-urgencia`}
        etiqueta="¿Es urgente?"
        obligatorio
        modo="una"
        enLinea
        opciones={[
          { valor: 'normal', etiqueta: 'No' },
          { valor: 'urgente', etiqueta: 'Sí' },
        ]}
        valor={urgencia}
        onCambio={(v) => setUrgencia(v as UrgenciaCaso)}
      />
    </MarcoFormulario>
  )
}

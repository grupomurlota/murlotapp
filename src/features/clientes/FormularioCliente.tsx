import { useId, useState, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Link } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { CampoTexto } from '../../components/CampoTexto'
import type { TipoCliente } from '../../lib/supabase/tipos'
import { CampoCasilla, CampoOpciones } from '../admin/Campos'
import { textoONulo } from '../admin/datosCatalogos'
import { nuevoId } from '../centros/captura/logica'
import { TIPOS_CLIENTE, guardarCliente, listarClientes, nombresParecidos, type Cliente } from './datosClientes'
import { MarcoFormulario } from './MarcoFormulario'

interface Props {
  cliente: SupabaseClient
  /** El que se edita; sin él es un alta. */
  organizacion?: Cliente
  alGuardar: (guardada: Cliente) => void
  alCancelar: () => void
  disparador: RefObject<HTMLElement | null>
}

/** Alta y edición de una organización cliente. Antes de crearla busca si ya está con un nombre parecido. */
export function FormularioCliente({ cliente, organizacion, alGuardar, alCancelar, disparador }: Props) {
  const id = useId()
  const [nuevo] = useState(nuevoId)
  const [nombre, setNombre] = useState(organizacion?.nombre ?? '')
  const [tipo, setTipo] = useState<TipoCliente | ''>(organizacion?.tipo ?? '')
  const [municipio, setMunicipio] = useState(organizacion?.municipio ?? '')
  const [estado, setEstado] = useState(organizacion?.estado ?? '')
  const [contacto, setContacto] = useState(organizacion?.contacto_principal ?? '')
  const [activa, setActiva] = useState(organizacion?.activa ?? true)
  const [revisar, setRevisar] = useState(false)
  /** Los que se llaman parecido al nombre escrito; vacío si no hay o si el nombre cambió. */
  const [parecidos, setParecidos] = useState<Cliente[]>([])

  const faltaNombre = nombre.trim() === ''

  function preparar() {
    setRevisar(true)
    if (faltaNombre || tipo === '') {
      document.getElementById(`${id}-${faltaNombre ? 'nombre' : 'tipo'}`)?.focus()
      return null
    }
    const datos = {
      nombre: nombre.trim(),
      tipo,
      municipio: textoONulo(municipio),
      estado: textoONulo(estado),
      contacto_principal: textoONulo(contacto),
      activa,
    }
    return async () => {
      if (organizacion) return alGuardar(await guardarCliente(cliente, organizacion.id, datos, false))
      if (parecidos.length === 0) {
        const encontrados = nombresParecidos(datos.nombre, await listarClientes(cliente)).filter((c) => c.id !== nuevo)
        if (encontrados.length > 0) return setParecidos(encontrados)
      }
      alGuardar(await guardarCliente(cliente, nuevo, datos, true))
    }
  }

  return (
    <MarcoFormulario
      titulo={organizacion ? 'Editar los datos del cliente' : 'Nuevo cliente'}
      textoGuardar={organizacion ? 'Guardar cambios' : parecidos.length > 0 ? 'Es otro cliente, guardar' : 'Guardar cliente'}
      preparar={preparar}
      alCancelar={alCancelar}
      disparador={disparador}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <CampoTexto
          id={`${id}-nombre`}
          etiqueta="Nombre del cliente"
          obligatorio
          tamano="normal"
          valor={nombre}
          onCambio={(v) => {
            setNombre(v)
            setParecidos([])
          }}
          errores={revisar && faltaNombre ? ['Escribe el nombre de la persona o de la organización.'] : []}
          autoComplete="off"
          maxLength={120}
        />
        <CampoOpciones
          id={`${id}-tipo`}
          etiqueta="Tipo de cliente"
          obligatorio
          value={tipo}
          onChange={(e) => setTipo(e.target.value as TipoCliente | '')}
          errores={revisar && tipo === '' ? ['Elige el tipo de cliente.'] : []}
        >
          <option value="">Elige un tipo</option>
          {Object.entries(TIPOS_CLIENTE).map(([valor, texto]) => (
            <option key={valor} value={valor}>
              {texto}
            </option>
          ))}
        </CampoOpciones>
        <CampoTexto id={`${id}-municipio`} etiqueta="Municipio" tamano="normal" valor={municipio} onCambio={setMunicipio} maxLength={80} />
        <CampoTexto id={`${id}-estado`} etiqueta="Estado" tamano="normal" valor={estado} onCambio={setEstado} maxLength={60} />
        <CampoTexto
          id={`${id}-contacto`}
          etiqueta="Contacto principal"
          tamano="normal"
          valor={contacto}
          onCambio={setContacto}
          ayuda="Con quién se habla y cómo localizarlo."
          autoComplete="off"
          maxLength={160}
        />
      </div>
      {organizacion ? (
        <div className="flex flex-col">
          <CampoCasilla etiqueta="Cliente activo" checked={activa} onChange={(e) => setActiva(e.target.checked)} />
          {activa ? null : <p className="text-base text-tinta-2">Al guardarlo inactivo, sus cuentas ya no entran al portal.</p>}
        </div>
      ) : null}
      <div role="status" className="empty:absolute">
        {parecidos.length > 0 ? (
          <Aviso tipo="atencion" anunciar={false} titulo="Ya hay clientes con un nombre parecido">
            <p>Ábrelos para ver si es el mismo antes de darlo de alta otra vez.</p>
            <ul role="list">
              {parecidos.map((c) => (
                <li key={c.id}>
                  <Link to={{ search: `?cliente=${encodeURIComponent(c.id)}` }} className="inline-flex min-h-12 items-center text-enlace underline underline-offset-4">
                    {c.nombre} ({TIPOS_CLIENTE[c.tipo].toLowerCase()}
                    {c.municipio ? `, ${c.municipio}` : ''})
                  </Link>
                </li>
              ))}
            </ul>
          </Aviso>
        ) : null}
      </div>
    </MarcoFormulario>
  )
}

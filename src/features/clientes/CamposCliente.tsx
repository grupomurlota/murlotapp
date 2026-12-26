import { useCallback } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { CampoEleccion } from '../../components/CampoEleccion'
import { OPCIONES_MEDIO, type Medio } from '../../lib/dominio/medios'
import { ErrorCarga } from '../admin/Avisos'
import { CampoOpciones } from '../admin/Campos'
import { filas } from '../admin/datosCatalogos'
import { useCarga } from '../admin/useCarga'
import type { Cliente } from './datosClientes'
import type { DeQuien } from './deQuien'

interface Props {
  /** Prefijo de los campos. */
  id: string
  cliente: SupabaseClient
  /** Solo los activos. */
  clientes: readonly Cliente[]
  valor: DeQuien
  onCambio: (nuevo: DeQuien) => void
  errores: (campo: string) => string[]
}

/** Cliente, granja y medio: lo común de registrar un caso o una solicitud a petición de un cliente. */
export function CamposCliente({ id, cliente, clientes, valor, onCambio, errores }: Props) {
  const tipo = clientes.find((c) => c.id === valor.organizacion)?.tipo
  // A un gobierno o una fundación no se le nombra una granja (0046).
  const suya = tipo && tipo !== 'gobierno' && tipo !== 'fundacion' ? valor.organizacion : null
  const cargar = useCallback(
    async () => ({
      de: suya,
      granjas: suya ? filas<{ id: string; nombre: string }>(await cliente.from('granjas_cliente').select('id, nombre').eq('organizacion_id', suya).order('nombre')) : [],
    }),
    [cliente, suya],
  )
  const { datos, error, recargar } = useCarga(cargar)
  const granjas = datos?.de === suya ? datos.granjas : []

  return (
    <>
      <CampoOpciones
        id={`${id}-cliente`}
        etiqueta="Cliente"
        obligatorio
        value={valor.organizacion}
        onChange={(e) => onCambio({ ...valor, organizacion: e.target.value, granja: '' })}
        ayuda={clientes.length === 0 ? 'Aún no hay clientes activos. Agrégalo primero en Clientes.' : undefined}
        errores={errores('cliente')}
      >
        <option value="">Elige un cliente</option>
        {clientes.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nombre}
          </option>
        ))}
      </CampoOpciones>
      {error ? (
        <ErrorCarga mensaje="No pudimos traer las granjas de este cliente. Puedes registrarlo sin granja." alReintentar={recargar} />
      ) : granjas.length > 0 ? (
        <CampoOpciones id={`${id}-granja`} etiqueta="Granja" value={valor.granja} onChange={(e) => onCambio({ ...valor, granja: e.target.value })}>
          <option value="">Ninguna en particular</option>
          {granjas.map((g) => (
            <option key={g.id} value={g.id}>
              {g.nombre}
            </option>
          ))}
        </CampoOpciones>
      ) : null}
      <CampoEleccion
        id={`${id}-medio`}
        etiqueta="¿Cómo llegó?"
        obligatorio
        modo="una"
        opciones={OPCIONES_MEDIO}
        valor={valor.medio}
        onCambio={(v) => onCambio({ ...valor, medio: v as Medio })}
        errores={errores('medio')}
      />
    </>
  )
}

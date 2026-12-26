import { useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Icono } from '../../components/Icono'
import { InsigniaActivo } from '../admin/InsigniaActivo'
import { TIPOS_CLIENTE, type Cliente, type DatosClientes } from './datosClientes'
import { FormularioCliente } from './FormularioCliente'

interface Props {
  cliente: SupabaseClient
  datos: DatosClientes
  /** Puede dar de alta y ya hay aviso de privacidad publicado. */
  puedeAgregar: boolean
  alCrear: (nuevo: Cliente) => void
}

/** Con menos, se encuentran de un vistazo. */
const MINIMO_PARA_BUSCAR = 8
const simple = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

/** Las organizaciones cliente, con el alta. Cada renglón abre su ficha. */
export function ListaClientes({ cliente, datos, puedeAgregar, alCrear }: Props) {
  const [agregando, setAgregando] = useState(false)
  const [busca, setBusca] = useState('')
  const disparador = useRef<HTMLButtonElement>(null)
  const { clientes, aperturas, portalAbierto } = datos
  const abiertos = new Set(aperturas.filter((a) => portalAbierto && a.abierto).map((a) => a.organizacion_id))
  const vistos = clientes.filter((c) => simple(`${c.nombre} ${c.municipio ?? ''} ${TIPOS_CLIENTE[c.tipo]}`).includes(simple(busca)))

  return (
    <div className="flex flex-col gap-5">
      {puedeAgregar ? (
        <div hidden={agregando}>
          <Boton ref={disparador} onClick={() => setAgregando(true)}>
            <Icono nombre="sumar" className="size-5" />
            Dar de alta un cliente
          </Boton>
        </div>
      ) : null}
      {agregando ? <FormularioCliente cliente={cliente} alGuardar={alCrear} alCancelar={() => setAgregando(false)} disparador={disparador} /> : null}
      {clientes.length >= MINIMO_PARA_BUSCAR ? (
        <div className="md:max-w-md">
          <CampoTexto id="buscar-cliente" etiqueta="Buscar un cliente" tipo="busqueda" obligatorio tamano="normal" valor={busca} onCambio={setBusca} autoComplete="off" />
        </div>
      ) : null}
      {clientes.length === 0 ? (
        agregando ? null : <EstadoVacio vacia nota="Aún no hay clientes" detalle="Los dan de alta Comercial y el Administrador de la app." />
      ) : vistos.length === 0 ? (
        <EstadoVacio nota="Ningún cliente coincide con lo que buscas" detalle="Prueba con otra parte del nombre o con el municipio." />
      ) : (
        <ListaFilas fuerte aria-label="Clientes">
          {vistos.map((c) => (
            <FilaLista
              key={c.id}
              a={{ search: `?cliente=${encodeURIComponent(c.id)}` }}
              titulo={c.nombre}
              nivel={2}
              detalle={[TIPOS_CLIENTE[c.tipo], c.municipio, c.estado].filter(Boolean).join(', ')}
              // No se toca aparte: es el estado, a la derecha del renglón.
              accion={
                c.activa ? (
                  <InsigniaActivo activo={abiertos.has(c.id)} textoActivo="Portal abierto" textoInactivo="Portal cerrado" />
                ) : (
                  <InsigniaActivo activo={false} />
                )
              }
            />
          ))}
        </ListaFilas>
      )}
    </div>
  )
}

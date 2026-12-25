import { useState } from 'react'
import { CampoEleccion } from '../../../components/CampoEleccion'
import { CampoTexto } from '../../../components/CampoTexto'
import { buscarInsumo, claveInsumo, type Insumo } from '../../../lib/dominio/insumos'
import type { ProductosBodega } from './logica'

interface Props extends ProductosBodega {
  /** id del control: el foco va aquí si hay un error. */
  id: string
  etiqueta: string
  /** El nombre del producto, como se guarda en la captura. */
  valor: string
  onCambio: (nombre: string) => void
  /** Solo se lee donde se escribe el nombre. */
  ayuda?: string
  obligatorio?: boolean
  errores?: string[]
  avisos?: string[]
}

const OTRO = 'otro'
const SIN_LIGAR = 'No está en la lista: no contará para los días de alimento hasta que Compras lo ligue.'

/**
 * Un producto de la bodega: se elige de la lista (primero los que ya se mueven en el centro) o, con «Otro», se escribe.
 * Si lo escrito es un producto de la lista, aunque sea por otro de sus nombres, se guarda el de la lista. Sin el
 * catálogo en el celular es un cuadro de texto.
 */
export function CampoProducto({ id, etiqueta, valor, insumos, nombres, recientes, onCambio, ayuda, obligatorio, errores = [], avisos = [] }: Props) {
  const [busqueda, setBusqueda] = useState('')
  /** Nulo: todavía no toca nada; manda lo que ya traía la captura. */
  const [eligioOtro, setEligioOtro] = useState<boolean | null>(null)
  /** Lo que se escribió, tal cual: si es de la lista, lo que se guarda es otro texto. */
  const [escrito, setEscrito] = useState<string | null>(null)

  if (insumos.length === 0) {
    return <CampoTexto id={id} etiqueta={etiqueta} tipo="multilinea" renglones={2} ayuda={ayuda} obligatorio={obligatorio} errores={errores} avisos={avisos} valor={valor} onCambio={onCambio} />
  }

  const elegido = buscarInsumo(valor, insumos, nombres)
  const otro = eligioOtro ?? (valor.trim() !== '' && !elegido)

  const buscado = claveInsumo(busqueda)
  const coincide = (i: Insumo) =>
    claveInsumo(i.nombre).includes(buscado) || nombres.some((n) => n.activo && n.insumo_id === i.id && claveInsumo(n.nombre).includes(buscado))
  const lista = insumos
    // El elegido siempre se ve, aunque no sea lo que se busca o ya no se use.
    .filter((i) => (!otro && i.id === elegido?.id) || (i.activo !== false && coincide(i)))
    .sort((a, b) => Number(recientes.includes(b.id)) - Number(recientes.includes(a.id)) || a.nombre.localeCompare(b.nombre, 'es-MX'))

  const elegir = (opcion: string) => {
    const insumo = insumos.find((i) => i.id === opcion)
    setEligioOtro(!insumo)
    setEscrito(insumo ? null : '')
    onCambio(insumo ? insumo.nombre.trim() : '')
  }
  const escribir = (texto: string) => {
    setEligioOtro(true)
    setEscrito(texto)
    onCambio(buscarInsumo(texto, insumos, nombres)?.nombre.trim() ?? texto)
  }

  return (
    <div className="flex flex-col gap-4">
      <CampoTexto
        id={`${id}-buscar`}
        etiqueta="Buscar en la lista"
        tipo="busqueda"
        autoComplete="off"
        valor={busqueda}
        onCambio={setBusqueda}
        // «Buscar» en el teclado del celular no pasa al siguiente paso.
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.preventDefault()
        }}
      />
      <CampoEleccion
        id={otro ? `${id}-lista` : id}
        etiqueta={etiqueta}
        modo="una"
        opciones={[...lista.map((i) => ({ valor: i.id, etiqueta: i.nombre.trim() })), { valor: OTRO, etiqueta: 'Otro', detalle: 'No está en la lista' }]}
        valor={otro ? OTRO : (elegido?.id ?? null)}
        onCambio={(v) => elegir(v as string)}
        obligatorio={obligatorio}
        errores={otro ? [] : errores}
        avisos={otro ? [] : avisos}
      />
      {otro ? (
        <div className="flex flex-col gap-1.5">
          <CampoTexto
            id={id}
            etiqueta="Nombre del producto"
            autoComplete="off"
            ayuda={ayuda}
            obligatorio={obligatorio}
            errores={errores}
            avisos={elegido ? avisos : [...avisos, SIN_LIGAR]}
            valor={escrito ?? valor}
            onCambio={escribir}
          />
          <p role="status" className="text-lg leading-snug">
            {elegido ? `Sí está en la lista: se guarda como «${elegido.nombre.trim()}».` : null}
          </p>
        </div>
      ) : null}
    </div>
  )
}

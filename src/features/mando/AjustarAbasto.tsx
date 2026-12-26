import { useState } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoNumero } from '../../components/CampoNumero'
import { CampoTexto } from '../../components/CampoTexto'
import { conUnidad, type AjusteAbasto } from '../../lib/mando/abasto'
import { aNumero } from '../../lib/routines/calcular'
import type { BorradorAbasto } from './borradorAbasto'
import type { CambioAbasto } from './useAbasto'

const MAXIMO = 1_000_000

type Cambios = Pick<CambioAbasto, 'cantidad' | 'nota' | 'en_camino'>

interface Props {
  /** Base de los id de los campos. */
  id: string
  ajuste: AjusteAbasto
  unidad: string
  /** Lo que propone la app; nulo si no hay propuesta. */
  propuesta: number | null
  /** Es una vacuna: la cantidad son frascos y la app no propone. */
  vacuna?: boolean
  /** Marca lo que va en camino (Compras). */
  marcaEnCamino: boolean
  borrador: BorradorAbasto
  onBorrador: (borrador: BorradorAbasto) => void
  guardando: boolean
  error: string | null
  /** `queda`: lo que se le dice a la persona al terminar. */
  alGuardar: (cambios: Cambios, queda: string) => void
  alCancelar: () => void
}

/** Lo que se dice al marcar que llegó, desde aquí o desde el renglón. */
export const YA_LLEGO = 'ya llegó. Si el centro no registró la entrada, no cuenta hasta su siguiente conteo.'

const texto = (n: number | null) => (n === null ? '' : String(n))

/** Cuánto pedir, qué va ya en camino y una nota. Solo sale lo que cambió. */
export function AjustarAbasto({ id, ajuste, unidad, propuesta, vacuna = false, marcaEnCamino, borrador, onBorrador, guardando, error, alGuardar, alCancelar }: Props) {
  const [revisado, setRevisado] = useState(false)
  const cantidadEscrita = borrador.cantidad ?? texto(ajuste.cantidad)
  const enCaminoEscrito = borrador.enCamino ?? texto(ajuste.en_camino)
  const nota = borrador.nota ?? ajuste.nota ?? ''

  const mal = (valor: string) => {
    if (valor.trim() === '') return null
    const n = aNumero(valor)
    return n === null || n < 0 || n > MAXIMO ? 'Escribe un número de 0 a 1,000,000.' : null
  }
  const errores = { cantidad: mal(cantidadEscrita), enCamino: mal(enCaminoEscrito), nota: nota.includes('$') ? 'Quita los precios.' : null }
  const cantidad = errores.cantidad ? null : aNumero(cantidadEscrita)
  const pedir = cantidad ?? propuesta

  const cambiar = (parte: BorradorAbasto) => onBorrador({ ...borrador, ...parte })
  const notaNueva = nota.trim() || null
  const conNota: Cambios = notaNueva === ajuste.nota ? {} : { nota: notaNueva }

  /** Lleva el foco a lo que haya que corregir. */
  const revisar = (campos: (keyof typeof errores)[]) => {
    const primero = campos.find((c) => errores[c])
    if (!primero) return true
    setRevisado(true)
    document.getElementById(`${id}-${primero}`)?.focus()
    return false
  }
  const guardar = () => {
    if (!revisar(['cantidad', 'enCamino', 'nota'])) return
    // En cero no va nada en camino.
    const enCamino = aNumero(enCaminoEscrito) || null
    const cambios: Cambios = {
      ...(cantidad === ajuste.cantidad ? {} : { cantidad }),
      ...(!marcaEnCamino || enCamino === ajuste.en_camino ? {} : { en_camino: enCamino }),
      ...conNota,
    }
    if (Object.keys(cambios).length === 0) return alCancelar()
    alGuardar(cambios, 'cambios guardados.')
  }
  const errorDe = (campo: keyof typeof errores) => (revisado && errores[campo] ? [errores[campo]] : [])

  return (
    <div className="flex max-w-xl flex-col gap-4 pt-2 pb-1">
      <CampoNumero
        id={`${id}-cantidad`}
        etiqueta={vacuna ? 'Frascos a pedir' : `Cantidad a pedir (${unidad})`}
        decimal={!vacuna}
        sinOpcional
        min={0}
        max={MAXIMO}
        valor={cantidadEscrita}
        onCambio={(v) => cambiar({ cantidad: v })}
        ayuda={vacuna ? 'La app no sabe cuántas dosis trae un frasco: lo define el MVZ.' : propuesta === null ? 'La app no tiene una propuesta.' : `La app propone ${conUnidad(propuesta, unidad)}. Vacío usa la propuesta.`}
        errores={errorDe('cantidad')}
      />
      {marcaEnCamino ? (
        <CampoNumero
          id={`${id}-enCamino`}
          etiqueta={`Ya va en camino (${unidad})`}
          decimal={!vacuna}
          sinOpcional
          min={0}
          max={MAXIMO}
          valor={enCaminoEscrito}
          onCambio={(v) => cambiar({ enCamino: v })}
          // La base la quita (guardar_abasto): lo que ya se pidió no se vuelve a pedir. Si también la cambió aquí, vale la suya.
          ayuda={ajuste.cantidad !== null && cantidad === ajuste.cantidad ? `Al marcar algo en camino se quita la cantidad que cambiaste (${conUnidad(ajuste.cantidad, unidad)}).` : undefined}
          errores={errorDe('enCamino')}
        />
      ) : null}
      <CampoTexto
        id={`${id}-nota`}
        etiqueta="Nota"
        tipo="multilinea"
        tamano="normal"
        renglones={2}
        maxLength={200}
        valor={nota}
        onCambio={(v) => cambiar({ nota: v })}
        readOnly={guardando}
        ayuda="La ven Dirección, el MVZ, Administración y Compras. No escribas precios."
        errores={errorDe('nota')}
      />
      {error ? (
        <Aviso tipo="error" titulo="No se pudo guardar">
          {error}
        </Aviso>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Boton variante="primario" onClick={guardar} ocupado={guardando} textoOcupado="Guardando…">
          Guardar
        </Boton>
        {marcaEnCamino && pedir !== null && pedir > 0 ? (
          <Boton
            variante="secundario"
            disabled={guardando}
            onClick={() => {
              if (revisar(['cantidad', 'nota'])) alGuardar({ en_camino: Math.round(((ajuste.en_camino ?? 0) + pedir) * 1000) / 1000, ...conNota }, `${conUnidad(pedir, unidad)} en camino.`)
            }}
          >
            Ya pedí {conUnidad(pedir, unidad)}
          </Boton>
        ) : null}
        {marcaEnCamino && ajuste.en_camino !== null ? (
          <Boton
            variante="secundario"
            disabled={guardando}
            onClick={() => {
              if (revisar(['nota'])) alGuardar({ en_camino: null, ...conNota }, YA_LLEGO)
            }}
          >
            Ya llegó
          </Boton>
        ) : null}
        <Boton variante="enlace" disabled={guardando} onClick={alCancelar}>
          Cancelar
        </Boton>
      </div>
    </div>
  )
}

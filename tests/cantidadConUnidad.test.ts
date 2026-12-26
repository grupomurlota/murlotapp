import { describe, expect, it } from 'vitest'
import { cantidadConUnidad } from '../src/lib/dominio/solicitudes'

describe('cantidadConUnidad', () => {
  it('pone en singular las unidades conocidas cuando es una', () => {
    expect(cantidadConUnidad(1, 'cajas de 180 piezas')).toBe('1 caja de 180 piezas')
    expect(cantidadConUnidad(1, 'Costales de 40 kg')).toBe('1 costal de 40 kg')
  })

  it('deja igual lo demás', () => {
    expect(cantidadConUnidad(2, 'cajas de 180 piezas')).toBe('2 cajas de 180 piezas')
    expect(cantidadConUnidad(1, 'kg')).toBe('1 kg')
    expect(cantidadConUnidad(1, 'tarimas')).toBe('1 tarimas')
    expect(cantidadConUnidad(1, '')).toBe('1')
  })
})

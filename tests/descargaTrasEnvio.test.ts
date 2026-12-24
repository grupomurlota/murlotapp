import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDescargaTrasEnvio } from '../src/lib/offline/operacion'

describe('Volver a descargar después de enviar', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('si algo se envía a media descarga y esa descarga falla, pide otra, una sola vez', () => {
    const pedir = vi.fn()
    const { result } = renderHook(() => useDescargaTrasEnvio(pedir))
    result.current.alEmpezar()
    result.current.revisar('c1')
    result.current.alTerminar(false)
    vi.advanceTimersByTime(10_000)
    expect(pedir).toHaveBeenCalledTimes(1)

    result.current.alEmpezar()
    result.current.alTerminar(false)
    vi.advanceTimersByTime(60_000)
    expect(pedir).toHaveBeenCalledTimes(1)
  })
})

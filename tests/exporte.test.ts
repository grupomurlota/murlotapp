// @vitest-environment node
/**
 * Exporte nocturno (bloque 4, preparado sin activar): la lista de vistas es cerrada, nunca toca
 * finanzas, quita columnas de dinero y cada vista existe con su columna de fecha.
 */
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { VISTAS_EXPORTE, aTabla, desdeExporte, exporteActivo, revisarVistas } from '../supabase/functions/_shared/exporte'

let base: BaseDemo

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true, hoy: '2026-12-18' })
})

afterAll(async () => {
  await base?.cerrar()
})

describe('exporte nocturno', () => {
  it('está apagado salvo que EXPORTE_ACTIVO sea exactamente "true"', () => {
    for (const v of [undefined, '', 'false', 'TRUE', '1', 'si']) expect(exporteActivo(v)).toBe(false)
    expect(exporteActivo('true')).toBe(true)
  })

  it('rechaza vistas de finanzas, cuentas o auditoría', () => {
    expect(() => revisarVistas()).not.toThrow()
    for (const vista of ['finanzas.movimientos_caja', 'movimientos_caja', 'v_personas', 'auditoria', 'v_cotizaciones'])
      expect(() => revisarVistas([{ vista, pestana: 'x', columnaFecha: null, orden: ['id'] }])).toThrow()
  })

  it('quita columnas y valores que parezcan dinero', () => {
    const t = aTabla([{ fecha: '2026-12-01', piezas: 30, precio: 99, valores: { kilos: 5, monto: 10 } }])
    expect(t[0]).toEqual(['fecha', 'piezas', 'valores'])
    expect(t[1]).toEqual(['2026-12-01', 30, JSON.stringify({ kilos: 5 })])
    expect(aTabla([])).toEqual([['Sin datos en el periodo']])
  })

  it('cada vista existe en public, se puede filtrar por fecha y no trae dinero', async () => {
    const desde = desdeExporte('2026-12-18')
    expect(desde).toBe('2026-11-13')
    for (const v of VISTAS_EXPORTE) {
      const filtro = v.columnaFecha ? ` where ${v.columnaFecha} >= '${desde}'::date` : ''
      const r = await base.db.query<Record<string, unknown>>(`select * from public.${v.vista}${filtro} limit 50`)
      const tabla = aTabla(r.rows)
      const llave = v.orden.join(', ')
      const repetidas = await base.db.query(`select ${llave} from public.${v.vista} group by ${llave} having count(*) > 1`)
      expect(repetidas.rows, `${v.vista}: el orden no identifica cada fila`).toEqual([])
      expect(tabla[0]!.join(' ')).not.toMatch(/precio|monto|costo|importe|saldo/i)
    }
  })
})

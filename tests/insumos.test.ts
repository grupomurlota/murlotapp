// @vitest-environment node
/**
 * Unidades y nombres de la bodega: el celular (src/lib/dominio/insumos.ts, src/lib/routines/calcular.ts) y la base
 * hacen la misma cuenta. Productos inventados.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buscarInsumo, claveInsumo, enUnidadBase, type Insumo, type InsumoNombre } from '../src/lib/dominio/insumos'
import { FUNCIONES_CALCULO, KG_POR_UNIDAD } from '../src/lib/routines/calcular'
import { crearBaseDePrueba, type BaseDePrueba } from '../supabase/tests/harness'

let base: BaseDePrueba
beforeAll(async () => {
  base = await crearBaseDePrueba()
}, 60_000)
afterAll(() => base?.cerrar())

async function uno<T>(sql: string, params: unknown[] = []): Promise<T> {
  return (await base.db.query<{ r: T }>(sql, params)).rows[0]!.r
}

describe('el celular y el servidor convierten igual', () => {
  const casos: [cantidad: number, unidad: string, base: string | null, categoria: string | null, esperado: [number, string] | null][] = [
    [3, 'bulto_50', 'kg', 'alimento', [150, 'kg']],
    [2.5, 'bulto_40', 'kg', 'ingrediente', [100, 'kg']],
    [1.2345, 'kg', 'kg', 'ingrediente', [1.235, 'kg']],
    [1.0005, 'kg', 'kg', 'ingrediente', [1.001, 'kg']],
    // 1 litro = 1 kilo, solo en ingredientes.
    [8, 'kg', 'litros', 'ingrediente', [8, 'litros']],
    [2, 'bulto_25', 'litros', 'ingrediente', [50, 'litros']],
    [6, 'litros', 'kg', 'ingrediente', [6, 'kg']],
    [12, 'kg', 'litros', 'otro', [12, 'kg']],
    [12, 'kg', 'litros', 'servicio', [12, 'kg']],
    [5, 'litros', 'kg', 'alimento', [5, 'litros']],
    [3, 'piezas', 'frascos', 'vacuna', [3, 'frascos']],
    [3, 'frascos', 'frascos', 'vacuna', [3, 'frascos']],
    [3, 'piezas', 'kg', 'alimento', [3, 'piezas']],
    // Producto que no está en la lista.
    [5, 'litros', null, null, [5, 'litros']],
    [4, 'costal_50', null, null, [200, 'kg']],
    [0, 'piezas', null, null, [0, 'piezas']],
    // Unidad desconocida.
    [5, 'tarimas', 'kg', 'alimento', null],
    [5, 'constructor', 'kg', 'alimento', null],
  ]

  it.each(casos)('%s %s de un producto en %s (%s) → %j', async (cantidad, unidad, unidadBase, categoria, esperado) => {
    const r = await base.db.query<{ cantidad: number | null; base: string | null }>(
      'select public.a_unidad_base($1::numeric, $2, $3, $4)::float8 as cantidad, public.base_de_unidad($2, $3, $4) as base',
      [cantidad, unidad, unidadBase, categoria],
    )
    expect(r.rows[0]).toEqual({ cantidad: esperado?.[0] ?? null, base: esperado?.[1] ?? null })
    const insumo = unidadBase ? { unidad_base: unidadBase, categoria: categoria! } : null
    expect(enUnidadBase(cantidad, unidad, insumo)).toEqual(esperado && { cantidad: esperado[0], base: esperado[1] })
  })

  it('kilos por unidad y convertir_a_kg', async () => {
    const campos = [{ id: 'kilos', tipo: 'calculado', formula: 'convertir_a_kg(cantidad, unidad)' }]
    for (const unidad of [...Object.keys(KG_POR_UNIDAD), 'litros', 'piezas', 'frascos', 'tarimas']) {
      expect(await uno('select public.kg_por_unidad($1)::float8 as r', [unidad]), unidad).toBe(KG_POR_UNIDAD[unidad] ?? null)
      const enBase = await uno<{ kilos: number | null }>('select public.calcular_campos_captura($1::jsonb, $2::jsonb) as r', [
        JSON.stringify(campos),
        JSON.stringify({ cantidad: 4, unidad }),
      ])
      expect(enBase.kilos, unidad).toBe(FUNCIONES_CALCULO.convertir_a_kg!([4, unidad]))
    }
    expect(FUNCIONES_CALCULO.convertir_a_kg!([4, 'costal_50'])).toBe(200)
    expect(FUNCIONES_CALCULO.convertir_a_kg!([7, 'litros'])).toBeNull()
  })
})

describe('el celular y el servidor reconocen el mismo producto', () => {
  it('la clave no distingue mayúsculas, acentos ni espacios; la ñ sí es otra letra', async () => {
    const textos = ['  Harina  de  PRUEBA ', 'MAÍZ', 'maiz', 'Caña', 'cana', 'CAÑA', 'Pingüino\u00a0ÀÊÖ', 'mai\u0301z', 'can\u0303a', 'a\tb\nc', '', '   ']
    for (const t of textos) expect(await uno('select public.clave_insumo($1) as r', [t]), JSON.stringify(t)).toBe(claveInsumo(t))
    expect(claveInsumo('  Harina  de  PRUEBA ')).toBe('harina de prueba')
    expect(claveInsumo('MAÍZ')).toBe(claveInsumo('maiz'))
    expect(claveInsumo('Caña')).not.toBe(claveInsumo('cana'))
    expect(claveInsumo('CAÑA')).toBe(claveInsumo('can\u0303a'))
  })

  it('primero el nombre y luego otro nombre activo; con dos iguales, el activo y luego el más antiguo', async () => {
    const id = (n: number) => `00000000-0000-4000-8000-0000000000${n}`
    await base.db.exec(`
      insert into public.insumos (id, nombre, categoria, unidad_base, activo) values
        ('${id(13)}', 'Polvo Uno', 'otro', 'kg', false), ('${id(12)}', 'Pólvo Uno', 'otro', 'kg', true), ('${id(11)}', 'Pólvo  Uno', 'otro', 'kg', true),
        ('${id(14)}', 'Retirado Dos', 'otro', 'kg', false);
      insert into public.insumos_nombres (nombre, insumo_id, activo) values
        ('Polvo uno', '${id(14)}', true), ('Molido Dos', '${id(14)}', true), ('Desligado', '${id(14)}', false);`)
    const insumos = (await base.db.query<{ f: Insumo }>('select to_jsonb(i) as f from public.insumos i order by random()')).rows.map((r) => r.f)
    const nombres = (await base.db.query<{ f: InsumoNombre }>('select to_jsonb(n) as f from public.insumos_nombres n')).rows.map((r) => r.f)
    for (const [texto, esperado] of [
      ['POLVO UNO', id(11)], ['molido  dos', id(14)], ['retirado dos', id(14)], ['desligado', null], ['No Existe', null], ['', null],
    ] as const) {
      expect(await uno('select public.insumo_de_nombre($1) as r', [texto]), texto).toBe(esperado)
      expect(buscarInsumo(texto, insumos, nombres)?.id ?? null, texto).toBe(esperado)
    }
  })
})

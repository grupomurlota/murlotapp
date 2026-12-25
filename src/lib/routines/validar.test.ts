// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { analizarFormula, aNumero, calcularCampos, conCalculados } from './calcular'
import { PLANTILLAS_FASE_1 } from './plantillasFase1'
import type { Plantilla, ValoresCaptura } from './tipos'
import { campoVisible, validarCaptura, validarPlantilla } from './validar'

function plantilla(codigo: string): Plantilla {
  const p = PLANTILLAS_FASE_1.find((x) => x.codigo === codigo)
  if (!p) throw new Error(`No existe ${codigo}`)
  return p
}

/** R-07 como se publicó la primera vez: lo que quedó capturado sin señal con ella se sigue revisando igual. */
const R07_V1: Plantilla = {
  ...plantilla('R-07'),
  version: 1,
  vigente: false,
  campos: [
    { id: 'parvada', etiqueta: 'Parvada', tipo: 'parvada', obligatorio: true },
    { id: 'tipo', etiqueta: 'Tipo de movimiento', tipo: 'opcion', obligatorio: true, opciones: [
      { valor: 'traslado', etiqueta: 'Traslado' },
      { valor: 'salida_cliente', etiqueta: 'Salida a cliente' },
      { valor: 'descarte', etiqueta: 'Descarte' },
      { valor: 'sexado', etiqueta: 'Sexado' },
    ] },
    { id: 'de_corral', etiqueta: 'De corral', tipo: 'area', obligatorio: true },
    { id: 'a_corral', etiqueta: 'A corral', tipo: 'area', obligatorio: true, visibleSi: { campo: 'tipo', igual: ['traslado', 'sexado'] } },
    { id: 'aves', etiqueta: 'Número de aves', tipo: 'entero', unidad: 'aves', min: 1, obligatorio: true },
    { id: 'cliente_granja', etiqueta: 'Cliente o granja', tipo: 'texto', obligatorio: true, visibleSi: { campo: 'tipo', igual: 'salida_cliente' } },
    { id: 'foto_salida', etiqueta: 'Foto de la salida', tipo: 'foto', obligatorio: true, visibleSi: { campo: 'tipo', igual: 'salida_cliente' } },
  ],
  validaciones: [
    { tipo: 'no_mayor_que', campo: 'aves', otro: 'contexto.aves_presentes', mensaje: 'Las aves que mueves no pueden ser más que las presentes en la parvada.' },
  ],
}

/** Bitácora de reproductoras completa y válida (números inventados). */
const R01_OK: ValoresCaptura = {
  parvada: 'p-rep-domi',
  hembras_presentes: 400,
  machos_presentes: 40,
  mortalidad_hembras: 1,
  mortalidad_machos: 0,
  alimento_tipo: 'reproductora',
  alimento_cantidad: 2,
  alimento_unidad: 'costal_25',
  alimento_como: 'pesado',
  agua_litros: 90,
  huevo_primera_incubable: 250,
  huevo_primera_no_incubable: 30,
  huevo_jumbo: 10,
  huevo_canica: 8,
  huevo_fragil: 4,
  huevo_deforme: 3,
  huevo_roto: 2,
  huevo_picado: 1,
}

describe('plantillas de fase 1', () => {
  it('son las 18 rutinas de fase 1 que aplican a Veranda o CDMX', () => {
    expect(PLANTILLAS_FASE_1.map((p) => p.codigo)).toEqual([
      'R-01', 'R-02', 'R-03', 'R-04', 'R-05', 'R-07', 'R-08', 'R-10',
      'R-14', 'R-15', 'R-16', 'R-17', 'R-19', 'R-20', 'R-21', 'R-24', 'R-26', 'R-27',
    ])
  })

  it.each(PLANTILLAS_FASE_1.map((p) => [p.codigo, p] as const))('%s pasa validarPlantilla', (_codigo, p) => {
    expect(validarPlantilla(p).errores).toEqual([])
  })

  it('caja chica (R-17) va a finanzas, también marcada en sus campos', () => {
    const p = plantilla('R-17')
    expect(p.destino).toBe('finanzas.movimientos_caja')
    expect(p.campos.find((c) => c.id === 'monto')?.destino).toBe('finanzas.movimientos_caja')
  })

  it('ninguna plantilla trae montos fijos (solo el campo de caja chica habla de dinero)', () => {
    const conDinero = PLANTILLAS_FASE_1.flatMap((p) => p.campos.filter((c) => c.unidad === 'MXN').map((c) => `${p.codigo}.${c.id}`))
    expect(conDinero).toEqual(['R-17.monto'])
    expect(plantilla('R-17').campos.find((c) => c.id === 'monto')?.max).toBeUndefined()
  })
})

describe('validarPlantilla rechaza estructuras malas', () => {
  const base = plantilla('R-01')

  it('id repetido, tipo desconocido y opciones vacías', () => {
    const mala = {
      ...base,
      campos: [
        ...base.campos,
        { id: 'hembras_presentes', etiqueta: 'Otra vez', tipo: 'entero' },
        { id: 'raro', etiqueta: 'Raro', tipo: 'color' },
        { id: 'sin_opciones', etiqueta: 'Sin opciones', tipo: 'opcion', opciones: [] },
      ],
    }
    const { valida, errores } = validarPlantilla(mala)
    expect(valida).toBe(false)
    expect(errores.join('\n')).toMatch(/id repetido/)
    expect(errores.join('\n')).toMatch(/tipo desconocido «color»/)
    expect(errores.join('\n')).toMatch(/necesita opciones/)
  })

  it('fórmula con función desconocida, campo inexistente o ciclo', () => {
    const mala = {
      ...base,
      campos: [
        ...base.campos,
        { id: 'c1', etiqueta: 'C1', tipo: 'calculado', formula: 'raiz(hembras_presentes)' },
        { id: 'c2', etiqueta: 'C2', tipo: 'calculado', formula: 'suma(no_existe)' },
        { id: 'c3', etiqueta: 'C3', tipo: 'calculado', formula: 'suma(c4)' },
        { id: 'c4', etiqueta: 'C4', tipo: 'calculado', formula: 'suma(c3)' },
        { id: 'c5', etiqueta: 'C5', tipo: 'calculado', formula: 'alert(1); suma(a)' },
      ],
    }
    const texto = validarPlantilla(mala).errores.join('\n')
    expect(texto).toMatch(/función desconocida «raiz»/)
    expect(texto).toMatch(/usa «no_existe»/)
    expect(texto).toMatch(/ciclo/)
    expect(texto).toMatch(/fórmula no válida/)
  })

  it('validaciones que apuntan a campos que no existen, centros y roles desconocidos', () => {
    const mala = {
      ...base,
      centros: ['VER', 'XYZ'],
      rolesCaptura: ['campo', 'jefe'],
      validaciones: [{ tipo: 'no_mayor_que', campo: 'mortalidad_hembras', otro: 'no_existe' }],
    }
    const texto = validarPlantilla(mala).errores.join('\n')
    expect(texto).toMatch(/centro desconocido «XYZ»/)
    expect(texto).toMatch(/rol desconocido «jefe»/)
    expect(texto).toMatch(/apunta a «no_existe»/)
  })

  it('foto obligatoria sin campo de foto obligatorio, y semanal sin días ni nota', () => {
    const mala = {
      ...base,
      foto: 'obligatoria',
      frecuencia: { tipo: 'semanal', dias: [] },
    }
    const texto = validarPlantilla(mala).errores.join('\n')
    expect(texto).toMatch(/foto es obligatoria/)
    expect(texto).toMatch(/semanal sin días/)
  })

  it('condiciones mal puestas en «si» y «obligatorioSi»', () => {
    const mala = {
      ...base,
      campos: [...base.campos, { id: 'extra', etiqueta: 'Extra', tipo: 'texto', obligatorioSi: { campo: 'no_existe', igual: 'x' } }],
      validaciones: [
        { tipo: 'rango', campo: 'agua_litros', min: 1, severidad: 'aviso', si: { campo: 'fantasma', igual: 'x' } },
        { tipo: 'no_mayor_que', campo: 'mortalidad_hembras', otro: 'hembras_presentes', si: { campo: 'alimento_tipo' } },
        { tipo: 'repite_ayer', campos: ['agua_litros'], si: { campo: 'alimento_tipo', igual: 'reproductora' } },
      ],
    }
    const texto = validarPlantilla(mala).errores.join('\n')
    expect(texto).toMatch(/«obligatorioSi» apunta a «no_existe»/)
    expect(texto).toMatch(/validación 1: «si» apunta a «fantasma»/)
    expect(texto).toMatch(/validación 2: «si» necesita «campo» e «igual»/)
    expect(texto).toMatch(/validación 3: «si» solo aplica a no_mayor_que y rango/)
  })

  it('«catalogo» solo en un texto y solo «insumos»', () => {
    const con = (campo: object) => validarPlantilla({ ...base, campos: [...base.campos, { id: 'extra', etiqueta: 'Extra', ...campo }] }).errores
    expect(con({ tipo: 'texto', catalogo: 'insumos' })).toEqual([])
    for (const malo of [{ tipo: 'texto', catalogo: 'clientes' }, { tipo: 'entero', catalogo: 'insumos' }]) expect(con(malo).join()).toMatch(/«catalogo» solo puede ser/)
  })

  it('«llenaLaApp» y «debeSerSi» solo como verdadero, y «debeSerSi» solo en un sí o no', () => {
    const con = (id: string, cambios: object) => {
      const r21 = plantilla('R-21')
      return validarPlantilla({ ...r21, campos: r21.campos.map((c) => (c.id === id ? { ...c, ...cambios } : c)) }).errores.join()
    }
    expect(con('datos_hasta', { llenaLaApp: false })).toMatch(/datos_hasta»: «llenaLaApp»/)
    expect(con('firma', { debeSerSi: false })).toMatch(/firma»: «debeSerSi»/)
    expect(con('comentario', { debeSerSi: true })).toMatch(/comentario»: «debeSerSi»/)
  })

  it('«recordar» solo en una opción: nunca en una cantidad', () => {
    const con = (cambios: object) => validarPlantilla({ ...base, campos: base.campos.map((c) => (c.id === 'alimento_cantidad' || c.id === 'alimento_como' ? { ...c, ...cambios } : c)) }).errores
    expect(con({ recordar: true }).join()).toMatch(/alimento_cantidad»: «recordar»/)
    expect(con({ recordar: undefined })).toEqual([])
  })

  it('no acepta algo que no es plantilla', () => {
    expect(validarPlantilla(null).valida).toBe(false)
    expect(validarPlantilla('R-01').valida).toBe(false)
  })
})

describe('calcular', () => {
  it('analiza fórmulas sin evaluar código', () => {
    expect(analizarFormula('porcentaje(total_huevo, hembras_presentes)')).toEqual({
      funcion: 'porcentaje',
      argumentos: [
        { tipo: 'campo', id: 'total_huevo' },
        { tipo: 'campo', id: 'hembras_presentes' },
      ],
    })
    expect(analizarFormula('suma(a, 2.5)')?.argumentos[1]).toEqual({ tipo: 'numero', valor: 2.5 })
    expect(analizarFormula('suma(a); borrar()')).toBeNull()
    expect(analizarFormula('suma(resta(a, b))')).toBeNull()
  })

  it('R-01: total de huevo y % de postura = total / hembras presentes × 100', () => {
    const c = calcularCampos(plantilla('R-01'), R01_OK)
    expect(c.total_huevo).toBe(308)
    expect(c.porcentaje_postura).toBe(77) // 308 / 400 × 100
    expect(c.alimento_kg).toBe(50) // 2 costales de 25 kg
    expect(c.porcentaje_incubable).toBe(81.2) // 250 / 308 × 100 con un decimal
  })

  it('% de postura con un decimal y nulo si no hay hembras', () => {
    expect(calcularCampos(plantilla('R-01'), { ...R01_OK, hembras_presentes: 380 }).porcentaje_postura).toBe(81.1)
    expect(calcularCampos(plantilla('R-01'), { ...R01_OK, hembras_presentes: 0 }).porcentaje_postura).toBeNull()
    expect(calcularCampos(plantilla('R-01'), { hembras_presentes: 400 }).porcentaje_postura).toBeNull()
  })

  it('aNumero lee la coma como separador de miles (es-MX) y el punto como decimal', () => {
    expect(aNumero('1,250')).toBe(1250)
    expect(aNumero('1,250.5')).toBe(1250.5)
    expect(aNumero('12,500,000')).toBe(12500000)
    expect(aNumero(' 3.25 ')).toBe(3.25)
    expect(aNumero('-1,000')).toBe(-1000)
    // Coma decimal solo si no hay punto y no son exactamente tres dígitos.
    expect(aNumero('12,5')).toBe(12.5)
    expect(aNumero('0,1234')).toBe(0.1234)
    // Ambiguos o mal escritos: no se adivinan.
    expect(aNumero('1234,567')).toBeNull()
    expect(aNumero('1,25.5')).toBeNull()
    expect(aNumero('1.250,5')).toBeNull()
    expect(aNumero('doce')).toBeNull()
    expect(aNumero('')).toBeNull()
  })

  it('«1,520» hembras es un entero válido y «1,250» kg no se lee como 1.25', () => {
    expect(validarCaptura(plantilla('R-01'), { ...R01_OK, hembras_presentes: '1,520' }).errores).toEqual([])
    expect(calcularCampos(plantilla('R-08'), { cantidad: '1,250', unidad: 'kg' }).cantidad_kg).toBe(1250)
  })

  it('acepta números escritos como texto, con coma decimal', () => {
    expect(calcularCampos(plantilla('R-08'), { cantidad: '3,5', unidad: 'bulto_20' }).cantidad_kg).toBe(70)
    expect(calcularCampos(plantilla('R-08'), { cantidad: 10, unidad: 'piezas' }).cantidad_kg).toBeNull()
  })

  it('R-04: % de nacimiento sobre lo que pasó a nacedora y, aparte, sobre lo ingresado', () => {
    const r04 = plantilla('R-04')
    const lote = { huevos_ingresados: 1000, huevos_a_nacedora: 900, nacidos_vivos: 720, nacidos_muertos: 20, no_nacidos: 100 }
    expect(calcularCampos(r04, lote)).toMatchObject({ porcentaje_nacimiento: 80, porcentaje_sobre_ingresados: 72, resultado_total: 840 })
    expect(calcularCampos(r04, { ...lote, huevos_a_nacedora: null })).toMatchObject({ porcentaje_nacimiento: null, porcentaje_sobre_ingresados: 72 })
  })

  it('R-16: merma', () => {
    const r16 = conCalculados(plantilla('R-16'), {
      huevo_primera: 900, huevo_jumbo: 40, huevo_segunda: 30, merma_rota: 15, merma_picada: 10, merma_fragil: 5,
    })
    expect(r16.merma).toBe(30)
    expect(r16.total_piezas).toBe(1000)
    expect(r16.porcentaje_merma).toBe(3)
  })

  it('R-14: kilómetros recorridos', () => {
    expect(calcularCampos(plantilla('R-14'), { km_inicial: 120500, km_final: 120740 }).km_recorridos).toBe(240)
  })
})

describe('validarCaptura', () => {
  it('una bitácora completa y coherente no tiene errores ni avisos', () => {
    const r = validarCaptura(plantilla('R-01'), R01_OK)
    expect(r.errores).toEqual([])
    expect(r.avisos).toEqual([])
    expect(r.calculados.porcentaje_postura).toBe(77)
  })

  it('mortalidad mayor que las presentes es error con mensaje claro', () => {
    const r = validarCaptura(plantilla('R-01'), { ...R01_OK, mortalidad_hembras: 401 })
    expect(r.errores).toContainEqual({ campo: 'mortalidad_hembras', mensaje: 'Las hembras muertas no pueden ser más que las presentes.' })
  })

  it('aviso si repite exactamente los números de ayer', () => {
    const r = validarCaptura(plantilla('R-01'), R01_OK, { ayer: { ...R01_OK } })
    expect(r.errores).toEqual([])
    expect(r.avisos).toContainEqual({ campo: 'hembras_presentes', mensaje: 'Estos números son iguales a los de ayer. ¿Los revisaste?' })
  })

  it.each(['R-01', 'R-02'])('%s: el agua puede ir vacía, y decir cómo se sacó el alimento es obligatorio', (codigo) => {
    const completa = { ...R01_OK, mortalidad: 1, alimento_etapa: 'crecimiento', comportamiento: 'normal' }
    expect(validarCaptura(plantilla(codigo), { ...completa, agua_litros: '' }).errores).toEqual([])
    expect(validarCaptura(plantilla(codigo), { ...completa, alimento_como: null }).errores).toEqual([{ campo: 'alimento_como', mensaje: 'Elige «¿Cómo sacaste la cantidad?».' }])
    expect(calcularCampos(plantilla(codigo), { ...completa, alimento_unidad: 'costal_40' }).alimento_kg).toBe(80)
    // Sin agua en los dos días, los demás números iguales siguen avisando.
    const sinAgua = { ...completa, agua_litros: null }
    expect(validarCaptura(plantilla(codigo), sinAgua, { ayer: sinAgua }).avisos).toHaveLength(1)
  })

  it('no avisa si algún número cambió o si no hay captura de ayer', () => {
    expect(validarCaptura(plantilla('R-01'), R01_OK, { ayer: { ...R01_OK, mortalidad_hembras: 2 } }).avisos).toEqual([])
    expect(validarCaptura(plantilla('R-01'), R01_OK, {}).avisos).toEqual([])
  })

  it('pide los obligatorios con mensajes de «tú»', () => {
    const r = validarCaptura(plantilla('R-01'), {})
    expect(r.errores).toContainEqual({ campo: 'hembras_presentes', mensaje: 'Escribe «Hembras presentes».' })
    expect(r.errores).toContainEqual({ campo: 'alimento_tipo', mensaje: 'Elige «Tipo de alimento».' })
    expect(r.errores.find((e) => e.campo === 'observaciones')).toBeUndefined()
    expect(r.errores.find((e) => e.campo === 'total_huevo')).toBeUndefined()
  })

  it('revisa tipos y límites duros', () => {
    const r = validarCaptura(plantilla('R-01'), { ...R01_OK, hembras_presentes: 10.5, machos_presentes: -1, alimento_unidad: 'toneladas' })
    expect(r.errores).toContainEqual({ campo: 'hembras_presentes', mensaje: '«Hembras presentes» debe ser un número entero, sin decimales.' })
    expect(r.errores).toContainEqual({ campo: 'machos_presentes', mensaje: '«Machos presentes» no puede ser menor que 0 aves.' })
    expect(r.errores).toContainEqual({ campo: 'alimento_unidad', mensaje: 'Elige una opción de la lista en «Unidad del alimento».' })
  })

  it('avisa (sin bloquear) si la postura pasa de 100 %', () => {
    const r = validarCaptura(plantilla('R-01'), { ...R01_OK, hembras_presentes: 200, mortalidad_hembras: 0 })
    expect(r.errores).toEqual([])
    expect(r.avisos.map((a) => a.campo)).toContain('porcentaje_postura')
  })

  it('usa datos de la app (contexto): aves que se mueven contra las presentes', () => {
    const r07 = R07_V1
    const valores = { parvada: 'p1', tipo: 'descarte', de_corral: 'a1', aves: 600 }
    expect(validarCaptura(r07, valores, { referencias: { aves_presentes: 500 } }).errores).toContainEqual({
      campo: 'aves',
      mensaje: 'Las aves que mueves no pueden ser más que las presentes en la parvada.',
    })
    // Sin el dato de la app no se puede revisar: no hay error.
    expect(validarCaptura(r07, valores).errores).toEqual([])
  })

  it('kilometraje: el final no baja del inicial ni el inicial del último registrado', () => {
    const r14 = plantilla('R-14')
    const base = { vehiculo: 'Unidad 1', chofer: 'Chofer de prueba', km_inicial: 1000, combustible: '2', destino: 'CEDIS', foto_odometro: 'f1' }
    expect(validarCaptura(r14, { ...base, km_final: 900 }).errores.map((e) => e.mensaje)).toContain(
      'El kilometraje final no puede ser menor que el inicial.',
    )
    expect(validarCaptura(r14, base, { referencias: { km_anterior: 1200 } }).errores.map((e) => e.mensaje)).toContain(
      'El kilometraje no puede ser menor que el último registrado de este vehículo.',
    )
    expect(validarCaptura(r14, base, { referencias: { km_anterior: 950 } }).errores).toEqual([])
  })

  it('campos condicionales: la foto y el cliente solo se exigen en salida a cliente', () => {
    const r07 = R07_V1
    const traslado = { parvada: 'p1', tipo: 'traslado', de_corral: 'a1', a_corral: 'a2', aves: 10 }
    expect(validarCaptura(r07, traslado).errores).toEqual([])
    const salida = { parvada: 'p1', tipo: 'salida_cliente', de_corral: 'a1', aves: 10 }
    const campos = validarCaptura(r07, salida).errores.map((e) => e.campo)
    expect(campos).toEqual(['cliente_granja', 'foto_salida'])
    const aCorral = r07.campos.find((c) => c.id === 'a_corral')
    expect(aCorral && campoVisible(r07, aCorral, salida)).toBe(false)
  })

  it('suma de ingredientes igual al total (validación suma_igual)', () => {
    const lote: Plantilla = {
      ...plantilla('R-24'),
      codigo: 'R-09',
      nombre: 'Lote de alimento elaborado (prueba)',
      campos: [
        { id: 'maiz', etiqueta: 'Maíz', tipo: 'decimal', unidad: 'kg', min: 0 },
        { id: 'soya', etiqueta: 'Pasta de soya', tipo: 'decimal', unidad: 'kg', min: 0 },
        { id: 'calcio', etiqueta: 'Calcio', tipo: 'decimal', unidad: 'kg', min: 0 },
        { id: 'total', etiqueta: 'Total producido', tipo: 'decimal', unidad: 'kg', min: 0, obligatorio: true },
      ],
      validaciones: [{ tipo: 'suma_igual', campos: ['maiz', 'soya', 'calcio'], total: 'total' }],
    }
    expect(validarPlantilla(lote).errores).toEqual([])
    expect(validarCaptura(lote, { maiz: 600, soya: 300, calcio: 100, total: 1000 }).errores).toEqual([])
    const r = validarCaptura(lote, { maiz: 600, soya: 300, calcio: 90, total: 1000 })
    expect(r.errores).toHaveLength(1)
    expect(r.errores[0].campo).toBe('total')
    expect(r.errores[0].mensaje).toMatch(/La suma \(990\) no es igual a «Total producido» \(1,000\)/)
  })

  it('lista de opciones y booleano', () => {
    const r19 = plantilla('R-19')
    expect(validarCaptura(r19, { hora: '16:15', revision: ['agua', 'luz'] }).errores).toEqual([])
    expect(validarCaptura(r19, { hora: '25:00', revision: ['agua', 'wifi'] }).errores.map((e) => e.campo)).toEqual([
      'hora',
      'revision',
    ])
  })

  it('informe semanal: el motivo solo si faltaron rutinas, y un «No» no es firma', () => {
    const errores = (valores: ValoresCaptura) => validarCaptura(plantilla('R-21'), valores).errores
    expect(errores({}).map((e) => e.campo)).toEqual(['faltaron_rutinas', 'firma'])
    const faltaron = { faltaron_rutinas: 'si', rutinas_faltantes: 3, firma: true }
    expect(errores(faltaron).map((e) => e.campo)).toEqual(['motivo_faltantes'])
    expect(errores({ ...faltaron, motivo_faltantes: 'Se fue la luz' })).toEqual([])
    expect(errores({ faltaron_rutinas: 'no', firma: true })).toEqual([])
    expect(errores({ faltaron_rutinas: 'no', firma: false })).toEqual([{ campo: 'firma', mensaje: 'Para firmar, elige Sí.' }])
  })
})

describe('limpieza, incubación y vacunas aplazadas', () => {
  const campos = (codigo: string, valores: ValoresCaptura) => validarCaptura(plantilla(codigo), valores).errores.map((e) => e.campo)

  it('limpieza: «otro» pide decir cuál y el producto es opcional; las dos fotos, no', () => {
    const limpieza = { area: 'a1', tipo: 'otro', foto_antes: 'f1', foto_despues: 'f2' }
    expect(campos('R-10', limpieza)).toEqual(['tipo_otro'])
    expect(campos('R-10', { ...limpieza, tipo_otro: 'Lavado de cortinas' })).toEqual([])
    expect(campos('R-10', { ...limpieza, tipo: 'encalado' })).toEqual([])
    expect(campos('R-10', { area: 'a1', tipo: 'encalado' })).toEqual(['foto_antes', 'foto_despues'])
  })

  it('incubación: pasar más huevos que los ingresados es aviso; descartar más o sexar de más, error', () => {
    const lote = { incubadora: 'a1', fecha_ingreso: '2026-03-05', hora_ingreso: '08:00', huevos_ingresados: 1000, linea: 'domi' }
    const con = (valores: ValoresCaptura) => {
      const { errores, avisos } = validarCaptura(plantilla('R-04'), { ...lote, ...valores })
      return { errores: errores.map((e) => e.campo), avisos: avisos.map((a) => a.campo) }
    }
    expect(con({ huevos_a_nacedora: 900 })).toEqual({ errores: [], avisos: [] })
    expect(con({ huevos_a_nacedora: 1010 })).toEqual({ errores: [], avisos: ['huevos_a_nacedora'] })
    expect(con({ huevos_a_nacedora: 900, nacidos_vivos: 850, nacidos_muertos: 60 })).toEqual({ errores: [], avisos: ['resultado_total'] })
    expect(con({ descartados: 1001 })).toEqual({ errores: ['descartados'], avisos: [] })
    expect(con({ nacidos_vivos: 700, hembras: 400, machos: 301 })).toEqual({ errores: ['sexados'], avisos: [] })
  })

  it('vacuna: aplazar pide nueva fecha y motivo; decir que ya se aplicó, la fecha', () => {
    const dosis = { parvada: 'p1', vacuna: 'viruela', semana_plan: 8 }
    expect(campos('R-27', dosis)).toEqual(['decision'])
    expect(campos('R-27', { ...dosis, decision: 'aplazada' })).toEqual(['nueva_fecha', 'motivo'])
    expect(campos('R-27', { ...dosis, decision: 'aplazada', nueva_fecha: '2026-03-20', motivo: 'falta_biologico' })).toEqual([])
    expect(campos('R-27', { ...dosis, decision: 'ya_aplicada' })).toEqual(['fecha_aplicacion'])
    expect(campos('R-27', { ...dosis, decision: 'ya_aplicada', fecha_aplicacion: '2026-02-02' })).toEqual([])
    const el20 = (valores: ValoresCaptura) => validarCaptura(plantilla('R-27'), { ...dosis, ...valores }, { fecha: '2026-03-20' }).errores.map((e) => e.campo)
    expect(el20({ decision: 'aplazada', nueva_fecha: '2026-03-20', motivo: 'clima' })).toEqual([])
    expect(el20({ decision: 'aplazada', nueva_fecha: '2025-03-27', motivo: 'clima' })).toEqual(['nueva_fecha'])
    // La base aplaza a lo más 180 días.
    expect(el20({ decision: 'aplazada', nueva_fecha: '2026-09-16', motivo: 'clima' })).toEqual([])
    expect(el20({ decision: 'aplazada', nueva_fecha: '2026-09-17', motivo: 'clima' })).toEqual(['nueva_fecha'])
    expect(el20({ decision: 'ya_aplicada', fecha_aplicacion: '2026-03-20' })).toEqual([])
    expect(el20({ decision: 'ya_aplicada', fecha_aplicacion: '2026-03-21' })).toEqual(['fecha_aplicacion'])
    expect(campos('R-27', { ...dosis, semana_plan: 121, decision: 'ya_aplicada', fecha_aplicacion: '2026-02-02' })).toEqual(['semana_plan'])
  })
})

describe('movimientos de parvada y vacunas contra las aves que calcula la app', () => {
  const r07 = plantilla('R-07')
  const MENOS_AVES = 'La app calcula menos aves. Si contaste bien, sigue; después registra un conteo.'
  const de = (tipo: string, valores: ValoresCaptura): ValoresCaptura => ({ parvada: 'p1', tipo, ...valores })

  it('700 vacunadas de 560 es aviso', () => {
    const vacuna = { parvada: 'p1', vacuna: 'gumboro', via: 'agua', frascos: 1, lote_biologico: 'LOTE-DEMO-1', aves_vacunadas: 700, foto_frasco: 'f1' }
    const r = validarCaptura(plantilla('R-05'), vacuna, { referencias: { aves_presentes: 560 } })
    expect(r.errores).toEqual([])
    expect(r.avisos).toEqual([{ campo: 'aves_vacunadas', mensaje: MENOS_AVES }])
  })

  it('un conteo de 0 y 0 es válido', () => {
    expect(validarCaptura(r07, de('conteo', { hembras: 0, machos: 0 })).errores).toEqual([])
  })

  it('un conteo de 104 con 100 en la app no da error ni aviso', () => {
    const r = validarCaptura(r07, de('conteo', { hembras: 104, machos: 0 }), { referencias: { aves_presentes: 100, hembras_actuales: 100, machos_actuales: 0 } })
    expect(r.errores).toEqual([])
    expect(r.avisos).toEqual([])
    expect(r.calculados.aves).toBe(104)
  })

  it('una salida de 12 machos con hembras vacío es error, y con 0 pasa', () => {
    const salida = de('salida_cliente', { de_corral: 'a1', machos: 12, cliente_granja: 'Granja inventada', foto_salida: 'f1' })
    expect(validarCaptura(r07, salida).errores.map((e) => e.campo)).toEqual(['hembras'])
    const conCero = validarCaptura(r07, { ...salida, hembras: 0 }, { referencias: { hembras_actuales: 300, machos_actuales: 40 } })
    expect(conCero).toMatchObject({ errores: [], avisos: [], calculados: { aves: 12 } })
  })

  it('una entrada de 80 no se compara con las presentes', () => {
    const r = validarCaptura(r07, de('entrada', { hembras: 80, machos: 0 }), { referencias: { aves_presentes: 20, hembras_actuales: 20, machos_actuales: 0 } })
    expect(r).toMatchObject({ errores: [], avisos: [] })
  })

  it('cierre sin motivo es error, y en un conteo el motivo es opcional', () => {
    expect(validarCaptura(r07, de('cierre', {})).errores.map((e) => e.campo)).toEqual(['motivo'])
    expect(validarCaptura(r07, de('cierre', { motivo: 'Vendida' })).errores).toEqual([])
  })

  it('la fecha del movimiento no puede ser posterior al día de la captura', () => {
    const con = (fecha_movimiento: string | null) =>
      validarCaptura(r07, de('conteo', { hembras: 5, machos: 0, fecha_movimiento }), { fecha: '2026-05-10' }).errores
    expect(con('2026-05-11')).toEqual([
      { campo: 'fecha_movimiento', mensaje: 'El movimiento no puede tener una fecha posterior a la de esta captura. Si fue el mismo día, deja la fecha vacía.' },
    ])
    for (const bien of ['2026-05-10', '2026-04-30', '', null]) expect(con(bien), String(bien)).toEqual([])
    // Sin saber el día de la captura no se revisa.
    expect(validarCaptura(r07, de('conteo', { hembras: 5, machos: 0, fecha_movimiento: '2026-05-11' })).errores).toEqual([])
  })

  it('una regla que compara fechas necesita dos fechas y su mensaje', () => {
    const con = (regla: Record<string, unknown>) =>
      validarPlantilla({ ...r07, validaciones: [{ tipo: 'no_mayor_que', campo: 'fecha_movimiento', otro: 'contexto.fecha', mensaje: 'Revisa la fecha.', ...regla }] }).valida
    expect(con({})).toBe(true)
    expect(con({ otro: 'hembras' })).toBe(false)
    expect(con({ campo: 'hembras' })).toBe(false)
    expect(con({ mensaje: undefined })).toBe(false)
  })

  it.each(['separar', 'juntar', 'salida_cliente', 'salida_centro', 'descarte'])('%s: más aves que las calculadas es aviso por sexo, y cero aves es error', (tipo) => {
    const valores = de(tipo, {
      parvada_destino: 'p2', de_corral: 'a1', a_corral: 'a2', cliente_granja: 'Granja inventada', foto_salida: 'f1', centro_destino: 'c2',
    })
    const referencias = { hembras_actuales: 30, machos_actuales: 4 }
    const demas = validarCaptura(r07, { ...valores, hembras: 31, machos: 5 }, { referencias })
    expect(demas.errores).toEqual([])
    expect(demas.avisos).toEqual([{ campo: 'hembras', mensaje: MENOS_AVES }, { campo: 'machos', mensaje: MENOS_AVES }])
    expect(validarCaptura(r07, { ...valores, hembras: 0, machos: 0 }, { referencias }).errores.map((e) => e.campo)).toEqual(['aves'])
  })

  it('mover toda la parvada no pide números, solo los corrales', () => {
    expect(validarCaptura(r07, de('traslado', {})).errores.map((e) => e.campo)).toEqual(['de_corral', 'a_corral'])
  })

  it('salida a otro centro pide el centro', () => {
    const r = validarCaptura(r07, de('salida_centro', { de_corral: 'a1', hembras: 5, machos: 0 }))
    expect(r.errores).toEqual([{ campo: 'centro_destino', mensaje: 'Elige «Centro al que van».' }])
  })
})

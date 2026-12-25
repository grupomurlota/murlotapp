/**
 * Casos compartidos del libro de aves: la misma historia debe dar las mismas aves en la base
 * (libro_aves, v_aves_parvada) y en cualquier otra parte que las calcule.
 *
 * Solo datos, sin base ni librerías. TODO INVENTADO: parvadas, fechas y cantidades.
 *
 * Cómo leer un caso:
 * - `parvadas`: las aves con las que empieza cada una. Si el id de una parvada es también el de
 *   una captura, esa captura (una separación) la crea: antes de ella no existe.
 * - `pasos`: las capturas en el orden en que LLEGAN, que no siempre es el orden en que cuentan.
 *   `despues` es lo que debe verse justo al recibir esa captura.
 * - `final`: lo que debe verse con todas recibidas.
 * - Lo esperado usa los nombres de las columnas de v_aves_parvada; solo trae lo que el caso prueba.
 */

export interface ParvadaDeCaso {
  id: string
  codigo: string
  hembras: number
  machos: number
  /** Parvada de la que se separó. */
  origenId: string | null
}

export interface CapturaDeCaso {
  id: string
  codigo: 'R-01' | 'R-02' | 'R-07'
  /** Día operativo, AAAA-MM-DD. */
  fecha: string
  /** Hora del celular, ISO con zona. */
  capturadoEn: string
  parvadaId: string
  datos: Record<string, unknown>
}

export interface AvesEsperadas {
  hembras_actuales: number
  machos_actuales: number
  mortalidad_hembras_acumulada: number
  mortalidad_machos_acumulada: number
  salidas_acumuladas: number
  entradas_acumuladas: number
  traspasos_acumulados: number
  aves_alojadas: number
  porcentaje_mortalidad_acumulada: number
  ultimo_conteo_fecha: string | null
  ultimo_conteo_diferencia: number | null
  sin_cuadrar: number
  saldo_hembras: number
  saldo_machos: number
}

/** Por id de parvada. */
export type Esperado = Record<string, Partial<AvesEsperadas>>

export interface PasoDeCaso {
  captura: CapturaDeCaso
  despues?: Esperado
}

export interface CasoAves {
  nombre: string
  /** false: alguna captura llega después de otra que cuenta más tarde (se atrasó o es la bitácora del día). */
  enOrden: boolean
  parvadas: ParvadaDeCaso[]
  pasos: PasoDeCaso[]
  final: Esperado
}

/** Ids fijos y distintos en cada caso, para poder guardar todos en la misma base. */
function idsDe(caso: number) {
  const id = (n: number) => `ca500000-0000-4000-8000-${String(caso).padStart(4, '0')}${String(n).padStart(8, '0')}`
  return { P: id(1), Q: id(2), captura: (n: number) => id(100 + n) }
}

function parvada(id: string, codigo: string, hembras: number, machos: number, origenId: string | null = null): ParvadaDeCaso {
  return { id, codigo, hembras, machos, origenId }
}

function captura(id: string, codigo: CapturaDeCaso['codigo'], parvadaId: string, fecha: string, hora: string, datos: Record<string, unknown>): CapturaDeCaso {
  return { id, codigo, fecha, capturadoEn: `${fecha}T${hora}:00-06:00`, parvadaId, datos: { parvada: parvadaId, ...datos } }
}

function casoSalida(): CasoAves {
  const { P, captura: c } = idsDe(1)
  return {
    nombre: 'A salida: mueren 3 y 1, salen 40 y 5',
    enOrden: true,
    parvadas: [parvada(P, 'CASO-A-P', 520, 50)],
    pasos: [
      { captura: captura(c(1), 'R-01', P, '2026-05-10', '17:00', { mortalidad_hembras: 3, mortalidad_machos: 1 }) },
      { captura: captura(c(2), 'R-07', P, '2026-05-10', '18:00', { tipo: 'salida_cliente', hembras: 40, machos: 5 }) },
    ],
    final: {
      [P]: {
        hembras_actuales: 477, machos_actuales: 44, mortalidad_hembras_acumulada: 3, mortalidad_machos_acumulada: 1,
        salidas_acumuladas: 45, entradas_acumuladas: 0, traspasos_acumulados: 0, aves_alojadas: 570,
        porcentaje_mortalidad_acumulada: 0.7, ultimo_conteo_fecha: null, ultimo_conteo_diferencia: null, sin_cuadrar: 0,
      },
    },
  }
}

function casoConteo(): CasoAves {
  const { P, captura: c } = idsDe(2)
  return {
    nombre: 'B conteo: una bitácora de antes del conteo llega al final',
    enOrden: false,
    parvadas: [parvada(P, 'CASO-B-P', 520, 50)],
    pasos: [
      { captura: captura(c(1), 'R-01', P, '2026-05-10', '17:00', { mortalidad_hembras: 3, mortalidad_machos: 1 }) },
      { captura: captura(c(2), 'R-07', P, '2026-05-10', '18:00', { tipo: 'salida_cliente', hembras: 40, machos: 5 }) },
      {
        captura: captura(c(3), 'R-07', P, '2026-05-12', '09:00', { tipo: 'conteo', hembras: 480, machos: 44 }),
        despues: { [P]: { hembras_actuales: 480, machos_actuales: 44, ultimo_conteo_fecha: '2026-05-12', ultimo_conteo_diferencia: 3 } },
      },
      {
        captura: captura(c(4), 'R-01', P, '2026-05-13', '17:00', { mortalidad_hembras: 2, mortalidad_machos: 0 }),
        despues: { [P]: { hembras_actuales: 478, machos_actuales: 44, ultimo_conteo_diferencia: 3, mortalidad_hembras_acumulada: 5 } },
      },
      { captura: captura(c(5), 'R-01', P, '2026-05-11', '17:00', { mortalidad_hembras: 4, mortalidad_machos: 0 }) },
    ],
    final: {
      [P]: {
        hembras_actuales: 478, machos_actuales: 44, mortalidad_hembras_acumulada: 9, mortalidad_machos_acumulada: 1,
        aves_alojadas: 570, porcentaje_mortalidad_acumulada: 1.8, ultimo_conteo_fecha: '2026-05-12',
        ultimo_conteo_diferencia: 7, sin_cuadrar: 0,
      },
    },
  }
}

/** Historia de C, que también es el principio de D y E. La parvada nueva (N) lleva el id de su separación. */
function separacion(caso: number, letra: string) {
  const { P, Q, captura: c } = idsDe(caso)
  const N = c(1)
  const parvadas = [parvada(P, `CASO-${letra}-P`, 500, 50), parvada(N, `CASO-${letra}-N`, 200, 20, P)]
  const pasos: PasoDeCaso[] = [
    {
      captura: captura(N, 'R-07', P, '2026-05-10', '09:00', { tipo: 'separar', hembras: 200, machos: 20 }),
      despues: {
        [P]: { hembras_actuales: 300, machos_actuales: 30, traspasos_acumulados: 220, salidas_acumuladas: 0, aves_alojadas: 550 },
        [N]: { hembras_actuales: 200, machos_actuales: 20, aves_alojadas: 220 },
      },
    },
    { captura: captura(c(2), 'R-01', N, '2026-05-11', '17:00', { mortalidad_hembras: 4, mortalidad_machos: 0 }) },
  ]
  return { P, N, Q, c, parvadas, pasos }
}

function casoSeparar(): CasoAves {
  const { P, N, parvadas, pasos } = separacion(3, 'C')
  return {
    nombre: 'C separar: 200 y 20 pasan a una parvada nueva',
    enOrden: true,
    parvadas,
    pasos,
    final: {
      [P]: { hembras_actuales: 300, machos_actuales: 30, aves_alojadas: 550, porcentaje_mortalidad_acumulada: 0 },
      [N]: { hembras_actuales: 196, machos_actuales: 20, aves_alojadas: 220, porcentaje_mortalidad_acumulada: 1.8 },
    },
  }
}

function casoJuntar(): CasoAves {
  const { P, N, Q, c, parvadas, pasos } = separacion(4, 'D')
  return {
    nombre: 'D juntar: la parvada nueva se junta completa en otra',
    enOrden: true,
    parvadas: [...parvadas, parvada(Q, 'CASO-D-Q', 110, 0)],
    pasos: [
      ...pasos,
      { captura: captura(c(3), 'R-07', N, '2026-05-12', '10:00', { tipo: 'juntar', parvada_destino: Q, hembras: 196, machos: 20 }) },
    ],
    final: {
      [P]: { hembras_actuales: 300, machos_actuales: 30, aves_alojadas: 550 },
      [N]: { hembras_actuales: 0, machos_actuales: 0, traspasos_acumulados: 216, entradas_acumuladas: 0, aves_alojadas: 220, sin_cuadrar: 0 },
      [Q]: { hembras_actuales: 306, machos_actuales: 20, entradas_acumuladas: 216, traspasos_acumulados: 0, aves_alojadas: 326 },
    },
  }
}

function casoRegreso(): CasoAves {
  const { P, N, c, parvadas, pasos } = separacion(5, 'E')
  return {
    nombre: 'E regreso: la parvada nueva regresa completa a la de origen',
    enOrden: true,
    parvadas,
    pasos: [
      ...pasos,
      { captura: captura(c(3), 'R-07', N, '2026-05-12', '10:00', { tipo: 'juntar', parvada_destino: P, hembras: 196, machos: 20 }) },
    ],
    final: {
      // Las que regresan ya estaban contadas como alojadas en la de origen.
      [P]: { hembras_actuales: 496, machos_actuales: 50, entradas_acumuladas: 216, traspasos_acumulados: 220, aves_alojadas: 550 },
      [N]: { hembras_actuales: 0, machos_actuales: 0, aves_alojadas: 220 },
    },
  }
}

function casoRegresoConAjenas(): CasoAves {
  const { P, N, c, parvadas, pasos } = separacion(15, 'O')
  return {
    nombre: 'O regreso con ajenas: a la parvada nueva le entraron 100 de fuera antes de regresar',
    enOrden: true,
    parvadas,
    pasos: [
      ...pasos,
      { captura: captura(c(3), 'R-07', N, '2026-05-12', '09:00', { tipo: 'entrada', hembras: 100, machos: 0 }) },
      { captura: captura(c(4), 'R-07', N, '2026-05-12', '10:00', { tipo: 'juntar', parvada_destino: P, hembras: 296, machos: 20 }) },
    ],
    final: {
      // Salieron 220 y regresan 316: 96 son nuevas aquí.
      [P]: { hembras_actuales: 596, machos_actuales: 50, entradas_acumuladas: 316, traspasos_acumulados: 220, aves_alojadas: 646 },
      [N]: { hembras_actuales: 0, machos_actuales: 0, aves_alojadas: 320 },
    },
  }
}

function casoFaltan(): CasoAves {
  const { P, captura: c } = idsDe(6)
  return {
    nombre: 'F faltan: se descartan más aves de las que había',
    enOrden: true,
    parvadas: [parvada(P, 'CASO-F-P', 30, 0)],
    pasos: [
      {
        captura: captura(c(1), 'R-07', P, '2026-05-10', '09:00', { tipo: 'descarte', hembras: 35, machos: 0 }),
        despues: { [P]: { hembras_actuales: 0, machos_actuales: 0, sin_cuadrar: 5, saldo_hembras: -5, saldo_machos: 0, salidas_acumuladas: 35 } },
      },
      { captura: captura(c(2), 'R-07', P, '2026-05-11', '09:00', { tipo: 'conteo', hembras: 28, machos: 0 }) },
    ],
    final: { [P]: { hembras_actuales: 28, machos_actuales: 0, sin_cuadrar: 0, saldo_hembras: 28, ultimo_conteo_diferencia: 28 } },
  }
}

function casoVersion1(): CasoAves {
  const { P, captura: c } = idsDe(7)
  return {
    nombre: 'G versión 1: un descarte sin sexo se resta de las hembras',
    enOrden: true,
    parvadas: [parvada(P, 'CASO-G-P', 100, 0)],
    pasos: [{ captura: captura(c(1), 'R-07', P, '2026-05-10', '09:00', { tipo: 'descarte', aves: 12 }) }],
    final: { [P]: { hembras_actuales: 88, machos_actuales: 0, salidas_acumuladas: 12 } },
  }
}

function casoAnulado(): CasoAves {
  const { P, captura: c } = idsDe(8)
  return {
    nombre: 'H anulado: una salida anulada no cuenta',
    enOrden: true,
    parvadas: [parvada(P, 'CASO-H-P', 100, 0)],
    pasos: [
      {
        captura: captura(c(1), 'R-07', P, '2026-05-10', '09:00', {
          tipo: 'salida_cliente', hembras: 30, machos: 0, anulado: true, motivo_anulacion: 'Se registró por error',
        }),
      },
    ],
    final: { [P]: { hembras_actuales: 100, machos_actuales: 0, salidas_acumuladas: 0, aves_alojadas: 100 } },
  }
}

function casoCierre(): CasoAves {
  const { P, captura: c } = idsDe(9)
  return {
    nombre: 'I cierre: faltaban 3 aves al cerrar',
    enOrden: true,
    parvadas: [parvada(P, 'CASO-I-P', 100, 0)],
    pasos: [
      { captura: captura(c(1), 'R-07', P, '2026-05-10', '09:00', { tipo: 'salida_cliente', hembras: 97, machos: 0 }) },
      { captura: captura(c(2), 'R-07', P, '2026-05-10', '12:00', { tipo: 'cierre', motivo: 'Salieron todas' }) },
    ],
    final: {
      [P]: { hembras_actuales: 0, machos_actuales: 0, ultimo_conteo_fecha: '2026-05-10', ultimo_conteo_diferencia: -3, sin_cuadrar: 0 },
    },
  }
}

function casoMachos(): CasoAves {
  const { P, captura: c } = idsDe(10)
  return {
    nombre: 'J machos: el faltante de un sexo se descuenta de la siguiente entrada',
    enOrden: true,
    parvadas: [parvada(P, 'CASO-J-P', 300, 40)],
    pasos: [
      {
        captura: captura(c(1), 'R-07', P, '2026-05-10', '09:00', { tipo: 'salida_centro', hembras: 0, machos: 12 }),
        despues: { [P]: { hembras_actuales: 300, machos_actuales: 28, salidas_acumuladas: 12 } },
      },
      {
        captura: captura(c(2), 'R-07', P, '2026-05-11', '09:00', { tipo: 'conteo', hembras: 301, machos: 30 }),
        despues: { [P]: { hembras_actuales: 301, machos_actuales: 30, ultimo_conteo_diferencia: 3 } },
      },
      { captura: captura(c(3), 'R-01', P, '2026-05-12', '17:00', { mortalidad_hembras: 1, mortalidad_machos: 1 }) },
      {
        captura: captura(c(4), 'R-07', P, '2026-05-13', '09:00', { tipo: 'descarte', hembras: 0, machos: 35 }),
        despues: { [P]: { hembras_actuales: 300, machos_actuales: 0, sin_cuadrar: 6, saldo_hembras: 300, saldo_machos: -6 } },
      },
      { captura: captura(c(5), 'R-07', P, '2026-05-14', '09:00', { tipo: 'entrada', hembras: 0, machos: 10 }) },
    ],
    final: {
      [P]: {
        hembras_actuales: 300, machos_actuales: 4, sin_cuadrar: 0, saldo_machos: 4, ultimo_conteo_diferencia: 3,
        entradas_acumuladas: 10, salidas_acumuladas: 47, aves_alojadas: 350, porcentaje_mortalidad_acumulada: 0.6,
      },
    },
  }
}

function casoMismoDia(bitacoraPrimero: boolean): CasoAves {
  const { P, captura: c } = idsDe(bitacoraPrimero ? 12 : 11)
  const conteo: PasoDeCaso = {
    captura: captura(c(1), 'R-07', P, '2026-05-10', '08:00', { tipo: 'conteo', hembras: 98, machos: 0 }),
  }
  const bitacora: PasoDeCaso = {
    captura: captura(c(2), 'R-02', P, '2026-05-10', '17:00', { mortalidad: 2 }),
  }
  return {
    nombre: `K mismo día: las muertas de la bitácora no bajan otra vez lo contado (${bitacoraPrimero ? 'llega primero la bitácora' : 'llega primero el conteo'})`,
    enOrden: bitacoraPrimero,
    parvadas: [parvada(P, bitacoraPrimero ? 'CASO-K2-P' : 'CASO-K1-P', 100, 0)],
    pasos: bitacoraPrimero ? [bitacora, conteo] : [conteo, bitacora],
    final: {
      [P]: {
        hembras_actuales: 98, machos_actuales: 0, ultimo_conteo_diferencia: 0,
        mortalidad_hembras_acumulada: 2, porcentaje_mortalidad_acumulada: 2, sin_cuadrar: 0,
      },
    },
  }
}

function casoMortalidadImposible(): CasoAves {
  const { P, captura: c } = idsDe(13)
  return {
    nombre: 'L mortalidad imposible: negativa o de más de un millón cuenta como 0',
    enOrden: true,
    parvadas: [parvada(P, 'CASO-L-P', 100, 10)],
    pasos: [
      { captura: captura(c(1), 'R-02', P, '2026-05-10', '17:00', { mortalidad: 99_999_999_999 }) },
      { captura: captura(c(2), 'R-01', P, '2026-05-11', '17:00', { mortalidad_hembras: -3, mortalidad_machos: 2 }) },
      { captura: captura(c(3), 'R-02', P, '2026-05-12', '17:00', { mortalidad: 1_000_001 }) },
      { captura: captura(c(4), 'R-01', P, '2026-05-13', '17:00', { mortalidad_hembras: 1, mortalidad_machos: '5,000,000,000' }) },
    ],
    final: {
      [P]: {
        hembras_actuales: 99, machos_actuales: 8, mortalidad_hembras_acumulada: 1, mortalidad_machos_acumulada: 2,
        porcentaje_mortalidad_acumulada: 2.7, sin_cuadrar: 0,
      },
    },
  }
}

function casoRelojAdelantado(): CasoAves {
  const { P, captura: c } = idsDe(14)
  return {
    nombre: 'M reloj adelantado: un conteo con hora anterior a su día sigue después de la bitácora de ese día',
    enOrden: false,
    parvadas: [parvada(P, 'CASO-M-P', 100, 0)],
    pasos: [
      // El celular creía que ya era el día 10; la base recortó la hora a la del día 9.
      { captura: { ...captura(c(1), 'R-07', P, '2026-05-10', '08:00', { tipo: 'conteo', hembras: 98, machos: 0 }), capturadoEn: '2026-05-09T08:00:00-06:00' } },
      { captura: captura(c(2), 'R-02', P, '2026-05-10', '17:00', { mortalidad: 2 }) },
    ],
    final: { [P]: { hembras_actuales: 98, machos_actuales: 0, ultimo_conteo_diferencia: 0, mortalidad_hembras_acumulada: 2 } },
  }
}

export const CASOS_AVES: readonly CasoAves[] = [
  casoSalida(),
  casoConteo(),
  casoSeparar(),
  casoJuntar(),
  casoRegreso(),
  casoRegresoConAjenas(),
  casoFaltan(),
  casoVersion1(),
  casoAnulado(),
  casoCierre(),
  casoMachos(),
  casoMismoDia(false),
  casoMismoDia(true),
  casoMortalidadImposible(),
  casoRelojAdelantado(),
]

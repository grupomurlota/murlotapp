import type { Diccionario } from '../idioma.ts'
import { atencion } from './atencion.ts'
import { ayuda } from './ayuda.ts'
import { comunes } from './comunes.ts'
import { inicio } from './inicio.ts'
import { servicio } from './servicio.ts'

/** Inglés del portal, por temas. Cada texto va una sola vez, en un solo archivo (tests/idioma.test.ts lo revisa). */
export const PARTES = { atencion, ayuda, comunes, inicio, servicio }
const ingles: Diccionario = { ...comunes, ...inicio, ...atencion, ...servicio, ...ayuda }
export default ingles

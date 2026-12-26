import { describe, expect, it } from 'vitest'
import { ANCLAS_AMARILLAS, RECORRIDOS, recorridoDe, recorridoPortal, textoDe } from '../src/features/recorrido/pasos'
import type { PasoRecorrido, TextoPaso } from '../src/features/recorrido/pasos'
import type { Espacio, RolApp } from '../src/lib/supabase/roles'
import type { TipoCliente } from '../src/lib/supabase/tipos'

const recorridos = Object.values(RECORRIDOS)
const pasos = recorridos.flatMap((recorrido) =>
  recorrido.pasos.map((paso, i) => ({ donde: `${recorrido.clave}, paso ${i + 1}`, paso })),
)

/** Todo lo que un paso puede llegar a decir. */
function textosDe(paso: PasoRecorrido): TextoPaso[] {
  return [
    { titulo: paso.titulo, texto: paso.texto },
    ...(paso.sinAncla ? [paso.sinAncla] : []),
    ...Object.values(paso.porAncla ?? {}),
  ]
}

const EMPIEZA_SENALANDO = /^(Esta|Este|Aquí|Ahí|Junto|Arriba|Abajo)(?!\p{L})/u
const empiezaSenalando = ({ titulo, texto }: TextoPaso) =>
  EMPIEZA_SENALANDO.test(titulo) || EMPIEZA_SENALANDO.test(texto)
const dice = ({ titulo, texto }: TextoPaso, buscado: RegExp) => buscado.test(`${titulo} ${texto}`)

describe('qué recorrido toca', () => {
  it.each<[RolApp, Espacio, string]>([
    ['direccion', 'mando', 'mando.direccion'],
    ['mvz', 'mando', 'mando.mvz'],
    ['compras', 'mando', 'mando.red'],
    ['comercial', 'mando', 'mando.red'],
    ['administracion', 'mando', 'mando.red'],
    ['admin_app', 'mando', 'mando.red'],
    ['responsable_centro', 'centros', 'centros.responsable'],
    ['campo', 'centros', 'centros.campo'],
    ['logistica', 'centros', 'centros.logistica'],
    ['formacion', 'centros', 'centros.formacion'],
  ])('a %s le toca %s', (rol, espacio, clave) => {
    const otro: Espacio = espacio === 'centros' ? 'mando' : 'centros'
    expect(recorridoDe(espacio, [rol])?.clave).toBe(clave)
    expect(recorridoDe(otro, [rol])).toBeNull()
  })

  it.each<Espacio>(['centros', 'mando'])('sin un rol interno no hay recorrido en %s', (espacio) => {
    expect(recorridoDe(espacio, ['cliente_usuario'])).toBeNull()
    expect(recorridoDe(espacio, [])).toBeNull()
  })

  it('con varios roles toca uno por espacio, en el orden acordado', () => {
    expect(recorridoDe('centros', ['campo', 'responsable_centro'])?.clave).toBe('centros.responsable')
    expect(recorridoDe('mando', ['compras', 'mvz'])?.clave).toBe('mando.mvz')
    expect(recorridoDe('mando', ['direccion', 'campo'])?.clave).toBe('mando.direccion')
    expect(recorridoDe('centros', ['direccion', 'campo'])?.clave).toBe('centros.campo')
  })
})

it.each<[TipoCliente, string, string[]]>([
  ['productor', 'portal.productor', ['inicio', 'biblioteca', 'incidencias', 'solicitudes', 'ayuda']],
  ['empresa', 'portal.empresa', ['inicio', 'incidencias', 'solicitudes', 'ayuda']],
  ['gobierno', 'portal.programa', ['inicio', 'biblioteca', 'incidencias', 'ayuda']],
  ['fundacion', 'portal.programa', ['inicio', 'biblioteca', 'incidencias', 'ayuda']],
  ['socio_ciidenna', 'portal.socio', ['inicio', 'incidencias', 'solicitudes', 'ayuda']],
])('en el portal, a un cliente de tipo %s le toca %s', (tipo, clave, anclas) => {
  const recorrido = recorridoPortal(tipo)
  expect(recorrido.clave).toBe(clave)
  expect(recorrido.pasos.map((p) => p.anclas)).toEqual(anclas.map((a) => [`portal-${a}`]))
})

describe('los pasos', () => {
  it('ningún recorrido pasa de 5 pasos ni deja un título o un texto vacío', () => {
    expect(recorridos).toHaveLength(11)
    for (const { clave, pasos: suyos } of recorridos) {
      expect(suyos.length, clave).toBeGreaterThan(0)
      expect(suyos.length, clave).toBeLessThanOrEqual(5)
    }
    for (const { donde, paso } of pasos) {
      for (const { titulo, texto } of textosDe(paso)) {
        expect(titulo.trim(), donde).not.toBe('')
        expect(texto.trim(), donde).not.toBe('')
      }
    }
  })

  it('la clave cabe en la tabla', () => {
    for (const [llave, { clave, espacio, version, ruta }] of Object.entries(RECORRIDOS)) {
      expect(clave).toBe(llave)
      expect(clave).toMatch(/^[a-z]+(\.[a-z]+)+$/)
      expect(clave.length).toBeLessThanOrEqual(40)
      expect(version).toBe(1)
      expect(ruta).toBe({ centros: '/centros/hoy', mando: '/mando/red', portal: '/portal' }[espacio])
    }
  })

  it('un paso que señala tiene qué decir cuando no hay nada que señalar', () => {
    for (const { donde, paso } of pasos) {
      if (paso.anclas.length > 0 && (empiezaSenalando(paso) || dice(paso, /este botón/i))) {
        expect(paso.sinAncla, donde).toBeDefined()
      }
      if (paso.sinAncla) {
        expect(empiezaSenalando(paso.sinAncla), donde).toBe(false)
        expect(dice(paso.sinAncla, /este botón|aquí/i), donde).toBe(false)
      }
    }
  })

  it('en el celular, los pasos del menú dicen que hay que abrirlo', () => {
    const delMenu = pasos.filter(({ paso }) => paso.anclas.includes('menu-boton'))
    expect(delMenu).toHaveLength(8)
    for (const { donde, paso } of delMenu) {
      expect(paso.porAncla?.['menu-boton']?.texto, donde).toContain('Menú')
    }
  })

  it('el último paso de cada recorrido dice dónde repetirlo', () => {
    for (const { clave, pasos: suyos } of recorridos) {
      for (const { titulo, texto } of textosDe(suyos[suyos.length - 1]!)) {
        expect(`${titulo} ${texto}`, clave).toContain('Ayuda')
      }
    }
  })

  it('`textoDe` elige el texto de la situación', () => {
    const alertas = RECORRIDOS['mando.direccion']!.pasos[2]!
    expect(textoDe(alertas, 'menu-boton')).toEqual({
      titulo: 'Las alertas',
      texto: 'Toca «Menú» y elige Alertas. Ahí están las que siguen abiertas, primero las críticas.',
    })
    expect(textoDe(alertas, null)).toEqual({
      titulo: 'Las alertas',
      texto: 'En Alertas, dentro del menú, están las que siguen abiertas, primero las críticas.',
    })
    expect(textoDe(alertas, 'red-alertas')).toEqual({ titulo: alertas.titulo, texto: alertas.texto })

    // Sin anclas, o sin otro texto para ese caso, dice lo suyo.
    const foto = RECORRIDOS['centros.campo']!.pasos[2]!
    expect(textoDe(foto, null)).toEqual({ titulo: foto.titulo, texto: foto.texto })
    const capturar = RECORRIDOS['centros.responsable']!.pasos[2]!
    expect(textoDe(capturar, null)).toEqual({ titulo: capturar.titulo, texto: capturar.texto })
  })

  it('las anclas amarillas son de pasos que existen', () => {
    expect(ANCLAS_AMARILLAS).toEqual(['hoy-sigue', 'red-alertas'])
    const usadas = pasos.flatMap(({ paso }) => paso.anclas)
    for (const ancla of ANCLAS_AMARILLAS) expect(usadas).toContain(ancla)
  })

  it('a quien no ve rutinas no se le habla de la trentera', () => {
    for (const paso of RECORRIDOS['mando.red']!.pasos) {
      for (const texto of textosDe(paso)) expect(dice(texto, /trentera/i)).toBe(false)
    }
  })

  it('el de formación dice que sus capturas aún no están disponibles', () => {
    expect(RECORRIDOS['centros.formacion']!.pasos[0]!.texto).toContain(
      'Tus capturas de formación todavía no están disponibles en la app.',
    )
  })
})

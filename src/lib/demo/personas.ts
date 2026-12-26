/**
 * Personas del modo demostración (docs/TECNICO-PILOTO.md §10).
 *
 * TODAS INVENTADAS: nombres mexicanos verosímiles que no corresponden a nadie de Grupo Murlota,
 * correos `@ejemplo.test` (nunca `@grupomurlota.com`). La contraseña común de demostración NO vive
 * aquí: la define el cliente de demostración (`CONTRASENA_DEMO` en `clienteDemo.ts`) y la pantalla
 * nunca la muestra.
 *
 * Los ids son fijos para que la base local y los datos generados (`datos.ts`) sean reproducibles.
 * Este archivo no importa nada pesado: lo usa la pantalla de entrada del modo demostración.
 */
import type { CodigoCentro } from '../routines/tipos'
import { ETIQUETAS_ROL, type RolApp } from '../supabase/roles'

/** Las organizaciones de clientes inventadas (`datosClientes.ts`). */
export const ORGANIZACION_PRODUCTORA_DEMO = 'de000000-0000-4000-8000-000000000701'
export const ORGANIZACION_SOCIA_DEMO = 'de000000-0000-4000-8000-000000000702'
export const ORGANIZACION_EMPRESA_DEMO = 'de000000-0000-4000-8000-000000000703'
export const ORGANIZACION_GOBIERNO_DEMO = 'de000000-0000-4000-8000-000000000704'

export interface RolDemo {
  rol: RolApp
  /** Código del centro (`VER`, `CDMX`); nulo = rol de red (toda la red). */
  centroCodigo: CodigoCentro | null
  /** Solo en roles de cliente: su organización (`datosClientes.ts`). */
  organizacionId?: string
}

export interface PersonaDemo {
  /** UUID fijo; es también el id de `auth.users` y de `personas`. */
  id: string
  email: string
  nombre: string
  roles: RolDemo[]
  /** Qué puede hacer, en una línea de «tú». */
  descripcion: string
  /** Primer acceso: la app le pide cambiar la contraseña (`app_metadata.must_change_password`). */
  mustChangePassword?: boolean
}

export const PERSONAS_DEMO: readonly PersonaDemo[] = [
  {
    id: 'd0000000-0000-4000-8000-000000000001',
    email: 'lucia.ortega@ejemplo.test',
    nombre: 'Lucía Ortega Bravo',
    roles: [{ rol: 'direccion', centroCodigo: null }],
    descripcion: 'Ves toda la red en el Mando: cumplimiento, alertas, reportes y caja chica.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000002',
    email: 'ernesto.salinas@ejemplo.test',
    nombre: 'Ernesto Salinas Paredes',
    // SUPUESTO: solo admin_app (sin direccion). Así se ve que quien administra la app no ve montos
    // de caja chica (0001). Con admin_app ya ve toda la sección Administración del Mando; lo único
    // que no puede es asignar los roles Dirección o Administración ni tocar sus propias membresías.
    roles: [{ rol: 'admin_app', centroCodigo: null }],
    descripcion: 'Das de alta personas y configuras catálogos, plantillas y umbrales en Administración.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000003',
    email: 'ramiro.castaneda@ejemplo.test',
    nombre: 'Ramiro Castañeda Lozano',
    roles: [{ rol: 'mvz', centroCodigo: null }],
    descripcion: 'Revisas la salud de las parvadas de toda la red, vacunas y alertas.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000004',
    email: 'graciela.montiel@ejemplo.test',
    nombre: 'Graciela Montiel Rosas',
    roles: [{ rol: 'responsable_centro', centroCodigo: 'VER' }],
    descripcion: 'Llevas el centro Veranda: revisas las rutinas del día, abres y cierras el centro.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000005',
    email: 'efrain.hernandez@ejemplo.test',
    nombre: 'Efraín Hernández Cruz',
    roles: [{ rol: 'campo', centroCodigo: 'VER' }],
    descripcion: 'Capturas las bitácoras diarias de las parvadas de Veranda, aunque no haya señal.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000006',
    email: 'adriana.pineda@ejemplo.test',
    nombre: 'Adriana Pineda Soto',
    roles: [{ rol: 'responsable_centro', centroCodigo: 'CDMX' }],
    descripcion: 'Llevas el centro CDMX: revisas las rutinas del día, abres y cierras el centro.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000007',
    email: 'julio.mendoza@ejemplo.test',
    nombre: 'Julio César Mendoza Ríos',
    roles: [{ rol: 'campo', centroCodigo: 'CDMX' }],
    descripcion: 'Capturas las bitácoras de corrales y la postura de CDMX, aunque no haya señal.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000008',
    email: 'rocio.galvan@ejemplo.test',
    nombre: 'Rocío Galván Medina',
    roles: [{ rol: 'logistica', centroCodigo: 'CDMX' }],
    descripcion: 'Registras salidas de vehículos, entregas y acopio de huevo en CDMX.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000009',
    email: 'hector.villasenor@ejemplo.test',
    nombre: 'Héctor Villaseñor Ibarra',
    roles: [{ rol: 'administracion', centroCodigo: null }],
    descripcion: 'Revisas la caja chica y los comprobantes de toda la red.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000010',
    email: 'itzel.romero@ejemplo.test',
    nombre: 'Itzel Romero Vázquez',
    roles: [{ rol: 'campo', centroCodigo: 'VER' }],
    descripcion: 'Entras por primera vez a Veranda: la app te pide cambiar tu contraseña.',
    mustChangePassword: true,
  },
  {
    id: 'd0000000-0000-4000-8000-000000000011',
    email: 'octavio.barrera@ejemplo.test',
    nombre: 'Octavio Barrera Luna',
    roles: [{ rol: 'responsable_centro', centroCodigo: 'VCZ' }],
    descripcion: 'Llevas el centro Veracruz, que usa la app desde hace unas 8 semanas.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000012',
    email: 'maribel.xolo@ejemplo.test',
    nombre: 'Maribel Xolo Téllez',
    roles: [{ rol: 'responsable_centro', centroCodigo: 'TET' }],
    descripcion: 'Llevas el centro Tetela, que usa la app desde hace unas 8 semanas.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000013',
    email: 'saul.arriaga@ejemplo.test',
    nombre: 'Saúl Arriaga Peña',
    roles: [{ rol: 'responsable_centro', centroCodigo: 'COL' }],
    descripcion: 'Llevas el centro Colmena, que apenas empezó con la app hace unas 3 semanas.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000014',
    email: 'noemi.fuentes@ejemplo.test',
    nombre: 'Noemí Fuentes Arce',
    roles: [{ rol: 'compras', centroCodigo: null }],
    descripcion: 'Revisas la bodega, los días de alimento y el acopio de toda la red.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000017',
    email: 'paulina.cervantes@ejemplo.test',
    nombre: 'Paulina Cervantes Rojo',
    roles: [{ rol: 'comercial', centroCodigo: null }],
    descripcion: 'Atiendes a los clientes de toda la red: sus casos, sus solicitudes, el catálogo y la biblioteca.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000015',
    email: 'teresa.olvera@ejemplo.test',
    nombre: 'Teresa Olvera Quiroz',
    roles: [{ rol: 'cliente_admin', centroCodigo: null, organizacionId: ORGANIZACION_PRODUCTORA_DEMO }],
    descripcion: 'Entras al portal como productora: aceptas el aviso de privacidad y ves tu granja, tus casos y tu cotización.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000016',
    email: 'beatriz.landa@ejemplo.test',
    nombre: 'Beatriz Landa Moreno',
    roles: [{ rol: 'cliente_admin', centroCodigo: null, organizacionId: ORGANIZACION_SOCIA_DEMO }],
    descripcion: 'Entras al portal como socia de un CIIDENNA: ves las semanas de tu centro que ya tienen el informe firmado.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000018',
    email: 'ofelia.zarate@ejemplo.test',
    nombre: 'Ofelia Zárate Montes',
    roles: [
      { rol: 'cliente_admin', centroCodigo: null, organizacionId: ORGANIZACION_EMPRESA_DEMO },
      { rol: 'cliente_usuario', centroCodigo: null, organizacionId: ORGANIZACION_SOCIA_DEMO },
    ],
    descripcion: 'Entras al portal como empresa: ves tus entregas, tus pedidos y de dónde viene el huevo. También cambias a la sociedad de Beatriz.',
  },
  {
    id: 'd0000000-0000-4000-8000-000000000019',
    email: 'damian.ocampo@ejemplo.test',
    nombre: 'Damián Ocampo Rivas',
    roles: [{ rol: 'cliente_admin', centroCodigo: null, organizacionId: ORGANIZACION_GOBIERNO_DEMO }],
    descripcion: 'Entras al portal como gobierno: ves el avance de tu programa, sus capacitaciones y sus documentos.',
  },
]

const NOMBRE_CENTRO: Record<CodigoCentro, string> = { VER: 'Veranda', CDMX: 'CDMX', VCZ: 'Veracruz', TET: 'Tetela', COL: 'Colmena' }

/** «Responsable de centro, Veranda», «MVZ, toda la red», «Cliente (administrador), portal». Varios roles se separan con «; ». */
export function rolesYCentroDemo(persona: Pick<PersonaDemo, 'roles'>): string {
  return persona.roles
    .map((r) => `${ETIQUETAS_ROL[r.rol]}, ${r.organizacionId ? 'portal' : r.centroCodigo ? NOMBRE_CENTRO[r.centroCodigo] : 'toda la red'}`)
    .join('; ')
}

/** Primer nombre, para el botón «Entrar como Lucía». */
export function primerNombre(persona: Pick<PersonaDemo, 'nombre'>): string {
  return persona.nombre.split(' ')[0] ?? persona.nombre
}

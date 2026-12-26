/**
 * Clientes INVENTADOS de la demostración: una productora con su granja, una organización socia, una empresa y un
 * gobierno (`datosPedidosProgramas.ts`), cada una con una persona en `personas.ts`. La socia ve las cifras de CDMX, que trae semanas con el informe firmado y la
 * última sin firmar (`datosInformes.ts`). Hay además una fundación recién dada de alta, sin cuenta ni programa: en Apertura se ve lo que le falta. Aquí el portal empieza abierto y con un aviso de privacidad de ejemplo, sin
 * aceptar: así se ve la primera entrada de un cliente. En una base de verdad nace cerrado y sin aviso.
 *
 * Se siembran una sola vez, sin sesión, al construir la base y antes que las personas.
 */
import type { EjecutorSql } from './baseLocal'
import { ORGANIZACION_EMPRESA_DEMO, ORGANIZACION_GOBIERNO_DEMO, ORGANIZACION_PRODUCTORA_DEMO, ORGANIZACION_SOCIA_DEMO } from './personas'

export const GRANJA_DEMO = 'de000000-0000-4000-8000-000000000711'

const AVISO_DEMO = [
  'TEXTO DE EJEMPLO PARA LA DEMOSTRACIÓN. No es el aviso de privacidad de Grupo Murlota y no tiene ningún valor legal.',
  'En la app publicada, aquí va el aviso que apruebe Murlota: quién cuida sus datos, cuáles se piden, para qué se usan y con quién hay que hablar para verlos, corregirlos o borrarlos.',
  'En esta demostración todo es inventado y se queda en este navegador. Al tocar «Acepto» solo se guarda aquí que ya lo leyó.',
].join('\n\n')

export async function sembrarClientesDemo(db: EjecutorSql, hoy: string): Promise<void> {
  await db.query(
    `insert into public.organizaciones (id, nombre, tipo, municipio, estado, contacto_principal) values
       ($1, 'Granja Ejemplo Los Mezquites', 'productor', 'Municipio Ejemplo', 'Estado Ejemplo', 'Teresa Olvera (inventada)'),
       ($2, 'Sociedad Ejemplo del Valle', 'socio_ciidenna', 'Municipio Ejemplo', 'Estado Ejemplo', 'Beatriz Landa (inventada)'),
       ($3, 'Comedores Ejemplo del Centro', 'empresa', 'Municipio Ejemplo', 'Estado Ejemplo', 'Ofelia Zárate (inventada)'),
       ($4, 'Gobierno de Ejemplo', 'gobierno', 'Municipio Ejemplo', 'Estado Ejemplo', 'Damián Ocampo (inventado)'),
       ('de000000-0000-4000-8000-000000000705', 'Fundación Inventada de Ejemplo', 'fundacion', 'Municipio Ejemplo', 'Estado Ejemplo', null)`,
    [ORGANIZACION_PRODUCTORA_DEMO, ORGANIZACION_SOCIA_DEMO, ORGANIZACION_EMPRESA_DEMO, ORGANIZACION_GOBIERNO_DEMO],
  )
  await db.query('insert into public.avisos_privacidad (texto) values ($1)', [AVISO_DEMO])
  await db.query(
    `insert into public.clientes_portal (organizacion_id, abierto, bloques_centro) values
       ($1, true, '{}'), ($2, true, array['aves', 'postura', 'sanidad', 'bitacoras']), ($3, true, '{}'), ($4, true, '{}')`,
    [ORGANIZACION_PRODUCTORA_DEMO, ORGANIZACION_SOCIA_DEMO, ORGANIZACION_EMPRESA_DEMO, ORGANIZACION_GOBIERNO_DEMO],
  )
  await db.query(`update public.centros set socio_id = $1 where codigo = 'CDMX'`, [ORGANIZACION_SOCIA_DEMO])
  // Teléfono inventado.
  await db.query(`update public.portal_config set abierto = true, telefono_atencion = '5500000000', horario_atencion = 'Lunes a viernes, de 9 a 5', cambiado_en = now() where id`)
  await db.query(
    `insert into public.granjas_cliente
       (id, organizacion_id, nombre, paquete, aves_entregadas, fecha_entrega, fecha_nacimiento_aves, centro_id, municipio, estado)
     select $1, $2, 'Los Mezquites', 'autoconsumo', 30, $3::date - 70, $3::date - 154, c.id, 'Municipio Ejemplo', 'Estado Ejemplo'
       from public.centros c where c.codigo = 'VER'`,
    [GRANJA_DEMO, ORGANIZACION_PRODUCTORA_DEMO, hoy],
  )
  await db.query(
    `insert into public.seguimientos_granja (granja_id, tipo, fecha, modalidad, tema, aves_vivas, aves_en_postura, recomendaciones) values
       ($1, 'capacitacion', $2::date - 70, null, 'Cuidados de las primeras semanas', null, null, 'Lavar los bebederos todos los días y anotar cuánto alimento se sirve.'),
       ($1, 'visita', $2::date - 21, 'presencial', 'Ventilación del gallinero', 29, 12, 'Abrir las cortinas por la mañana y cerrarlas antes de que baje la temperatura.')`,
    [GRANJA_DEMO, hoy],
  )
}

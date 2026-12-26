/**
 * Lo que los clientes INVENTADOS de la demostración (`datosClientes.ts`) ya tienen en el portal: la
 * biblioteca, cuatro casos (uno lo registró Comercial por teléfono), el catálogo y tres solicitudes: una por aceptar,
 * una confirmada y una que registró Comercial y cuya cotización ya venció.
 *
 * Se siembra una sola vez, al construir la base y después de las personas. Va sin disparadores, para que
 * cada cosa tenga su fecha y no la de la carga: por eso las columnas de quién y cuándo se escriben aquí.
 * Los importes son inventados a propósito (1,111, 222 y 333) y viven solo en `finanzas`.
 */
import type { EjecutorSql } from './baseLocal'
import { GRANJA_DEMO } from './datosClientes'
import { insertarFilas } from './datosInsertar'
import { ORGANIZACION_PRODUCTORA_DEMO, ORGANIZACION_SOCIA_DEMO, PERSONAS_DEMO } from './personas'

/** El folio sale de los primeros 8 caracteres del id: por eso cada uno empieza distinto. */
export const conFolio = (n: number) => `de000${n}-0000-4000-8000-000000000${n}`
export const fijo = (n: number) => `de000000-0000-4000-8000-000000000${n}`

const DOCUMENTO_PDF = fijo(721)
const PRODUCTO = { alimento: fijo(731), cajas: fijo(732), capacitacion: fijo(733), bebedero: fijo(734) }
const CASO = { sinContestar: conFolio(741), contestado: conFolio(742), resuelto: conFolio(743), registrado: conFolio(744) }
const SOLICITUD = { cotizada: conFolio(751), vencida: conFolio(753), confirmada: conFolio(755) }
const COTIZACION = { cotizada: conFolio(752), vencida: conFolio(754), confirmada: conFolio(756) }

const PARA_LOS_DOS = ['productor', 'socio_ciidenna']
const CON_AVES = [...PARA_LOS_DOS, 'gobierno', 'fundacion']

export const persona = (correo: string): string => {
  const p = PERSONAS_DEMO.find((x) => x.email.startsWith(correo))
  if (!p) throw new Error(`Falta la persona de demostración ${correo}.`)
  return p.id
}

/** `AAAA-MM-DD` más (o menos) días. */
export const dia = (hoy: string, dias: number) => new Date(Date.parse(`${hoy}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10)

/** Un PDF de una hoja con esos renglones; el primero es el título. Solo texto en español (Latin-1). */
function pdfDeEjemplo(renglones: readonly string[]): Uint8Array {
  const texto = renglones
    .map((r, i) => `/F1 ${i === 0 ? 20 : 12} Tf (${r.replace(/[\\()]/g, '\\$&')}) Tj 0 -${i === 0 ? 36 : 22} Td`)
    .join('\n')
  const contenido = `BT 56 720 Td\n${texto}\nET`
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ]
  let pdf = '%PDF-1.4\n'
  const lugares = objetos.map((objeto, i) => {
    const lugar = pdf.length
    pdf += `${i + 1} 0 obj\n${objeto}\nendobj\n`
    return `${String(lugar).padStart(10, '0')} 00000 n \n`
  })
  const tabla = pdf.length
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${lugares.join('')}trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${tabla}\n%%EOF\n`
  // Un carácter, un byte: así las posiciones de la tabla son las del archivo.
  return Uint8Array.from(pdf, (c) => c.charCodeAt(0))
}

export const QUIEN_Y_CUANDO = [
  ['creado_en', 'timestamptz'], ['creado_por', 'uuid'], ['actualizado_en', 'timestamptz'], ['actualizado_por', 'uuid'],
] as const
export const firmado = (quien: string, creado: string, cambiado = creado) => ({ creado_en: creado, creado_por: quien, actualizado_en: cambiado, actualizado_por: quien })

/** Guarda ese PDF en un bucket privado, como si lo hubiera subido `quien`. */
export async function guardarPdfDemo(db: EjecutorSql, bucket: string, ruta: string, id: string, quien: string, cuando: string, renglones: readonly string[]): Promise<void> {
  const pdf = pdfDeEjemplo(renglones)
  await db.query(
    `insert into storage.objects (id, bucket_id, name, owner, metadata, created_at, updated_at) values ($1, $2, $3, $4, $5::text::jsonb, $6, $6)`,
    [id, bucket, ruta, quien, JSON.stringify({ mimetype: 'application/pdf', size: pdf.byteLength, cacheControl: '3600' }), cuando],
  )
  await db.query(`insert into demo_interno.archivos (bucket_id, name, tipo, datos) values ($1, $2, 'application/pdf', $3::bytea)`, [bucket, ruta, pdf])
}

export async function sembrarPortalDemo(db: EjecutorSql, hoy: string): Promise<void> {
  const cuando = (dias: number, hora: string) => `${dia(hoy, dias)}T${hora}:00-06:00`
  const comercial = persona('paulina.')
  const administracion = persona('hector.')
  const productora = persona('teresa.')

  await db.exec('set session_replication_role = replica')
  try {
    // Biblioteca: tres publicados, un borrador y uno retirado.
    const documento = { resumen: null, audiencia: CON_AVES, archivo: null, texto: null, enlace: null, retirado_en: null }
    await insertarFilas(
      db,
      'public.documentos_biblioteca',
      [
        ['id', 'uuid'], ['titulo', 'text'], ['resumen', 'text'], ['tipo', 'text'], ['audiencia', 'text[]'], ['archivo', 'text'], ['texto', 'text'],
        ['enlace', 'text'], ['publicado_en', 'timestamptz'], ['retirado_en', 'timestamptz'], ...QUIEN_Y_CUANDO,
      ],
      [
        {
          ...documento, id: DOCUMENTO_PDF, titulo: 'Manual de ejemplo: cuidados de cada día', tipo: 'manual',
          resumen: 'Una hoja inventada para probar cómo se abre y se guarda un PDF.',
          archivo: `${DOCUMENTO_PDF}/1.pdf`, publicado_en: cuando(-40, '10:00'), ...firmado(comercial, cuando(-41, '12:00')),
        },
        {
          ...documento, id: fijo(722), titulo: '¿Cada cuándo se lavan los bebederos?', tipo: 'faq',
          texto: 'Texto de ejemplo para la demostración.\n\nLávelos todos los días, de preferencia por la mañana, y revise que el agua corra limpia antes de irse.',
          publicado_en: cuando(-30, '11:00'), ...firmado(comercial, cuando(-30, '10:30')),
        },
        {
          ...documento, id: fijo(723), titulo: 'Video de ejemplo: cómo recibir a las aves', tipo: 'video',
          resumen: 'El enlace lleva a una página de ejemplo, no a un video.',
          enlace: 'https://example.com/', publicado_en: cuando(-20, '09:00'), ...firmado(comercial, cuando(-20, '08:45')),
        },
        {
          ...documento, id: fijo(724), titulo: 'Formato de ejemplo: registro semanal', tipo: 'formato',
          texto: 'Borrador inventado: fecha, aves vivas, huevos recogidos y alimento servido.',
          publicado_en: null, ...firmado(comercial, cuando(-2, '16:00')),
        },
        {
          ...documento, id: fijo(725), titulo: 'Guía de ejemplo que ya no se usa', tipo: 'manual', texto: 'Texto inventado de un documento retirado.',
          publicado_en: cuando(-70, '10:00'), retirado_en: cuando(-15, '10:00'), ...firmado(comercial, cuando(-70, '09:30'), cuando(-15, '10:00')),
        },
      ],
    )
    await guardarPdfDemo(db, 'biblioteca', `${DOCUMENTO_PDF}/1.pdf`, fijo(726), comercial, cuando(-41, '12:00'), [
      'Manual de ejemplo: cuidados de cada día',
      'Documento INVENTADO para la demostración. No es un manual de Grupo Murlota.',
      '1. Lave los bebederos y revise que el agua corra limpia.',
      '2. Sirva el alimento a la misma hora y anote cuánto sirvió.',
      '3. Cuente las aves y anote si alguna se ve decaída.',
      '4. Si algo le preocupa, repórtelo desde Incidencias.',
    ])

    // Casos de la productora: uno sin contestar, uno contestado, uno resuelto que todavía no cierra y uno que contó por teléfono.
    const caso = { organizacion_id: ORGANIZACION_PRODUCTORA_DEMO, granja_id: GRANJA_DEMO, urgencia: 'normal', medio: null, asignada_a: null, primera_respuesta_en: null, resuelta_en: null }
    await insertarFilas(
      db,
      'public.incidencias_cliente',
      [
        ['id', 'uuid'], ['organizacion_id', 'uuid'], ['granja_id', 'uuid'], ['categoria', 'text'], ['urgencia', 'text'], ['medio', 'text'], ['estado', 'text'],
        ['asignada_a', 'uuid'], ['primera_respuesta_en', 'timestamptz'], ['resuelta_en', 'timestamptz'], ...QUIEN_Y_CUANDO,
      ],
      [
        { ...caso, id: CASO.sinContestar, categoria: 'sanitaria', urgencia: 'urgente', estado: 'abierta', ...firmado(productora, cuando(-1, '17:20')) },
        {
          ...caso, id: CASO.contestado, categoria: 'equipo', estado: 'en_atencion', asignada_a: comercial, primera_respuesta_en: cuando(-3, '12:10'),
          ...firmado(productora, cuando(-4, '18:05'), cuando(-3, '12:10')),
        },
        {
          ...caso, id: CASO.resuelto, categoria: 'administrativa', estado: 'resuelta', asignada_a: administracion, primera_respuesta_en: cuando(-11, '10:30'),
          resuelta_en: cuando(-10, '09:15'), ...firmado(productora, cuando(-12, '13:40'), cuando(-10, '09:15')),
        },
        {
          ...caso, id: CASO.registrado, categoria: 'administrativa', medio: 'llamada', estado: 'en_atencion', asignada_a: comercial,
          primera_respuesta_en: cuando(-6, '16:30'), ...firmado(comercial, cuando(-6, '11:15'), cuando(-6, '16:30')),
        },
      ],
    )
    const mensaje = (n: number, incidencia_id: string, quien: string, en: string, texto: string, del_cliente = quien === productora) => ({
      id: fijo(n), incidencia_id, del_cliente, texto, ...firmado(quien, en),
    })
    await insertarFilas(
      db,
      'public.mensajes_incidencia',
      [['id', 'uuid'], ['incidencia_id', 'uuid'], ['del_cliente', 'boolean'], ['texto', 'text'], ...QUIEN_Y_CUANDO],
      [
        mensaje(761, CASO.sinContestar, productora, cuando(-1, '17:20'), 'Desde ayer dos gallinas están decaídas y casi no comen. ¿Qué reviso primero? (Caso inventado)'),
        mensaje(762, CASO.contestado, productora, cuando(-4, '18:05'), 'Un bebedero gotea y se moja la cama. (Caso inventado)'),
        mensaje(763, CASO.contestado, comercial, cuando(-3, '12:10'), 'Gracias por avisarnos. ¿Nos manda una foto de la conexión, por favor?'),
        mensaje(764, CASO.resuelto, productora, cuando(-12, '13:40'), '¿Me ayudan a corregir el municipio de mi granja? (Caso inventado)'),
        mensaje(765, CASO.resuelto, administracion, cuando(-11, '10:30'), 'Claro. Ya quedó corregido. Si ve otro dato mal, escríbanos aquí mismo.'),
        // Lo escribió Comercial, pero es lo que contó la clienta.
        mensaje(767, CASO.registrado, comercial, cuando(-6, '11:15'), 'Pide cambiar el día de la próxima visita a su granja. (Caso inventado)', true),
        mensaje(768, CASO.registrado, comercial, cuando(-6, '16:30'), 'Con gusto. ¿Qué día de la semana le conviene más?'),
      ],
    )
    await insertarFilas(
      db,
      'public.notas_incidencia',
      [['id', 'uuid'], ['incidencia_id', 'uuid'], ['texto', 'text'], ...QUIEN_Y_CUANDO],
      [{ id: fijo(766), incidencia_id: CASO.contestado, texto: 'Nota inventada: si manda la foto, revisar si es el empaque.', ...firmado(comercial, cuando(-3, '12:15')) }],
    )

    // Catálogo, sin precio, y tres solicitudes: por aceptar, confirmada (sale en Abasto) y con la cotización vencida.
    const producto = { visible_para: PARA_LOS_DOS, vende_murlota: true, proveedor_recomendado: null, activo: true, ...firmado(comercial, cuando(-45, '10:00')) }
    const alimento = { nombre: 'Alimento de ejemplo', unidad: 'costales de 40 kg' }
    const cajas = { nombre: 'Cajas de ejemplo para huevo', unidad: 'paquetes de 50 cajas' }
    await insertarFilas(
      db,
      'public.productos_catalogo',
      [
        ['id', 'uuid'], ['nombre', 'text'], ['categoria', 'text'], ['unidad', 'text'], ['visible_para', 'text[]'], ['vende_murlota', 'boolean'],
        ['proveedor_recomendado', 'text'], ['activo', 'boolean'], ...QUIEN_Y_CUANDO,
      ],
      [
        { ...producto, ...alimento, id: PRODUCTO.alimento, categoria: 'insumo' },
        { ...producto, ...cajas, id: PRODUCTO.cajas, categoria: 'empaque' },
        { ...producto, id: PRODUCTO.capacitacion, nombre: 'Capacitación de ejemplo en su granja', categoria: 'capacitacion', unidad: 'sesiones' },
        {
          ...producto, id: PRODUCTO.bebedero, nombre: 'Bebedero de ejemplo', categoria: 'equipo', unidad: 'piezas',
          vende_murlota: false, proveedor_recomendado: 'Proveedor Inventado del Valle',
        },
      ],
    )
    await insertarFilas(
      db,
      'public.solicitudes',
      [
        ['id', 'uuid'], ['organizacion_id', 'uuid'], ['granja_id', 'uuid'], ['estado', 'text'], ['fecha_deseada', 'date'], ['lugar_entrega', 'text'],
        ['notas_cliente', 'text'], ['medio', 'text'], ...QUIEN_Y_CUANDO,
      ],
      [
        {
          id: SOLICITUD.cotizada, organizacion_id: ORGANIZACION_PRODUCTORA_DEMO, granja_id: GRANJA_DEMO, estado: 'cotizada', fecha_deseada: dia(hoy, 12),
          lugar_entrega: 'Los Mezquites, Municipio Ejemplo', notas_cliente: 'Solicitud inventada. De preferencia por la mañana.',
          ...firmado(productora, cuando(-3, '09:10'), cuando(-2, '13:00')),
        },
        {
          id: SOLICITUD.confirmada, organizacion_id: ORGANIZACION_PRODUCTORA_DEMO, granja_id: GRANJA_DEMO, estado: 'confirmada', fecha_deseada: dia(hoy, 7),
          lugar_entrega: 'Los Mezquites, Municipio Ejemplo', ...firmado(productora, cuando(-9, '08:30'), cuando(-7, '18:20')),
        },
        {
          id: SOLICITUD.vencida, organizacion_id: ORGANIZACION_SOCIA_DEMO, estado: 'cotizada', medio: 'whatsapp',
          notas_cliente: 'Solicitud inventada. La pidió por WhatsApp.', ...firmado(comercial, cuando(-22, '12:00'), cuando(-20, '10:00')),
        },
      ],
    )
    await insertarFilas(
      db,
      'public.lineas_solicitud',
      [['solicitud_id', 'uuid'], ['producto_id', 'uuid'], ['nombre', 'text'], ['cantidad', 'numeric'], ['unidad', 'text'], ['vende_murlota', 'boolean']],
      [
        { ...alimento, solicitud_id: SOLICITUD.cotizada, producto_id: PRODUCTO.alimento, cantidad: 5, vende_murlota: true },
        { ...cajas, solicitud_id: SOLICITUD.cotizada, producto_id: PRODUCTO.cajas, cantidad: 2, vende_murlota: true },
        { ...alimento, solicitud_id: SOLICITUD.confirmada, producto_id: PRODUCTO.alimento, cantidad: 3, vende_murlota: true },
        { ...cajas, solicitud_id: SOLICITUD.vencida, producto_id: PRODUCTO.cajas, cantidad: 4, vende_murlota: true },
      ],
    )
    await insertarFilas(
      db,
      'finanzas.cotizaciones',
      [
        ['id', 'uuid'], ['solicitud_id', 'uuid'], ['conceptos', 'jsonb'], ['total', 'numeric'], ['vigente_hasta', 'date'], ['nota_interna', 'text'],
        ['enviada_en', 'timestamptz'], ['aceptada_por', 'uuid'], ['aceptada_en', 'timestamptz'], ...QUIEN_Y_CUANDO,
      ],
      [
        {
          id: COTIZACION.cotizada, solicitud_id: SOLICITUD.cotizada, total: 1333, vigente_hasta: dia(hoy, 60), nota_interna: 'Importes inventados para la demostración.',
          conceptos: [
            { descripcion: 'Alimento de ejemplo (importe inventado)', cantidad: 5, unidad: alimento.unidad, importe: 1111 },
            { descripcion: 'Cajas de ejemplo para huevo (importe inventado)', cantidad: 2, unidad: cajas.unidad, importe: 222 },
          ],
          enviada_en: cuando(-2, '13:00'), ...firmado(administracion, cuando(-2, '13:00')),
        },
        {
          id: COTIZACION.confirmada, solicitud_id: SOLICITUD.confirmada, total: 333, vigente_hasta: dia(hoy, 20), nota_interna: null,
          conceptos: [{ descripcion: 'Alimento de ejemplo (importe inventado)', cantidad: 3, unidad: alimento.unidad, importe: 333 }],
          enviada_en: cuando(-8, '11:00'), aceptada_por: productora, aceptada_en: cuando(-7, '18:20'), ...firmado(administracion, cuando(-8, '11:00'), cuando(-7, '18:20')),
        },
        {
          id: COTIZACION.vencida, solicitud_id: SOLICITUD.vencida, total: 222, vigente_hasta: dia(hoy, -3), nota_interna: null,
          conceptos: [{ descripcion: 'Cajas de ejemplo para huevo (importe inventado)', cantidad: 4, unidad: cajas.unidad, importe: 222 }],
          enviada_en: cuando(-20, '10:00'), ...firmado(administracion, cuando(-20, '10:00')),
        },
      ],
    )
  } finally {
    await db.exec('set session_replication_role = origin')
  }
}

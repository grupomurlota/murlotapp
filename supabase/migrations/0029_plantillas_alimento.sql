-- =============================================================================
-- MurlotApp · 0029_plantillas_alimento.sql
-- Plantillas de rutina de fase 1 que aplican a Veranda y CDMX (RF-CEN-03).
--
-- GENERADO por scripts/importar-catalogo.ts (npm run rutinas:importar) a partir de
-- routines/catalogo.csv y routines/campos/R-XX.json. No lo edites a mano.
--
-- Una vez aplicada, esta migración no se edita: para cambiar una plantilla sube su
-- "version" en el JSON y genera una migración nueva con
--   npm run rutinas:importar -- --salida supabase/migrations/00NN_plantillas_vN.sql
-- que solo lleva las versiones nuevas (las capturas guardan la versión con la que se
-- hicieron).
--
-- Plantillas: R-08
-- =============================================================================

-- R-08 · Inventario de alimento e insumos (versión 2)
update public.plantillas_rutina set vigente = false where codigo = 'R-08' and version <> 2 and vigente;
insert into public.plantillas_rutina (codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase)
values (
  'R-08',
  2,
  true,
  'Inventario de alimento e insumos',
  'planta_alimentos,bodega',
  array['CDMX', 'VER', 'VCZ', 'TET', 'COL']::text[],
  '{
  "tipo": "por_evento",
  "momento": "Entradas y salidas al momento; conteo físico el día de conteo del centro",
  "nota": "El conteo físico semanal se captura con tipo de movimiento «conteo». SUPUESTO: no genera tarea en Hoy; el bloque 3 puede agregar un recordatorio del conteo."
}'::jsonb,
  'Entradas y salidas por evento; conteo semanal · Conteo físico el día de conteo del centro',
  'centro',
  'Responsable de bodega',
  array['responsable_centro', 'campo', 'logistica']::public.rol_app[],
  '[
  {
    "id": "producto",
    "etiqueta": "Producto",
    "tipo": "texto",
    "catalogo": "insumos",
    "obligatorio": true,
    "paso": "Movimiento",
    "ayuda": "Por ejemplo: alimento de crecimiento, maíz, cajas."
  },
  {
    "id": "tipo_movimiento",
    "etiqueta": "Tipo de movimiento",
    "tipo": "opcion",
    "obligatorio": true,
    "paso": "Movimiento",
    "opciones": [
      {
        "valor": "entrada",
        "etiqueta": "Entrada"
      },
      {
        "valor": "salida",
        "etiqueta": "Salida"
      },
      {
        "valor": "consumo",
        "etiqueta": "Consumo"
      },
      {
        "valor": "conteo",
        "etiqueta": "Conteo físico"
      }
    ]
  },
  {
    "id": "cantidad",
    "etiqueta": "Cantidad",
    "tipo": "decimal",
    "min": 0,
    "max": 100000,
    "obligatorio": true,
    "paso": "Cantidad"
  },
  {
    "id": "unidad",
    "etiqueta": "Unidad",
    "tipo": "opcion",
    "obligatorio": true,
    "paso": "Cantidad",
    "opciones": [
      {
        "valor": "bulto_20",
        "etiqueta": "Bultos de 20 kg"
      },
      {
        "valor": "bulto_25",
        "etiqueta": "Bultos de 25 kg"
      },
      {
        "valor": "bulto_40",
        "etiqueta": "Bultos de 40 kg"
      },
      {
        "valor": "bulto_50",
        "etiqueta": "Bultos de 50 kg"
      },
      {
        "valor": "kg",
        "etiqueta": "Kilos"
      },
      {
        "valor": "litros",
        "etiqueta": "Litros"
      },
      {
        "valor": "frascos",
        "etiqueta": "Frascos"
      },
      {
        "valor": "piezas",
        "etiqueta": "Piezas"
      }
    ]
  },
  {
    "id": "cantidad_kg",
    "etiqueta": "Cantidad en kilos",
    "tipo": "calculado",
    "unidad": "kg",
    "formula": "convertir_a_kg(cantidad, unidad)",
    "paso": "Cantidad"
  },
  {
    "id": "origen_destino",
    "etiqueta": "Origen o destino",
    "tipo": "texto",
    "paso": "Cantidad"
  },
  {
    "id": "comprobante",
    "etiqueta": "Foto del comprobante",
    "tipo": "foto",
    "obligatorio": true,
    "paso": "Comprobante",
    "ayuda": "Si lo preparaste aquí, toma los costales.",
    "visibleSi": {
      "campo": "tipo_movimiento",
      "igual": "entrada"
    }
  }
]'::jsonb,
  '[
  {
    "tipo": "no_mayor_que",
    "campo": "cantidad_kg",
    "otro": "contexto.existencia_kg",
    "severidad": "aviso",
    "mensaje": "Con esta salida la existencia queda negativa. Revisa la cantidad o registra la entrada que falta."
  }
]'::jsonb,
  'obligatoria',
  'SOP-ABA-01, SOP-PRO-08',
  'Días de alimento, consumo real contra estándar',
  1
)
on conflict (codigo, version) do update set vigente = excluded.vigente;

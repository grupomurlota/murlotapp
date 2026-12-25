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
-- Plantillas: R-01, R-02, R-08
-- =============================================================================

-- R-01 · Bitácora diaria de reproductoras (versión 2)
update public.plantillas_rutina set vigente = false where codigo = 'R-01' and version <> 2 and vigente;
insert into public.plantillas_rutina (codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase)
values (
  'R-01',
  2,
  true,
  'Bitácora diaria de reproductoras',
  'reproductora',
  array['VER', 'VCZ', 'TET']::text[],
  '{
  "tipo": "diaria",
  "momento": "Cierre del día"
}'::jsonb,
  'Diaria · Cierre del día',
  'parvada',
  'Personal de campo',
  array['campo', 'responsable_centro']::public.rol_app[],
  '[
  {
    "id": "parvada",
    "etiqueta": "Caseta o parvada",
    "tipo": "parvada",
    "obligatorio": true,
    "paso": "Aves",
    "ayuda": "La app la llena con la parvada de la tarea."
  },
  {
    "id": "hembras_presentes",
    "etiqueta": "Hembras presentes",
    "tipo": "entero",
    "unidad": "aves",
    "min": 0,
    "max": 20000,
    "obligatorio": true,
    "paso": "Aves"
  },
  {
    "id": "machos_presentes",
    "etiqueta": "Machos presentes",
    "tipo": "entero",
    "unidad": "aves",
    "min": 0,
    "max": 5000,
    "obligatorio": true,
    "paso": "Aves"
  },
  {
    "id": "mortalidad_hembras",
    "etiqueta": "Hembras muertas",
    "tipo": "entero",
    "unidad": "aves",
    "min": 0,
    "obligatorio": true,
    "paso": "Mortalidad"
  },
  {
    "id": "mortalidad_machos",
    "etiqueta": "Machos muertos",
    "tipo": "entero",
    "unidad": "aves",
    "min": 0,
    "obligatorio": true,
    "paso": "Mortalidad"
  },
  {
    "id": "alimento_tipo",
    "etiqueta": "Tipo de alimento",
    "tipo": "opcion",
    "obligatorio": true,
    "paso": "Alimento",
    "opciones": [
      {
        "valor": "reproductora",
        "etiqueta": "Reproductora"
      },
      {
        "valor": "prepostura",
        "etiqueta": "Prepostura"
      },
      {
        "valor": "postura",
        "etiqueta": "Postura"
      },
      {
        "valor": "macho",
        "etiqueta": "Macho"
      },
      {
        "valor": "otro",
        "etiqueta": "Otro"
      }
    ]
  },
  {
    "id": "alimento_cantidad",
    "etiqueta": "Alimento servido",
    "tipo": "decimal",
    "min": 0,
    "max": 5000,
    "obligatorio": true,
    "paso": "Alimento"
  },
  {
    "id": "alimento_unidad",
    "etiqueta": "Unidad del alimento",
    "tipo": "opcion",
    "obligatorio": true,
    "paso": "Alimento",
    "opciones": [
      {
        "valor": "kg",
        "etiqueta": "Kilos"
      },
      {
        "valor": "costal_20",
        "etiqueta": "Costales de 20 kg"
      },
      {
        "valor": "costal_25",
        "etiqueta": "Costales de 25 kg"
      },
      {
        "valor": "costal_40",
        "etiqueta": "Costales de 40 kg"
      },
      {
        "valor": "costal_50",
        "etiqueta": "Costales de 50 kg"
      }
    ]
  },
  {
    "id": "alimento_kg",
    "etiqueta": "Alimento en kilos",
    "tipo": "calculado",
    "unidad": "kg",
    "formula": "convertir_a_kg(alimento_cantidad, alimento_unidad)",
    "paso": "Alimento"
  },
  {
    "id": "alimento_como",
    "etiqueta": "¿Cómo sacaste la cantidad?",
    "tipo": "opcion",
    "obligatorio": true,
    "recordar": true,
    "paso": "Alimento",
    "opciones": [
      {
        "valor": "pesado",
        "etiqueta": "Lo pesé o conté costales"
      },
      {
        "valor": "calculado",
        "etiqueta": "Lo calculé por número de aves"
      }
    ]
  },
  {
    "id": "agua_litros",
    "etiqueta": "Agua",
    "tipo": "decimal",
    "unidad": "L",
    "min": 0,
    "max": 20000,
    "paso": "Agua",
    "ayuda": "Solo si la mediste. Si no, déjala vacía."
  },
  {
    "id": "huevo_primera_incubable",
    "etiqueta": "Primera incubable",
    "tipo": "entero",
    "unidad": "piezas",
    "min": 0,
    "obligatorio": true,
    "paso": "Huevo"
  },
  {
    "id": "huevo_primera_no_incubable",
    "etiqueta": "Primera no incubable",
    "tipo": "entero",
    "unidad": "piezas",
    "min": 0,
    "obligatorio": true,
    "paso": "Huevo"
  },
  {
    "id": "huevo_jumbo",
    "etiqueta": "Jumbo",
    "tipo": "entero",
    "unidad": "piezas",
    "min": 0,
    "obligatorio": true,
    "paso": "Huevo"
  },
  {
    "id": "huevo_canica",
    "etiqueta": "Canica",
    "tipo": "entero",
    "unidad": "piezas",
    "min": 0,
    "obligatorio": true,
    "paso": "Huevo"
  },
  {
    "id": "huevo_fragil",
    "etiqueta": "Frágil",
    "tipo": "entero",
    "unidad": "piezas",
    "min": 0,
    "obligatorio": true,
    "paso": "Huevo"
  },
  {
    "id": "huevo_deforme",
    "etiqueta": "Deforme",
    "tipo": "entero",
    "unidad": "piezas",
    "min": 0,
    "obligatorio": true,
    "paso": "Huevo"
  },
  {
    "id": "huevo_roto",
    "etiqueta": "Roto",
    "tipo": "entero",
    "unidad": "piezas",
    "min": 0,
    "obligatorio": true,
    "paso": "Huevo"
  },
  {
    "id": "huevo_picado",
    "etiqueta": "Picado",
    "tipo": "entero",
    "unidad": "piezas",
    "min": 0,
    "obligatorio": true,
    "paso": "Huevo"
  },
  {
    "id": "total_huevo",
    "etiqueta": "Total de huevo",
    "tipo": "calculado",
    "unidad": "piezas",
    "formula": "suma(huevo_primera_incubable, huevo_primera_no_incubable, huevo_jumbo, huevo_canica, huevo_fragil, huevo_deforme, huevo_roto, huevo_picado)",
    "paso": "Huevo"
  },
  {
    "id": "porcentaje_postura",
    "etiqueta": "% de postura",
    "tipo": "calculado",
    "unidad": "%",
    "formula": "porcentaje(total_huevo, hembras_presentes)",
    "paso": "Huevo",
    "ayuda": "Total de huevo entre hembras presentes, por 100."
  },
  {
    "id": "porcentaje_incubable",
    "etiqueta": "% de huevo incubable",
    "tipo": "calculado",
    "unidad": "%",
    "formula": "porcentaje(huevo_primera_incubable, total_huevo)",
    "paso": "Huevo"
  },
  {
    "id": "observaciones",
    "etiqueta": "Observaciones",
    "tipo": "texto",
    "paso": "Observaciones"
  },
  {
    "id": "foto",
    "etiqueta": "Foto",
    "tipo": "foto",
    "paso": "Observaciones"
  }
]'::jsonb,
  '[
  {
    "tipo": "no_mayor_que",
    "campo": "mortalidad_hembras",
    "otro": "hembras_presentes",
    "mensaje": "Las hembras muertas no pueden ser más que las presentes."
  },
  {
    "tipo": "no_mayor_que",
    "campo": "mortalidad_machos",
    "otro": "machos_presentes",
    "mensaje": "Los machos muertos no pueden ser más que los presentes."
  },
  {
    "tipo": "no_mayor_que",
    "campo": "hembras_presentes",
    "otro": "contexto.hembras_actuales",
    "severidad": "aviso",
    "mensaje": "Anotaste más hembras de las que tiene la parvada. ¿Hubo un movimiento sin registrar?"
  },
  {
    "tipo": "rango",
    "campo": "porcentaje_postura",
    "max": 100,
    "severidad": "aviso",
    "mensaje": "La postura pasa de 100 %. Revisa el huevo y las hembras presentes."
  },
  {
    "tipo": "repite_ayer",
    "campos": [
      "hembras_presentes",
      "machos_presentes",
      "mortalidad_hembras",
      "mortalidad_machos",
      "alimento_cantidad",
      "agua_litros",
      "huevo_primera_incubable",
      "huevo_primera_no_incubable",
      "huevo_jumbo",
      "huevo_canica",
      "huevo_fragil",
      "huevo_deforme",
      "huevo_roto",
      "huevo_picado"
    ]
  },
  {
    "tipo": "umbral",
    "indicador": "caida_postura_7_dias",
    "campo": "porcentaje_postura"
  },
  {
    "tipo": "umbral",
    "indicador": "mortalidad_diaria",
    "campo": "mortalidad_hembras"
  }
]'::jsonb,
  'opcional',
  'SOP-PRO-01, SOP-PRO-07',
  '% postura, huevo incubable, mortalidad, consumo real contra estándar',
  1
)
on conflict (codigo, version) do update set vigente = excluded.vigente;

-- R-02 · Bitácora diaria de crecimiento (versión 2)
update public.plantillas_rutina set vigente = false where codigo = 'R-02' and version <> 2 and vigente;
insert into public.plantillas_rutina (codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase)
values (
  'R-02',
  2,
  true,
  'Bitácora diaria de crecimiento',
  'crecedora',
  array['CDMX', 'VER', 'VCZ', 'TET', 'COL']::text[],
  '{
  "tipo": "diaria",
  "momento": "Cierre del día"
}'::jsonb,
  'Diaria · Cierre del día',
  'parvada',
  'Personal de campo',
  array['campo', 'responsable_centro']::public.rol_app[],
  '[
  {
    "id": "parvada",
    "etiqueta": "Corral y parvada",
    "tipo": "parvada",
    "obligatorio": true,
    "paso": "Aves",
    "ayuda": "La app la llena con la parvada de la tarea."
  },
  {
    "id": "hembras_presentes",
    "etiqueta": "Hembras presentes",
    "tipo": "entero",
    "unidad": "aves",
    "min": 0,
    "max": 20000,
    "obligatorio": true,
    "paso": "Aves"
  },
  {
    "id": "mortalidad",
    "etiqueta": "Aves muertas",
    "tipo": "entero",
    "unidad": "aves",
    "min": 0,
    "obligatorio": true,
    "paso": "Mortalidad"
  },
  {
    "id": "alimento_etapa",
    "etiqueta": "Alimento por etapa",
    "tipo": "opcion",
    "obligatorio": true,
    "paso": "Alimento",
    "opciones": [
      {
        "valor": "iniciador",
        "etiqueta": "Iniciador"
      },
      {
        "valor": "crecimiento",
        "etiqueta": "Crecimiento"
      },
      {
        "valor": "desarrollo",
        "etiqueta": "Desarrollo"
      }
    ]
  },
  {
    "id": "alimento_cantidad",
    "etiqueta": "Cantidad de alimento",
    "tipo": "decimal",
    "min": 0,
    "max": 5000,
    "obligatorio": true,
    "paso": "Alimento"
  },
  {
    "id": "alimento_unidad",
    "etiqueta": "Unidad del alimento",
    "tipo": "opcion",
    "obligatorio": true,
    "paso": "Alimento",
    "opciones": [
      {
        "valor": "kg",
        "etiqueta": "Kilos"
      },
      {
        "valor": "costal_20",
        "etiqueta": "Costales de 20 kg"
      },
      {
        "valor": "costal_25",
        "etiqueta": "Costales de 25 kg"
      },
      {
        "valor": "costal_40",
        "etiqueta": "Costales de 40 kg"
      },
      {
        "valor": "costal_50",
        "etiqueta": "Costales de 50 kg"
      }
    ]
  },
  {
    "id": "alimento_kg",
    "etiqueta": "Alimento en kilos",
    "tipo": "calculado",
    "unidad": "kg",
    "formula": "convertir_a_kg(alimento_cantidad, alimento_unidad)",
    "paso": "Alimento"
  },
  {
    "id": "alimento_como",
    "etiqueta": "¿Cómo sacaste la cantidad?",
    "tipo": "opcion",
    "obligatorio": true,
    "recordar": true,
    "paso": "Alimento",
    "opciones": [
      {
        "valor": "pesado",
        "etiqueta": "Lo pesé o conté costales"
      },
      {
        "valor": "calculado",
        "etiqueta": "Lo calculé por número de aves"
      }
    ]
  },
  {
    "id": "agua_litros",
    "etiqueta": "Agua",
    "tipo": "decimal",
    "unidad": "L",
    "min": 0,
    "max": 20000,
    "paso": "Agua",
    "ayuda": "Solo si la mediste. Si no, déjala vacía."
  },
  {
    "id": "temperatura_criadora",
    "etiqueta": "Temperatura de la criadora",
    "tipo": "decimal",
    "unidad": "°C",
    "min": 0,
    "max": 50,
    "paso": "Ambiente",
    "ayuda": "Si el corral ya no usa criadora, déjalo vacío."
  },
  {
    "id": "comportamiento",
    "etiqueta": "Comportamiento",
    "tipo": "opcion",
    "obligatorio": true,
    "paso": "Ambiente",
    "opciones": [
      {
        "valor": "normal",
        "etiqueta": "Normal"
      },
      {
        "valor": "decaido",
        "etiqueta": "Decaído"
      },
      {
        "valor": "picaje",
        "etiqueta": "Picaje"
      }
    ]
  },
  {
    "id": "foto",
    "etiqueta": "Foto",
    "tipo": "foto",
    "paso": "Ambiente",
    "ayuda": "Tómala si hay mortalidad alta o algo raro en el corral."
  }
]'::jsonb,
  '[
  {
    "tipo": "no_mayor_que",
    "campo": "mortalidad",
    "otro": "hembras_presentes",
    "mensaje": "Las aves muertas no pueden ser más que las presentes."
  },
  {
    "tipo": "no_mayor_que",
    "campo": "hembras_presentes",
    "otro": "contexto.hembras_actuales",
    "severidad": "aviso",
    "mensaje": "Anotaste más aves de las que tiene la parvada. ¿Hubo un movimiento sin registrar?"
  },
  {
    "tipo": "rango",
    "campo": "temperatura_criadora",
    "min": 18,
    "max": 38,
    "severidad": "aviso"
  },
  {
    "tipo": "repite_ayer",
    "campos": [
      "hembras_presentes",
      "mortalidad",
      "alimento_cantidad",
      "agua_litros",
      "temperatura_criadora"
    ]
  },
  {
    "tipo": "umbral",
    "indicador": "mortalidad_diaria",
    "campo": "mortalidad"
  },
  {
    "tipo": "umbral",
    "indicador": "mortalidad_acumulada_12_semanas"
  }
]'::jsonb,
  'opcional',
  'SOP-PRO-06',
  'Mortalidad acumulada a 12 semanas, consumo real contra estándar',
  1
)
on conflict (codigo, version) do update set vigente = excluded.vigente;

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

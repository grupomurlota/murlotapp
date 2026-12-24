-- =============================================================================
-- MurlotApp · 0022_plantillas_aves.sql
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
-- Plantillas: R-05, R-07
-- =============================================================================

-- R-05 · Vacunación (versión 2)
update public.plantillas_rutina set vigente = false where codigo = 'R-05' and version <> 2 and vigente;
insert into public.plantillas_rutina (codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase)
values (
  'R-05',
  2,
  true,
  'Vacunación',
  'crecedora,reproductora',
  array['CDMX', 'VER', 'VCZ', 'TET', 'COL']::text[],
  '{
  "tipo": "calendario",
  "momento": "Miércoles (plan de Veranda) o fecha programada",
  "nota": "Las tareas salen del calendario de vacunación de cada parvada (bloque 3, RF-CEN-09)."
}'::jsonb,
  'Según calendario de la parvada · Miércoles (plan de Veranda) o fecha programada',
  'parvada',
  'Responsable o MVZ',
  array['responsable_centro', 'mvz']::public.rol_app[],
  '[
  {
    "id": "parvada",
    "etiqueta": "Parvada",
    "tipo": "parvada",
    "obligatorio": true,
    "paso": "Vacuna"
  },
  {
    "id": "vacuna",
    "etiqueta": "Vacuna",
    "tipo": "opcion",
    "obligatorio": true,
    "paso": "Vacuna",
    "opciones": [
      {
        "valor": "marek",
        "etiqueta": "Marek"
      },
      {
        "valor": "gumboro",
        "etiqueta": "Gumboro"
      },
      {
        "valor": "bronquitis",
        "etiqueta": "Bronquitis"
      },
      {
        "valor": "viruela",
        "etiqueta": "Viruela"
      },
      {
        "valor": "triple",
        "etiqueta": "Triple"
      },
      {
        "valor": "nc_bronquitis",
        "etiqueta": "NC + Bronquitis"
      },
      {
        "valor": "encefalomielitis",
        "etiqueta": "Encefalomielitis"
      },
      {
        "valor": "otra",
        "etiqueta": "Otra"
      }
    ]
  },
  {
    "id": "via",
    "etiqueta": "Vía",
    "tipo": "opcion",
    "obligatorio": true,
    "paso": "Vacuna",
    "opciones": [
      {
        "valor": "ocular",
        "etiqueta": "Ocular"
      },
      {
        "valor": "nasal",
        "etiqueta": "Nasal"
      },
      {
        "valor": "agua",
        "etiqueta": "Agua de bebida"
      },
      {
        "valor": "aspersion",
        "etiqueta": "Aspersión"
      },
      {
        "valor": "puncion_ala",
        "etiqueta": "Punción en el ala"
      },
      {
        "valor": "subcutanea",
        "etiqueta": "Subcutánea"
      },
      {
        "valor": "intramuscular",
        "etiqueta": "Intramuscular"
      }
    ]
  },
  {
    "id": "frascos",
    "etiqueta": "Frascos",
    "tipo": "entero",
    "unidad": "frascos",
    "min": 1,
    "max": 100,
    "obligatorio": true,
    "paso": "Biológico"
  },
  {
    "id": "lote_biologico",
    "etiqueta": "Lote del biológico",
    "tipo": "texto",
    "obligatorio": true,
    "paso": "Biológico"
  },
  {
    "id": "aves_vacunadas",
    "etiqueta": "Aves vacunadas",
    "tipo": "entero",
    "unidad": "aves",
    "min": 1,
    "obligatorio": true,
    "paso": "Biológico"
  },
  {
    "id": "foto_frasco",
    "etiqueta": "Foto del frasco con el lote",
    "tipo": "foto",
    "obligatorio": true,
    "paso": "Biológico"
  }
]'::jsonb,
  '[
  {
    "tipo": "no_mayor_que",
    "campo": "aves_vacunadas",
    "otro": "contexto.aves_presentes",
    "severidad": "aviso",
    "mensaje": "La app calcula menos aves. Si contaste bien, sigue; después registra un conteo."
  }
]'::jsonb,
  'obligatoria',
  'SOP-PRO-04',
  'Vacunación al día',
  1
)
on conflict (codigo, version) do update set vigente = excluded.vigente;

-- R-07 · Movimiento de parvada (versión 2)
update public.plantillas_rutina set vigente = false where codigo = 'R-07' and version <> 2 and vigente;
insert into public.plantillas_rutina (codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase)
values (
  'R-07',
  2,
  true,
  'Movimiento de parvada',
  'crecedora,reproductora',
  array['CDMX', 'VER', 'VCZ', 'TET', 'COL']::text[],
  '{
  "tipo": "por_evento",
  "momento": "Al mover aves"
}'::jsonb,
  'Por evento · Al mover aves',
  'parvada',
  'Responsable',
  array['responsable_centro', 'mvz']::public.rol_app[],
  '[
  {
    "id": "parvada",
    "etiqueta": "Parvada",
    "tipo": "parvada",
    "obligatorio": true,
    "paso": "Movimiento"
  },
  {
    "id": "tipo",
    "etiqueta": "Tipo de movimiento",
    "tipo": "opcion",
    "obligatorio": true,
    "paso": "Movimiento",
    "opciones": [
      {
        "valor": "traslado",
        "etiqueta": "Mover toda la parvada"
      },
      {
        "valor": "separar",
        "etiqueta": "Separar aves en otra parvada"
      },
      {
        "valor": "juntar",
        "etiqueta": "Juntar con otra parvada"
      },
      {
        "valor": "entrada",
        "etiqueta": "Entrada o reposición"
      },
      {
        "valor": "salida_cliente",
        "etiqueta": "Salida a cliente u otra granja"
      },
      {
        "valor": "salida_centro",
        "etiqueta": "Salida a otro centro"
      },
      {
        "valor": "descarte",
        "etiqueta": "Descarte"
      },
      {
        "valor": "sexado",
        "etiqueta": "Sexado"
      },
      {
        "valor": "conteo",
        "etiqueta": "Conteo de aves"
      },
      {
        "valor": "cierre",
        "etiqueta": "Cerrar la parvada"
      }
    ]
  },
  {
    "id": "fecha_movimiento",
    "etiqueta": "Fecha del movimiento",
    "tipo": "fecha",
    "paso": "Movimiento",
    "ayuda": "Déjalo vacío si fue hoy"
  },
  {
    "id": "parvada_destino",
    "etiqueta": "Parvada que las recibe",
    "tipo": "parvada",
    "obligatorio": true,
    "paso": "Movimiento",
    "visibleSi": {
      "campo": "tipo",
      "igual": "juntar"
    }
  },
  {
    "id": "de_corral",
    "etiqueta": "De corral",
    "tipo": "area",
    "obligatorio": true,
    "paso": "Movimiento",
    "visibleSi": {
      "campo": "tipo",
      "igual": [
        "traslado",
        "separar",
        "juntar",
        "salida_cliente",
        "salida_centro",
        "descarte"
      ]
    }
  },
  {
    "id": "a_corral",
    "etiqueta": "A corral",
    "tipo": "area",
    "obligatorio": true,
    "paso": "Movimiento",
    "visibleSi": {
      "campo": "tipo",
      "igual": [
        "traslado",
        "separar"
      ]
    }
  },
  {
    "id": "codigo_nuevo",
    "etiqueta": "Código de la parvada nueva",
    "tipo": "texto",
    "paso": "Movimiento",
    "ayuda": "Si lo dejas vacío, será el de la parvada de origen más «-B».",
    "visibleSi": {
      "campo": "tipo",
      "igual": "separar"
    }
  },
  {
    "id": "procedencia",
    "etiqueta": "De dónde vienen",
    "tipo": "texto",
    "paso": "Movimiento",
    "visibleSi": {
      "campo": "tipo",
      "igual": "entrada"
    }
  },
  {
    "id": "hembras",
    "etiqueta": "Hembras",
    "tipo": "entero",
    "unidad": "aves",
    "min": 0,
    "obligatorio": true,
    "paso": "Número de aves",
    "ayuda": "Pon 0 si no hay",
    "visibleSi": {
      "campo": "tipo",
      "igual": [
        "separar",
        "juntar",
        "entrada",
        "salida_cliente",
        "salida_centro",
        "descarte",
        "sexado",
        "conteo"
      ]
    }
  },
  {
    "id": "machos",
    "etiqueta": "Machos",
    "tipo": "entero",
    "unidad": "aves",
    "min": 0,
    "obligatorio": true,
    "paso": "Número de aves",
    "ayuda": "Pon 0 si no hay",
    "visibleSi": {
      "campo": "tipo",
      "igual": [
        "separar",
        "juntar",
        "entrada",
        "salida_cliente",
        "salida_centro",
        "descarte",
        "sexado",
        "conteo"
      ]
    }
  },
  {
    "id": "aves",
    "etiqueta": "Total de aves",
    "tipo": "calculado",
    "unidad": "aves",
    "formula": "suma(hembras, machos)",
    "paso": "Número de aves",
    "visibleSi": {
      "campo": "tipo",
      "igual": [
        "separar",
        "juntar",
        "entrada",
        "salida_cliente",
        "salida_centro",
        "descarte",
        "sexado",
        "conteo"
      ]
    }
  },
  {
    "id": "cliente_granja",
    "etiqueta": "Cliente o granja",
    "tipo": "texto",
    "obligatorio": true,
    "paso": "Salida de aves",
    "visibleSi": {
      "campo": "tipo",
      "igual": "salida_cliente"
    }
  },
  {
    "id": "foto_salida",
    "etiqueta": "Foto de la salida",
    "tipo": "foto",
    "obligatorio": true,
    "paso": "Salida de aves",
    "visibleSi": {
      "campo": "tipo",
      "igual": "salida_cliente"
    }
  },
  {
    "id": "centro_destino",
    "etiqueta": "Centro al que van",
    "tipo": "centro",
    "obligatorio": true,
    "paso": "Salida de aves",
    "visibleSi": {
      "campo": "tipo",
      "igual": "salida_centro"
    }
  },
  {
    "id": "motivo",
    "etiqueta": "Motivo",
    "tipo": "texto",
    "paso": "Motivo",
    "obligatorioSi": {
      "campo": "tipo",
      "igual": "cierre"
    },
    "visibleSi": {
      "campo": "tipo",
      "igual": [
        "conteo",
        "cierre"
      ]
    }
  }
]'::jsonb,
  '[
  {
    "tipo": "no_mayor_que",
    "campo": "fecha_movimiento",
    "otro": "contexto.fecha",
    "severidad": "error",
    "mensaje": "El movimiento no puede tener una fecha posterior a la de esta captura. Si fue el mismo día, deja la fecha vacía."
  },
  {
    "tipo": "rango",
    "campo": "aves",
    "min": 1,
    "severidad": "error",
    "mensaje": "Escribe cuántas aves son: por lo menos una.",
    "si": {
      "campo": "tipo",
      "igual": [
        "separar",
        "juntar",
        "entrada",
        "salida_cliente",
        "salida_centro",
        "descarte"
      ]
    }
  },
  {
    "tipo": "no_mayor_que",
    "campo": "hembras",
    "otro": "contexto.hembras_actuales",
    "severidad": "aviso",
    "mensaje": "La app calcula menos aves. Si contaste bien, sigue; después registra un conteo.",
    "si": {
      "campo": "tipo",
      "igual": [
        "separar",
        "juntar",
        "salida_cliente",
        "salida_centro",
        "descarte"
      ]
    }
  },
  {
    "tipo": "no_mayor_que",
    "campo": "machos",
    "otro": "contexto.machos_actuales",
    "severidad": "aviso",
    "mensaje": "La app calcula menos aves. Si contaste bien, sigue; después registra un conteo.",
    "si": {
      "campo": "tipo",
      "igual": [
        "separar",
        "juntar",
        "salida_cliente",
        "salida_centro",
        "descarte"
      ]
    }
  }
]'::jsonb,
  'obligatoria',
  'SOP-PRO-06, SOP-COM-01',
  'Aves disponibles contra comprometidas',
  1
)
on conflict (codigo, version) do update set vigente = excluded.vigente;

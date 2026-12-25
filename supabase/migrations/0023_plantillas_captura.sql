-- =============================================================================
-- MurlotApp · 0023_plantillas_captura.sql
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
-- Plantillas: R-04, R-10, R-19, R-26, R-27
-- =============================================================================

-- R-04 · Lote de incubación (versión 2)
update public.plantillas_rutina set vigente = false where codigo = 'R-04' and version <> 2 and vigente;
insert into public.plantillas_rutina (codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase)
values (
  'R-04',
  2,
  true,
  'Lote de incubación',
  'incubacion',
  array['VER', 'VCZ']::text[],
  '{
  "tipo": "por_evento",
  "momento": "Carga, paso a nacedora y eclosión",
  "nota": "Plan de Veranda: jueves carga, martes nacedora. Un lote se captura en tres momentos."
}'::jsonb,
  'Por evento (carga, nacedora, eclosión) · Jueves carga; martes nacedora (plan de Veranda)',
  'centro',
  'Responsable de incubación',
  array['responsable_centro', 'campo']::public.rol_app[],
  '[
  {
    "id": "incubadora",
    "etiqueta": "Incubadora",
    "tipo": "area",
    "obligatorio": true,
    "paso": "Carga"
  },
  {
    "id": "fecha_ingreso",
    "etiqueta": "Fecha de ingreso",
    "tipo": "fecha",
    "obligatorio": true,
    "paso": "Carga"
  },
  {
    "id": "hora_ingreso",
    "etiqueta": "Hora de ingreso",
    "tipo": "hora",
    "obligatorio": true,
    "paso": "Carga"
  },
  {
    "id": "huevos_ingresados",
    "etiqueta": "Huevos ingresados",
    "tipo": "entero",
    "unidad": "huevos",
    "min": 1,
    "max": 50000,
    "obligatorio": true,
    "paso": "Carga"
  },
  {
    "id": "linea",
    "etiqueta": "Línea",
    "tipo": "opcion",
    "obligatorio": true,
    "paso": "Carga",
    "opciones": [
      {
        "valor": "domi",
        "etiqueta": "Domi"
      },
      {
        "valor": "tetra",
        "etiqueta": "Tetra"
      },
      {
        "valor": "coral",
        "etiqueta": "Coral"
      },
      {
        "valor": "otra",
        "etiqueta": "Otra"
      }
    ]
  },
  {
    "id": "nacedora",
    "etiqueta": "Nacedora",
    "tipo": "area",
    "paso": "Nacedora"
  },
  {
    "id": "fecha_nacedora",
    "etiqueta": "Fecha a nacedora",
    "tipo": "fecha",
    "paso": "Nacedora"
  },
  {
    "id": "descartados",
    "etiqueta": "Huevos descartados al pasar",
    "tipo": "entero",
    "unidad": "huevos",
    "min": 0,
    "paso": "Nacedora"
  },
  {
    "id": "huevos_a_nacedora",
    "etiqueta": "Huevos que pasaron a nacedora",
    "tipo": "entero",
    "unidad": "huevos",
    "min": 0,
    "max": 50000,
    "paso": "Nacedora"
  },
  {
    "id": "fecha_eclosion",
    "etiqueta": "Fecha de eclosión",
    "tipo": "fecha",
    "paso": "Eclosión"
  },
  {
    "id": "nacidos_vivos",
    "etiqueta": "Nacidos vivos",
    "tipo": "entero",
    "unidad": "aves",
    "min": 0,
    "paso": "Eclosión"
  },
  {
    "id": "nacidos_muertos",
    "etiqueta": "Nacidos muertos",
    "tipo": "entero",
    "unidad": "aves",
    "min": 0,
    "paso": "Eclosión"
  },
  {
    "id": "no_nacidos",
    "etiqueta": "No nacidos",
    "tipo": "entero",
    "unidad": "huevos",
    "min": 0,
    "paso": "Eclosión"
  },
  {
    "id": "hembras",
    "etiqueta": "Hembras",
    "tipo": "entero",
    "unidad": "aves",
    "min": 0,
    "paso": "Eclosión"
  },
  {
    "id": "machos",
    "etiqueta": "Machos",
    "tipo": "entero",
    "unidad": "aves",
    "min": 0,
    "paso": "Eclosión"
  },
  {
    "id": "resultado_total",
    "etiqueta": "Vivos, muertos y no nacidos",
    "tipo": "calculado",
    "unidad": "huevos",
    "formula": "suma(nacidos_vivos, nacidos_muertos, no_nacidos)",
    "paso": "Eclosión"
  },
  {
    "id": "sexados",
    "etiqueta": "Hembras y machos",
    "tipo": "calculado",
    "unidad": "aves",
    "formula": "suma(hembras, machos)",
    "paso": "Eclosión"
  },
  {
    "id": "porcentaje_nacimiento",
    "etiqueta": "% de nacimiento",
    "tipo": "calculado",
    "unidad": "%",
    "formula": "porcentaje(nacidos_vivos, huevos_a_nacedora)",
    "paso": "Eclosión",
    "ayuda": "Nacidos vivos entre huevos que pasaron a nacedora, por 100."
  },
  {
    "id": "porcentaje_sobre_ingresados",
    "etiqueta": "% sobre huevos ingresados",
    "tipo": "calculado",
    "unidad": "%",
    "formula": "porcentaje(nacidos_vivos, huevos_ingresados)",
    "paso": "Eclosión",
    "ayuda": "Nacidos vivos entre huevos ingresados, por 100."
  },
  {
    "id": "foto",
    "etiqueta": "Foto",
    "tipo": "foto",
    "paso": "Eclosión"
  }
]'::jsonb,
  '[
  {
    "tipo": "no_mayor_que",
    "campo": "descartados",
    "otro": "huevos_ingresados",
    "mensaje": "Los huevos descartados no pueden ser más que los ingresados."
  },
  {
    "tipo": "no_mayor_que",
    "campo": "huevos_a_nacedora",
    "otro": "huevos_ingresados",
    "severidad": "aviso",
    "mensaje": "Pasaron a nacedora más huevos que los ingresados. Si contaste bien, sigue."
  },
  {
    "tipo": "no_mayor_que",
    "campo": "resultado_total",
    "otro": "huevos_a_nacedora",
    "severidad": "aviso",
    "mensaje": "Nacidos vivos, muertos y no nacidos suman más que los huevos que pasaron a nacedora. Si contaste bien, sigue."
  },
  {
    "tipo": "no_mayor_que",
    "campo": "sexados",
    "otro": "nacidos_vivos",
    "mensaje": "Hembras y machos no pueden ser más que los nacidos vivos."
  },
  {
    "tipo": "umbral",
    "indicador": "nacimiento_por_lote",
    "campo": "porcentaje_nacimiento"
  }
]'::jsonb,
  'opcional',
  'SOP-PRO-05',
  'Nacimientos por lote',
  1
)
on conflict (codigo, version) do update set vigente = excluded.vigente;

-- R-10 · Limpieza y desinfección (versión 2)
update public.plantillas_rutina set vigente = false where codigo = 'R-10' and version <> 2 and vigente;
insert into public.plantillas_rutina (codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase)
values (
  'R-10',
  2,
  true,
  'Limpieza y desinfección',
  'centro',
  array['CDMX', 'VER', 'VCZ', 'TET', 'COL']::text[],
  '{
  "tipo": "semanal",
  "dias": [
    1,
    5
  ],
  "momento": "Lunes equipo y nidos; viernes corrales (plan de Veranda)"
}'::jsonb,
  'Según plan semanal · Lunes equipo y nidos; viernes corrales (plan de Veranda)',
  'centro',
  'Personal de campo',
  array['campo', 'responsable_centro']::public.rol_app[],
  '[
  {
    "id": "area",
    "etiqueta": "Área",
    "tipo": "area",
    "obligatorio": true,
    "paso": "Limpieza"
  },
  {
    "id": "tipo",
    "etiqueta": "Tipo de limpieza",
    "tipo": "opcion",
    "obligatorio": true,
    "paso": "Limpieza",
    "opciones": [
      {
        "valor": "gallinaza",
        "etiqueta": "Gallinaza"
      },
      {
        "valor": "equipo",
        "etiqueta": "Equipo"
      },
      {
        "valor": "nidos",
        "etiqueta": "Nidos"
      },
      {
        "valor": "incubadora",
        "etiqueta": "Incubadora"
      },
      {
        "valor": "nacedora",
        "etiqueta": "Nacedora"
      },
      {
        "valor": "planta",
        "etiqueta": "Planta"
      },
      {
        "valor": "areas_comunes",
        "etiqueta": "Áreas comunes"
      },
      {
        "valor": "paja_nidos",
        "etiqueta": "Cambio de paja en nidos"
      },
      {
        "valor": "encalado",
        "etiqueta": "Encalado"
      },
      {
        "valor": "control_plagas",
        "etiqueta": "Control de plagas"
      },
      {
        "valor": "otro",
        "etiqueta": "Otro"
      }
    ]
  },
  {
    "id": "tipo_otro",
    "etiqueta": "¿Qué limpieza fue?",
    "tipo": "texto",
    "obligatorio": true,
    "paso": "Limpieza",
    "visibleSi": {
      "campo": "tipo",
      "igual": "otro"
    }
  },
  {
    "id": "producto",
    "etiqueta": "Producto usado",
    "tipo": "texto",
    "paso": "Limpieza"
  },
  {
    "id": "observaciones",
    "etiqueta": "Observaciones",
    "tipo": "texto",
    "paso": "Limpieza"
  },
  {
    "id": "foto_antes",
    "etiqueta": "Foto de antes",
    "tipo": "foto",
    "obligatorio": true,
    "paso": "Fotos"
  },
  {
    "id": "foto_despues",
    "etiqueta": "Foto de después",
    "tipo": "foto",
    "obligatorio": true,
    "paso": "Fotos"
  }
]'::jsonb,
  '[]'::jsonb,
  'obligatoria',
  'SOP-PRO-10',
  'Cumplimiento de rutinas',
  1
)
on conflict (codigo, version) do update set vigente = excluded.vigente;

-- R-19 · Cierre del centro (versión 2)
update public.plantillas_rutina set vigente = false where codigo = 'R-19' and version <> 2 and vigente;
insert into public.plantillas_rutina (codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase)
values (
  'R-19',
  2,
  true,
  'Cierre del centro',
  'centro',
  array['CDMX', 'VER', 'VCZ', 'TET', 'COL']::text[],
  '{
  "tipo": "diaria",
  "momento": "16:15",
  "nota": "Cierre de Veranda. La apertura es otra rutina (R-26)."
}'::jsonb,
  'Diaria · Cierre (16:15) en Veranda',
  'centro',
  'Responsable',
  array['responsable_centro']::public.rol_app[],
  '[
  {
    "id": "hora",
    "etiqueta": "Hora",
    "tipo": "hora",
    "obligatorio": true,
    "paso": "Revisión"
  },
  {
    "id": "revision",
    "etiqueta": "Lista de revisión",
    "tipo": "opciones",
    "paso": "Revisión",
    "ayuda": "Marca lo que revisaste y está bien.",
    "opciones": [
      {
        "valor": "agua",
        "etiqueta": "Agua"
      },
      {
        "valor": "luz",
        "etiqueta": "Luz"
      },
      {
        "valor": "calentadores",
        "etiqueta": "Calentadores"
      },
      {
        "valor": "puertas",
        "etiqueta": "Puertas"
      },
      {
        "valor": "bitacoras_completas",
        "etiqueta": "Bitácoras completas"
      }
    ]
  },
  {
    "id": "observaciones",
    "etiqueta": "Observaciones",
    "tipo": "texto",
    "paso": "Revisión"
  },
  {
    "id": "foto",
    "etiqueta": "Foto",
    "tipo": "foto",
    "paso": "Revisión"
  }
]'::jsonb,
  '[]'::jsonb,
  'opcional',
  'SOP-PRO-02',
  'Cumplimiento de rutinas',
  1
)
on conflict (codigo, version) do update set vigente = excluded.vigente;

-- R-26 · Apertura del centro (versión 1)
update public.plantillas_rutina set vigente = false where codigo = 'R-26' and version <> 1 and vigente;
insert into public.plantillas_rutina (codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase)
values (
  'R-26',
  1,
  true,
  'Apertura del centro',
  'centro',
  array['CDMX', 'VER', 'VCZ', 'TET', 'COL']::text[],
  '{
  "tipo": "diaria",
  "momento": "06:45",
  "nota": "Apertura de Veranda. El cierre es otra rutina (R-19)."
}'::jsonb,
  'Diaria · Apertura (6:45) en Veranda',
  'centro',
  'Responsable',
  array['responsable_centro']::public.rol_app[],
  '[
  {
    "id": "hora",
    "etiqueta": "Hora",
    "tipo": "hora",
    "obligatorio": true,
    "paso": "Revisión"
  },
  {
    "id": "revision",
    "etiqueta": "Lista de revisión",
    "tipo": "opciones",
    "paso": "Revisión",
    "ayuda": "Marca lo que revisaste y está bien.",
    "opciones": [
      {
        "valor": "agua",
        "etiqueta": "Agua"
      },
      {
        "valor": "luz",
        "etiqueta": "Luz"
      },
      {
        "valor": "calentadores",
        "etiqueta": "Calentadores"
      },
      {
        "valor": "puertas",
        "etiqueta": "Puertas"
      }
    ]
  },
  {
    "id": "observaciones",
    "etiqueta": "Observaciones",
    "tipo": "texto",
    "paso": "Revisión"
  },
  {
    "id": "foto",
    "etiqueta": "Foto",
    "tipo": "foto",
    "paso": "Revisión"
  }
]'::jsonb,
  '[]'::jsonb,
  'opcional',
  'SOP-PRO-02',
  'Cumplimiento de rutinas',
  1
)
on conflict (codigo, version) do update set vigente = excluded.vigente;

-- R-27 · Aplazar o aclarar una vacuna (versión 1)
update public.plantillas_rutina set vigente = false where codigo = 'R-27' and version <> 1 and vigente;
insert into public.plantillas_rutina (codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase)
values (
  'R-27',
  1,
  true,
  'Aplazar o aclarar una vacuna',
  'crecedora,reproductora',
  array['CDMX', 'VER', 'VCZ', 'TET', 'COL']::text[],
  '{
  "tipo": "calendario",
  "momento": "Cuando una vacuna no se puso en su fecha",
  "nota": "No genera tarea ni sale en Capturar: se abre desde el calendario de vacunas."
}'::jsonb,
  'Según calendario de la parvada · Cuando una vacuna no se puso en su fecha',
  'parvada',
  'Responsable o MVZ',
  array['responsable_centro', 'mvz']::public.rol_app[],
  '[
  {
    "id": "parvada",
    "etiqueta": "Parvada",
    "tipo": "parvada",
    "obligatorio": true,
    "paso": "Dosis"
  },
  {
    "id": "vacuna",
    "etiqueta": "Vacuna",
    "tipo": "opcion",
    "obligatorio": true,
    "paso": "Dosis",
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
    "id": "semana_plan",
    "etiqueta": "Semana del plan",
    "tipo": "entero",
    "unidad": "semanas",
    "min": 0,
    "max": 120,
    "obligatorio": true,
    "paso": "Dosis",
    "ayuda": "Semana de edad en la que tocaba, según el plan de vacunación."
  },
  {
    "id": "decision",
    "etiqueta": "¿Qué pasó?",
    "tipo": "opcion",
    "obligatorio": true,
    "paso": "Decisión",
    "opciones": [
      {
        "valor": "aplazada",
        "etiqueta": "Se aplaza"
      },
      {
        "valor": "ya_aplicada",
        "etiqueta": "Ya se aplicó"
      }
    ]
  },
  {
    "id": "nueva_fecha",
    "etiqueta": "Nueva fecha",
    "tipo": "fecha",
    "obligatorio": true,
    "paso": "Decisión",
    "visibleSi": {
      "campo": "decision",
      "igual": "aplazada"
    }
  },
  {
    "id": "motivo",
    "etiqueta": "Motivo",
    "tipo": "opcion",
    "obligatorio": true,
    "paso": "Decisión",
    "visibleSi": {
      "campo": "decision",
      "igual": "aplazada"
    },
    "opciones": [
      {
        "valor": "falta_biologico",
        "etiqueta": "No llegó el biológico"
      },
      {
        "valor": "indicacion_mvz",
        "etiqueta": "Lo indicó el MVZ"
      },
      {
        "valor": "clima",
        "etiqueta": "Clima"
      },
      {
        "valor": "manejo",
        "etiqueta": "Manejo de la parvada"
      },
      {
        "valor": "otro",
        "etiqueta": "Otro"
      }
    ]
  },
  {
    "id": "fecha_aplicacion",
    "etiqueta": "Fecha en que se aplicó",
    "tipo": "fecha",
    "obligatorio": true,
    "paso": "Decisión",
    "visibleSi": {
      "campo": "decision",
      "igual": "ya_aplicada"
    }
  },
  {
    "id": "nota",
    "etiqueta": "Nota",
    "tipo": "texto",
    "paso": "Decisión"
  }
]'::jsonb,
  '[
  {
    "tipo": "no_mayor_que",
    "campo": "contexto.fecha",
    "otro": "nueva_fecha",
    "severidad": "error",
    "mensaje": "La nueva fecha ya pasó. Revisa el día, el mes y el año."
  },
  {
    "tipo": "no_mayor_que",
    "campo": "fecha_aplicacion",
    "otro": "contexto.fecha",
    "severidad": "error",
    "mensaje": "La vacuna no pudo aplicarse después del día de esta captura. Revisa el día, el mes y el año."
  }
]'::jsonb,
  'no',
  'SOP-PRO-04',
  'Vacunación al día',
  1
)
on conflict (codigo, version) do update set vigente = excluded.vigente;

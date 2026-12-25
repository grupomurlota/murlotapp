-- =============================================================================
-- MurlotApp · 0031_plantilla_r21_v2.sql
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
-- Plantillas: R-21
-- =============================================================================

-- R-21 · Informe semanal (versión 2)
update public.plantillas_rutina set vigente = false where codigo = 'R-21' and version <> 2 and vigente;
insert into public.plantillas_rutina (codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase)
values (
  'R-21',
  2,
  true,
  'Informe semanal',
  'centro',
  array['CDMX', 'VER', 'VCZ', 'TET', 'COL']::text[],
  '{
  "tipo": "semanal",
  "dias": [
    6
  ],
  "momento": "Sábado"
}'::jsonb,
  'Semanal · Sábado',
  'centro',
  'Lo genera la app; firma el responsable',
  array['responsable_centro']::public.rol_app[],
  '[
  {
    "id": "comentario",
    "etiqueta": "Comentario de la semana",
    "tipo": "texto",
    "paso": "Comentario y firma",
    "ayuda": "Las cifras ya las arma la app. No escribas precios ni pagos."
  },
  {
    "id": "faltaron_rutinas",
    "etiqueta": "¿Faltaron rutinas en la semana?",
    "tipo": "opcion",
    "obligatorio": true,
    "llenaLaApp": true,
    "paso": "Comentario y firma",
    "opciones": [
      {
        "valor": "si",
        "etiqueta": "Sí"
      },
      {
        "valor": "no",
        "etiqueta": "No"
      }
    ]
  },
  {
    "id": "rutinas_faltantes",
    "etiqueta": "¿Cuántas rutinas faltaron?",
    "tipo": "entero",
    "min": 1,
    "llenaLaApp": true,
    "paso": "Comentario y firma",
    "visibleSi": {
      "campo": "faltaron_rutinas",
      "igual": "si"
    }
  },
  {
    "id": "motivo_faltantes",
    "etiqueta": "Motivo de las rutinas faltantes",
    "tipo": "texto",
    "obligatorio": true,
    "paso": "Comentario y firma",
    "ayuda": "Escribe por qué faltaron.",
    "visibleSi": {
      "campo": "faltaron_rutinas",
      "igual": "si"
    }
  },
  {
    "id": "datos_hasta",
    "etiqueta": "Datos hasta",
    "tipo": "texto",
    "llenaLaApp": true,
    "paso": "Comentario y firma",
    "ayuda": "Lo llena la app; déjalo vacío."
  },
  {
    "id": "firma",
    "etiqueta": "Reviso y firmo el informe",
    "tipo": "booleano",
    "obligatorio": true,
    "debeSerSi": true,
    "paso": "Comentario y firma"
  }
]'::jsonb,
  '[]'::jsonb,
  'no',
  'SOP-PRO-02',
  'Reporte a tiempo',
  1
)
on conflict (codigo, version) do update set vigente = excluded.vigente;

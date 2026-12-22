-- =============================================================================
-- MurlotApp · demo.sql (OPCIONAL, solo para probar)
--
-- DATOS INVENTADOS: áreas y parvadas de ejemplo de Veranda y CDMX para ver la
-- app con algo de contenido. No corresponden a casetas, corrales ni aves
-- reales. SE BORRAN ANTES DEL PILOTO REAL.
--
-- Requiere: migraciones 0001 a 0004 y supabase/seed/seed.sql (módulos y
-- líneas genéticas). Se puede correr varias veces (UUID fijos que empiezan
-- con de000000-, on conflict do nothing).
--
-- Para borrarlos (SQL Editor, antes de cargar los datos reales):
--
--   delete from public.tareas_rutina
--    where area_id::text like 'de000000-%' or parvada_id::text like 'de000000-%';
--   delete from public.parvadas where id::text like 'de000000-%';
--   delete from public.areas where id::text like 'de000000-%';
--
-- (Si ya hay capturas del bloque 3 ligadas a estas parvadas, bórralas antes.)
-- =============================================================================

-- Áreas inventadas --------------------------------------------------------------
insert into public.areas (id, centro_id, modulo_id, nombre, tipo_area, capacidad)
select v.id::uuid, c.id, m.id, v.nombre, v.tipo_area, v.capacidad
from (values
  -- Veranda
  ('de000000-0000-4000-8000-000000000101', 'VER',  'reproductora', 'REPRO1',        'caseta',     500),
  ('de000000-0000-4000-8000-000000000102', 'VER',  'reproductora', 'REPRO2',        'caseta',     500),
  ('de000000-0000-4000-8000-000000000103', 'VER',  'reproductora', 'REPRO3',        'caseta',     500),
  ('de000000-0000-4000-8000-000000000104', 'VER',  'crecedora',    'CRECIMIENTO 1', 'corral',     800),
  ('de000000-0000-4000-8000-000000000105', 'VER',  'crecedora',    'CRECIMIENTO 2', 'corral',     800),
  ('de000000-0000-4000-8000-000000000106', 'VER',  'crecedora',    'CRECIMIENTO 3', 'corral',     800),
  ('de000000-0000-4000-8000-000000000107', 'VER',  'incubacion',   'INC1',          'incubadora', 1000),
  ('de000000-0000-4000-8000-000000000108', 'VER',  'incubacion',   'INC2',          'incubadora', 1000),
  ('de000000-0000-4000-8000-000000000109', 'VER',  'incubacion',   'INC3',          'incubadora', 1000),
  ('de000000-0000-4000-8000-000000000110', 'VER',  null,           'Bodega',        'bodega',     null),
  -- CDMX
  ('de000000-0000-4000-8000-000000000201', 'CDMX', 'crecedora',        'Corral 1',   'corral', 1000),
  ('de000000-0000-4000-8000-000000000202', 'CDMX', 'crecedora',        'Corral 2',   'corral', 1000),
  ('de000000-0000-4000-8000-000000000203', 'CDMX', 'crecedora',        'Corral 3',   'corral', 1000),
  ('de000000-0000-4000-8000-000000000204', 'CDMX', 'crecedora',        'Corral 4',   'corral', 1000),
  ('de000000-0000-4000-8000-000000000205', 'CDMX', 'ponedora',         'Ponedora A', 'caseta', 1200),
  ('de000000-0000-4000-8000-000000000206', 'CDMX', null,               'Bodega',     'bodega', null),
  ('de000000-0000-4000-8000-000000000207', 'CDMX', 'planta_alimentos', 'Planta',     'planta', null)
) as v (id, centro, modulo, nombre, tipo_area, capacidad)
join public.centros c on c.codigo = v.centro
left join public.modulos_centro m on m.centro_id = c.id and m.tipo::text = v.modulo
on conflict (id) do nothing;

-- Parvadas inventadas (números verosímiles, no reales) ------------------------
insert into public.parvadas (
  id, centro_id, area_id, linea_id, codigo, lote_origen, fecha_nacimiento,
  hembras_iniciales, machos_iniciales, etapa, destino
)
select v.id::uuid, c.id, v.area::uuid, l.id, v.codigo, v.lote, v.nacimiento::date,
       v.hembras, v.machos, v.etapa::public.etapa_parvada, v.destino
from (values
  ('de000000-0000-4000-8000-000000000301', 'VER',  'de000000-0000-4000-8000-000000000101', 'Domi',  'REP-DOMI-01',  'DEMO-INC-2025-41', '2025-10-06', 420, 42, 'reproductora', 'propia'),
  ('de000000-0000-4000-8000-000000000302', 'VER',  'de000000-0000-4000-8000-000000000102', 'Tetra', 'REP-TETRA-01', 'DEMO-INC-2025-44', '2025-10-27', 380, 38, 'reproductora', 'propia'),
  ('de000000-0000-4000-8000-000000000303', 'VER',  'de000000-0000-4000-8000-000000000103', 'Coral', 'REP-CORAL-01', 'DEMO-INC-2025-47', '2025-11-17', 350, 35, 'reproductora', 'propia'),
  ('de000000-0000-4000-8000-000000000304', 'VER',  'de000000-0000-4000-8000-000000000104', 'Domi',  'CRE-2026-42',  'DEMO-INC-2026-42', '2026-10-19', 560, 0,  'crecimiento',  'cliente'),
  ('de000000-0000-4000-8000-000000000305', 'CDMX', 'de000000-0000-4000-8000-000000000202', 'Tetra', 'CRE-2026-38',  'DEMO-INC-2026-38', '2026-09-21', 780, 0,  'crecimiento',  'cliente'),
  ('de000000-0000-4000-8000-000000000306', 'CDMX', 'de000000-0000-4000-8000-000000000205', 'Tetra', 'POS-2026-14',  'DEMO-INC-2026-14', '2026-04-06', 900, 0,  'postura',      'propia')
) as v (id, centro, area, linea, codigo, lote, nacimiento, hembras, machos, etapa, destino)
join public.centros c on c.codigo = v.centro
left join public.lineas_geneticas l on l.nombre = v.linea
on conflict (id) do nothing;

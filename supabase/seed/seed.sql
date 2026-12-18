-- =============================================================================
-- MurlotApp · seed.sql
-- Datos base INVENTADOS para el piloto. Se puede correr varias veces.
--
-- NO inserta personas ni cuentas (auth.users): las cuentas las crea admin_app
-- (ver supabase/APLICAR.md). Las personas de prueba solo existen en el harness
-- de PGlite (supabase/tests/harness.ts).
-- =============================================================================

-- Organización interna. UUID fijo para que el seed sea idempotente.
insert into public.organizaciones (id, nombre, tipo, activa)
values ('00000000-0000-4000-8000-000000000001', 'Grupo Murlota', 'murlota', true)
on conflict (id) do nothing;

-- Los cinco CIIDENNA (códigos y nombres de docs/04 §2).
-- Piloto: Veranda y CDMX activos; Veracruz, Tetela y Colmena inactivos (docs/07 §5).
-- SUPUESTO: estados y municipios no constan en los documentos; son valores
-- plausibles por confirmar con Murlota (se editan en Administración).
-- SUPUESTO: el socio de cada centro (socio_id) y su responsable se asignan
-- después; por ahora quedan vacíos.
insert into public.centros (codigo, nombre, estado, municipio, zona_horaria, activo)
values
  ('CDMX', 'CDMX',     'Ciudad de México', 'Tlalpan',          'America/Mexico_City', true),  -- SUPUESTO: municipio
  ('VER',  'Veranda',  'Veracruz',         'Xalapa',           'America/Mexico_City', true),  -- SUPUESTO: estado y municipio
  ('VCZ',  'Veracruz', 'Veracruz',         'Veracruz',         'America/Mexico_City', false), -- SUPUESTO: municipio
  ('TET',  'Tetela',   'Puebla',           'Tetela de Ocampo', 'America/Mexico_City', false), -- SUPUESTO: estado y municipio
  ('COL',  'Colmena',  'Puebla',           'Zacatlán',         'America/Mexico_City', false)  -- SUPUESTO: estado y municipio
on conflict (codigo) do nothing;

-- -----------------------------------------------------------------------------
-- Bloque 1 · Módulos, líneas genéticas y plan semanal (0004_centros_rutinas.sql)
-- -----------------------------------------------------------------------------

-- Módulos de cada centro (docs/04 §2: CIIDENNAS.xlsx más incubación en Veranda
-- y Veracruz, acopio en CDMX y capacitación en Colmena, según el Mapa de la red).
insert into public.modulos_centro (centro_id, tipo, activo)
select c.id, v.tipo::public.tipo_modulo, true
from (values
  ('CDMX', 'planta_alimentos'), ('CDMX', 'crecedora'), ('CDMX', 'ponedora'), ('CDMX', 'empaque'), ('CDMX', 'acopio'),
  ('VER',  'planta_alimentos'), ('VER',  'reproductora'), ('VER', 'crecedora'), ('VER', 'incubacion'),
  ('VCZ',  'planta_alimentos'), ('VCZ',  'reproductora'), ('VCZ', 'crecedora'), ('VCZ', 'incubacion'),
  ('TET',  'planta_alimentos'), ('TET',  'reproductora'), ('TET', 'crecedora'), ('TET', 'ponedora'),
  ('COL',  'planta_alimentos'), ('COL',  'crecedora'), ('COL', 'capacitacion')
) as v (centro, tipo)
join public.centros c on c.codigo = v.centro
on conflict (centro_id, tipo) do nothing;

-- Líneas genéticas (docs/04 §2).
-- SUPUESTO: el color de huevo y el origen no constan en los documentos. Se
-- dejan vacíos (para que la app no los muestre como dato confirmado) y se
-- llenan en Mando → Administración cuando el MVZ los confirme. La nota sí se
-- ve en la app, por eso va en palabras para el usuario.
insert into public.lineas_geneticas (nombre, color_huevo, origen, notas)
values
  ('Domi',  null, null, 'Color de huevo y origen por confirmar con el MVZ.'),
  ('Tetra', null, null, 'Color de huevo y origen por confirmar con el MVZ.'),
  ('Coral', null, null, 'Color de huevo y origen por confirmar con el MVZ.')
on conflict (nombre) do nothing;

-- Plan semanal (R-20). 0 = domingo … 6 = sábado.
-- Veranda: el ejemplo de R-20 en routines/catalogo.csv.
-- SUPUESTO: el plan de CDMX no consta en los documentos; es un plan sencillo
-- que el responsable del centro corrige desde la app.
insert into public.plan_semanal (centro_id, dia_semana, actividad)
select c.id, v.dia, v.actividad
from (values
  ('VER',  1::smallint, 'Limpieza de equipo y nidos'),
  ('VER',  2::smallint, 'Nacedora'),
  ('VER',  3::smallint, 'Vacunas'),
  ('VER',  4::smallint, 'Incubadora'),
  ('VER',  5::smallint, 'Limpieza de corrales'),
  ('VER',  6::smallint, 'Informes'),
  ('VER',  0::smallint, 'Recolección'),
  ('CDMX', 1::smallint, 'Limpieza'),
  ('CDMX', 2::smallint, 'Recolección y empaque'),
  ('CDMX', 3::smallint, 'Vacunas'),
  ('CDMX', 4::smallint, 'Inventario'),
  ('CDMX', 5::smallint, 'Limpieza de corrales'),
  ('CDMX', 6::smallint, 'Informes'),
  ('CDMX', 0::smallint, 'Recolección')
) as v (centro, dia, actividad)
join public.centros c on c.codigo = v.centro
on conflict (centro_id, dia_semana) do nothing;

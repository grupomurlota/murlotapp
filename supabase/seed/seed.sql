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

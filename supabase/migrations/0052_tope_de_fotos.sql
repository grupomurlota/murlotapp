-- =============================================================================
-- MurlotApp · 0052_tope_de_fotos.sql
--   - portal_puede_subir_foto(): el tope de 60 fotos en 24 horas de cada organización cuenta todas las de su carpeta,
--     menos las de quien era del equipo el día que las subió (RF-POR-04, RF-POR-10).
-- No crea tablas ni cambia permisos. La app publicada sigue igual con esta base.
--
-- Decisiones (SUPUESTO):
--   - Quien es del equipo y también de una organización sube fotos como equipo: no gastan el tope del cliente.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. El tope de fotos del cliente
-- -----------------------------------------------------------------------------

-- La de 0042, con otra forma de contar: no depende de que quien subió la foto conserve su acceso de cliente.
create or replace function public.portal_puede_subir_foto(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.es_cliente_de((public.carpeta_de_foto_portal(p_ruta))[1])
     and (
       select count(*)
         from storage.objects o
        where o.bucket_id = 'portal'
          and starts_with(o.name, split_part(p_ruta, '/', 1) || '/')
          and o.created_at > now() - interval '24 hours'
          and o.owner is not null
          and not exists (
            select 1
              from public.membresias m
             where m.persona_id = o.owner
               and m.rol not in ('cliente_admin', 'cliente_usuario')
               and m.desde <= (o.created_at at time zone 'America/Mexico_City')::date
               and (m.hasta is null
                 or m.hasta >= (o.created_at at time zone 'America/Mexico_City')::date
                 -- Quitar un rol lo termina con fecha de ayer: las que subió ese día, antes de quitárselo, son del equipo.
                 or (m.hasta = (o.created_at at time zone 'America/Mexico_City')::date - 1 and m.actualizado_en > o.created_at))
          )
     ) < 60;
$$;

-- -----------------------------------------------------------------------------
-- 2. Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on function public.portal_puede_subir_foto(text) from public, anon, authenticated;
grant execute on function public.portal_puede_subir_foto(text) to authenticated;

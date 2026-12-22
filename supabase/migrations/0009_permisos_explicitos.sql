-- =============================================================================
-- MurlotApp · 0009 · Permisos explícitos
--
-- Los proyectos nuevos de Supabase ya no dan permisos automáticos sobre lo que se
-- crea en el esquema public («Grant API access to new tables automatically» viene
-- apagado, y así debe quedarse). Las migraciones anteriores daban sus permisos a
-- authenticated, pero faltaban cuatro funciones y casi todo lo de service_role.
--
-- No abre nada nuevo: las políticas por fila siguen igual y anon sigue sin acceso.
-- =============================================================================

-- Las usan las políticas por fila y las vistas (security_invoker): sin este permiso,
-- la consulta de una persona con sesión falla completa.
grant execute on function public.puedo_ver_captura(uuid, uuid) to authenticated;
grant execute on function public.codigo_de_plantilla(uuid) to authenticated;
grant execute on function public.fecha_o_nula(text) to authenticated;
grant execute on function public.parvada_de_captura(uuid, jsonb) to authenticated;

-- service_role (solo Edge Functions): admin-usuarios lee personas y membresías, y el
-- exporte nocturno lee las vistas. Solo lectura: las escrituras de cuentas van con la
-- sesión de quien administra, para que pasen por las políticas y la auditoría.
grant usage on schema public to authenticated, service_role;
grant select on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Deshacer un alta que falló a la mitad. A una persona nunca se le borra (RF-ACC-05): esto solo
-- quita el perfil de una cuenta recién creada que no llegó a tener ningún rol, para poder repetir
-- el alta. Sin esto, la cuenta quedaba a medias y repetir respondía «Ya existe una cuenta».
create function public.deshacer_alta(usuario uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.personas p
   using auth.users u
   where p.id = usuario
     and u.id = p.id
     and u.created_at > now() - interval '10 minutes'
     and not exists (select 1 from public.membresias m where m.persona_id = p.id);
  return found;
end;
$$;

revoke all on function public.deshacer_alta(uuid) from public, anon, authenticated;
grant execute on function public.deshacer_alta(uuid) to service_role;

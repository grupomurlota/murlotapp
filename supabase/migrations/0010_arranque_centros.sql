-- =============================================================================
-- MurlotApp · 0010 · Fecha de arranque por centro (RF-MAN-02, RF-MAN-04, RF-ADM-01)
--
-- El Mando esperaba rutinas de los últimos 30 días aunque el centro todavía no usara la app, y
-- abría alertas de «Rutinas sin capturar» de días en que nadie podía capturar.
--
-- Solo agrega: no cambia datos ni políticas. La fecha la editan Dirección y admin_app con la
-- política centros_editar (0001).
-- =============================================================================

-- Los límites evitan un año mal escrito: con 0026 contarían como faltantes todos los días
-- anteriores; con uno de más cifras, el centro nunca arrancaría.
alter table public.centros
  add column fecha_arranque date
  constraint centros_fecha_arranque check (fecha_arranque between date '2026-01-01' and date '2099-12-31');

comment on column public.centros.fecha_arranque is
  'Desde qué día el Mando espera rutinas de este centro. Vacía = desde su primera rutina capturada.';

-- Desde cuándo se esperan rutinas en cada centro que ve la persona y si puede ver esas rutinas.
-- Comercial y administración ven los centros pero no las rutinas (política tareas_rutina_ver, 0004):
-- sin este dato, el Mando tomaba «no las puedes ver» por «el centro no ha capturado nada».
-- Los roles de aquí son los que ven todas las rutinas del centro en esa política; si cambia allá,
-- cambia aquí. A quien no las ve, esta función le regresa la fecha vacía.
create function public.arranque_centros()
returns table (centro_id uuid, ve_rutinas boolean, arranque date)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id,
         p.ve,
         case when p.ve then coalesce(
           c.fecha_arranque,
           (select min(t.fecha) from public.tareas_rutina t where t.centro_id = c.id)
         ) end
    from public.centros c
   cross join lateral (
     select public.es_admin_app()
         or public.tengo_rol_en_centro(c.id, array['direccion', 'mvz', 'compras', 'responsable_centro']::public.rol_app[]) as ve
   ) p
   where public.es_admin_app() or public.puedo_ver_centro(c.id);
$$;

revoke all on function public.arranque_centros() from public, anon;
grant execute on function public.arranque_centros() to authenticated, service_role;

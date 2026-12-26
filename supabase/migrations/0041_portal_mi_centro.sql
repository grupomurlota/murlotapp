-- =============================================================================
-- MurlotApp · 0041_portal_mi_centro.sql
-- «Mi centro» en el portal: lo que un socio ve de su CIIDENNA (RF-POR-01).
--   - portal_mi_centro(): las semanas de los centros de su organización, con los bloques que Dirección le
--     encendió (clientes_portal.bloques_centro). Las cifras son las de los tableros (0032).
--   - El socio de un centro (centros.socio_id) lo cambia solo Dirección de red.
--
-- Decisiones (SUPUESTO):
--   - El socio ve las cifras de una semana cuando el informe de esa semana ya está firmado.
--   - Las cifras se calculan al momento, como en los tableros: si después de la firma llega o se corrige una
--     captura de esa semana, el socio ve la cifra nueva, no la copia firmada. Por confirmar con Dirección.
--   - La semana en curso no sale. Un centro archivado tampoco.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. El socio de un centro
-- -----------------------------------------------------------------------------

-- Sin sesión (SQL Editor y llave de servicio) no interviene, como en 0012.
create function public.revisar_socio_del_centro()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
     or new.socio_id is not distinct from (case when tg_op = 'UPDATE' then old.socio_id end)
     or public.tengo_rol_de_red(array['direccion']::public.rol_app[]) then
    return new;
  end if;
  raise exception 'Solo Dirección cambia el socio de un centro.' using errcode = '42501';
end;
$$;

create trigger centros_socio before insert or update on public.centros
  for each row execute function public.revisar_socio_del_centro();

-- -----------------------------------------------------------------------------
-- 2. Mi centro
-- -----------------------------------------------------------------------------

-- {centros: [{id, nombre, bloques: [bloque],
--   semanas: [{corte, firmado,                             -- de la más vieja a la más reciente
--     aves:       {hembras, machos, mortalidad} | null,
--     postura:    {postura_num, postura_den} | null,
--     incubacion: {nacimiento_num, nacimiento_den} | null,
--     sanidad:    {tocaban, a_tiempo, atrasadas} | null,
--     bitacoras:  {dias_bitacora, dias_posibles} | null}]}]}
-- Un bloque apagado no viene. Uno encendido va nulo si la semana no está firmada o si el centro no tiene
-- esa parte. Cada dato se copia por su nombre: uno nuevo en los tableros no llega solo hasta aquí.
create function public.portal_mi_centro(p_org uuid, p_semanas integer default 8)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_bloques text[];
  v_centros uuid[];
begin
  perform public.exigir_cliente(p_org);
  if p_semanas is null or p_semanas not between 1 and 12 then
    raise exception 'Pida de 1 a 12 semanas.' using errcode = '22023';
  end if;

  select c.bloques_centro into v_bloques from public.clientes_portal c where c.organizacion_id = p_org;
  select coalesce(array_agg(ce.id), '{}') into v_centros
    from public.centros ce
   where ce.socio_id = p_org and ce.archivado_en is null;

  return jsonb_build_object('centros', coalesce((
    -- corte_informe() da el último sábado: la semana que terminó ayer o antes.
    with cifra as materialized (
      select * from public.cifras_de_la_red(v_centros, public.corte_informe(public.hoy_mx()), p_semanas)
    )
    select jsonb_agg(jsonb_build_object(
      'id', ce.id,
      'nombre', ce.nombre,
      'bloques', to_jsonb(v_bloques),
      'semanas', coalesce((
        select jsonb_agg(
          jsonb_build_object('corte', s.corte, 'firmado', s.firmado)
          || case when 'aves' = any (v_bloques) then jsonb_build_object('aves', case when s.produccion is not null then
               jsonb_build_object('hembras', s.produccion -> 'hembras', 'machos', s.produccion -> 'machos', 'mortalidad', s.produccion -> 'mortalidad') end)
             else '{}' end
          || case when 'postura' = any (v_bloques) then jsonb_build_object('postura', case when s.produccion is not null then
               jsonb_build_object('postura_num', s.produccion -> 'postura_num', 'postura_den', s.produccion -> 'postura_den') end)
             else '{}' end
          || case when 'incubacion' = any (v_bloques) then jsonb_build_object('incubacion', case when s.incubacion is not null then
               jsonb_build_object('nacimiento_num', s.incubacion -> 'nacimiento_num', 'nacimiento_den', s.incubacion -> 'nacimiento_den') end)
             else '{}' end
          || case when 'sanidad' = any (v_bloques) then jsonb_build_object('sanidad', case when s.sanidad is not null then
               jsonb_build_object('tocaban', s.sanidad -> 'tocaban', 'a_tiempo', s.sanidad -> 'a_tiempo', 'atrasadas', s.sanidad -> 'atrasadas') end)
             else '{}' end
          || case when 'bitacoras' = any (v_bloques) then jsonb_build_object('bitacoras', case when s.produccion is not null then
               jsonb_build_object('dias_bitacora', s.produccion -> 'dias_bitacora', 'dias_posibles', s.produccion -> 'dias_posibles') end)
             else '{}' end
          order by s.corte)
          from (
            -- Sin firma, las cifras se quedan aquí.
            select x.corte, f.firmado,
                   case when f.firmado then nullif(x.cifras -> 'produccion', 'null') end as produccion,
                   case when f.firmado then nullif(x.cifras -> 'incubacion', 'null') end as incubacion,
                   case when f.firmado then nullif(x.cifras -> 'sanidad', 'null') end as sanidad
              from cifra x
              cross join lateral (select coalesce((x.cifras #>> '{informe,firmado}')::boolean, false) as firmado) f
             where x.centro_id = ce.id
          ) s
      ), '[]'::jsonb)
    ) order by ce.nombre, ce.id)
      from public.centros ce
     where ce.id = any (v_centros)
  ), '[]'::jsonb));
end;
$$;

comment on function public.portal_mi_centro(uuid, integer) is
  'Las semanas de los centros de un socio, con los bloques que Dirección le encendió. Solo da cifras de semanas con el informe firmado.';

-- -----------------------------------------------------------------------------
-- 3. Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on function public.revisar_socio_del_centro(), public.portal_mi_centro(uuid, integer) from public, anon, authenticated;
grant execute on function public.portal_mi_centro(uuid, integer) to authenticated;

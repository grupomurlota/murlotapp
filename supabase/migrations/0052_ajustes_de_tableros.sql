-- =============================================================================
-- MurlotApp · 0052_ajustes_de_tableros.sql
--   - portal_puede_subir_foto(): el tope de 60 fotos en 24 horas de cada organización cuenta todas las de su carpeta,
--     menos las de quien era del equipo el día que las subió (RF-POR-04, RF-POR-10).
--   - informe_semanal(): si el informe se envió con «No» en la firma, trae quién lo envió y lo que ya lleva escrito
--     (RF-CEN-15).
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
-- 2. El informe que se envió sin firmar
-- -----------------------------------------------------------------------------

-- La de 0030, con `sin_firmar`. Nulo si nadie lo ha enviado o si ya se firmó.
create or replace function public.informe_semanal(p_centro uuid, p_corte date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actual jsonb;
  v_firma jsonb;
  v_copia jsonb;
  v_sin_firmar jsonb;
  v_oculto text[] := '{}';
  v_llave text;
begin
  -- Permiso primero: quien no lo lee no sabe nada más. Sin sesión no hay rol y no pasa.
  if p_centro is null or not public.puedo_ver_informe(p_centro) then
    raise exception 'No puedes ver el informe de este centro.' using errcode = '42501';
  end if;
  -- Hasta mañana: el viernes ya se puede bajar el del sábado.
  if p_corte is null or p_corte is distinct from public.corte_informe(p_corte) or p_corte > public.hoy_mx() + 1 then
    raise exception 'El informe se pide con la fecha de un sábado que ya llegó.' using errcode = '22023';
  end if;

  v_actual := public.contenido_informe(p_centro, p_corte);
  if v_actual is null then
    raise exception 'Este centro no existe.' using errcode = '22023';
  end if;

  if not (public.es_admin_app()
          or public.tengo_rol_en_centro(p_centro, array['direccion', 'responsable_centro', 'compras']::public.rol_app[])) then
    v_oculto := v_oculto || 'acopio'::text;
  end if;
  if not (public.es_admin_app()
          or public.tengo_rol_en_centro(p_centro, array['direccion', 'responsable_centro']::public.rol_app[])) then
    v_oculto := v_oculto || array['entregas', 'vehiculos'];
  end if;

  -- Una firma sin copia (anterior a esta tabla, o cuyo cálculo falló) también sale.
  select r.contenido,
         jsonb_build_object(
           'nombre', p.nombre,
           'firmado_en', coalesce(r.firmado_en, c.capturado_en),
           'comentario', nullif(trim(c.datos ->> 'comentario'), ''),
           'motivo_faltantes', nullif(trim(c.datos ->> 'motivo_faltantes'), ''),
           -- Quien firmó pudo ver que ya no faltaba ninguna, y el número de otro celular se queda.
           'rutinas_faltantes', case when c.datos ->> 'faltaron_rutinas' is distinct from 'no' then public.numero_captura(c.datos -> 'rutinas_faltantes') end,
           'llegaron_despues', coalesce(r.llegaron_despues, 0))
    into v_copia, v_firma
    from public.capturas c
    left join public.reportes_semanales r on r.captura_id = c.id and r.centro_id = c.centro_id and r.corte = c.fecha
    left join public.personas p on p.id = coalesce(r.firmado_por, c.creado_por)
   where c.centro_id = p_centro and c.fecha = p_corte
     and public.codigo_de_plantilla(c.plantilla_id) = 'R-21'
     and (r.id is not null or (c.datos -> 'firma') is not distinct from 'true'::jsonb)
   order by (r.id is not null) desc, c.capturado_en, c.id
   limit 1;

  -- Se envió con «No» en la firma: lo que ya lleva escrito, para que quien firme sepa qué reemplaza.
  if v_firma is null then
    select jsonb_build_object(
             'nombre', p.nombre,
             'comentario', nullif(trim(c.datos ->> 'comentario'), ''),
             'motivo_faltantes', nullif(trim(c.datos ->> 'motivo_faltantes'), ''))
      into v_sin_firmar
      from public.capturas c
      left join public.personas p on p.id = c.creado_por
     where c.centro_id = p_centro and c.fecha = p_corte
       and public.codigo_de_plantilla(c.plantilla_id) = 'R-21'
     order by c.capturado_en desc, c.id
     limit 1;
  end if;

  foreach v_llave in array v_oculto loop
    v_actual := v_actual #- array['semana', 'logistica', v_llave];
    v_copia := v_copia #- array['semana', 'logistica', v_llave];
  end loop;

  return jsonb_build_object(
    'actual', v_actual,
    'firma', case when v_firma is not null then v_firma || jsonb_build_object('contenido', v_copia) end,
    'sin_firmar', v_sin_firmar,
    'tareas', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', t.id, 'fecha', t.fecha, 'codigo', pl.codigo, 'estado', t.estado, 'motivo_omision', t.motivo_omision
             ) order by t.fecha, pl.codigo, t.id), '[]'::jsonb)
        from public.tareas_rutina t
        join public.plantillas_rutina pl on pl.id = t.plantilla_id
       where t.centro_id = p_centro and t.fecha between p_corte - 7 and p_corte - 1
         -- Logística y caja chica no tienen tarea del día; si la hubiera, no va aquí.
         and pl.codigo not in ('R-14', 'R-15', 'R-16', 'R-17')
    ),
    -- La misma regla que arranque_centros(), que a campo se lo oculta.
    'arranque', (
      select coalesce(ce.fecha_arranque, (select min(t.fecha) from public.tareas_rutina t where t.centro_id = ce.id))
        from public.centros ce where ce.id = p_centro
    ),
    'oculto', to_jsonb(v_oculto)
  );
end;
$$;

comment on function public.informe_semanal(uuid, date) is
  'Informe semanal de un centro (RF-CEN-15): el cálculo de hoy, la firma con su copia, lo enviado sin firmar y las rutinas de la semana. Revisa el rol y quita la logística que no le toca ver.';

-- -----------------------------------------------------------------------------
-- 3. Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on function public.portal_puede_subir_foto(text), public.informe_semanal(uuid, date) from public, anon, authenticated;
grant execute on function public.portal_puede_subir_foto(text) to authenticated;
grant execute on function public.informe_semanal(uuid, date) to authenticated, service_role;

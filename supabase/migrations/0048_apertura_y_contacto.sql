-- =============================================================================
-- MurlotApp · 0048_apertura_y_contacto.sql
-- A dónde llaman los clientes, y qué le falta a cada uno antes de abrirle el portal (RF-POR-01, RF-POR-02, RF-POR-04).
--   - portal_config: teléfono y horario de atención. Nacen vacíos; los escribe Dirección con fijar_contacto_portal().
--   - portal_inicio(): además, el contacto. Cerrado o sin teléfono, va nulo.
--   - preparacion_del_portal(): para Dirección, Comercial y quien administra la app, qué tiene ya cada cliente y en
--     qué va cada cuenta. Solo informa: no abre, no cierra y no impide abrir.
-- No crea tablas ni cambia si el portal está abierto. La app publicada sigue igual con esta base.
--
-- Decisiones (SUPUESTO):
--   - El teléfono se ve también en la pantalla del aviso por aceptar: quien no lo entiende puede llamar.
--   - Que falte algo no impide abrir a un cliente.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Teléfono de atención
-- -----------------------------------------------------------------------------

alter table public.portal_config
  add column telefono_atencion text check (telefono_atencion ~ '^[0-9]{10}$'),
  add column horario_atencion text check (char_length(horario_atencion) <= 80);

comment on table public.portal_config is
  'Ajustes generales del portal. Una sola fila; se cambia con cambiar_portal(), aprobar_vacunas_portal() y fijar_contacto_portal().';
comment on column public.portal_config.telefono_atencion is 'A dónde llaman los clientes: 10 números. Nulo: el portal no enseña ninguno.';
comment on column public.portal_config.cambiado_por is 'Quién abrió o cerró el portal, o cambió el teléfono, por última vez.';

-- Vacío quita el teléfono, y con él el horario.
create function public.fijar_contacto_portal(p_telefono text, p_horario text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_telefono constant text := nullif(regexp_replace(p_telefono, '[\s-]', '', 'g'), '');
  v_horario constant text := nullif(btrim(p_horario, E' \t\r\n'), '');
begin
  if not public.tengo_rol_de_red(array['direccion']::public.rol_app[]) then
    raise exception 'Solo Dirección cambia el teléfono de atención.' using errcode = '42501';
  end if;
  if v_telefono !~ '^[0-9]{10}$' then
    raise exception 'Escribe el teléfono con 10 números.' using errcode = '22023';
  end if;
  if char_length(v_horario) > 80 then
    raise exception 'El horario lleva 80 letras o menos.' using errcode = '22023';
  end if;
  update public.portal_config
     set telefono_atencion = v_telefono,
         horario_atencion = case when v_telefono is not null then v_horario end,
         cambiado_por = auth.uid(),
         cambiado_en = now()
   where id;
end;
$$;

-- La de 0036, más contacto: {telefono, horario} o nulo.
create or replace function public.portal_inicio()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with abiertas as (
    select o.id, o.nombre, o.tipo, public.membresia_cliente(o.id) as rol
      from public.organizaciones o
      join public.clientes_portal c on c.organizacion_id = o.id and c.abierto
     where o.id in (select m.organizacion_id from public.membresias m where m.persona_id = (select auth.uid()))
       and public.membresia_cliente(o.id) is not null
       and exists (select 1 from public.portal_config where abierto)
  ), aviso as (
    select v.version, v.texto from public.avisos_privacidad v order by v.version desc limit 1
  )
  select jsonb_build_object(
    'estado', case
      when not exists (select 1 from abiertas) then 'cerrado'
      when not exists (
        select 1
          from public.aceptaciones_aviso a
          join aviso v on v.version = a.version
         where a.persona_id = (select auth.uid())
      ) then 'aviso'
      else 'abierto'
    end,
    'organizaciones', coalesce(
      (select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'tipo', a.tipo, 'rol', a.rol) order by a.nombre, a.id)
         from abiertas a),
      '[]'::jsonb
    ),
    'aviso', (
      select jsonb_build_object('version', v.version, 'texto', v.texto) from aviso v where exists (select 1 from abiertas)
    ),
    'contacto', (
      select jsonb_build_object('telefono', p.telefono_atencion, 'horario', p.horario_atencion)
        from public.portal_config p
       where p.telefono_atencion is not null and exists (select 1 from abiertas)
    )
  );
$$;

comment on function public.portal_inicio() is
  'Qué puede abrir en el portal quien tiene la sesión: estado, sus organizaciones abiertas, el aviso de privacidad vigente y a dónde llamar.';

-- -----------------------------------------------------------------------------
-- 2. Qué le falta a cada cliente
-- -----------------------------------------------------------------------------

-- [{organizacion_id, inicio, documentos, productos, cuentas: [{persona_id, estado, vence_en}]}], una por cliente activo.
--   inicio: si ya hay algo que enseñar en su primera pantalla. documentos y productos: cuántos ve, con las mismas reglas
--   que su biblioteca (0038) y su catálogo (0040).
--   estado, el primero que se cumpla: 'desactivada', 'equipo' (tiene un rol interno: no entra al portal), 'vencida' y
--   'temporal' (su contraseña temporal), 'por_aceptar' (el último aviso) o 'lista'. vence_en solo va en 'temporal'.
-- La contraseña temporal vence a los mismos 7 días que en mi_estado_de_acceso() (0014); puesta a mano no tiene fecha.
create function public.preparacion_del_portal()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.tengo_rol_de_red(array['direccion', 'comercial', 'admin_app']::public.rol_app[]) then
    raise exception 'No tienes permiso para ver qué le falta a cada cliente.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'organizacion_id', o.id,
      'inicio', case o.tipo
        when 'productor' then exists (select 1 from public.granjas_cliente g where g.organizacion_id = o.id)
        when 'empresa' then exists (select 1 from public.pedidos_huevo p where p.organizacion_id = o.id and p.estado = 'activo')
        when 'socio_ciidenna' then
          exists (select 1 from public.centros c where c.socio_id = o.id and c.archivado_en is null)
          and exists (select 1 from public.clientes_portal c where c.organizacion_id = o.id and c.bloques_centro <> '{}')
        else exists (select 1 from public.programas p where p.organizacion_id = o.id)
      end,
      'documentos', (select count(*) from public.biblioteca_de(o.id)),
      'productos', (select count(*) from public.productos_catalogo pr where pr.activo and o.tipo = any (pr.visible_para)),
      'cuentas', coalesce((
        select jsonb_agg(jsonb_build_object(
          'persona_id', c.persona_id,
          'estado', c.estado,
          'vence_en', case when c.estado = 'temporal' then c.vence_en end
        ) order by c.persona_id)
          from (
            select p.id as persona_id, t.vence_en, case
                     when not p.activa then 'desactivada'
                     when exists (
                       select 1
                         from public.membresias i
                        where i.persona_id = p.id
                          and i.rol not in ('cliente_admin', 'cliente_usuario', 'agente')
                          and i.desde <= public.hoy_mx()
                          and (i.hasta is null or i.hasta >= public.hoy_mx())
                     ) then 'equipo'
                     when t.vence_en <= now() then 'vencida'
                     when public.estado_de_cuenta(p.id) = 'contrasena_temporal' then 'temporal'
                     when exists (
                       select 1
                         from public.aceptaciones_aviso a
                        where a.persona_id = p.id
                          and a.version = (select max(v.version) from public.avisos_privacidad v)
                     ) then 'lista'
                     else 'por_aceptar'
                   end as estado
              from public.personas p
              left join lateral (
                select x.creado_en + interval '7 days' as vence_en from public.contrasenas_temporales x where x.persona_id = p.id
              ) t on true
             where p.id in (
               select m.persona_id
                 from public.membresias m
                where m.organizacion_id = o.id
                  and m.rol in ('cliente_admin', 'cliente_usuario')
                  and m.desde <= public.hoy_mx()
                  and (m.hasta is null or m.hasta >= public.hoy_mx())
             )
          ) c
      ), '[]'::jsonb)
    ) order by o.nombre, o.id)
      from public.organizaciones o
     where o.tipo <> 'murlota' and o.activa and o.archivado_en is null
  ), '[]'::jsonb);
end;
$$;

comment on function public.preparacion_del_portal() is
  'Qué tiene ya cada cliente activo y en qué va cada una de sus cuentas, antes de abrirle el portal. Sin nombres, correos ni montos.';

-- -----------------------------------------------------------------------------
-- 3. Permisos (explícitos: nada se da solo). portal_inicio() conserva los suyos.
-- -----------------------------------------------------------------------------

revoke all on function public.fijar_contacto_portal(text, text), public.preparacion_del_portal() from public, anon, authenticated;
grant execute on function public.fijar_contacto_portal(text, text), public.preparacion_del_portal() to authenticated;

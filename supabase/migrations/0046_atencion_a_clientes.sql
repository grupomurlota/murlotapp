-- =============================================================================
-- MurlotApp · 0046_atencion_a_clientes.sql
-- El equipo registra casos y solicitudes de los clientes que llaman, escriben o reciben una visita (RF-POR-04,
-- RF-POR-06, RF-MAN-05), y qué pasa cuando una cotización deja de estar vigente (RF-POR-07, RF-AVI-01).
--   - incidencias_cliente.medio y solicitudes.medio: cómo llegó. Nulo = lo abrió el cliente en su portal.
--   - registrar_incidencia(): quien atiende esa categoría. registrar_solicitud(): quien ya avanza las solicitudes.
--     Las dos con las mismas validaciones, folio y reloj que si las hubiera abierto el cliente.
--   - portal_pedir_cotizacion_nueva(): el administrador del cliente, cuando la suya ya no está vigente.
--   - cotizaciones_por_renovar(): cuáles son, para el equipo, sin montos ni fechas.
--   - portal_incidencias(), portal_solicitudes(), portal_solicitud() y portal_avisos() dicen además cómo llegó y si la
--     cotización sigue vigente. Nunca quién del equipo la registró.
-- La app publicada sigue igual con esta base.
--
-- Decisiones (SUPUESTO):
--   - Se registra solo para un cliente dado de alta y activo, con el aviso de privacidad publicado. Su portal puede
--     estar cerrado. Lo de un gobierno o una fundación va sin granja: a ellos no se les nombran (RF-POR-11).
--   - El primer mensaje de un caso registrado cuenta como del cliente: así corre el reloj de la primera respuesta y sale
--     en la campana de quien lo atiende.
--   - Que una cotización venza no cambia el estado de la solicitud: se calcula al leer. El día de la fecha todavía sirve.
--   - Aceptar una cotización sigue siendo solo del administrador del cliente, en su portal.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Columnas
-- -----------------------------------------------------------------------------

alter table public.incidencias_cliente
  add column medio text check (medio in ('llamada', 'whatsapp', 'visita', 'correo'));
comment on column public.incidencias_cliente.medio is 'Cómo llegó, si lo registró el equipo. Nulo: lo abrió el cliente en su portal.';

alter table public.solicitudes
  add column medio text check (medio in ('llamada', 'whatsapp', 'visita', 'correo')),
  add column cotizacion_pedida_en timestamptz;
comment on column public.solicitudes.medio is 'Cómo llegó, si la registró el equipo. Nulo: la hizo el cliente en su portal.';
comment on column public.solicitudes.cotizacion_pedida_en is
  'Cuándo pidió el cliente otra cotización porque la suya ya no estaba vigente. Deja de contar al mandarle otra.';

-- -----------------------------------------------------------------------------
-- 2. El equipo registra lo que le contó un cliente
-- -----------------------------------------------------------------------------

-- ¿Se puede registrar algo de esa organización y esa granja, llegado por ese medio? Uso interno.
create function public.revisar_cliente_atendido(p_org uuid, p_granja uuid, p_medio text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.avisos_privacidad) then
    raise exception 'Primero Dirección publica el aviso de privacidad.' using errcode = '22023';
  end if;
  if not exists (
    select 1
      from public.organizaciones o
     where o.id = p_org and o.tipo <> 'murlota' and o.activa and o.archivado_en is null
  ) then
    raise exception 'Elige un cliente activo.' using errcode = '22023';
  end if;
  if p_medio is null or p_medio not in ('llamada', 'whatsapp', 'visita', 'correo') then
    raise exception 'Di cómo llegó.' using errcode = '22023';
  end if;
  -- Igual que en portal_mi_granja() (0043): a ellos no se les nombra una granja, y aquí la leerían.
  if p_granja is not null
     and exists (select 1 from public.organizaciones o where o.id = p_org and o.tipo in ('gobierno', 'fundacion')) then
    raise exception 'Lo de un gobierno o una fundación se registra sin granja.' using errcode = '22023';
  end if;
end;
$$;

-- p: {id, organizacion_id, granja_id | null, categoria, urgencia, medio, mensaje_id, texto}. Regresa {id, folio}.
-- Reenviar lo mismo contesta igual y no cambia nada. Sin fotos: se agregan al contestar.
create function public.registrar_incidencia(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id constant uuid := (p ->> 'id')::uuid;
  v_org constant uuid := (p ->> 'organizacion_id')::uuid;
  v_granja constant uuid := (p ->> 'granja_id')::uuid;
  v_folio text;
begin
  if not public.tengo_rol_de_red(array['comercial', 'mvz', 'administracion']::public.rol_app[]) then
    raise exception 'No puedes registrar casos de clientes.' using errcode = '42501';
  end if;
  perform public.revisar_cliente_atendido(v_org, v_granja, p ->> 'medio');
  if v_granja is not null
     and not exists (select 1 from public.granjas_cliente g where g.id = v_granja and g.organizacion_id = v_org) then
    raise exception 'Esa granja no es de este cliente.' using errcode = '42501';
  end if;

  insert into public.incidencias_cliente (id, organizacion_id, granja_id, categoria, urgencia, medio)
  values (v_id, v_org, v_granja, p ->> 'categoria', coalesce(p ->> 'urgencia', 'normal'), p ->> 'medio')
  on conflict (id) do nothing;
  if found then
    -- La única regla de quién atiende qué es atiende_incidencia() (0039). Si no le toca, no queda nada guardado.
    if not public.puedo_atender_incidencia(v_id) then
      raise exception 'Esa categoría la registra quien la atiende.' using errcode = '42501';
    end if;
    perform public.guardar_mensaje_incidencia((p ->> 'mensaje_id')::uuid, v_id, true, p ->> 'texto', '[]');
  end if;

  select i.folio into v_folio
    from public.incidencias_cliente i
   where i.id = v_id and i.organizacion_id = v_org and i.creado_por = auth.uid();
  if not found then
    raise exception 'No se pudo registrar el caso.' using errcode = '42501';
  end if;
  return jsonb_build_object('id', v_id, 'folio', v_folio);
end;
$$;

-- Guarda una solicitud, la haga el cliente (p_medio nulo) o la registre el equipo. Quien la llama ya revisó el permiso.
-- Sus avisos no llevan «usted» ni «tú»: los leen los dos. Uso interno.
create function public.guardar_solicitud(p jsonb, p_medio text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id constant uuid := (p ->> 'id')::uuid;
  v_org constant uuid := (p ->> 'organizacion_id')::uuid;
  v_granja constant uuid := (p ->> 'granja_id')::uuid;
  v_lineas constant jsonb := p -> 'lineas';
  v_folio text;
  v_agregadas integer;
begin
  if v_granja is not null
     and not exists (select 1 from public.granjas_cliente g where g.id = v_granja and g.organizacion_id = v_org) then
    raise exception 'Esa solicitud o esa granja no es de este cliente.' using errcode = '42501';
  end if;

  insert into public.solicitudes (id, organizacion_id, granja_id, fecha_deseada, lugar_entrega, notas_cliente, medio)
  values (
    v_id, v_org, v_granja, (p ->> 'fecha_deseada')::date,
    nullif(btrim(p ->> 'lugar_entrega', E' \t\r\n'), ''), nullif(btrim(p ->> 'notas', E' \t\r\n'), ''), p_medio
  )
  on conflict (id) do nothing
  returning folio into v_folio;

  if not found then
    -- Ya existía: solo contesta si es de la misma organización y de la misma persona.
    select s.folio into v_folio
      from public.solicitudes s
     where s.id = v_id and s.organizacion_id = v_org and s.creado_por = auth.uid();
    if not found then
      raise exception 'Esa solicitud o esa granja no es de este cliente.' using errcode = '42501';
    end if;
    return jsonb_build_object('id', v_id, 'folio', v_folio);
  end if;

  if jsonb_typeof(v_lineas) is distinct from 'array' or jsonb_array_length(v_lineas) not between 1 and 30 then
    raise exception 'Una solicitud lleva de 1 a 30 productos.' using errcode = '22023';
  end if;
  if (select count(distinct l.producto_id) from jsonb_to_recordset(v_lineas) as l (producto_id uuid)) <> jsonb_array_length(v_lineas) then
    raise exception 'Un producto está repetido en la solicitud.' using errcode = '22023';
  end if;

  -- Nombre y unidad salen del catálogo, no de lo que mandó el celular.
  insert into public.lineas_solicitud (solicitud_id, producto_id, nombre, cantidad, unidad, vende_murlota, proveedor_recomendado)
  select v_id, pr.id, pr.nombre, l.cantidad, pr.unidad, pr.vende_murlota, case when not pr.vende_murlota then pr.proveedor_recomendado end
    from jsonb_to_recordset(v_lineas) as l (producto_id uuid, cantidad numeric)
    join public.productos_catalogo pr on pr.id = l.producto_id and pr.activo
    join public.organizaciones o on o.id = v_org and o.tipo = any (pr.visible_para);
  get diagnostics v_agregadas = row_count;
  -- El mismo aviso si no existe, está apagado o no es para su tipo.
  if v_agregadas <> jsonb_array_length(v_lineas) then
    raise exception 'Un producto ya no está disponible. Hay que actualizar la lista y elegir otra vez.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.lineas_solicitud l where l.solicitud_id = v_id and l.vende_murlota) then
    raise exception 'Falta al menos un producto que venda Murlota.' using errcode = '22023';
  end if;
  return jsonb_build_object('id', v_id, 'folio', v_folio);
end;
$$;

-- Recibe {id, organizacion_id, granja_id, medio, fecha_deseada, lugar_entrega, notas, lineas: [{producto_id, cantidad}]}
-- y contesta {id, folio}. Reenviar la misma no la duplica ni la cambia.
create function public.registrar_solicitud(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.tengo_rol_de_red(array['comercial', 'compras']::public.rol_app[]) then
    raise exception 'No puedes registrar solicitudes de clientes.' using errcode = '42501';
  end if;
  perform public.revisar_cliente_atendido((p ->> 'organizacion_id')::uuid, (p ->> 'granja_id')::uuid, p ->> 'medio');
  return public.guardar_solicitud(p, p ->> 'medio');
end;
$$;

-- La del cliente: igual que en 0040. Si manda «medio», no se toma en cuenta.
create or replace function public.portal_crear_solicitud(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.exigir_cliente((p ->> 'organizacion_id')::uuid);
  return public.guardar_solicitud(p, null);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. La cotización que ya no está vigente
-- -----------------------------------------------------------------------------

-- 'vigente', 'vencida' o 'nueva_pedida' (vencida, y el cliente ya pidió otra). Nulo si la solicitud no espera al
-- cliente. No contesta montos ni fechas. Uso interno.
create function public.estado_de_cotizacion(p_solicitud uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when c.vigente_hasta >= public.hoy_mx() then 'vigente'
           when s.cotizacion_pedida_en > c.enviada_en then 'nueva_pedida'
           else 'vencida'
         end
    from public.solicitudes s
    join finanzas.cotizaciones c on c.solicitud_id = s.id and c.retirada_en is null
   where s.id = p_solicitud and s.estado = 'cotizada';
$$;

-- Solo cliente_admin. No cambia el estado ni crea otra solicitud. Repetirla no cambia nada.
create function public.portal_pedir_cotizacion_nueva(p_solicitud uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org constant uuid := (select s.organizacion_id from public.solicitudes s where s.id = p_solicitud);
  v_cotizacion text;
begin
  perform public.exigir_cliente(v_org);
  if public.membresia_cliente(v_org) is distinct from 'cliente_admin' then
    raise exception 'La cotización nueva la pide el administrador de su organización.' using errcode = '42501';
  end if;
  -- Como todo lo que cambia una solicitud, primero la aparta.
  perform 1 from public.solicitudes s where s.id = p_solicitud for update;
  v_cotizacion := public.estado_de_cotizacion(p_solicitud);
  if v_cotizacion = 'nueva_pedida' then
    return;
  end if;
  if v_cotizacion is distinct from 'vencida' then
    raise exception 'Esta cotización ya no se puede renovar. Revise cómo va su solicitud.' using errcode = '22023';
  end if;
  update public.solicitudes set cotizacion_pedida_en = now() where id = p_solicitud;
end;
$$;

-- [{solicitud_id, estado}], solo 'vencida' y 'nueva_pedida'. La ven los mismos roles de red que las solicitudes.
create function public.cotizaciones_por_renovar()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.tengo_rol_de_red(array['direccion', 'compras', 'comercial', 'administracion', 'admin_app']::public.rol_app[]) then
    raise exception 'No puedes ver las solicitudes de clientes.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('solicitud_id', s.id, 'estado', x.estado) order by s.creado_en, s.id)
      from public.solicitudes s
     cross join lateral (select public.estado_de_cotizacion(s.id) as estado) x
     where s.estado = 'cotizada' and x.estado in ('vencida', 'nueva_pedida')
  ), '[]'::jsonb);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Lo que lee el cliente
-- -----------------------------------------------------------------------------

-- La de 0039 con «medio»: cómo llegó, si la registró el equipo a su petición, o nulo. portal_incidencia() lo trae de aquí.
create or replace function public.portal_incidencias(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_cliente(p_org);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', i.id,
      'folio', i.folio,
      'categoria', i.categoria,
      'urgencia', i.urgencia,
      'estado', i.estado,
      'granja', g.nombre,
      'abierta_en', i.creado_en,
      'ultimo_en', u.creado_en,
      'ultimo_del_equipo', not u.del_cliente,
      'medio', i.medio
    ) order by u.creado_en desc, i.id)
      from public.incidencias_cliente i
      left join public.granjas_cliente g on g.id = i.granja_id
     cross join lateral (
       select m.creado_en, m.del_cliente
         from public.mensajes_incidencia m
        where m.incidencia_id = i.id
        order by m.creado_en desc, m.id desc
        limit 1
     ) u
     where i.organizacion_id = p_org
  ), '[]'::jsonb);
end;
$$;

-- La de 0040 con «medio» y «cotizacion»: 'vigente', 'vencida', 'nueva_pedida' o nulo. Sin montos ni fechas: la leen
-- todas las personas de la organización.
create or replace function public.portal_solicitudes(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_cliente(p_org);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id,
      'folio', s.folio,
      'estado', s.estado,
      'fecha_deseada', s.fecha_deseada,
      'fecha_programada', s.fecha_programada,
      'creada_en', s.creado_en,
      'medio', s.medio,
      'cotizacion', public.estado_de_cotizacion(s.id),
      'productos', (select jsonb_agg(l.nombre order by l.nombre, l.producto_id) from public.lineas_solicitud l where l.solicitud_id = s.id)
    ) order by s.creado_en desc, s.id)
      from public.solicitudes s
     where s.organizacion_id = p_org
  ), '[]'::jsonb);
end;
$$;

-- La de 0045 con los mismos dos datos.
create or replace function public.portal_solicitud(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_cliente((select s.organizacion_id from public.solicitudes s where s.id = p_id));
  return (
    select jsonb_build_object(
      'id', s.id,
      'folio', s.folio,
      'estado', s.estado,
      'fecha_deseada', s.fecha_deseada,
      'fecha_programada', s.fecha_programada,
      'granja', (select g.nombre from public.granjas_cliente g where g.id = s.granja_id),
      'creada_en', s.creado_en,
      'medio', s.medio,
      'cotizacion', public.estado_de_cotizacion(s.id),
      'productos', jsonb_agg(l.nombre order by l.nombre, l.producto_id),
      'lugar_entrega', s.lugar_entrega,
      'notas', s.notas_cliente,
      'se_puede_cancelar', s.estado in ('recibida', 'cotizada'),
      'lineas', jsonb_agg(jsonb_build_object(
        'nombre', l.nombre,
        'cantidad', l.cantidad,
        'unidad', l.unidad,
        'vende_murlota', l.vende_murlota,
        'proveedor_recomendado', l.proveedor_recomendado
      ) order by l.nombre, l.producto_id)
    )
      from public.solicitudes s
      join public.lineas_solicitud l on l.solicitud_id = s.id
     where s.id = p_id
     group by s.id
  );
end;
$$;

-- La de 0045 con tres avisos más: el caso y la solicitud que registró el equipo, y la cotización que ya no está vigente.
create or replace function public.portal_avisos(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hoy constant date := public.hoy_mx();
  v_desde constant timestamptz := (v_hoy - 30)::timestamp at time zone 'America/Mexico_City';
  v_tipo text;
begin
  perform public.exigir_cliente(p_org);
  select o.tipo into v_tipo from public.organizaciones o where o.id = p_org;
  return jsonb_build_object(
    'calculado_en', now(),
    'visto_hasta', (
      select v.visto_hasta from public.avisos_portal_vistos v where v.persona_id = auth.uid() and v.organizacion_id = p_org
    ),
    'faltaron', '[]'::jsonb,
    'avisos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', u.id, 'tipo', u.tipo, 'critico', false, 'titulo', u.titulo, 'detalle', u.detalle,
        'centro_id', null, 'centro', null, 'fecha', u.fecha, 'ruta', u.ruta
      ) order by u.fecha desc, u.id)
        from (
          select a.*
            from (
              -- Casos: uno por caso, lo último que hizo el equipo.
              select 'caso' as tipo, 'caso:' || i.id as id,
                     case x.que
                       when 'resuelto' then 'Resolvimos su caso '
                       when 'respuesta' then 'Le respondimos en su caso '
                       else 'Registramos el problema que nos contó: caso '
                     end || i.folio as titulo,
                     case x.que
                       when 'registrado' then 'Ábralo para ver lo que anotamos. Si algo no es correcto, escríbanos ahí.'
                       else 'Ábralo para ver la conversación.'
                     end as detalle,
                     x.en as fecha, '/portal/incidencias/' || i.id as ruta
                from public.incidencias_cliente i
               cross join lateral (
                 select y.en, y.que
                   from (
                     select i.creado_en as en, 'registrado' as que, 0 as orden
                      where i.medio is not null
                     union all
                     select m.creado_en, 'respuesta', 1
                       from public.mensajes_incidencia m
                      where m.incidencia_id = i.id and not m.del_cliente
                     union all
                     select i.resuelta_en, 'resuelto', 2
                      where i.estado in ('resuelta', 'cerrada') and i.resuelta_en is not null
                   ) y
                  order by y.en desc, y.orden desc
                  limit 1
               ) x
               where i.organizacion_id = p_org
              union all
              -- La cotización, solo a quien puede abrirla.
              select 'solicitud', 'solicitud:' || s.id || ':cotizada', 'Su cotización de la solicitud ' || s.folio || ' está lista',
                     'Ábrala para revisarla.', c.enviada_en, '/portal/solicitudes/' || s.id
                from public.solicitudes s
                -- Vigente solo hay una (cotizaciones_una_vigente).
                join finanzas.cotizaciones c on c.solicitud_id = s.id and c.retirada_en is null
               where s.organizacion_id = p_org and public.membresia_cliente(p_org) = 'cliente_admin'
                 and public.estado_de_cotizacion(s.id) = 'vigente'
              union all
              -- La que ya no está vigente toma su lugar, desde el día siguiente al último que sirvió. Si ya pidió otra, no sale.
              select 'solicitud', 'solicitud:' || s.id || ':vencida', 'La cotización de su solicitud ' || s.folio || ' ya no está vigente',
                     'Si todavía la necesita, pídanos una nueva desde la solicitud.',
                     (c.vigente_hasta + 1)::timestamp at time zone 'America/Mexico_City', '/portal/solicitudes/' || s.id
                from public.solicitudes s
                join finanzas.cotizaciones c on c.solicitud_id = s.id and c.retirada_en is null
               where s.organizacion_id = p_org and public.membresia_cliente(p_org) = 'cliente_admin'
                 and public.estado_de_cotizacion(s.id) = 'vencida'
              union all
              select 'solicitud', 'solicitud:' || s.id || ':registrada', 'Registramos la solicitud que nos hizo: ' || s.folio,
                     'Ábrala para ver lo que anotamos.', s.creado_en, '/portal/solicitudes/' || s.id
                from public.solicitudes s
               where s.organizacion_id = p_org and s.medio is not null
              union all
              select 'solicitud', 'solicitud:' || s.id || ':' || s.estado,
                     case s.estado
                       when 'programada' then 'Programamos la entrega de su solicitud '
                       when 'entregada' then 'Entregamos su solicitud '
                       else 'Cancelamos su solicitud '
                     end || s.folio,
                     case s.estado
                       when 'programada' then 'Es para el ' || public.fecha_corta(s.fecha_programada) || '.'
                       when 'entregada' then 'Ábrala para ver qué incluyó.'
                       else 'Si tiene dudas, escríbanos en Incidencias.'
                     end,
                     s.actualizado_en, '/portal/solicitudes/' || s.id
                from public.solicitudes s
               where s.organizacion_id = p_org
                 and (
                   s.estado in ('programada', 'entregada')
                   -- La que canceló el propio cliente no es noticia para él.
                   or s.estado = 'cancelada' and not exists (
                     select 1
                       from public.membresias m
                      where m.persona_id = s.actualizado_por
                        and m.organizacion_id = p_org
                        and m.rol in ('cliente_admin', 'cliente_usuario')
                   )
                 )
              union all
              select 'entrega', 'entrega:' || e.id || ':' || e.estado,
                     case e.estado when 'entregada' then 'Entregamos su pedido de ' else 'No habrá entrega en ' end || p.nombre,
                     case e.estado when 'entregada' then 'Fue el ' else 'Era la del ' end || public.fecha_corta(e.fecha_efectiva) || '.',
                     case e.estado when 'entregada' then e.entregada_en else e.actualizado_en end, '/portal'
                from public.pedidos_huevo p
                join public.entregas_pedido e on e.pedido_id = p.id
               where v_tipo = 'empresa' and p.organizacion_id = p_org and e.estado in ('entregada', 'cancelada')
              union all
              -- Sigue por entregarse: cambió de fecha, o volvió a la suya después de cancelarse o moverse.
              select 'entrega', 'entrega:' || e.id || ':' || e.estado,
                     case when a.fecha = a.fecha_efectiva then 'Sí habrá entrega en ' else 'Cambió la fecha de una entrega de ' end || p.nombre,
                     case when a.fecha = a.fecha_efectiva then '' else 'Era el ' || public.fecha_corta(a.fecha) || '. ' end
                       || 'Será el ' || public.fecha_corta(a.fecha_efectiva) || '.',
                     case when a.fecha = a.fecha_efectiva then r.en else e.actualizado_en end, '/portal'
                from public.pedidos_huevo p
               cross join lateral public.agenda_de_pedido(p, v_hoy, v_hoy + 14) a
                join public.entregas_pedido e on e.id = a.entrega_id
               -- Cuándo dejó de estar cancelada o movida por última vez. De la auditoría solo se usa esa hora.
               cross join lateral (
                 select max(x.fecha) as en
                   from public.auditoria x
                  where x.tabla = 'public.entregas_pedido' and x.registro_id = e.id::text and x.accion = 'update'
                    and (x.antes ->> 'estado' = 'cancelada' or x.antes ->> 'fecha_efectiva' <> x.antes ->> 'fecha')
               ) r
               where v_tipo = 'empresa' and p.organizacion_id = p_org and a.estado = 'programada'
                 -- La que siempre ha estado en su fecha no es noticia, aunque le cambien otro dato.
                 and (a.fecha <> a.fecha_efectiva or r.en is not null)
              union all
              select 'documento', 'documento:' || d.id || ':' || d.version,
                     case d.version when 1 then 'Hay un documento nuevo' else 'Actualizamos un documento' end,
                     d.titulo, d.publicado_en, '/portal/biblioteca'
                from public.biblioteca_de(p_org) d
              union all
              select 'documento', 'documento:' || d.id || ':' || d.version,
                     case d.version when 1 then 'Hay un documento nuevo' else 'Actualizamos un documento' end,
                     d.titulo, d.publicado_en, '/portal'
                from public.programas p
                join public.documentos_programa d on d.programa_id = p.id and d.publicado_en is not null and d.retirado_en is null
               where v_tipo in ('gobierno', 'fundacion') and p.organizacion_id = p_org
              union all
              select 'seguimiento', 'seguimiento:' || s.id,
                     case s.tipo when 'visita' then 'Registramos una visita a ' else 'Registramos una capacitación de ' end || g.nombre,
                     'Del ' || public.fecha_corta(s.fecha) || '.', s.creado_en, '/portal'
                from public.granjas_cliente g
                join public.seguimientos_granja s on s.granja_id = g.id
               where v_tipo = 'productor' and g.organizacion_id = p_org
            ) a
           where a.fecha >= v_desde
           order by a.fecha desc, a.id
           limit 50
        ) u
    ), '[]'::jsonb)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on function
  public.revisar_cliente_atendido(uuid, uuid, text), public.registrar_incidencia(jsonb),
  public.guardar_solicitud(jsonb, text), public.registrar_solicitud(jsonb), public.portal_crear_solicitud(jsonb),
  public.estado_de_cotizacion(uuid), public.portal_pedir_cotizacion_nueva(uuid), public.cotizaciones_por_renovar(),
  public.portal_incidencias(uuid), public.portal_solicitudes(uuid), public.portal_solicitud(uuid), public.portal_avisos(uuid)
from public, anon, authenticated;

-- revisar_cliente_atendido(), guardar_solicitud() y estado_de_cotizacion() solo las llaman otras funciones.
grant execute on function
  public.registrar_incidencia(jsonb), public.registrar_solicitud(jsonb), public.portal_crear_solicitud(jsonb),
  public.portal_pedir_cotizacion_nueva(uuid), public.cotizaciones_por_renovar(),
  public.portal_incidencias(uuid), public.portal_solicitudes(uuid), public.portal_solicitud(uuid), public.portal_avisos(uuid)
to authenticated;

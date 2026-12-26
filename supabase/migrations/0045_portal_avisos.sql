-- =============================================================================
-- MurlotApp · 0045_portal_avisos.sql
-- Avisos para los clientes en el portal (RF-AVI-01), y los cambios que los acompañan.
--   - portal_avisos(): lo que pasó en los últimos 30 días con lo de su organización: casos, solicitudes, entregas,
--     documentos y visitas. Se calcula al leer; no se guarda ni se dispara.
--   - avisos_portal_vistos: hasta cuándo vio cada persona los de cada organización. Se escribe con
--     portal_marcar_avisos_vistos().
--   - mis_avisos(): un tema más para el equipo, las entregas de pedidos que tocan hoy o se atrasaron.
--   - entregas_del_equipo(): de cuándo es el último cambio de cada entrega guardada.
--   - registrar_entrega(): no encima lo que otra persona cambió y quien la manda no había visto, y recibe lo que ya se
--     entregó aunque el pedido haya cambiado antes de que llegara.
--   - portal_solicitud(): de qué granja es.
-- La app publicada sigue igual con esta base.
--
-- Decisiones (SUPUESTO):
--   - La cotización lista solo le avisa al administrador de la organización, sin monto.
--   - Cada tipo de cliente recibe solo lo que su Inicio le enseña: entregas, las empresas; documentos de programa,
--     gobiernos y fundaciones; visitas y capacitaciones, los productores.
--   - Si el equipo cambia otro dato de una solicitud programada o de una entrega que cambió de fecha, el aviso vuelve a
--     salir como nuevo. «Sí habrá entrega» sale una vez, cuando la cancelada o movida vuelve a su fecha.
--   - Lo entregado tampoco encima en silencio una cancelación o una fecha nueva: se rechaza, y quien lo manda lo confirma
--     después de ver lo que anotó la otra persona. Pero si la otra persona la movió y luego el pedido se pausó, terminó o
--     se acortó, ya nadie la ve en la lista: ahí lo entregado sí entra. Cancelarla o moverla, no.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Hasta cuándo vio cada persona
-- -----------------------------------------------------------------------------

create table public.avisos_portal_vistos (
  persona_id       uuid not null references public.personas (id) on delete cascade,
  organizacion_id  uuid not null references public.organizaciones (id) on delete cascade,
  visto_hasta      timestamptz not null check (isfinite(visto_hasta)),
  primary key (persona_id, organizacion_id)
);

comment on table public.avisos_portal_vistos is
  'Hasta cuándo vio cada persona los avisos de cada organización en el portal. Nadie la lee directo: la usan portal_avisos() y portal_marcar_avisos_vistos().';

create index avisos_portal_vistos_organizacion_idx on public.avisos_portal_vistos (organizacion_id);

-- Sin políticas: con sesión no se lee ni se escribe.
alter table public.avisos_portal_vistos enable row level security;

-- p_hasta es la hora en que se calculó la lista que se vio. Repetirla no cambia nada y nunca regresa la marca.
create function public.portal_marcar_avisos_vistos(p_org uuid, p_hasta timestamptz)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_visto timestamptz;
begin
  perform public.exigir_cliente(p_org);
  if p_hasta is null or not isfinite(p_hasta) then
    raise exception 'Falta hasta cuándo se vieron los avisos.' using errcode = '22023';
  end if;
  insert into public.avisos_portal_vistos as v (persona_id, organizacion_id, visto_hasta)
  values (auth.uid(), p_org, least(p_hasta, now()))
  on conflict (persona_id, organizacion_id)
    do update set visto_hasta = greatest(v.visto_hasta, excluded.visto_hasta)
  returning v.visto_hasta into v_visto;
  return v_visto;
end;
$$;

comment on function public.portal_marcar_avisos_vistos(uuid, timestamptz) is
  'Marca como vistos, hasta esa hora, los avisos propios de una organización en el portal.';

-- -----------------------------------------------------------------------------
-- 2. Los avisos del cliente
-- -----------------------------------------------------------------------------

-- {calculado_en, visto_hasta, faltaron: [], avisos: [{id, tipo, critico, titulo, detalle, centro_id, centro, fecha, ruta}]},
-- la misma forma que mis_avisos(). Los 50 más recientes de los últimos 30 días.
-- Nunca trae lo que se escribió en un caso, notas, productores, nombres del equipo, cantidades ni montos.
create function public.portal_avisos(p_org uuid)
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
                     case when x.resuelto then 'Resolvimos su caso ' else 'Le respondimos en su caso ' end || i.folio as titulo,
                     'Ábralo para ver la conversación.' as detalle, x.en as fecha, '/portal/incidencias/' || i.id as ruta
                from public.incidencias_cliente i
               cross join lateral (
                 select y.en, y.resuelto
                   from (
                     select m.creado_en as en, false as resuelto
                       from public.mensajes_incidencia m
                      where m.incidencia_id = i.id and not m.del_cliente
                     union all
                     select i.resuelta_en, true
                      where i.estado in ('resuelta', 'cerrada') and i.resuelta_en is not null
                   ) y
                  order by y.en desc, y.resuelto desc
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
               where s.organizacion_id = p_org and s.estado = 'cotizada' and public.membresia_cliente(p_org) = 'cliente_admin'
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

comment on function public.portal_avisos(uuid) is
  'Los avisos de una organización para quien los pide (RF-AVI-01), de los últimos 30 días. Sin montos ni textos de casos.';

-- -----------------------------------------------------------------------------
-- 3. El equipo: mis_avisos() de 0040 con un tema más, las entregas de clientes por registrar. Lo demás queda igual.
-- -----------------------------------------------------------------------------

create or replace function public.mis_avisos(p_centro uuid default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_yo uuid := auth.uid();
  v_desde timestamptz := (public.hoy_mx() - 14)::timestamp at time zone 'America/Mexico_City';
  v_corte date := public.corte_informe(public.hoy_mx());
  v_visto timestamptz;
  v_parte jsonb;
  v_todos jsonb := '[]';
  v_faltaron text[] := '{}';
begin
  if not (case when p_centro is null then public.es_personal_interno() else public.puedo_ver_centro(p_centro) end) then
    raise exception 'No puedes ver los avisos de este centro.' using errcode = '42501';
  end if;

  select v.visto_hasta into v_visto
    from public.avisos_vistos v
   where v.persona_id = v_yo and v.centro_id is not distinct from p_centro;

  -- Alertas abiertas, a los roles que dice cada una. Un renglón por parvada (o lote) e indicador.
  begin
    select jsonb_agg(to_jsonb(x)) into v_parte
      from (
        select case g.severidad when 'critica' then 'alerta_critica' else 'alerta' end as tipo,
               'alerta:' || g.grupo as id, g.severidad = 'critica' as critico,
               case g.severidad when 'critica' then 'Alerta crítica: ' else 'Alerta: ' end
                 || case g.indicador when 'mortalidad_diaria' then 'mortalidad alta' when 'postura_minima' then 'postura baja'
                                     when 'caida_postura' then 'caída de postura' when 'nacimiento_minimo' then 'nacimiento bajo'
                                     when 'dias_alimento_minimo' then 'queda poco alimento' else 'revisa el indicador' end as titulo,
               g.lugar || ': '
                 || case g.indicador
                      when 'caida_postura' then 'bajó ' || g.cifra || case g.cifra when '1' then ' punto' else ' puntos' end
                      when 'dias_alimento_minimo' then g.cifra || case g.cifra when '1' then ' día' else ' días' end || ', el mínimo es ' || g.limite
                      when 'mortalidad_diaria' then g.cifra || ' %, el límite es ' || g.limite || ' %'
                      else g.cifra || ' %, el mínimo es ' || g.limite || ' %' end
                 || '. Del ' || public.fecha_corta(g.fecha)
                 || case when g.dias = 2 then ' y 1 día más' when g.dias > 2 then ' y ' || g.dias - 1 || ' días más' else '' end as detalle,
               g.centro_id, g.en as fecha,
               case when p_centro is null then '/mando/alertas?centro=' || g.codigo || '&alerta=' || g.grupo
                    when g.parvada_id is not null then '/centros/parvadas/' || g.parvada_id
                    when g.indicador = 'nacimiento_minimo' then '/centros/incubacion'
                    else '/centros/inventario' end as ruta
          from (
            select distinct on (a.grupo) a.*, count(*) over (partition by a.grupo) as dias, max(a.sabido_en) over (partition by a.grupo) as en
              from (
                select v.indicador, v.severidad, v.centro_id, v.parvada_id, v.lugar, v.fecha, ce.codigo,
                       trim_scale(round(v.valor, 2))::text as cifra, trim_scale(v.umbral)::text as limite,
                       -- El mismo id que idGrupo() en la app: con él, Alertas abre el renglón.
                       left(v.clave, -11) || ':' || v.severidad as grupo,
                       -- El alimento que queda no sale de una captura: avisa una vez al día mientras siga.
                       coalesce(
                         case when v.parvada_id is not null then (
                           select max(c.actualizado_en) from public.capturas c
                            where c.centro_id = v.centro_id and c.fecha = v.fecha
                              and public.parvada_de_captura(c.parvada_id, c.datos) = v.parvada_id
                              and public.codigo_de_plantilla(c.plantilla_id) in ('R-01', 'R-02'))
                              when v.indicador = 'nacimiento_minimo' then (
                           select c.actualizado_en from public.capturas c where c.id = public.uuid_o_nulo(split_part(v.clave, ':', 2))) end,
                         v.fecha::timestamp at time zone 'America/Mexico_City') as sabido_en
                  from public.v_alertas v
                  join public.centros ce on ce.id = v.centro_id
                 where v.estado = 'abierta' and (p_centro is null or v.centro_id = p_centro)
                   and public.tengo_rol_en_centro(v.centro_id, v.roles_aviso)
              ) a
             order by a.grupo, a.fecha desc
          ) g
      ) x;
    v_todos := v_todos || coalesce(v_parte, '[]');
  exception when others then
    raise warning 'Avisos: no se pudieron leer las alertas: %', sqlerrm;
    v_faltaron := v_faltaron || 'alertas'::text;
  end;

  -- Pendientes: uno urgente, uno que le toca a mi rol o lo que otra persona hizo en uno que yo anoté.
  -- Un renglón por pendiente, con lo último que pasó.
  begin
    select jsonb_agg(to_jsonb(x)) into v_parte
      from (
        select u.tipo, 'pendiente:' || u.id as id, false as critico,
               case u.tipo
                 when 'pendiente_urgente' then 'Pendiente urgente'
                 when 'pendiente_me_toca' then 'Te toca un pendiente'
                 else case u.cambio_estado when 'resuelta' then 'Se resolvió un pendiente que anotaste'
                                           when 'cancelada' then 'Se canceló un pendiente que anotaste'
                                           when 'en_atencion' then 'Ya se atiende un pendiente que anotaste'
                                           when 'abierta' then 'Se volvió a abrir un pendiente que anotaste'
                                           else case when u.solo_nota then 'Hay una nota en un pendiente que anotaste'
                                                     else 'Cambió un pendiente que anotaste' end end end as titulo,
               case when length(u.texto) > 120 then left(u.texto, 119) || '…' else u.texto end
                 || case when u.tipo = 'pendiente_cambio' and u.nota is not null
                         then case when u.texto ~ '[.?!…]\s*$' then ' ' else '. ' end || 'Nota: ' || case when length(u.nota) > 120 then left(u.nota, 119) || '…' else u.nota end else '' end as detalle,
               u.centro_id, u.en as fecha,
               case when p_centro is null then '/mando/pendientes?centro=' || u.codigo || '&toca=todos'
                    else '/centros/pendientes-centro/' || u.id end as ruta
          from (
            select distinct on (i.id) i.id, i.centro_id, i.texto, ce.codigo, m.tipo, m.en,
                   ot.estado as cambio_estado, ot.nota, num_nonnulls(ot.estado, ot.prioridad, ot.le_toca_a) = 0 as solo_nota
              from public.incidencias i
              join public.centros ce on ce.id = i.centro_id
              -- Quién lo dejó urgente y quién dijo a quién le toca, con el mismo orden que
              -- aplicar_cambio_de_incidencia() (0034). Si nadie lo cambió, quien lo anotó.
              left join lateral (
                select c.creado_en, c.creado_por from public.incidencias_cambios c
                 where c.incidencia_id = i.id and c.prioridad is not null order by c.hecho_en desc, c.id desc limit 1) pr on true
              left join lateral (
                select c.creado_en, c.creado_por from public.incidencias_cambios c
                 where c.incidencia_id = i.id and c.le_toca_a is not null order by c.hecho_en desc, c.id desc limit 1) lt on true
              left join lateral (
                select c.creado_en, c.estado, c.prioridad, c.le_toca_a, c.nota from public.incidencias_cambios c
                 where i.creado_por = v_yo and c.incidencia_id = i.id and c.creado_por is distinct from v_yo
                 order by c.creado_en desc, c.id desc limit 1) ot on true
             cross join lateral (values
               ('pendiente_urgente', 1,
                i.prioridad = 'urgente' and i.estado in ('abierta', 'en_atencion')
                  and public.tengo_rol_en_centro(i.centro_id, array['direccion', 'mvz', 'compras', 'responsable_centro', 'logistica', 'campo']::public.rol_app[]),
                coalesce(pr.creado_en, i.creado_en), case when pr.creado_en is null then i.creado_por else pr.creado_por end),
               ('pendiente_me_toca', 2,
                i.estado in ('abierta', 'en_atencion')
                  and public.tengo_rol_en_centro(i.centro_id, array[case i.le_toca_a when 'centro' then 'responsable_centro' else i.le_toca_a end]::public.rol_app[]),
                coalesce(lt.creado_en, i.creado_en), case when lt.creado_en is null then i.creado_por else lt.creado_por end),
               ('pendiente_cambio', 3, ot.creado_en is not null, ot.creado_en, null::uuid)
             ) as m (tipo, lugar, aplica, en, autor)
             where (p_centro is null or i.centro_id = p_centro)
               -- La pantalla de Mando es de estos roles.
               and (p_centro is not null or public.tengo_rol_de_red(array['direccion', 'mvz', 'compras']::public.rol_app[]))
               and m.aplica and m.en >= v_desde and m.autor is distinct from v_yo
             order by i.id, m.en desc, m.lugar
          ) u
      ) x;
    v_todos := v_todos || coalesce(v_parte, '[]');
  exception when others then
    raise warning 'Avisos: no se pudieron leer los pendientes: %', sqlerrm;
    v_faltaron := v_faltaron || 'pendientes'::text;
  end;

  -- Informe semanal. Las firmas se leen de la captura (R-21), que tiene sus permisos por fila; la copia de
  -- reportes_semanales no la lee nadie con sesión.
  begin
    select jsonb_agg(to_jsonb(x)) into v_parte
      from (
        with firma as (
          select c.centro_id, c.fecha as corte, min(c.creado_en) as en, (array_agg(c.creado_por order by c.creado_en))[1] as quien
            from public.capturas c
           where c.fecha between v_corte - 14 and v_corte and c.fecha = public.corte_informe(c.fecha)
             and (p_centro is null or c.centro_id = p_centro)
             and public.codigo_de_plantilla(c.plantilla_id) = 'R-21' and (c.datos -> 'firma') = 'true'::jsonb
           group by c.centro_id, c.fecha
        ),
        falta as (
          select ce.id as centro_id, ce.codigo, k.corte, (k.corte + 3)::timestamp at time zone 'America/Mexico_City' as martes
            from public.centros ce
            join public.arranque_centros() ar on ar.centro_id = ce.id
           cross join lateral (values (v_corte), (v_corte - 7), (v_corte - 14)) as k (corte)
           where ce.activo and (p_centro is null or ce.id = p_centro)
             and ar.arranque < k.corte
             and exists (select 1 from public.plantillas_rutina p where p.codigo = 'R-21' and p.vigente and ce.codigo = any (p.centros))
             and not exists (select 1 from firma f where f.centro_id = ce.id and f.corte = k.corte)
        )
        -- El responsable, desde el sábado y mientras sea el informe que toca.
        select 'informe_por_firmar' as tipo, 'informe_por_firmar:' || f.centro_id || ':' || f.corte as id, false as critico,
               'El informe del ' || public.fecha_corta(f.corte) || ' está listo para firmar' as titulo,
               'Revisa las cifras de sábado a viernes y fírmalo.' as detalle, f.centro_id,
               f.corte::timestamp at time zone 'America/Mexico_City' as fecha, '/centros/informe/' || f.corte as ruta
          from falta f
         where p_centro is not null and f.corte = v_corte
           and public.tengo_rol_en_centro(f.centro_id, array['responsable_centro']::public.rol_app[])
        union all
        select 'informe_sin_firmar', 'informe_sin_firmar:' || f.centro_id || ':' || f.corte, false,
               'Falta firmar el informe del ' || public.fecha_corta(f.corte),
               'Ya pasó el lunes y nadie del centro lo ha firmado.', f.centro_id, f.martes,
               '/mando/reportes?centro=' || f.codigo || '&corte=' || f.corte
          from falta f
         where p_centro is null and f.martes between v_desde and now()
           and public.tengo_rol_en_centro(f.centro_id, array['direccion']::public.rol_app[])
        union all
        select 'informe_firmado', 'informe_firmado:' || f.centro_id || ':' || f.corte, false,
               'Informe del ' || public.fecha_corta(f.corte) || ' firmado',
               coalesce('Lo firmó ' || pe.nombre || '.', 'Ya se puede leer.'), f.centro_id, f.en,
               '/mando/reportes?centro=' || ce.codigo || '&corte=' || f.corte
          from firma f
          join public.centros ce on ce.id = f.centro_id
          left join public.personas pe on pe.id = f.quien
         where p_centro is null and f.en >= v_desde and f.quien is distinct from v_yo
           and public.tengo_rol_en_centro(f.centro_id, array['direccion', 'mvz']::public.rol_app[])
      ) x;
    v_todos := v_todos || coalesce(v_parte, '[]');
  exception when others then
    raise warning 'Avisos: no se pudieron leer los informes: %', sqlerrm;
    v_faltaron := v_faltaron || 'informes'::text;
  end;

  -- Datos distintos: solo en Centros, que es donde se revisan. Cuenta todos los que faltan.
  begin
    select jsonb_agg(to_jsonb(x)) into v_parte
      from (
        select 'datos_distintos' as tipo, 'datos_distintos:' || k.centro_id as id, false as critico,
               case when count(*) = 1 then '1 dato distinto por revisar' else count(*) || ' datos distintos por revisar' end as titulo,
               'Dos celulares anotaron algo diferente en la misma captura.' as detalle,
               k.centro_id, max(k.creado_en) as fecha, '/centros/choques' as ruta
          from public.conflictos_sincronizacion k
         where k.centro_id = p_centro and k.revisado_en is null
           and public.tengo_rol_en_centro(k.centro_id, array['responsable_centro', 'mvz']::public.rol_app[])
         group by k.centro_id
        having max(k.creado_en) >= v_desde
      ) x;
    v_todos := v_todos || coalesce(v_parte, '[]');
  exception when others then
    raise warning 'Avisos: no se pudieron leer los datos distintos: %', sqlerrm;
    v_faltaron := v_faltaron || 'datos_distintos'::text;
  end;

  -- Nombres por ligar: solo Compras, en Mando. Es nuevo cuando aparece un nombre, no cada vez que se repite.
  begin
    select jsonb_agg(to_jsonb(x)) into v_parte
      from (
        select 'nombres_por_ligar' as tipo, 'nombres_por_ligar' as id, false as critico,
               case when count(*) = 1 then '1 nombre de producto por ligar' else count(*) || ' nombres de productos por ligar' end as titulo,
               'El más reciente: «' || left((array_agg(n.producto order by n.primera desc, n.clave))[1], 80) || '». Mientras no se ligue, no suma en la bodega.' as detalle,
               null::uuid as centro_id, max(n.primera) as fecha, '/mando/administracion/productos' as ruta
          from (
            select l.producto_clave as clave, l.producto, min(c.creado_en) as primera
              from public.v_nombres_por_ligar l
              join public.v_movimientos_inventario m on m.insumo_id is null and public.clave_insumo(m.producto) = l.producto_clave
              join public.capturas c on c.id = m.id
             group by l.producto_clave, l.producto
          ) n
         where p_centro is null and public.tengo_rol_de_red(array['compras']::public.rol_app[])
        having max(n.primera) >= v_desde
      ) x;
    v_todos := v_todos || coalesce(v_parte, '[]');
  exception when others then
    raise warning 'Avisos: no se pudieron leer los nombres por ligar: %', sqlerrm;
    v_faltaron := v_faltaron || 'nombres_por_ligar'::text;
  end;

  -- Casos de clientes sin contestar: el último mensaje es del cliente. A quien los puede atender: en Mando,
  -- los roles de red; en Centros, logística, los de granjas de ese centro. Es nuevo con cada mensaje.
  begin
    select jsonb_agg(to_jsonb(x)) into v_parte
      from (
        select 'casos_clientes' as tipo, 'casos_clientes' as id, false as critico,
               case when count(*) = 1 then '1 caso de cliente sin contestar' else count(*) || ' casos de clientes sin contestar' end as titulo,
               case when count(*) = 1 then case when bool_or(c.urgente) then 'Es urgente.' else 'Espera respuesta del equipo.' end
                    else case count(*) filter (where c.urgente) when 0 then 'Esperan respuesta del equipo.' when 1 then '1 es urgente.'
                                                                else count(*) filter (where c.urgente) || ' son urgentes.' end end as detalle,
               p_centro as centro_id, max(c.en) as fecha,
               case when p_centro is null then '/mando/clientes?parte=incidencias' else '/centros/clientes' end as ruta
          from (
            select i.urgencia = 'urgente' as urgente, u.creado_en as en
              from public.incidencias_cliente i
              left join public.granjas_cliente g on g.id = i.granja_id
             cross join lateral (
               select m.del_cliente, m.creado_en from public.mensajes_incidencia m
                where m.incidencia_id = i.id order by m.creado_en desc, m.id desc limit 1) u
             where i.estado not in ('resuelta', 'cerrada') and u.del_cliente
               and case when p_centro is null then public.tengo_rol_de_red(array['comercial', 'mvz', 'administracion']::public.rol_app[])
                        else g.centro_id = p_centro and public.tengo_rol_en_centro(p_centro, array['logistica']::public.rol_app[]) end
               and public.puedo_atender_incidencia(i.id)
          ) c
        having max(c.en) >= v_desde
      ) x;
    v_todos := v_todos || coalesce(v_parte, '[]');
  exception when others then
    raise warning 'Avisos: no se pudieron leer los casos de clientes: %', sqlerrm;
    v_faltaron := v_faltaron || 'casos_clientes'::text;
  end;

  -- Solicitudes de clientes: por cotizar, a Administración; por programar, a Comercial y Compras y, en
  -- Centros, a logística las de granjas de ese centro. Sin montos: esos solo viven en finanzas.
  begin
    select jsonb_agg(to_jsonb(x)) into v_parte
      from (
        select 'solicitudes_clientes' as tipo, 'solicitudes_clientes' as id, false as critico,
               case when count(*) = 1 then '1 solicitud por atender' else count(*) || ' solicitudes por atender' end as titulo,
               concat_ws(' ', 'Por cotizar: ' || nullif(count(*) filter (where c.estado = 'recibida'), 0) || '.',
                              'Por programar: ' || nullif(count(*) filter (where c.estado = 'confirmada'), 0) || '.') as detalle,
               p_centro as centro_id, max(c.en) as fecha,
               case when p_centro is null then '/mando/clientes?parte=solicitudes' else '/centros/clientes' end as ruta
          from (
            -- Recibida, cuando el cliente la hizo; confirmada, cuando la aceptó.
            select s.estado, case s.estado when 'recibida' then s.creado_en else s.actualizado_en end as en
              from public.solicitudes s
              left join public.granjas_cliente g on g.id = s.granja_id
             where case s.estado
                     when 'recibida' then p_centro is null and public.tengo_rol_de_red(array['administracion']::public.rol_app[])
                     when 'confirmada' then
                       case when p_centro is null then public.tengo_rol_de_red(array['comercial', 'compras']::public.rol_app[])
                            else g.centro_id = p_centro and public.tengo_rol_en_centro(p_centro, array['logistica']::public.rol_app[]) end
                     else false end
          ) c
        having max(c.en) >= v_desde
      ) x;
    v_todos := v_todos || coalesce(v_parte, '[]');
  exception when others then
    raise warning 'Avisos: no se pudieron leer las solicitudes de clientes: %', sqlerrm;
    v_faltaron := v_faltaron || 'solicitudes_clientes'::text;
  end;

  -- Entregas de pedidos de empresas que tocan hoy o se atrasaron: en Mando, a Comercial y Compras; en Centros, a
  -- logística, las de ese centro. Un solo renglón, nuevo cada día que toca una entrega.
  begin
    if (case when p_centro is null then public.tengo_rol_de_red(array['comercial', 'compras']::public.rol_app[])
             else public.tengo_rol_en_centro(p_centro, array['logistica']::public.rol_app[]) end) then
      select jsonb_agg(to_jsonb(x)) into v_parte
        from (
          select 'entregas_clientes' as tipo, 'entregas_clientes' as id, false as critico,
                 case when count(*) = 1 then '1 entrega por registrar' else count(*) || ' entregas por registrar' end as titulo,
                 concat_ws(' ', 'Para hoy: ' || nullif(count(*) filter (where e.fecha_efectiva = public.hoy_mx()), 0) || '.',
                                'Atrasadas: ' || nullif(count(*) filter (where e.fecha_efectiva < public.hoy_mx()), 0) || '.') as detalle,
                 p_centro as centro_id, max(e.fecha_efectiva)::timestamp at time zone 'America/Mexico_City' as fecha,
                 case when p_centro is null then '/mando/clientes?parte=pedidos' else '/centros/clientes/entregas' end as ruta
            from jsonb_to_recordset(public.entregas_del_equipo(p_centro, public.hoy_mx() - 60, public.hoy_mx())) as e (estado text, fecha_efectiva date)
           where e.estado = 'programada'
          having max(e.fecha_efectiva)::timestamp at time zone 'America/Mexico_City' >= v_desde
        ) x;
      v_todos := v_todos || coalesce(v_parte, '[]');
    end if;
  exception when others then
    raise warning 'Avisos: no se pudieron leer las entregas de clientes: %', sqlerrm;
    v_faltaron := v_faltaron || 'entregas_clientes'::text;
  end;

  -- Más de 3 del mismo tema y centro van en un renglón. Lo nuevo y lo ya visto no se juntan: si no, uno
  -- nuevo volvería a mostrar como nuevos los anteriores.
  return jsonb_build_object(
    'calculado_en', now(),
    'visto_hasta', v_visto,
    'faltaron', to_jsonb(v_faltaron),
    'avisos', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', r.id, 'tipo', r.tipo, 'critico', r.critico, 'titulo', r.titulo, 'detalle', r.detalle,
               'centro_id', r.centro_id, 'centro', ce.nombre, 'fecha', r.fecha, 'ruta', r.ruta
             ) order by r.nuevo desc, r.critico desc, r.fecha desc, r.id), '[]'::jsonb)
        from (
          select distinct on (case when t.cuantos > 3 then t.tipo || ':' || t.centro_id || ':' || t.nuevo else t.id end)
                 case when t.cuantos > 3 then t.tipo || ':' || t.centro_id || case when t.nuevo then '' else ':vistos' end else t.id end as id,
                 t.tipo, t.critico, t.centro_id, t.fecha, t.nuevo,
                 case when t.cuantos > 3 then t.cuantos || case t.tipo
                        when 'alerta_critica' then ' alertas críticas'
                        when 'alerta' then ' alertas'
                        when 'pendiente_urgente' then ' pendientes urgentes'
                        when 'pendiente_me_toca' then ' pendientes que te tocan'
                        when 'pendiente_cambio' then ' cambios en pendientes que anotaste'
                        else ' avisos' end
                      else t.titulo end as titulo,
                 case when t.cuantos > 3 then 'Lo más reciente: ' || t.detalle else t.detalle end as detalle,
                 case when t.cuantos <= 3 or t.rutas = 1 then t.ruta
                      when p_centro is null then split_part(t.ruta, '&', 1) || case when t.tipo like 'pendiente%' then '&toca=todos' else '' end
                      when t.tipo like 'pendiente%' then '/centros/pendientes-centro'
                      else '/centros/parvadas' end as ruta
            from (
              select f.*, count(*) over tema as cuantos,
                     case when min(f.ruta) over tema = max(f.ruta) over tema then 1 else 2 end as rutas
                from (
                  select a.*, v_visto is null or a.fecha > v_visto as nuevo
                    from jsonb_to_recordset(v_todos) as a
                         (tipo text, id text, critico boolean, titulo text, detalle text, centro_id uuid, fecha timestamptz, ruta text)
                ) f
              window tema as (partition by f.tipo, f.centro_id, f.nuevo)
            ) t
           order by case when t.cuantos > 3 then t.tipo || ':' || t.centro_id || ':' || t.nuevo else t.id end, t.fecha desc, t.id
        ) r
        left join public.centros ce on ce.id = r.centro_id
    )
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Entregas: no encimar lo de otra persona ni perder lo que ya se entregó. Lo demás queda igual que en 0042.
-- -----------------------------------------------------------------------------

-- La de 0042 con «actualizado_en»: cuándo cambió por última vez, o nulo si es una fecha del plan que nadie ha tocado.
create or replace function public.entregas_del_equipo(p_centro uuid, p_desde date, p_hasta date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_de_centro constant public.rol_app[] := array['responsable_centro', 'logistica'];
begin
  if not (
    public.tengo_rol_de_red(array['direccion', 'compras', 'comercial', 'administracion', 'admin_app']::public.rol_app[])
    or case when p_centro is null then public.tengo_rol(v_de_centro) else public.tengo_rol_en_centro(p_centro, v_de_centro) end
  ) then
    raise exception 'No puedes ver estas entregas.' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta - p_desde not between 0 and 92 then
    raise exception 'Pide hasta 92 días.' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'entrega_id', a.entrega_id,
      'pedido_id', p.id,
      'carpeta', p.organizacion_id || '/' || p.id,
      'folio', p.folio,
      'nombre', p.nombre,
      'lugar_entrega', p.lugar_entrega,
      'indicaciones', p.indicaciones,
      'centro_id', p.centro_id,
      'fecha', a.fecha,
      'fecha_efectiva', a.fecha_efectiva,
      'estado', a.estado,
      'entregada_en', e.entregada_en,
      'actualizado_en', e.actualizado_en,
      'lineas', case when a.estado = 'entregada' then e.lineas else public.lineas_de_pedido(p.id) end,
      'nota_cliente', e.nota_cliente,
      'nota_interna', e.nota_interna,
      'fotos', coalesce(e.fotos, '{}'),
      'origenes', coalesce((
        select jsonb_agg(jsonb_build_object(
          'captura_id', o.captura_id, 'productor', o.productor, 'comunidad', o.comunidad, 'municipio', o.municipio, 'estado', o.estado
        ) order by o.productor, o.comunidad, o.id)
          from public.origenes_entrega o
         where o.entrega_id = a.entrega_id
      ), '[]'::jsonb)
    ) order by a.fecha_efectiva, p.nombre, p.id, a.fecha)
      from public.pedidos_huevo p
     cross join lateral public.agenda_de_pedido(p, p_desde, p_hasta) a
      left join public.entregas_pedido e on e.id = a.entrega_id
     where (p_centro is null or p.centro_id = p_centro)
       and public.puedo_ver_pedido(p.id)
  ), '[]'::jsonb);
end;
$$;

-- La de 0042. p trae además cómo estaba la entrega cuando la abrió quien la manda: «antes», su estado, y «visto_en», su
-- «actualizado_en». Repetir el propio envío sigue pasando.
create or replace function public.registrar_entrega(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := (p ->> 'id')::uuid;
  v_fecha constant date := (p ->> 'fecha')::date;
  v_efectiva constant date := coalesce((p ->> 'fecha_efectiva')::date, v_fecha);
  v_estado constant text := p ->> 'estado';
  v_origenes constant jsonb := coalesce(nullif(p -> 'origenes', 'null'), '[]');
  v_pedido public.pedidos_huevo%rowtype;
  v_antes public.entregas_pedido%rowtype;
  v_fotos text[];
begin
  if not public.puedo_registrar_entrega((p ->> 'pedido_id')::uuid) then
    raise exception 'No puedes registrar entregas de este pedido.' using errcode = '42501';
  end if;
  -- Con el candado, dos personas que registran la misma entrega van una después de la otra.
  select * into v_pedido from public.pedidos_huevo x where x.id = (p ->> 'pedido_id')::uuid for update;
  select * into v_antes from public.entregas_pedido e where e.pedido_id = v_pedido.id and e.fecha = v_fecha;

  if v_fecha is null
     or (v_antes.id is null
         and not exists (select 1 from public.fechas_de_pedido(v_pedido, v_fecha, v_fecha))
         -- Si ya se entregó, basta que la fecha haya sido del pedido: pudo cambiar mientras el celular no tenía señal.
         and not (v_estado is not distinct from 'entregada' and exists (
           select 1
             from public.auditoria a
            cross join lateral public.fechas_de_pedido(jsonb_populate_record(null::public.pedidos_huevo, a.antes), v_fecha, v_fecha)
            where a.tabla = 'public.pedidos_huevo' and a.registro_id = v_pedido.id::text and a.accion = 'update'
         ))) then
    raise exception 'Esa fecha no es de este pedido.' using errcode = '22023';
  end if;
  if v_antes.estado = 'entregada' and v_antes.entregada_en < now() - interval '7 days' then
    raise exception 'Esta entrega se registró hace más de 7 días: ya no se puede corregir.' using errcode = '22023';
  end if;
  -- Otra persona la cambió y quien la manda no lo había visto. Sin «antes» (app anterior), igual que siempre.
  if v_antes.id is not null and p ? 'antes' and v_antes.actualizado_por is distinct from auth.uid()
     and (v_antes.estado, v_antes.actualizado_en) is distinct from (p ->> 'antes', (p ->> 'visto_en')::timestamptz)
     -- Lo ya entregado entra si la guardada no sale en la lista: no hay cómo verla para confirmarlo.
     and (v_estado <> 'entregada' or v_antes.estado <> 'programada' or exists (
       select 1 from public.agenda_de_pedido(v_pedido, v_antes.fecha_efectiva, v_antes.fecha_efectiva) a where a.entrega_id = v_antes.id
     )) then
    raise exception 'Alguien más ya registró esta entrega. Revisa lo que anotó antes de cambiarla.' using errcode = '22023';
  end if;
  if v_estado = 'entregada' and v_efectiva > public.hoy_mx() then
    raise exception 'Una entrega no se registra con fecha futura.' using errcode = '22023';
  end if;
  if v_antes.estado = 'entregada' and v_estado <> 'entregada' then
    raise exception 'Alguien más ya registró esta entrega. Vuelve a cargar la lista.' using errcode = '22023';
  end if;
  if v_estado = 'programada' and v_efectiva > public.hoy_mx() + 14 then
    raise exception 'Elige un día de los próximos 14.' using errcode = '22023';
  end if;
  if v_estado = 'entregada' and coalesce(p -> 'lineas', '[]') in ('[]', 'null') then
    raise exception 'Anota lo que se entregó.' using errcode = '22023';
  end if;
  if jsonb_array_length(v_origenes) > 20 then
    raise exception 'Anota hasta 20 orígenes.' using errcode = '22023';
  end if;

  select coalesce(array_agg(f), '{}') into v_fotos
    from jsonb_array_elements_text(coalesce(nullif(p -> 'fotos', 'null'), '[]')) f;
  -- Cada foto ya estaba en la entrega, o es de este pedido, ya se subió y la subió quien la manda.
  if exists (
    select 1
      from unnest(v_fotos) f
     where not coalesce(f = any (v_antes.fotos), false)
       and not exists (
         select 1
           from storage.objects o
          where o.bucket_id = 'portal'
            and o.name = f
            and o.owner = auth.uid()
            and public.carpeta_de_foto_portal(o.name) = array[v_pedido.organizacion_id, v_pedido.id]
       )
  ) then
    raise exception 'Una foto no se subió o no es de este pedido.' using errcode = '42501';
  end if;
  -- Cada recepción ya estaba en la entrega, o es de acopio y del centro que entrega.
  if exists (
    select 1
      from jsonb_to_recordset(v_origenes) as n (captura_id uuid)
     where n.captura_id is not null
       and not exists (select 1 from public.origenes_entrega o where o.entrega_id = v_antes.id and o.captura_id = n.captura_id)
       and not exists (
         select 1
           from public.capturas c
          where c.id = n.captura_id and c.centro_id = v_pedido.centro_id and public.codigo_de_plantilla(c.plantilla_id) = 'R-16'
       )
  ) then
    raise exception 'Una recepción no es del centro que entrega.' using errcode = '42501';
  end if;

  if v_antes.id is null then
    insert into public.entregas_pedido (id, pedido_id, fecha, fecha_efectiva, estado, entregada_en, lineas, nota_cliente, nota_interna, fotos)
    values (
      v_id, v_pedido.id, v_fecha, v_efectiva, v_estado, case when v_estado = 'entregada' then now() end,
      case when v_estado = 'entregada' then p -> 'lineas' else '[]' end,
      nullif(btrim(p ->> 'nota_cliente', E' \t\r\n'), ''), nullif(btrim(p ->> 'nota_interna', E' \t\r\n'), ''), v_fotos
    )
    on conflict (id) do nothing;
    if not found then
      -- Ese id ya es de otra entrega.
      raise exception 'No se pudo guardar la entrega.' using errcode = '42501';
    end if;
  else
    v_id := v_antes.id;
    update public.entregas_pedido
       set fecha_efectiva = v_efectiva,
           estado = v_estado,
           entregada_en = case when v_estado = 'entregada' then coalesce(entregada_en, now()) end,
           lineas = case when v_estado = 'entregada' then p -> 'lineas' else '[]' end,
           nota_cliente = nullif(btrim(p ->> 'nota_cliente', E' \t\r\n'), ''),
           nota_interna = nullif(btrim(p ->> 'nota_interna', E' \t\r\n'), ''),
           fotos = v_fotos
     where id = v_id;
    delete from public.origenes_entrega where entrega_id = v_id;
  end if;

  insert into public.origenes_entrega (entrega_id, captura_id, productor, comunidad, municipio, estado)
  select v_id, n.captura_id, nullif(btrim(n.productor, E' \t\r\n'), ''), nullif(btrim(n.comunidad, E' \t\r\n'), ''),
         nullif(btrim(n.municipio, E' \t\r\n'), ''), nullif(btrim(n.estado, E' \t\r\n'), '')
    from jsonb_to_recordset(v_origenes) as n (captura_id uuid, productor text, comunidad text, municipio text, estado text);
  return jsonb_build_object('id', v_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. portal_solicitud() de 0040 con «granja»: el nombre de la granja, o nulo. Lo demás queda igual.
-- -----------------------------------------------------------------------------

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

-- -----------------------------------------------------------------------------
-- 6. Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on table public.avisos_portal_vistos from public, anon, authenticated;
grant all on table public.avisos_portal_vistos to service_role;

revoke all on function
  public.portal_avisos(uuid), public.portal_marcar_avisos_vistos(uuid, timestamptz),
  public.mis_avisos(uuid), public.entregas_del_equipo(uuid, date, date), public.registrar_entrega(jsonb), public.portal_solicitud(uuid)
from public, anon, authenticated;
grant execute on function
  public.portal_avisos(uuid), public.portal_marcar_avisos_vistos(uuid, timestamptz),
  public.mis_avisos(uuid), public.entregas_del_equipo(uuid, date, date), public.registrar_entrega(jsonb), public.portal_solicitud(uuid)
to authenticated;

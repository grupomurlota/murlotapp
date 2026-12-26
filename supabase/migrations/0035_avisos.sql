-- =============================================================================
-- MurlotApp · 0035_avisos.sql
-- Bandeja de avisos dentro de la app para el personal (RF-AVI-01).
--   - mis_avisos(): los avisos se calculan de lo que ya existe; no se guardan ni se disparan. Corre con
--     los permisos de quien pregunta (security invoker): nadie recibe un aviso de algo que no puede ver.
--     Encima, cada aviso va solo a los roles a los que les toca.
--   - avisos_vistos: hasta cuándo vio cada persona su bandeja. Solo la suya; se escribe con
--     marcar_avisos_vistos().
-- No cambia nada de lo que ya existe: la app publicada sigue igual.
--
-- Decisiones (SUPUESTO):
--   - Una alerta y un dato distinto también le avisan a quien capturó: los encuentra la app, no son algo
--     que esa persona hizo. Lo que sí se descarta es lo propio: anotar o cambiar un pendiente, y firmar.
--   - «Le toca al centro» le avisa al responsable, no a campo. Lo urgente, a todos los que ven pendientes,
--     menos a quien solo administra la app.
--   - «Rutinas sin capturar» no avisa aquí: las rutinas esperadas no viven en la base (0008).
--   - «Muchos» son más de 3 del mismo tema en el mismo centro.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Hasta cuándo vio cada persona
-- -----------------------------------------------------------------------------

create table public.avisos_vistos (
  persona_id   uuid not null references public.personas (id) on delete cascade,
  -- La bandeja de un centro (Centros) o, si es nulo, la de toda la red (Mando). Son listas distintas:
  -- ver una no marca la otra.
  centro_id    uuid references public.centros (id) on delete cascade,
  visto_hasta  timestamptz not null check (isfinite(visto_hasta)),
  constraint avisos_vistos_uno_por_bandeja unique nulls not distinct (persona_id, centro_id)
);

comment on table public.avisos_vistos is
  'Hasta cuándo vio cada persona su bandeja de avisos (RF-AVI-01). Los avisos no se guardan: los calcula mis_avisos().';

alter table public.avisos_vistos enable row level security;

-- mi_persona_id() es nulo con la cuenta en pausa.
create policy avisos_vistos_ver on public.avisos_vistos
  for select to authenticated using (persona_id = (select public.mi_persona_id()));

-- p_hasta es la hora en que se calculó la lista que se vio, no la de ahora: lo que llegó entre una y otra
-- sigue siendo nuevo. Repetirla no cambia nada y nunca regresa la marca.
create function public.marcar_avisos_vistos(p_hasta timestamptz, p_centro uuid default null)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_visto timestamptz;
begin
  if not (case when p_centro is null then public.es_personal_interno() else public.puedo_ver_centro(p_centro) end) then
    raise exception 'No puedes ver los avisos de este centro.' using errcode = '42501';
  end if;
  if p_hasta is null or not isfinite(p_hasta) then
    raise exception 'Falta hasta cuándo se vieron los avisos.' using errcode = '22023';
  end if;
  insert into public.avisos_vistos as v (persona_id, centro_id, visto_hasta)
  values (auth.uid(), p_centro, least(p_hasta, now()))
  on conflict on constraint avisos_vistos_uno_por_bandeja
    do update set visto_hasta = greatest(v.visto_hasta, excluded.visto_hasta)
  returning v.visto_hasta into v_visto;
  return v_visto;
end;
$$;

comment on function public.marcar_avisos_vistos(timestamptz, uuid) is
  'Marca como vistos los avisos propios hasta esa hora, en la bandeja de un centro o en la de la red (sin centro).';

-- -----------------------------------------------------------------------------
-- 2. Los avisos
-- -----------------------------------------------------------------------------

-- «26 dic», como fechaCorta() en la app.
create function public.fecha_corta(fecha date)
returns text
language sql
immutable
set search_path = ''
as $$
  select extract(day from fecha)::integer || ' '
      || (array['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'])[extract(month from fecha)::integer];
$$;

-- Los avisos de los últimos 14 días. Con centro, los de Centros; sin centro, los de Mando.
--   calculado_en: la hora que se manda a marcar_avisos_vistos().
--   visto_hasta: nulo si nunca abrió esta bandeja. Es nuevo lo que tiene fecha posterior.
--   faltaron: los temas que no se pudieron leer. Uno que falla no tira los demás.
--   avisos: id (no cambia mientras sea el mismo asunto), tipo, critico, titulo, detalle, centro_id,
--     centro, fecha (cuándo lo supo la base, no el día al que se refiere) y ruta en la app.
create function public.mis_avisos(p_centro uuid default null)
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

comment on function public.mis_avisos(uuid) is
  'Bandeja de avisos de quien tiene la sesión (RF-AVI-01): la de un centro o, sin centro, la de la red. Solo lee, con los permisos por fila de cada tabla.';

-- -----------------------------------------------------------------------------
-- Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on table public.avisos_vistos from public, anon, authenticated;
grant select on table public.avisos_vistos to authenticated, service_role;

revoke all on function public.marcar_avisos_vistos(timestamptz, uuid), public.mis_avisos(uuid), public.fecha_corta(date)
  from public, anon, authenticated;
-- fecha_corta() la usa mis_avisos(), que corre con los permisos de quien pregunta.
grant execute on function public.marcar_avisos_vistos(timestamptz, uuid), public.mis_avisos(uuid), public.fecha_corta(date)
  to authenticated;

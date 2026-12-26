-- =============================================================================
-- MurlotApp · 0034_pendientes.sql
-- Pendientes del centro (RF-CEN-16, RF-CEN-17): lo que falta, lo que hay que enviar y lo que hay
-- que arreglar.
--   - incidencias: el pendiente. Lo crea el celular con su propio id: reenviarlo no lo duplica.
--   - incidencias_cambios: cada cambio de estado, prioridad o a quién le toca, y cada nota. Nadie
--     edita el pendiente: la base lo recalcula con sus cambios, así el orden en que llegan no importa.
--   - Las fotos de un pendiente las ve quien ve el pendiente.
--   - Cada solicitud de insumos (R-24) entra sola a la lista, también las que ya existían.
-- No cambia capturas ni sus permisos: la app publicada sigue igual.
-- Las reglas de estado y de días abiertos están también en src/lib/dominio/incidencias.ts.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------

create table public.incidencias (
  -- SIN default: lo crea el celular (UUID v4) para que reenviar no duplique.
  id               uuid primary key,
  centro_id        uuid not null references public.centros (id) on delete restrict,
  area_id          uuid,
  categoria        text not null default 'otra'
                     check (categoria in ('equipo', 'mantenimiento', 'abasto', 'envio', 'sanitaria', 'seguridad', 'otra')),
  texto            text not null check (length(btrim(texto, E' \t\r\n')) between 1 and 500),
  -- Texto y no número: «3 piezas». Nunca lleva montos.
  cantidad         text check (length(cantidad) <= 60),
  para_el          date check (isfinite(para_el)),
  prioridad        text not null default 'normal' check (prioridad in ('normal', 'urgente')),
  le_toca_a        text not null default 'centro' check (le_toca_a in ('centro', 'compras', 'logistica', 'direccion', 'mvz')),
  estado           text not null default 'abierta' check (estado in ('abierta', 'en_atencion', 'resuelta', 'cancelada')),
  foto_ruta        text,
  -- Día en que se anotó (fecha de México), no en que se envió: de aquí salen los días abiertos.
  abierta_el       date not null default public.hoy_mx() check (isfinite(abierta_el)),
  cerrada_el       date check (isfinite(cerrada_el)),
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  constraint incidencias_area_mismo_centro foreign key (area_id, centro_id)
    references public.areas (id, centro_id) on delete restrict,
  -- Para que cada cambio apunte a un pendiente de su mismo centro.
  constraint incidencias_id_centro unique (id, centro_id)
);

comment on table public.incidencias is
  'Pendientes del centro (RF-CEN-16). Idempotente por id. Se cambia solo con incidencias_cambios; nadie lo edita ni lo borra.';

create index incidencias_centro_estado_idx on public.incidencias (centro_id, estado);
-- Para la política de lectura de evidencias (¿esta foto está en un pendiente que veo?).
create index incidencias_foto_idx on public.incidencias (foto_ruta) where foto_ruta is not null;

create table public.incidencias_cambios (
  id               uuid primary key,
  incidencia_id    uuid not null,
  centro_id        uuid not null,
  -- Lo que no cambió va nulo.
  estado           text check (estado in ('abierta', 'en_atencion', 'resuelta', 'cancelada')),
  prioridad        text check (prioridad in ('normal', 'urgente')),
  le_toca_a        text check (le_toca_a in ('centro', 'compras', 'logistica', 'direccion', 'mvz')),
  nota             text check (length(btrim(nota, E' \t\r\n')) between 1 and 500),
  -- Hora del celular al hacer el cambio, no al enviarlo.
  hecho_en         timestamptz not null check (isfinite(hecho_en)),
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  constraint incidencias_cambios_mismo_centro foreign key (incidencia_id, centro_id)
    references public.incidencias (id, centro_id) on delete restrict,
  constraint incidencias_cambios_con_algo check (num_nonnulls(estado, prioridad, le_toca_a, nota) > 0),
  constraint incidencias_cambios_cancelar_con_nota check (estado is distinct from 'cancelada' or nota is not null)
);

comment on table public.incidencias_cambios is
  'Historia de cada pendiente: quién cambió qué, cuándo y su nota. Solo se agrega; es su propia auditoría.';

create index incidencias_cambios_incidencia_idx on public.incidencias_cambios (incidencia_id, hecho_en);
create index incidencias_cambios_centro_idx on public.incidencias_cambios (centro_id);

-- -----------------------------------------------------------------------------
-- 2. Reglas al guardar
-- -----------------------------------------------------------------------------

-- Como revisar_autor_de_caja() (0013): con la cuenta en pausa o la sesión de otra persona responde
-- PT401 y el celular lo deja esperando, en lugar de perderlo. Va en un disparador «before», que corre
-- antes que la política: si no, la pausa se vería como falta de permiso.
create function public.revisar_autor_de_envio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.exigir_envio(new.creado_por, 'PT401');
  return new;
end;
$$;

-- security definer: revisa la foto en storage.objects sin depender de la política de lectura, que
-- también deja ver fotos ajenas. Aquí solo vale la que subió quien crea el pendiente: citar una ajena
-- se la mostraría a todos los que ven el pendiente.
create function public.validar_incidencia()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Un celular con la fecha adelantada: rechazarlo lo dejaría atorado, porque al reenviar lleva la misma.
  new.abierta_el := least(new.abierta_el, public.hoy_mx());
  -- Desde la app siempre nace abierto: se cierra con un cambio, que dice quién y cuándo.
  if auth.uid() is not null then
    new.estado := 'abierta';
    new.cerrada_el := null;
  end if;
  if new.foto_ruta is not null and not exists (
    select 1
      from storage.objects o
     where o.bucket_id = 'evidencias'
       and o.name = new.foto_ruta
       and (auth.uid() is null or o.owner = auth.uid())
       and public.centro_de_evidencia(o.name) = new.centro_id
       and (storage.foldername(o.name))[2] is distinct from 'finanzas'
  ) then
    raise exception 'La foto del pendiente no existe o no es tuya.' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- Un celular con la hora adelantada no gana para siempre. En milisegundos, como la hora del celular:
-- así los empates salen igual en los dos lados.
create function public.validar_cambio_de_incidencia()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.hecho_en := date_trunc('milliseconds', least(new.hecho_en, now()));
  return new;
end;
$$;

-- Recalcula el pendiente con todos sus cambios: en cada campo queda el último valor por hora y, si
-- empatan, por id. No «aplica» el que llegó, así cualquier orden de llegada da lo mismo.
create function public.aplicar_cambio_de_incidencia()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actual public.incidencias%rowtype;
  v_estado text;
  v_hecho_en timestamptz;
begin
  if num_nonnulls(new.estado, new.prioridad, new.le_toca_a) = 0 then
    return null;
  end if;

  -- El candado va en su propia consulta: si dos cambios llegan a la vez, el segundo espera y las
  -- consultas de abajo ya ven el primero. «no key»: la llave foránea de cada cambio ya tomó un candado
  -- compartido sobre este renglón, y con «for update» los dos se esperarían entre sí.
  select * into v_actual from public.incidencias i where i.id = new.incidencia_id for no key update;
  if not found then
    return null;
  end if;

  v_actual.prioridad := coalesce(
    (select c.prioridad from public.incidencias_cambios c
      where c.incidencia_id = new.incidencia_id and c.prioridad is not null
      order by c.hecho_en desc, c.id desc limit 1),
    v_actual.prioridad);
  v_actual.le_toca_a := coalesce(
    (select c.le_toca_a from public.incidencias_cambios c
      where c.incidencia_id = new.incidencia_id and c.le_toca_a is not null
      order by c.hecho_en desc, c.id desc limit 1),
    v_actual.le_toca_a);
  select c.estado, c.hecho_en into v_estado, v_hecho_en
    from public.incidencias_cambios c
   where c.incidencia_id = new.incidencia_id and c.estado is not null
   order by c.hecho_en desc, c.id desc
   limit 1;
  if found then
    v_actual.estado := v_estado;
    v_actual.cerrada_el := case when v_estado in ('resuelta', 'cancelada')
                                then (v_hecho_en at time zone 'America/Mexico_City')::date end;
  end if;

  update public.incidencias i
     set estado = v_actual.estado, prioridad = v_actual.prioridad,
         le_toca_a = v_actual.le_toca_a, cerrada_el = v_actual.cerrada_el
   where i.id = new.incidencia_id
     and (i.estado, i.prioridad, i.le_toca_a, i.cerrada_el)
         is distinct from (v_actual.estado, v_actual.prioridad, v_actual.le_toca_a, v_actual.cerrada_el);
  return null;
end;
$$;

-- Los disparadores corren en orden alfabético: *_autor va antes que *_columnas_comunes, que pone en
-- creado_por a quien tiene la sesión.
create trigger incidencias_autor before insert on public.incidencias
  for each row execute function public.revisar_autor_de_envio();
create trigger incidencias_columnas_comunes before insert or update on public.incidencias
  for each row execute function public.fijar_columnas_comunes();
create trigger incidencias_validar before insert on public.incidencias
  for each row execute function public.validar_incidencia();
create trigger incidencias_auditar after insert or update or delete on public.incidencias
  for each row execute function public.auditar();

create trigger incidencias_cambios_autor before insert on public.incidencias_cambios
  for each row execute function public.revisar_autor_de_envio();
create trigger incidencias_cambios_columnas_comunes before insert or update on public.incidencias_cambios
  for each row execute function public.fijar_columnas_comunes();
create trigger incidencias_cambios_validar before insert on public.incidencias_cambios
  for each row execute function public.validar_cambio_de_incidencia();
create trigger incidencias_cambios_aplicar after insert on public.incidencias_cambios
  for each row execute function public.aplicar_cambio_de_incidencia();

-- -----------------------------------------------------------------------------
-- 3. Permisos por fila
--    SUPUESTO: campo agrega pendientes y notas, pero no cambia estado, prioridad ni a quién le toca.
--    SUPUESTO: comercial, administración y formación no ven los pendientes.
-- -----------------------------------------------------------------------------

alter table public.incidencias enable row level security;
alter table public.incidencias_cambios enable row level security;

create policy incidencias_ver on public.incidencias
  for select to authenticated
  using (
    public.tengo_rol_en_centro(centro_id, array['direccion', 'mvz', 'compras', 'responsable_centro', 'logistica', 'campo']::public.rol_app[])
    or public.es_admin_app()
  );
create policy incidencias_crear on public.incidencias
  for insert to authenticated
  with check (
    public.tengo_rol_en_centro(centro_id, array['direccion', 'mvz', 'compras', 'responsable_centro', 'logistica', 'campo']::public.rol_app[])
  );

create policy incidencias_cambios_ver on public.incidencias_cambios
  for select to authenticated
  using (
    public.tengo_rol_en_centro(centro_id, array['direccion', 'mvz', 'compras', 'responsable_centro', 'logistica', 'campo']::public.rol_app[])
    or public.es_admin_app()
  );
create policy incidencias_cambios_crear on public.incidencias_cambios
  for insert to authenticated
  with check (
    public.tengo_rol_en_centro(centro_id, array['direccion', 'mvz', 'compras', 'responsable_centro', 'logistica']::public.rol_app[])
    or (
      num_nonnulls(estado, prioridad, le_toca_a) = 0
      and public.tengo_rol_en_centro(centro_id, array['campo']::public.rol_app[])
    )
  );

-- La foto de un pendiente la ve quien ve el pendiente. Igual que en 0006 para las capturas, y sigue
-- siendo security invoker a propósito: cada consulta pasa por la RLS de su tabla.
create or replace function public.puedo_ver_evidencia(nombre text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
      from public.capturas c
     where c.centro_id = public.centro_de_evidencia(nombre)
       and c.fotos @> array[nombre]
  ) or exists (
    select 1
      from public.incidencias i
     where i.centro_id = public.centro_de_evidencia(nombre)
       and i.foto_ruta = nombre
  );
$$;

-- -----------------------------------------------------------------------------
-- 4. Días abiertos
-- -----------------------------------------------------------------------------

create function public.dias_abierta(abierta date, cierre date, hoy date)
returns integer
language sql
immutable
set search_path = ''
as $$
  select greatest(0, coalesce(cierre, hoy) - abierta);
$$;

create view public.v_incidencias with (security_invoker = true) as
select i.id, i.centro_id, i.area_id, i.categoria, i.texto, i.cantidad, i.para_el, i.prioridad, i.le_toca_a,
       i.estado, i.foto_ruta, i.abierta_el, i.cerrada_el, i.creado_en, i.creado_por, i.actualizado_en, i.actualizado_por,
       public.dias_abierta(i.abierta_el, i.cerrada_el, public.hoy_mx()) as dias_abierta
  from public.incidencias i;

comment on view public.v_incidencias is 'Pendientes del centro con sus días abiertos. Cada quien ve lo que la RLS de incidencias le deja ver.';

-- -----------------------------------------------------------------------------
-- 5. Cada solicitud de insumos (R-24) entra a la lista
-- -----------------------------------------------------------------------------

-- Lo que dice una solicitud, como se lee en un pendiente. No falla con datos raros: recorta lo largo y
-- deja nulo lo que no se entiende.
create function public.pedido_de_captura(datos jsonb)
returns table (texto text, cantidad text, para_el date)
language sql
immutable
set search_path = ''
as $$
  select coalesce(nullif(left(btrim(datos ->> 'descripcion', E' \t\r\n'), 500), ''), 'Pedido de insumos'),
         nullif(left(concat_ws(' ',
           coalesce(trim_scale(public.numero_captura(datos -> 'cantidad'))::text, nullif(btrim(datos ->> 'cantidad', E' \t\r\n'), '')),
           nullif(btrim(datos ->> 'unidad', E' \t\r\n'), '')), 60), ''),
         public.fecha_o_nula(datos ->> 'fecha_requerida');
$$;

-- El pendiente lleva el mismo id que la captura: reenviarla no lo duplica.
--   - La captura siempre se guarda: si el pendiente falla, queda un aviso en el registro de la base y
--     se recupera corriendo otra vez el relleno de abajo.
--   - Al corregir va un «update» y no «on conflict do update»: el disparador de autor corre antes de
--     saber que ya existe y rechazaría la corrección de otra persona.
--   - Solo se corrige el que nació de esa solicitud: mismo autor y tipo.
--   - Solo se corrige mientras está abierto; uno ya atendido se queda como se atendió.
create function public.pedido_a_incidencia()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.codigo_de_plantilla(new.plantilla_id) is distinct from 'R-24' then
    return null;
  end if;

  begin
    if tg_op = 'INSERT' then
      insert into public.incidencias (id, centro_id, categoria, texto, cantidad, para_el, le_toca_a, abierta_el, creado_por)
      select new.id, new.centro_id, 'abasto', p.texto, p.cantidad, p.para_el, 'compras', new.fecha, new.creado_por
        from public.pedido_de_captura(new.datos) p
      on conflict (id) do nothing;
    else
      update public.incidencias i
         set texto = p.texto, cantidad = p.cantidad, para_el = p.para_el
        from public.pedido_de_captura(new.datos) p
       where i.id = new.id
         and i.centro_id = new.centro_id
         and i.categoria = 'abasto'
         and i.creado_por is not distinct from new.creado_por
         and i.estado = 'abierta'
         and (i.texto, i.cantidad, i.para_el) is distinct from (p.texto, p.cantidad, p.para_el);
    end if;
  exception when query_canceled or others then
    raise warning 'La solicitud de insumos % se guardó sin su pendiente: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

create trigger capturas_pedido after insert or update of datos on public.capturas
  for each row execute function public.pedido_a_incidencia();

-- Las que ya existían. Se puede repetir.
-- SUPUESTO: entran abiertas, porque nadie registró si llegaron; el responsable cierra las viejas.
-- relleno: inicio
insert into public.incidencias (id, centro_id, categoria, texto, cantidad, para_el, le_toca_a, abierta_el, creado_por)
select c.id, c.centro_id, 'abasto', p.texto, p.cantidad, p.para_el, 'compras', c.fecha, c.creado_por
  from public.capturas c
 cross join lateral public.pedido_de_captura(c.datos) p
 where public.codigo_de_plantilla(c.plantilla_id) = 'R-24'
on conflict (id) do nothing;
-- relleno: fin

-- -----------------------------------------------------------------------------
-- 6. Permisos. puedo_ver_evidencia() conserva los suyos.
-- -----------------------------------------------------------------------------

revoke all on table public.incidencias, public.incidencias_cambios, public.v_incidencias from public, anon, authenticated;
grant select, insert on public.incidencias, public.incidencias_cambios to authenticated;
grant select on public.v_incidencias to authenticated;
grant select on public.incidencias, public.incidencias_cambios, public.v_incidencias to service_role;

revoke all on function public.revisar_autor_de_envio(), public.validar_incidencia(), public.validar_cambio_de_incidencia(),
  public.aplicar_cambio_de_incidencia(), public.pedido_a_incidencia(), public.pedido_de_captura(jsonb),
  public.dias_abierta(date, date, date) from public, anon, authenticated;
-- La usa v_incidencias, que corre con los permisos de quien consulta.
grant execute on function public.dias_abierta(date, date, date) to authenticated, service_role;

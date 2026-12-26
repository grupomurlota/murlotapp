-- =============================================================================
-- MurlotApp · 0036_portal_cimientos.sql
-- Base de permisos del portal de clientes (RF-POR-01, RF-POR-02, RNF-08).
--   - Un cliente no tiene políticas en ninguna tabla: lee y escribe solo con funciones portal_*, que
--     contestan una lista cerrada de datos de su organización.
--   - es_cliente_de() es la puerta de todas: cuenta activa, rol de cliente vigente en esa organización,
--     ningún rol interno, portal y organización abiertos, y último aviso de privacidad aceptado.
--   - El portal nace cerrado. Lo abre Dirección, y solo con un aviso publicado.
--   - Las cuentas de cliente piden un aviso publicado y nunca llevan centro.
--
-- Decisiones (SUPUESTO):
--   - Quien tiene un rol interno vigente no entra al portal, aunque también tenga uno de cliente.
--   - Un aviso publicado no se edita: se publica otra versión y se pide aceptarla.
--   - Los bloques de «Mi centro» y las próximas vacunas empiezan apagados.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------

create table public.portal_config (
  -- Una sola fila: la llave solo puede valer true.
  id                 boolean primary key default true check (id),
  abierto            boolean not null default false,
  vacunas_aprobadas  boolean not null default false,
  -- Quién abrió o cerró el portal por última vez, y cuándo.
  cambiado_por       uuid references public.personas (id) on delete restrict,
  cambiado_en        timestamptz
);

comment on table public.portal_config is
  'Interruptores generales del portal. Una sola fila; se cambia con cambiar_portal() y aprobar_vacunas_portal().';

insert into public.portal_config default values;

create table public.clientes_portal (
  organizacion_id  uuid primary key references public.organizaciones (id) on delete restrict,
  abierto          boolean not null default false,
  -- Qué partes de su centro ve un socio.
  bloques_centro   text[] not null default '{}'
                     check (bloques_centro <@ array['aves', 'postura', 'incubacion', 'sanidad', 'bitacoras']),
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);

comment on table public.clientes_portal is
  'Interruptor del portal de cada organización y los bloques de «Mi centro» que ve. Se cambia con abrir_cliente().';

create table public.avisos_privacidad (
  version        integer primary key generated always as identity,
  texto          text not null check (length(btrim(texto, E' \t\r\n')) >= 200),
  publicado_en   timestamptz not null default now(),
  publicado_por  uuid references public.personas (id) on delete restrict
);

comment on table public.avisos_privacidad is
  'Versiones del aviso de privacidad (RNF-08). Vale la última. No se editan ni se borran.';

create table public.aceptaciones_aviso (
  persona_id   uuid not null references public.personas (id) on delete restrict,
  version      integer not null references public.avisos_privacidad (version) on delete restrict,
  aceptado_en  timestamptz not null default now(),
  primary key (persona_id, version)
);

comment on table public.aceptaciones_aviso is 'Qué versión del aviso de privacidad aceptó cada persona, y cuándo.';

-- Solo esta tabla tiene las cuatro columnas comunes.
create trigger clientes_portal_columnas_comunes before insert or update on public.clientes_portal
  for each row execute function public.fijar_columnas_comunes();

create trigger portal_config_auditar after insert or update or delete on public.portal_config
  for each row execute function public.auditar();
create trigger clientes_portal_auditar after insert or update or delete on public.clientes_portal
  for each row execute function public.auditar();
create trigger avisos_privacidad_auditar after insert or update or delete on public.avisos_privacidad
  for each row execute function public.auditar();
create trigger aceptaciones_aviso_auditar after insert or update or delete on public.aceptaciones_aviso
  for each row execute function public.auditar();

-- Las leen los roles de red. Nadie escribe directo: solo con las funciones de abajo.
alter table public.portal_config enable row level security;
alter table public.clientes_portal enable row level security;
alter table public.avisos_privacidad enable row level security;
alter table public.aceptaciones_aviso enable row level security;

create policy portal_config_ver on public.portal_config
  for select to authenticated using ((select public.veo_toda_la_red()));
create policy clientes_portal_ver on public.clientes_portal
  for select to authenticated using ((select public.veo_toda_la_red()));
create policy avisos_privacidad_ver on public.avisos_privacidad
  for select to authenticated using ((select public.veo_toda_la_red()));
create policy aceptaciones_aviso_ver on public.aceptaciones_aviso
  for select to authenticated using ((select public.veo_toda_la_red()));

revoke all on table public.portal_config, public.clientes_portal, public.avisos_privacidad, public.aceptaciones_aviso
  from public, anon, authenticated;
revoke all on sequence public.avisos_privacidad_version_seq from public, anon, authenticated;
grant select on table public.portal_config, public.clientes_portal, public.avisos_privacidad, public.aceptaciones_aviso
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. La puerta del portal
-- -----------------------------------------------------------------------------

-- Rol de cliente vigente de quien llama en esa organización, o nulo. No mira los interruptores ni el
-- aviso. mi_persona_id() es nulo con la cuenta en pausa. Con dos membresías gana cliente_admin. Uso interno.
create function public.membresia_cliente(organizacion uuid)
returns public.rol_app
language sql
stable
security definer
set search_path = ''
as $$
  select min(m.rol)
    from public.membresias m
    join public.organizaciones o on o.id = m.organizacion_id
   where m.persona_id = public.mi_persona_id()
     and m.organizacion_id = organizacion
     and m.rol in ('cliente_admin', 'cliente_usuario')
     and m.desde <= public.hoy_mx()
     and (m.hasta is null or m.hasta >= public.hoy_mx())
     and o.tipo <> 'murlota'
     and o.activa
     and o.archivado_en is null
     and not public.es_personal_interno();
$$;

-- ¿Quien llama puede usar el portal de esa organización? También la usan las políticas de Storage.
create function public.es_cliente_de(organizacion uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.membresia_cliente(organizacion) is not null
     and exists (select 1 from public.portal_config where abierto)
     and exists (select 1 from public.clientes_portal c where c.organizacion_id = organizacion and c.abierto)
     and exists (
       select 1
         from public.aceptaciones_aviso a
        where a.persona_id = (select auth.uid())
          and a.version = (select max(v.version) from public.avisos_privacidad v)
     );
$$;

-- Primera línea de cada función portal_*. El error es el mismo si la organización no existe. Uso interno.
create function public.exigir_cliente(organizacion uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.es_cliente_de(organizacion) then
    raise exception 'No puede abrir esta parte del portal.' using errcode = '42501';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Antes de entrar. Estas dos no llaman a exigir_cliente(): sirven para llegar a tener acceso.
-- -----------------------------------------------------------------------------

-- {estado: 'cerrado' | 'aviso' | 'abierto', organizaciones: [{id, nombre, tipo, rol}], aviso: {version, texto} | null}
-- Solo vienen las organizaciones abiertas. Cerrado, no trae organizaciones ni aviso.
create function public.portal_inicio()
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
    )
  );
$$;

comment on function public.portal_inicio() is
  'Qué puede abrir en el portal quien tiene la sesión: estado, sus organizaciones abiertas y el aviso de privacidad vigente.';

-- Solo se acepta la última versión: la que se le mostró. Repetirla no cambia nada.
create function public.portal_aceptar_aviso(p_version integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.portal_inicio() ->> 'estado' = 'cerrado' then
    raise exception 'El portal todavía no está abierto para usted.' using errcode = '42501';
  end if;
  if p_version is distinct from (select max(v.version) from public.avisos_privacidad v) then
    raise exception 'El aviso cambió. Vuelva a leerlo.' using errcode = '42501';
  end if;
  insert into public.aceptaciones_aviso (persona_id, version)
  values (auth.uid(), p_version)
  on conflict (persona_id, version) do nothing;
end;
$$;

-- ¿La cuenta es solo de cliente? Contesta también en pausa o desactivada, cuando la app no recibe los
-- roles. Solo sirve para elegir entre «tú» y «usted»: no da permiso de nada.
create function public.soy_cuenta_de_cliente()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(bool_and(m.rol in ('cliente_admin', 'cliente_usuario')), false)
    from public.membresias m
   where m.persona_id = (select auth.uid())
     and m.desde <= public.hoy_mx()
     and (m.hasta is null or m.hasta >= public.hoy_mx());
$$;

-- -----------------------------------------------------------------------------
-- 4. Abrir y cerrar (Dirección de red) y vacunas (MVZ de red)
-- -----------------------------------------------------------------------------

create function public.publicar_aviso_privacidad(p_texto text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version integer;
begin
  if not public.tengo_rol_de_red(array['direccion']::public.rol_app[]) then
    raise exception 'Solo Dirección publica el aviso de privacidad.' using errcode = '42501';
  end if;
  insert into public.avisos_privacidad (texto, publicado_por)
  values (p_texto, auth.uid())
  returning version into v_version;
  return v_version;
end;
$$;

create function public.cambiar_portal(p_abrir boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.tengo_rol_de_red(array['direccion']::public.rol_app[]) then
    raise exception 'Solo Dirección abre o cierra el portal.' using errcode = '42501';
  end if;
  if p_abrir and not exists (select 1 from public.avisos_privacidad) then
    raise exception 'Primero publica el aviso de privacidad.' using errcode = '22023';
  end if;
  update public.portal_config
     set abierto = p_abrir, cambiado_por = auth.uid(), cambiado_en = now()
   where id;
end;
$$;

-- Abre o cierra una organización y fija sus bloques. p_bloques nulo los deja como están.
create function public.abrir_cliente(p_org uuid, p_abierto boolean, p_bloques text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.tengo_rol_de_red(array['direccion']::public.rol_app[]) then
    raise exception 'Solo Dirección abre o cierra el portal de un cliente.' using errcode = '42501';
  end if;
  if not exists (
    select 1
      from public.organizaciones o
     where o.id = p_org
       and o.tipo <> 'murlota'
       -- Una organización dada de baja solo se puede cerrar.
       and (not p_abierto or (o.activa and o.archivado_en is null))
  ) then
    raise exception 'Elige una organización de cliente activa.' using errcode = '22023';
  end if;
  if p_abierto and not exists (select 1 from public.avisos_privacidad) then
    raise exception 'Primero publica el aviso de privacidad.' using errcode = '22023';
  end if;
  insert into public.clientes_portal as c (organizacion_id, abierto, bloques_centro)
  values (p_org, p_abierto, coalesce(p_bloques, '{}'))
  on conflict (organizacion_id) do update
     set abierto = excluded.abierto, bloques_centro = coalesce(p_bloques, c.bloques_centro);
end;
$$;

create function public.aprobar_vacunas_portal(p boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.tengo_rol_de_red(array['mvz']::public.rol_app[]) then
    raise exception 'Solo el MVZ decide si los clientes ven sus próximas vacunas.' using errcode = '42501';
  end if;
  update public.portal_config set vacunas_aprobadas = p where id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Cuentas de cliente
-- -----------------------------------------------------------------------------

-- Si alguna fila no cumple, aunque ya haya terminado, la migración se detiene aquí. Para verlas:
--   select * from public.membresias where rol in ('cliente_admin', 'cliente_usuario') and centro_id is not null;
alter table public.membresias
  add constraint membresias_cliente_sin_centro
  check (rol not in ('cliente_admin', 'cliente_usuario') or centro_id is null);

-- ¿Quien llama puede dar un rol de cliente en esa organización?
create function public.puedo_crear_cliente(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.es_admin_app()
     and exists (select 1 from public.avisos_privacidad)
     and exists (
       select 1
         from public.organizaciones o
        where o.id = p_org and o.tipo <> 'murlota' and o.activa and o.archivado_en is null
     );
$$;

-- La misma regla para lo que se escribe directo en la tabla. Ponerle fin a una membresía siempre se
-- puede; darla o alargarla, no. Para quitar una que empezó hoy, la app también pasa su inicio a ayer. Sin sesión (SQL Editor y llave de servicio) no interviene, como en 0012.
create function public.revisar_membresia_de_cliente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or new.rol not in ('cliente_admin', 'cliente_usuario') then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if (new.persona_id, new.organizacion_id, new.rol) is not distinct from (old.persona_id, old.organizacion_id, old.rol)
       and (new.desde >= old.desde or new.hasta < public.hoy_mx())
       and coalesce(new.hasta, 'infinity') <= coalesce(old.hasta, 'infinity') then
      return new;
    end if;
  end if;
  if not public.puedo_crear_cliente(new.organizacion_id) then
    raise exception 'Todavía no se pueden dar de alta cuentas de clientes en esa organización.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger membresias_cliente before insert or update on public.membresias
  for each row execute function public.revisar_membresia_de_cliente();

-- -----------------------------------------------------------------------------
-- 6. Organizaciones, caja chica y fotos: las leen solo quienes hoy son del equipo
-- -----------------------------------------------------------------------------

-- Un cliente recibe el nombre de su organización por portal_inicio().
drop policy organizaciones_ver on public.organizaciones;
create policy organizaciones_ver on public.organizaciones
  for select to authenticated
  using (
    public.es_admin_app()
    or public.veo_toda_la_red()
    or (tipo = 'murlota' and public.es_personal_interno())
  );

drop policy movimientos_caja_ver on finanzas.movimientos_caja;
create policy movimientos_caja_ver on finanzas.movimientos_caja
  for select to authenticated
  using (
    (creado_por = public.mi_persona_id() and public.es_personal_interno())
    or public.tengo_rol_en_centro(centro_id, array['direccion', 'administracion']::public.rol_app[])
  );

-- Igual que en 0013; las propias, además, solo con un rol interno. Los select hacen que se pregunte una
-- vez por consulta, no por cada foto.
drop policy evidencias_ver on storage.objects;
create policy evidencias_ver on storage.objects
  for select to authenticated
  using (
    bucket_id = 'evidencias'
    and public.centro_de_evidencia(name) is not null
    and case
      when (storage.foldername(name))[2] = 'finanzas' then
        public.tengo_rol_en_centro(public.centro_de_evidencia(name), array['direccion', 'administracion']::public.rol_app[])
      else
        (owner = auth.uid() and (select public.mi_persona_id()) is not null and (select public.es_personal_interno()))
        or public.puedo_ver_evidencia(name)
    end
  );

-- -----------------------------------------------------------------------------
-- 7. Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on function
  public.membresia_cliente(uuid), public.es_cliente_de(uuid), public.exigir_cliente(uuid),
  public.portal_inicio(), public.portal_aceptar_aviso(integer), public.soy_cuenta_de_cliente(),
  public.publicar_aviso_privacidad(text), public.cambiar_portal(boolean),
  public.abrir_cliente(uuid, boolean, text[]), public.aprobar_vacunas_portal(boolean),
  public.puedo_crear_cliente(uuid), public.revisar_membresia_de_cliente()
from public, anon, authenticated;

-- membresia_cliente() y exigir_cliente() solo las llaman otras funciones.
grant execute on function
  public.es_cliente_de(uuid),
  public.portal_inicio(), public.portal_aceptar_aviso(integer), public.soy_cuenta_de_cliente(),
  public.publicar_aviso_privacidad(text), public.cambiar_portal(boolean),
  public.abrir_cliente(uuid, boolean, text[]), public.aprobar_vacunas_portal(boolean),
  public.puedo_crear_cliente(uuid)
to authenticated;

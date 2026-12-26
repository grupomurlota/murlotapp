-- =============================================================================
-- MurlotApp · 0038_portal_biblioteca.sql
-- Biblioteca de los clientes (RF-POR-03, RF-BRA-01).
--   - documentos_biblioteca: manuales, formatos, videos y preguntas frecuentes, para qué tipo de cliente y
--     para qué paquetes.
--   - Bucket privado «biblioteca»: los PDF, uno por versión, en <documento>/<versión>.pdf.
--   - portal_biblioteca(): lo publicado para una organización, según su tipo y sus granjas.
-- Escriben Dirección, MVZ, Comercial y Administrador de la app, de red.
--
-- Decisiones (SUPUESTO):
--   - Un PDF ya subido no se cambia ni se borra: para corregirlo se sube otra versión. La versión no baja.
--   - La fecha de publicación es la de la versión vigente, y la pone la base.
--   - Una granja inactiva no cuenta para ver los documentos de su paquete.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tabla
-- -----------------------------------------------------------------------------

create table public.documentos_biblioteca (
  id               uuid primary key default gen_random_uuid(),
  titulo           text not null check (length(btrim(titulo, E' \t\r\n')) between 1 and 200),
  resumen          text check (length(resumen) <= 500),
  tipo             text not null check (tipo in ('manual', 'carpeta', 'formato', 'sop_cliente', 'video', 'faq')),
  -- A qué tipos de cliente se les muestra.
  audiencia        text[] not null check (
                     cardinality(audiencia) > 0
                     and audiencia <@ array['productor', 'empresa', 'gobierno', 'fundacion', 'socio_ciidenna']
                   ),
  -- Solo filtra a los productores. Vacío = todos los paquetes.
  paquetes         text[] not null default '{}'
                     check (paquetes <@ array['autoconsumo', 'microempresarial', 'miniempresarial', 'empresarial']),
  version          integer not null default 1 check (version between 1 and 999999),
  -- Una sola fuente: la ruta del PDF en el bucket, el texto o el enlace.
  archivo          text,
  texto            text check (length(btrim(texto, E' \t\r\n')) between 1 and 20000),
  enlace           text check (length(enlace) <= 2000 and enlace ~ '^https://\S+$'),
  -- Sin fecha es un borrador.
  publicado_en     timestamptz,
  retirado_en      timestamptz,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  constraint documentos_biblioteca_una_fuente check (num_nonnulls(archivo, texto, enlace) = 1),
  -- El archivo es siempre el de su documento y su versión vigente.
  constraint documentos_biblioteca_archivo check (archivo = id::text || '/' || version::text || '.pdf')
);

comment on table public.documentos_biblioteca is
  'Documentos para clientes (RF-POR-03). Publicado: con publicado_en y sin retirado_en. El cliente los recibe por portal_biblioteca().';

-- Desde la app, las fechas son las de la base. Sin sesión (SQL Editor) se respeta lo que venga.
create function public.fechar_documento_biblioteca()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Al crear, old va nulo.
  if new.version < old.version then
    raise exception 'La versión de un documento no baja.' using errcode = '22023';
  end if;
  if auth.uid() is not null then
    new.publicado_en := case
      when new.publicado_en is null then null
      when new.version = old.version then coalesce(old.publicado_en, now())
      else now()
    end;
    new.retirado_en := case when new.retirado_en is not null then coalesce(old.retirado_en, now()) end;
  end if;
  return new;
end;
$$;

create trigger documentos_biblioteca_columnas_comunes before insert or update on public.documentos_biblioteca
  for each row execute function public.fijar_columnas_comunes();
create trigger documentos_biblioteca_fechas before insert or update on public.documentos_biblioteca
  for each row execute function public.fechar_documento_biblioteca();
create trigger documentos_biblioteca_auditar after insert or update or delete on public.documentos_biblioteca
  for each row execute function public.auditar();

-- -----------------------------------------------------------------------------
-- 2. Permisos por fila: el personal ve lo publicado; borradores y retirados, solo quien los escribe
-- -----------------------------------------------------------------------------

create function public.puedo_editar_biblioteca()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.tengo_rol_de_red(array['direccion', 'mvz', 'comercial', 'admin_app']::public.rol_app[]);
$$;

alter table public.documentos_biblioteca enable row level security;

create policy documentos_biblioteca_ver on public.documentos_biblioteca
  for select to authenticated
  using (
    (publicado_en is not null and retirado_en is null and (select public.es_personal_interno()))
    or (select public.puedo_editar_biblioteca())
  );
create policy documentos_biblioteca_crear on public.documentos_biblioteca
  for insert to authenticated
  with check ((select public.puedo_editar_biblioteca()));
create policy documentos_biblioteca_editar on public.documentos_biblioteca
  for update to authenticated
  using ((select public.puedo_editar_biblioteca()))
  with check ((select public.puedo_editar_biblioteca()));

-- -----------------------------------------------------------------------------
-- 3. Lo que ve un cliente
-- -----------------------------------------------------------------------------

-- Lo publicado para una organización, por su tipo y sus paquetes. No revisa quién pregunta: uso interno.
create function public.biblioteca_de(p_org uuid)
returns setof public.documentos_biblioteca
language sql
stable
security definer
set search_path = ''
as $$
  select d.*
    from public.organizaciones o
    join public.documentos_biblioteca d on o.tipo = any (d.audiencia)
   where o.id = p_org
     and d.publicado_en is not null
     and d.retirado_en is null
     and (
       o.tipo <> 'productor'
       or d.paquetes = '{}'
       or exists (
         select 1
           from public.granjas_cliente g
          where g.organizacion_id = o.id and g.estado_granja <> 'inactiva' and g.paquete = any (d.paquetes)
       )
     );
$$;

-- [{id, titulo, resumen, tipo, version, publicado_en, archivo, texto, enlace}], por título.
-- De archivo, texto y enlace viene uno; los otros dos van nulos.
create function public.portal_biblioteca(p_org uuid)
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
      'id', d.id,
      'titulo', d.titulo,
      'resumen', d.resumen,
      'tipo', d.tipo,
      'version', d.version,
      'publicado_en', d.publicado_en,
      'archivo', d.archivo,
      'texto', d.texto,
      'enlace', d.enlace
    ) order by d.titulo, d.id)
      from public.biblioteca_de(p_org) d
  ), '[]'::jsonb);
end;
$$;

comment on function public.portal_biblioteca(uuid) is 'Los documentos publicados para una organización, como los ve su cliente (RF-POR-03).';

-- ¿La ruta es la de la versión vigente de un documento que alguna de mis organizaciones puede ver?
create function public.portal_puede_leer_documento(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.membresias m
      cross join lateral public.biblioteca_de(m.organizacion_id) d
     where m.persona_id = (select auth.uid())
       and d.archivo = p_ruta
       and public.es_cliente_de(m.organizacion_id)
  );
$$;

-- -----------------------------------------------------------------------------
-- 4. Archivos. Nadie los cambia ni los borra: cada versión es un archivo nuevo.
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('biblioteca', 'biblioteca', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

-- ¿Es el archivo de un documento que veo? security invoker a propósito: la consulta pasa por la política
-- de documentos_biblioteca, que a un cliente no le da ninguna fila.
create function public.puedo_ver_documento(p_ruta text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (select 1 from public.documentos_biblioteca d where d.archivo = p_ruta);
$$;

-- El archivo sube antes de guardar su documento o su versión: solo se pide la forma de la ruta.
create policy biblioteca_subir on storage.objects
  for insert to authenticated
  with check (
    case
      when bucket_id = 'biblioteca' then
        name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[1-9][0-9]{0,5}\.pdf$'
        and (select public.puedo_editar_biblioteca())
      else false
    end
  );

create policy biblioteca_ver on storage.objects
  for select to authenticated
  using (
    case
      when bucket_id = 'biblioteca' then
        (select public.puedo_editar_biblioteca())
        or public.puedo_ver_documento(name)
        or public.portal_puede_leer_documento(name)
      else false
    end
  );

-- -----------------------------------------------------------------------------
-- 5. Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on table public.documentos_biblioteca from public, anon, authenticated;
grant select, insert, update on table public.documentos_biblioteca to authenticated;
grant select on table public.documentos_biblioteca to service_role;

revoke all on function
  public.fechar_documento_biblioteca(), public.puedo_editar_biblioteca(), public.biblioteca_de(uuid),
  public.portal_biblioteca(uuid), public.portal_puede_leer_documento(text), public.puedo_ver_documento(text)
from public, anon, authenticated;

-- biblioteca_de() solo la llaman otras funciones. Las demás, la app o las políticas.
grant execute on function
  public.puedo_editar_biblioteca(), public.portal_biblioteca(uuid),
  public.portal_puede_leer_documento(text), public.puedo_ver_documento(text)
to authenticated;

-- =============================================================================
-- MurlotApp · 0002_finanzas.sql
-- Esquema finanzas separado (ADR-10). Caja chica (RF-CEN-14).
--
-- Quién ve qué (docs/TECNICO-PILOTO.md §3 y CLAUDE.md regla 1):
--   - direccion y administracion ven todo.
--   - Quien capturó ve sus propios movimientos mientras siga activa
--     (creado_por = mi_persona_id(); una persona desactivada ya no los ve).
--   - Capturan: responsable_centro, campo, logistica o administracion miembros
--     del centro, o direccion/administracion de red.
--   - Nadie más ve ni captura (mvz, comercial, compras, admin_app, ...).
--
-- Hay que exponer el esquema en la API de Supabase (Settings → API → Exposed
-- schemas): ver supabase/APLICAR.md.
-- =============================================================================

create schema if not exists finanzas;

revoke all on schema finanzas from public, anon;
grant usage on schema finanzas to authenticated, service_role;

create table finanzas.movimientos_caja (
  id               uuid primary key default gen_random_uuid(),
  centro_id        uuid not null references public.centros (id) on delete restrict,
  -- Fecha de México, no la del servidor (UTC). La app manda la fecha local de
  -- captura; el valor por omisión es solo por si no la manda.
  fecha            date not null default public.hoy_mx(),
  concepto         text not null check (length(trim(concepto)) > 0),
  -- SUPUESTO: categoría libre (texto) hasta tener el catálogo de categorías de
  -- caja chica de Administración.
  categoria        text not null check (length(trim(categoria)) > 0),
  tipo             text not null check (tipo in ('ingreso', 'gasto')),
  monto            numeric(12, 2) not null check (monto > 0),
  -- Ruta del comprobante en Storage (bucket privado), no la imagen.
  comprobante_ruta text,
  -- Quién es responsable del movimiento (por omisión, quien lo captura).
  responsable_id   uuid default auth.uid() references public.personas (id) on delete restrict,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  archivado_en     timestamptz
);

comment on table finanzas.movimientos_caja is
  'Caja chica por centro. Solo direccion y administracion leen todo; quien capturó ve lo suyo.';

create index movimientos_caja_centro_fecha_idx on finanzas.movimientos_caja (centro_id, fecha);
create index movimientos_caja_creado_por_idx on finanzas.movimientos_caja (creado_por);

create trigger movimientos_caja_columnas_comunes before insert or update on finanzas.movimientos_caja
  for each row execute function public.fijar_columnas_comunes();
create trigger movimientos_caja_auditar after insert or update or delete on finanzas.movimientos_caja
  for each row execute function public.auditar();

alter table finanzas.movimientos_caja enable row level security;

create policy movimientos_caja_ver on finanzas.movimientos_caja
  for select to authenticated
  using (
    creado_por = public.mi_persona_id()
    or public.tengo_rol_en_centro(centro_id, array['direccion', 'administracion']::public.rol_app[])
  );

-- La captura sin señal reenvía con el mismo UUID: el cliente usa
-- insert ... on conflict (id) do nothing, así que reenviar nunca duplica.
create policy movimientos_caja_crear on finanzas.movimientos_caja
  for insert to authenticated
  with check (
    creado_por = (select auth.uid())
    and public.tengo_rol_en_centro(
      centro_id,
      array['responsable_centro', 'campo', 'logistica', 'administracion', 'direccion']::public.rol_app[]
    )
  );

-- SUPUESTO: una vez enviado, solo direccion y administracion corrigen o
-- archivan (archivado_en) un movimiento; quien capturó no lo edita.
create policy movimientos_caja_editar on finanzas.movimientos_caja
  for update to authenticated
  using (public.tengo_rol_en_centro(centro_id, array['direccion', 'administracion']::public.rol_app[]))
  with check (public.tengo_rol_en_centro(centro_id, array['direccion', 'administracion']::public.rol_app[]));

-- Nadie borra: se archiva. No hay política ni permiso de delete.
revoke all on table finanzas.movimientos_caja from public, anon, authenticated;
grant select, insert, update on finanzas.movimientos_caja to authenticated;
grant all on finanzas.movimientos_caja to service_role;

-- =============================================================================
-- MurlotApp · 0030_informe_semanal.sql
-- Informe semanal de cada centro (RF-CEN-15, R-21): se arma solo con lo que el centro
-- capturó, el responsable lo firma y la base guarda una copia de lo firmado.
--
-- Reglas:
--   - La semana va de sábado a viernes y se entrega el sábado siguiente, el «corte».
--   - Las cifras se calculan solo aquí. La app las muestra; no las vuelve a contar.
--   - contenido_informe() lee sin revisar permisos (security definer, sin GRANT): cada
--     lectura filtra por centro. Quién puede leer lo decide informe_semanal().
--   - Sin montos, y sin nombres de clientes, productores, proveedores ni choferes.
--   - La firma nunca se pierde: si el cálculo falla, se guarda sin copia.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. La semana y quién la lee
-- -----------------------------------------------------------------------------

-- El sábado más reciente, contando ese mismo día. La misma cuenta está en
-- corteDelInforme() de src/lib/dominio/informe.ts: si cambia una, cambia la otra.
create function public.corte_informe(fecha date)
returns date
language sql
immutable
set search_path = ''
as $$
  select fecha - ((extract(dow from fecha)::integer + 1) % 7);
$$;

comment on function public.corte_informe(date) is
  'Sábado en que se entrega el informe: el más reciente, contando ese día. Abarca del sábado anterior al viernes.';

-- Renglón «Reporte semanal» de docs/02 §9.
-- SUPUESTO: admin_app también lo lee, igual que las capturas.
create function public.puedo_ver_informe(centro uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.es_admin_app()
      or public.tengo_rol_en_centro(
           centro, array['direccion', 'mvz', 'compras', 'responsable_centro', 'campo']::public.rol_app[]);
$$;

-- -----------------------------------------------------------------------------
-- Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on function public.corte_informe(date), public.puedo_ver_informe(uuid) from public, anon, authenticated;
grant execute on function public.corte_informe(date), public.puedo_ver_informe(uuid) to authenticated, service_role;

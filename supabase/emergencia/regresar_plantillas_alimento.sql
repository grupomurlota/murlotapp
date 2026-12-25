-- =============================================================================
-- MurlotApp · Emergencia · Regresar las rutinas de alimento e inventario (0029)
--
-- Vuelve a dejar vigentes las versiones 1 de las bitácoras (R-01 y R-02) y de inventario (R-08).
-- Cuándo usarlo y cómo volver a las versiones nuevas: supabase/APLICAR.md, sección 15.5.
--
-- No es una migración: no se aplica sola ni va en migrations/. Se pega completo en el SQL Editor.
--
-- Qué se queda: todo lo capturado, los productos, los nombres ligados y las existencias. Lo que venga
-- en camino desde un celular con la versión 2 se acepta y cuenta igual, salvo que otro celular ya haya enviado
-- la misma bitácora con la versión 1: por eso se corre de noche y con «Por enviar» vacío.
--
-- Se puede aplicar más de una vez.
-- =============================================================================

begin;

-- Si no están las versiones que se esperan se detiene aquí, sin cambiar nada.
do $$
begin
  if (select count(*) from public.plantillas_rutina
       where codigo in ('R-01', 'R-02', 'R-08') and version in (1, 2)) <> 6 then
    raise exception 'Falta aplicar 0029_plantillas_alimento.sql. No se cambió nada.';
  end if;
  if exists (select 1 from public.plantillas_rutina where codigo in ('R-01', 'R-02', 'R-08') and version > 2) then
    raise exception 'Hay una versión más nueva de estas rutinas. No se cambió nada: pide ayuda.';
  end if;
end;
$$;

-- Primero se quita la nueva: solo puede haber una vigente por código.
update public.plantillas_rutina set vigente = false
 where vigente and codigo in ('R-01', 'R-02', 'R-08') and version = 2;

update public.plantillas_rutina set vigente = true
 where not vigente and codigo in ('R-01', 'R-02', 'R-08') and version = 1;

commit;

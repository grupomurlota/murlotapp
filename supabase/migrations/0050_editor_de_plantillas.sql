-- =============================================================================
-- MurlotApp · 0050_editor_de_plantillas.sql
-- Editor de plantillas de rutina (RF-ADM-02).
--   - Publicar es agregar una fila: una versión publicada nunca se cambia ni se borra, y cada captura conserva la suya.
--   - La base no confía en lo que llega: arma la versión nueva con la vigente y le encima solo lo que abre
--     libertades_de_plantilla(). Llaves, tipos, unidades, límites, fórmulas, condiciones, pasos, roles y validaciones
--     salen siempre de la vigente: de eso dependen indicadores, alertas, informe y permisos.
--   - Dos celulares con versiones distintas de la misma rutina ya no se estorban: se juntan campo por campo.
-- No agrega versiones ni cambia filas. Da igual si sale antes o después de la app.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Desde cuándo vale cada versión
-- -----------------------------------------------------------------------------

alter table public.plantillas_rutina
  add column vigente_desde date,
  add column anterior_id uuid references public.plantillas_rutina (id) on delete restrict;

comment on column public.plantillas_rutina.vigente_desde is
  'Primer día en que se usa esta versión. Vacía = desde siempre. Los días anteriores usan la de anterior_id.';
comment on column public.plantillas_rutina.anterior_id is
  'La versión que se usaba antes de esta. Las de migración la llevan vacía.';

create index plantillas_rutina_anterior on public.plantillas_rutina (anterior_id);

-- Nadie escribe directo: una versión ya usada no se puede alterar. Las migraciones siguen igual.
revoke insert, update on public.plantillas_rutina from authenticated;

-- -----------------------------------------------------------------------------
-- 2. Borrador e historial
-- -----------------------------------------------------------------------------

create table public.ediciones_plantilla (
  id               uuid primary key default gen_random_uuid(),
  codigo           text not null,
  -- La versión vigente sobre la que se hizo.
  base_id          uuid not null references public.plantillas_rutina (id) on delete restrict,
  -- {nombre, momento, dias, centros, campos: [{id, etiqueta, ayuda, obligatorio, opciones, tipo, unidad, paso}]}
  contenido        jsonb not null check (jsonb_typeof(contenido) = 'object'),
  -- Lo que se publicaría: lo que dibuja la vista previa.
  plantilla        jsonb not null check (jsonb_typeof(plantilla) = 'object'),
  estado           text not null default 'borrador' check (estado in ('borrador', 'publicada', 'descartada')),
  motivo           text check (length(motivo) between 1 and 200),
  regresa_a        uuid references public.plantillas_rutina (id) on delete restrict,
  plantilla_id     uuid unique references public.plantillas_rutina (id) on delete restrict,
  publicada_por    uuid references public.personas (id) on delete restrict,
  publicada_en     timestamptz,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  constraint ediciones_plantilla_publicada
    check (estado <> 'publicada' or (motivo is not null and plantilla_id is not null and publicada_en is not null))
);

comment on table public.ediciones_plantilla is
  'Cambios a las rutinas hechos en la app (RF-ADM-02): un borrador por rutina y quién, cuándo y por qué se publicó cada versión.';

create unique index ediciones_plantilla_un_borrador on public.ediciones_plantilla (codigo) where estado = 'borrador';
create index ediciones_plantilla_base on public.ediciones_plantilla (base_id);
create index ediciones_plantilla_regresa on public.ediciones_plantilla (regresa_a);
create index ediciones_plantilla_publicada_por on public.ediciones_plantilla (publicada_por);

create trigger ediciones_plantilla_columnas_comunes before insert or update on public.ediciones_plantilla
  for each row execute function public.fijar_columnas_comunes();
create trigger ediciones_plantilla_auditar after insert or update or delete on public.ediciones_plantilla
  for each row execute function public.auditar();

alter table public.ediciones_plantilla enable row level security;

-- Se lee con el permiso de abajo y se escribe solo con las funciones de este archivo.
create policy ediciones_plantilla_ver on public.ediciones_plantilla
  for select to authenticated
  using ((select public.tengo_rol_de_red(array['direccion', 'admin_app']::public.rol_app[])));

revoke all on table public.ediciones_plantilla from public, anon, authenticated;
grant select on public.ediciones_plantilla to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Qué se puede cambiar de cada rutina
-- -----------------------------------------------------------------------------

-- Una sola lista, que la app lee de aquí. Una rutina que no esté (R-17 dinero, R-20 plan semanal, R-21 firma) no se
-- cambia en la app. Los títulos, las preguntas y las ayudas se abren en todas las de la lista.
--   orden        las preguntas se pueden mover dentro de su paso
--   obligatoria  preguntas que se pueden pedir o dejar opcionales
--   quitar       preguntas que se pueden dejar de mostrar
--   opciones     preguntas a las que se les cambian las opciones
--   cuando       'hora' (solo la hora o el momento), 'dias' (también los días) o nulo
--   centros      se eligen los centros
--   nuevas       'si', 'opcionales' o 'no'
-- R-14 y R-15 no abren sus centros: el informe semanal y los tableros leen de la versión vigente a qué centros les
-- tocan, y cambiarlos movería semanas que ya pasaron.
create function public.libertades_de_plantilla(p_codigo text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
           'orden', l.orden, 'obligatoria', to_jsonb(l.obligatoria), 'quitar', to_jsonb(l.quitar),
           'opciones', to_jsonb(l.opciones), 'cuando', l.cuando, 'centros', l.centros, 'nuevas', l.nuevas
         )
    from (values
      ('R-01', false, '{}'::text[],                       '{}'::text[],            '{}'::text[],            'hora', false, 'si'),
      ('R-02', false, '{}',                               '{}',                    '{}',                    'hora', false, 'si'),
      ('R-03', false, '{}',                               '{}',                    '{}',                    'hora', false, 'si'),
      ('R-04', false, '{}',                               '{hora_ingreso}',        '{linea}',               null,   false, 'opcionales'),
      ('R-05', false, '{}',                               '{}',                    '{}',                    null,   false, 'si'),
      ('R-07', false, '{}',                               '{}',                    '{}',                    null,   false, 'opcionales'),
      ('R-08', false, '{}',                               '{}',                    '{}',                    null,   false, 'opcionales'),
      ('R-10', true,  '{producto,observaciones}',         '{producto}',            '{tipo}',                'dias', true,  'si'),
      ('R-14', false, '{}',                               '{carga}',               '{}',                    null,   false, 'opcionales'),
      ('R-15', true,  '{solicitud,incidencias}',          '{solicitud}',           '{}',                    null,   false, 'si'),
      ('R-16', false, '{}',                               '{}',                    '{}',                    null,   false, 'si'),
      ('R-19', true,  '{revision,observaciones}',         '{}',                    '{revision}',            'dias', true,  'si'),
      ('R-24', true,  '{}',                               '{insumo_tipo}',         '{insumo_tipo}',         null,   true,  'si'),
      ('R-26', true,  '{revision,observaciones}',         '{}',                    '{revision}',            'dias', true,  'si'),
      ('R-27', false, '{}',                               '{}',                    '{}',                    null,   false, 'no')
    ) as l (codigo, orden, obligatoria, quitar, opciones, cuando, centros, nuevas)
   where l.codigo = p_codigo;
$$;

comment on function public.libertades_de_plantilla(text) is
  'Qué se puede cambiar de una rutina en la app (RF-ADM-02). Nulo si está cerrada.';

-- -----------------------------------------------------------------------------
-- 4. Armar la versión nueva
-- -----------------------------------------------------------------------------

-- Limpia un texto y lo revisa solo si cambió: los de origen no se vuelven a medir.
create function public.texto_de_plantilla(p_nuevo text, p_antes text, p_que text, p_min integer, p_max integer)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := trim(regexp_replace(coalesce(p_nuevo, ''), '\s+', ' ', 'g'));
begin
  if v = trim(regexp_replace(coalesce(p_antes, ''), '\s+', ' ', 'g')) then
    return coalesce(p_antes, '');
  end if;
  if length(v) < p_min then
    raise exception '%', format(case when v = '' then 'Escribe %s.' else 'Escribe %s con más letras.' end, p_que) using errcode = '22023';
  end if;
  if length(v) > p_max then
    raise exception '%', format('Acorta %s: caben %s letras.', p_que, p_max) using errcode = '22023';
  end if;
  -- El dinero vive en finanzas: una pregunta así lo dejaría a la vista de todo el centro.
  -- Son las palabras de siempre, sin acentos («costó» y «costo» cuentan igual), no toda forma de preguntarlo. Pasan
  -- «cobre» y «ganancia de peso»; «pesos» no, aunque sean de las aves: ahí va «peso».
  if translate(lower(v), 'áéíóúÁÉÍÓÚ', 'aeiouaeiou') ~ ('\$|\m(mxn|pesos|dolar(es)?|dineros?|efectivo|montos?|importes?|precios?|sueldos?|facturas?'
       || '|cost(os?|aron|aba|aban|ar)|cuestan?|pag(os?|an?|aste|amos|aron|ar|ad[oa]s?|uen?)|cobr(os?|an?|aste|amos|aron|ar|ad[oa]s?)'
       || '|gast(os?|an?|aste|amos|aron|ar|ado)|ventas?|vendido|utilidad(es)?|ganancias?(?!( diaria)? de peso\M)|creditos?|deudas?)\M') then
    raise exception 'Aquí no se pregunta por dinero. Cambia «%».', v using errcode = '22023';
  end if;
  return v;
end;
$$;

-- La versión que resulta de encimar `contenido` a la vigente: {nombre, centros, frecuencia, frecuencia_texto, campos}.
create function public.armar_plantilla(p_base uuid, p_contenido jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_centros constant text[] := array['CDMX', 'VER', 'VCZ', 'TET', 'COL'];
  c_dias constant text[] := array['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  c_unidades constant text[] := array['aves', 'huevos', 'piezas', 'kg', 'L', '°C', '%'];
  b public.plantillas_rutina%rowtype;
  l jsonb;
  v_nombre text;
  v_momento text;
  v_dias integer[];
  v_dias_antes integer[];
  v_centros text[];
  v_frecuencia jsonb;
  v_frecuencia_texto text;
  v_pasos text[];
  v_ids text[] := '{}';
  v_de_origen jsonb;
  v_campos jsonb := '[]'::jsonb;
  v_paso text;
  c jsonb;
  d jsonb;
  o jsonb;
  v_id text;
  v_tipo text;
  v_valor text;
  v_texto text;
  v_nueva boolean;
  v_opciones jsonb;
  v_valores text[];
  v_etiquetas text[];
  v_nuevas integer := 0;
  v_visible text;
begin
  select * into b from public.plantillas_rutina where id = p_base;
  l := public.libertades_de_plantilla(b.codigo);
  if l is null then
    raise exception 'Esta rutina no se cambia aquí.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_contenido) is distinct from 'object' or jsonb_typeof(p_contenido -> 'campos') is distinct from 'array'
     or length(p_contenido::text) > 60000 then
    raise exception 'No se entiende el cambio. Vuelve a abrir la rutina.' using errcode = '22023';
  end if;

  v_nombre := public.texto_de_plantilla(coalesce(p_contenido ->> 'nombre', b.nombre), b.nombre, 'el título de la rutina', 3, 60);

  -- Cuándo toca.
  v_frecuencia := b.frecuencia;
  v_frecuencia_texto := b.frecuencia_texto;
  if l ->> 'cuando' is not null then
    v_momento := public.texto_de_plantilla(coalesce(p_contenido ->> 'momento', b.frecuencia ->> 'momento'), b.frecuencia ->> 'momento', 'la hora o el momento', 3, 60);
    select coalesce(array_agg(x::integer order by x::integer), '{}') into v_dias_antes
      from jsonb_array_elements_text(case when b.frecuencia ->> 'tipo' = 'diaria' then '[0, 1, 2, 3, 4, 5, 6]' else coalesce(b.frecuencia -> 'dias', '[]') end) as x;
    v_dias := v_dias_antes;
    if l ->> 'cuando' = 'dias' and jsonb_typeof(p_contenido -> 'dias') = 'array' then
      if exists (select 1 from jsonb_array_elements_text(p_contenido -> 'dias') as x where x !~ '^[0-6]$') then
        raise exception 'Hay un día que no existe.' using errcode = '22023';
      end if;
      select coalesce(array_agg(distinct x::integer order by x::integer), '{}') into v_dias
        from jsonb_array_elements_text(p_contenido -> 'dias') as x;
      if cardinality(v_dias) = 0 then
        raise exception 'Elige al menos un día.' using errcode = '22023';
      end if;
    end if;
    if v_dias <> v_dias_antes or v_momento <> coalesce(b.frecuencia ->> 'momento', '') then
      v_frecuencia := (b.frecuencia - 'dias')
        || jsonb_build_object('momento', v_momento, 'tipo', case when cardinality(v_dias) = 7 then 'diaria' else 'semanal' end)
        || case when cardinality(v_dias) = 7 then '{}'::jsonb else jsonb_build_object('dias', to_jsonb(v_dias)) end;
      select case when cardinality(v_dias) = 7 then 'Diaria' else string_agg(c_dias[x + 1], ', ' order by (x + 6) % 7) end || ' · ' || v_momento
        into v_frecuencia_texto from unnest(v_dias) as x;
    end if;
  end if;

  -- Centros.
  v_centros := b.centros;
  if (l ->> 'centros')::boolean and jsonb_typeof(p_contenido -> 'centros') = 'array' then
    if exists (select 1 from jsonb_array_elements_text(p_contenido -> 'centros') as x where x <> all (c_centros)) then
      raise exception 'Hay un centro que no existe.' using errcode = '22023';
    end if;
    select coalesce(array_agg(x order by array_position(c_centros, x)), '{}') into v_centros
      from unnest(c_centros) as x where p_contenido -> 'centros' ? x;
    if cardinality(v_centros) = 0 then
      raise exception 'Elige al menos un centro.' using errcode = '22023';
    end if;
    -- El orden de la lista no es un cambio.
    if v_centros <@ b.centros and b.centros <@ v_centros then
      v_centros := b.centros;
    end if;
  end if;

  -- Las preguntas de origen, en su orden: las de la última versión hecha por migración.
  select p.campos into v_de_origen from public.plantillas_rutina p
   where p.codigo = b.codigo and p.version <= 100 order by p.version desc limit 1;
  select array_agg(x.paso order by x.n) into v_pasos
    from (select e.campo ->> 'paso' as paso, min(e.n) as n
            from jsonb_array_elements(coalesce(v_de_origen, b.campos)) with ordinality as e (campo, n) group by 1) x;

  for c in select e.campo from jsonb_array_elements(p_contenido -> 'campos') with ordinality as e (campo, n) order by e.n loop
    v_id := coalesce(c ->> 'id', '');
    if v_id = any (v_ids) then
      raise exception 'Hay una pregunta repetida.' using errcode = '22023';
    end if;
    v_ids := v_ids || v_id;
    v_nueva := v_id ~ '^extra_[1-9][0-9]{0,3}$';

    -- La definición de la que se parte: la de la vigente o, si ya no estaba, la última que hubo.
    d := null;
    select e.campo into d from jsonb_array_elements(b.campos) as e (campo) where e.campo ->> 'id' = v_id;
    if d is null then
      select e.campo into d
        from public.plantillas_rutina p, jsonb_array_elements(p.campos) as e (campo)
       where p.codigo = b.codigo and e.campo ->> 'id' = v_id and (v_nueva or (p.version <= 100 and l -> 'quitar' ? v_id))
       order by p.version desc limit 1;
    end if;

    if not v_nueva then
      if d is null then
        raise exception 'Una de las preguntas no es de esta rutina.' using errcode = '22023';
      end if;
      v_tipo := d ->> 'tipo';
    else
      v_nuevas := v_nuevas + 1;
      if l ->> 'nuevas' = 'no' then
        raise exception 'A esta rutina no se le agregan preguntas.' using errcode = '22023';
      end if;
      if v_nuevas > 5 then
        raise exception 'Ya hay 5 preguntas nuevas. Quita una para agregar otra.' using errcode = '22023';
      end if;
      v_tipo := coalesce(c ->> 'tipo', d ->> 'tipo', '');
      if v_tipo not in ('decimal', 'texto', 'booleano', 'opcion') then
        raise exception 'Elige cómo se contesta la pregunta.' using errcode = '22023';
      end if;
      -- Sus respuestas viejas siguen ahí: con otro tipo u otra unidad se mezclarían.
      if d is not null and (v_tipo <> d ->> 'tipo' or (c ? 'unidad' and nullif(c ->> 'unidad', '') is distinct from d ->> 'unidad')) then
        raise exception 'Esa pregunta ya se contestó de otra forma. Agrégala como una nueva.' using errcode = '22023';
      end if;
      if d is null and v_tipo = 'decimal' and nullif(c ->> 'unidad', '') <> all (c_unidades) then
        raise exception 'Elige una unidad de la lista.' using errcode = '22023';
      end if;
      -- Un paso donde todo depende de otra respuesta a veces no sale: ahí no va una pregunta nueva.
      v_paso := coalesce(c ->> 'paso', d ->> 'paso', '');
      if not exists (select 1 from jsonb_array_elements(coalesce(v_de_origen, b.campos)) as e (campo) where e.campo ->> 'paso' = v_paso and not e.campo ? 'visibleSi') then
        raise exception 'Elige en qué paso va la pregunta.' using errcode = '22023';
      end if;
      if l ->> 'nuevas' = 'opcionales' and coalesce(c ->> 'obligatorio', 'false') = 'true' then
        raise exception 'En esta rutina las preguntas nuevas son opcionales.' using errcode = '22023';
      end if;
      if d is null then
        d := jsonb_build_object('id', v_id, 'tipo', v_tipo)
          -- Solo una temperatura puede ser menor que cero.
          || case when v_tipo = 'decimal' then jsonb_strip_nulls(jsonb_build_object('min', case when c ->> 'unidad' = '°C' then null else 0 end, 'unidad', nullif(c ->> 'unidad', ''))) else '{}'::jsonb end;
      end if;
      d := d || jsonb_build_object('paso', v_paso);
    end if;

    -- Pregunta y ayuda. No las de las fotos: de ahí sale la guía al tomarla.
    if v_tipo <> 'foto' then
      d := d || jsonb_build_object('etiqueta', public.texto_de_plantilla(coalesce(c ->> 'etiqueta', d ->> 'etiqueta'), d ->> 'etiqueta', 'la pregunta', 3, 80));
      if c ? 'ayuda' then
        v_texto := public.texto_de_plantilla(c ->> 'ayuda', d ->> 'ayuda', 'la ayuda', 0, 200);
        d := (d - 'ayuda') || case when v_texto = '' then '{}'::jsonb else jsonb_build_object('ayuda', v_texto) end;
      end if;
    end if;

    if c ? 'obligatorio' and (v_nueva or l -> 'obligatoria' ? v_id) then
      d := (d - 'obligatorio') || case when c ->> 'obligatorio' = 'true' then '{"obligatorio": true}'::jsonb else '{}'::jsonb end;
    end if;

    if (v_nueva and v_tipo = 'opcion') or (l -> 'opciones' ? v_id and jsonb_typeof(c -> 'opciones') = 'array') then
      v_opciones := '[]'::jsonb;
      v_valores := '{}';
      v_etiquetas := '{}';
      for o in select e.opcion from jsonb_array_elements(case when jsonb_typeof(c -> 'opciones') = 'array' then c -> 'opciones' else coalesce(d -> 'opciones', '[]') end) with ordinality as e (opcion, n) order by e.n loop
        v_valor := coalesce(o ->> 'valor', '');
        select e.opcion ->> 'etiqueta' into v_texto from jsonb_array_elements(coalesce(d -> 'opciones', '[]')) as e (opcion) where e.opcion ->> 'valor' = v_valor;
        if v_texto is null then
          -- Si ya existió, vuelve con un texto que haya tenido: con otro, las respuestas viejas dirían otra cosa.
          if exists (
            select 1 from public.plantillas_rutina p, jsonb_array_elements(p.campos) as e (campo), jsonb_array_elements(e.campo -> 'opciones') as q (opcion)
             where p.codigo = b.codigo and e.campo ->> 'id' = v_id and e.campo ? 'opciones' and q.opcion ->> 'valor' = v_valor
          ) then
            select q.opcion ->> 'etiqueta' into v_texto
              from public.plantillas_rutina p, jsonb_array_elements(p.campos) as e (campo), jsonb_array_elements(e.campo -> 'opciones') as q (opcion)
             where p.codigo = b.codigo and e.campo ->> 'id' = v_id and e.campo ? 'opciones' and q.opcion ->> 'valor' = v_valor
               and q.opcion ->> 'etiqueta' = trim(o ->> 'etiqueta') limit 1;
            if v_texto is null then
              raise exception 'La opción «%» ya se usó con otro texto. Agrégala como una nueva.', o ->> 'etiqueta' using errcode = '22023';
            end if;
          elsif v_valor !~ '^extra_[1-9][0-9]{0,3}$' then
            raise exception 'Una de las opciones no es de esta pregunta.' using errcode = '22023';
          end if;
        end if;
        v_texto := public.texto_de_plantilla(coalesce(o ->> 'etiqueta', v_texto), v_texto, 'la opción', 1, 60);
        if v_valor = any (v_valores) or lower(v_texto) = any (v_etiquetas) then
          raise exception 'La opción «%» está repetida.', v_texto using errcode = '22023';
        end if;
        -- Un texto no pasa de una opción a otra: lo que se cuente de antes y de después sería distinto con el mismo nombre.
        -- Sí puede volver a la opción que ya lo tuvo.
        if exists (
          select 1 from public.plantillas_rutina p, jsonb_array_elements(p.campos) as e (campo), jsonb_array_elements(e.campo -> 'opciones') as q (opcion)
           where p.codigo = b.codigo and e.campo ->> 'id' = v_id and e.campo ? 'opciones' and lower(q.opcion ->> 'etiqueta') = lower(v_texto) and q.opcion ->> 'valor' <> v_valor
        ) and not exists (
          select 1 from public.plantillas_rutina p, jsonb_array_elements(p.campos) as e (campo), jsonb_array_elements(e.campo -> 'opciones') as q (opcion)
           where p.codigo = b.codigo and e.campo ->> 'id' = v_id and e.campo ? 'opciones' and lower(q.opcion ->> 'etiqueta') = lower(v_texto) and q.opcion ->> 'valor' = v_valor
        ) then
          raise exception '«%» es o fue el texto de otra opción de esta pregunta. Escribe uno distinto.', v_texto using errcode = '22023';
        end if;
        v_valores := v_valores || v_valor;
        v_etiquetas := v_etiquetas || lower(v_texto);
        v_opciones := v_opciones || jsonb_build_object('valor', v_valor, 'etiqueta', v_texto);
      end loop;
      if v_nueva and cardinality(v_valores) not between 2 and 8 then
        raise exception 'Una pregunta de opciones lleva de 2 a 8.' using errcode = '22023';
      end if;
      if cardinality(v_valores) not between 1 and 30 then
        raise exception 'Deja al menos una opción.' using errcode = '22023';
      end if;
      -- De «Otro» depende poder contestar algo que no está en la lista.
      if exists (select 1 from jsonb_array_elements(coalesce(d -> 'opciones', '[]')) as e (opcion)
                  where e.opcion ->> 'valor' in ('otro', 'otra') and not v_nueva and e.opcion ->> 'valor' <> all (v_valores)) then
        raise exception 'La opción «Otro» no se quita.' using errcode = '22023';
      end if;
      d := d || jsonb_build_object('opciones', v_opciones);
    end if;

    v_campos := v_campos || jsonb_build_array(d);
  end loop;

  -- Lo que ya no viene debe poder quitarse. Las preguntas nuevas sí se quitan.
  select e.campo ->> 'etiqueta' into v_texto from jsonb_array_elements(b.campos) as e (campo)
   where e.campo ->> 'id' <> all (v_ids) and e.campo ->> 'id' !~ '^extra_' and not l -> 'quitar' ? (e.campo ->> 'id') limit 1;
  if v_texto is not null then
    raise exception 'La pregunta «%» no se puede quitar.', v_texto using errcode = '22023';
  end if;

  -- El orden: los pasos no se mueven y cada pregunta se queda en el suyo.
  select jsonb_agg(e.campo order by array_position(v_pasos, e.campo ->> 'paso'), e.n) into v_campos
    from jsonb_array_elements(v_campos) with ordinality as e (campo, n);
  if (b.campos -> 0 ->> 'tipo') in ('parvada', 'area') and v_campos -> 0 ->> 'id' <> b.campos -> 0 ->> 'id' then
    raise exception 'La pregunta «%» va primero.', b.campos -> 0 ->> 'etiqueta' using errcode = '22023';
  end if;
  if not (l ->> 'orden')::boolean and exists (
    select 1
      from (select e.campo ->> 'id' as id, row_number() over (order by e.n) as lugar
              from jsonb_array_elements(v_campos) with ordinality as e (campo, n) where e.campo ->> 'id' !~ '^extra_') ahora
      join (select e.campo ->> 'id' as id, row_number() over (order by e.n) as lugar
              from jsonb_array_elements(coalesce(v_de_origen, b.campos)) with ordinality as e (campo, n) where e.campo ->> 'id' = any (v_ids)) antes using (id)
     where ahora.lugar <> antes.lugar
  ) then
    raise exception 'Las preguntas de siempre no cambian de lugar en esta rutina.' using errcode = '22023';
  end if;
  select e.campo ->> 'etiqueta' into v_visible
    from jsonb_array_elements(v_campos) with ordinality as e (campo, n)
    join jsonb_array_elements(v_campos) with ordinality as q (campo, n) on q.campo ->> 'id' = e.campo #>> '{visibleSi,campo}'
   where q.n > e.n limit 1;
  if v_visible is not null then
    raise exception 'La pregunta «%» va después de la pregunta de la que depende.', v_visible using errcode = '22023';
  end if;

  return jsonb_build_object('nombre', v_nombre, 'centros', to_jsonb(v_centros), 'frecuencia', v_frecuencia, 'frecuencia_texto', v_frecuencia_texto, 'campos', v_campos);
end;
$$;

comment on function public.armar_plantilla(uuid, jsonb) is
  'Encima a la versión vigente solo lo que se puede cambiar (RF-ADM-02). Interna: la llaman las funciones de abajo.';

-- -----------------------------------------------------------------------------
-- 5. Guardar, publicar y descartar
-- -----------------------------------------------------------------------------

-- Permiso y turno: los cambios de una misma rutina van uno a la vez. SUPUESTO: solo quien administra la app publica.
create function public.exigir_editor_de_plantillas(p_codigo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.tengo_rol_de_red(array['admin_app']::public.rol_app[]) then
    raise exception 'Solo quien administra la app puede cambiar las rutinas.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('murlotapp.plantilla.' || coalesce(p_codigo, ''), 0));
end;
$$;

-- El borrador, si todavía es el que la persona tiene abierto.
create function public.borrador_de_plantilla(p_edicion uuid, p_visto timestamptz)
returns public.ediciones_plantilla
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.ediciones_plantilla;
  v_codigo text;
begin
  select x.codigo into v_codigo from public.ediciones_plantilla x where x.id = p_edicion;
  perform public.exigir_editor_de_plantillas(v_codigo);
  select * into e from public.ediciones_plantilla x where x.id = p_edicion for update;
  if e.id is null or e.estado <> 'borrador' or e.actualizado_en is distinct from p_visto then
    raise exception 'Otra persona cambió este borrador. Vuelve a abrirlo.' using errcode = '22023';
  end if;
  return e;
end;
$$;

create function public.guardar_borrador_plantilla(p_codigo text, p_base uuid, p_contenido jsonb, p_visto timestamptz default null, p_regresa_a uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.ediciones_plantilla;
  v_plantilla jsonb;
begin
  perform public.exigir_editor_de_plantillas(p_codigo);
  if not exists (select 1 from public.plantillas_rutina where id = p_base and codigo = p_codigo and vigente) then
    raise exception 'Otra persona ya publicó un cambio en esta rutina. Descarta tu borrador y empieza de nuevo.' using errcode = '22023';
  end if;
  if p_regresa_a is not null and not exists (select 1 from public.plantillas_rutina where id = p_regresa_a and codigo = p_codigo and id <> p_base) then
    raise exception 'Esa versión no es de esta rutina.' using errcode = '22023';
  end if;
  v_plantilla := public.armar_plantilla(p_base, p_contenido);

  select * into e from public.ediciones_plantilla x where x.codigo = p_codigo and x.estado = 'borrador' for update;
  if e.actualizado_en is distinct from p_visto then
    raise exception 'Otra persona cambió este borrador. Vuelve a abrirlo.' using errcode = '22023';
  end if;
  if e.id is null then
    insert into public.ediciones_plantilla (codigo, base_id, contenido, plantilla, regresa_a)
    values (p_codigo, p_base, p_contenido, v_plantilla, p_regresa_a)
    returning * into e;
  elsif e.base_id <> p_base then
    raise exception 'Otra persona ya publicó un cambio en esta rutina. Descarta tu borrador y empieza de nuevo.' using errcode = '22023';
  else
    update public.ediciones_plantilla set contenido = p_contenido, plantilla = v_plantilla, regresa_a = p_regresa_a where id = e.id returning * into e;
  end if;
  return jsonb_build_object('id', e.id, 'actualizado_en', e.actualizado_en, 'plantilla', v_plantilla);
end;
$$;

comment on function public.guardar_borrador_plantilla(text, uuid, jsonb, timestamptz, uuid) is
  'Guarda el borrador de una rutina (RF-ADM-02) y regresa cómo quedaría. Los centros no lo ven.';

-- Entra al día siguiente: así un cambio nunca mueve el día que ya empezó ni los que pasaron. Regresar a una versión
-- entra hoy si ni los días ni los centros cambian contra la que se usa hoy.
create function public.publicar_plantilla(p_edicion uuid, p_visto timestamptz, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.ediciones_plantilla;
  b public.plantillas_rutina%rowtype;
  h public.plantillas_rutina%rowtype;
  n public.plantillas_rutina%rowtype;
  v_motivo text := trim(coalesce(p_motivo, ''));
  v_nueva jsonb;
  v_centros text[];
  v_desde date := public.hoy_mx() + 1;
begin
  e := public.borrador_de_plantilla(p_edicion, p_visto);
  select * into b from public.plantillas_rutina where id = e.base_id;
  if not b.vigente then
    raise exception 'Otra persona ya publicó un cambio en esta rutina. Descarta tu borrador y empieza de nuevo.' using errcode = '22023';
  end if;
  if length(v_motivo) not between 1 and 200 then
    raise exception '%', case when v_motivo = '' then 'Escribe por qué lo cambias.' else 'Acorta el motivo: caben 200 letras.' end using errcode = '22023';
  end if;

  v_nueva := public.armar_plantilla(b.id, e.contenido);
  select array_agg(x order by o) into v_centros from jsonb_array_elements_text(v_nueva -> 'centros') with ordinality as c (x, o);
  if v_nueva ->> 'nombre' = b.nombre and v_centros = b.centros and v_nueva -> 'frecuencia' = b.frecuencia and v_nueva -> 'campos' = b.campos then
    raise exception 'No hay cambios que publicar.' using errcode = '22023';
  end if;

  if e.regresa_a is not null then
    h := b;
    while h.vigente_desde > public.hoy_mx() and h.anterior_id is not null loop
      select * into h from public.plantillas_rutina where id = h.anterior_id;
    end loop;
    if h.centros <@ v_centros and v_centros <@ h.centros
       and h.frecuencia -> 'tipo' = v_nueva #> '{frecuencia,tipo}'
       and coalesce(h.frecuencia -> 'dias', '[]') = coalesce(v_nueva #> '{frecuencia,dias}', '[]') then
      v_desde := public.hoy_mx();
    end if;
  end if;

  update public.plantillas_rutina set vigente = false where id = b.id;
  -- Del 1 al 100 son las de las migraciones: así nunca chocan.
  insert into public.plantillas_rutina (
    codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura,
    campos, validaciones, foto, sop, indicador, fase, esperada_desde, vigente_desde, anterior_id
  )
  values (
    b.codigo, (select greatest(max(p.version) + 1, 101) from public.plantillas_rutina p where p.codigo = b.codigo), true,
    v_nueva ->> 'nombre', b.modulo, v_centros, v_nueva -> 'frecuencia', v_nueva ->> 'frecuencia_texto', b.por, b.quien_captura, b.roles_captura,
    v_nueva -> 'campos', b.validaciones, b.foto, b.sop, b.indicador, b.fase, b.esperada_desde, v_desde, b.id
  )
  returning * into n;

  update public.ediciones_plantilla
     set estado = 'publicada', motivo = v_motivo, plantilla = v_nueva, plantilla_id = n.id, publicada_por = auth.uid(), publicada_en = now()
   where id = e.id;
  return jsonb_build_object('id', n.id, 'version', n.version, 'vigente_desde', n.vigente_desde);
end;
$$;

comment on function public.publicar_plantilla(uuid, timestamptz, text) is
  'Publica el borrador como una versión nueva (RF-ADM-02). Lo ya capturado conserva la suya.';

create function public.descartar_borrador_plantilla(p_edicion uuid, p_visto timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.borrador_de_plantilla(p_edicion, p_visto);
  update public.ediciones_plantilla set estado = 'descartada' where id = p_edicion;
end;
$$;

comment on function public.descartar_borrador_plantilla(uuid, timestamptz) is
  'Descarta el borrador de una rutina. No lo borra: queda quién y cuándo.';

create function public.historial_de_plantilla(p_codigo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.tengo_rol_de_red(array['direccion', 'admin_app']::public.rol_app[]) then
    raise exception 'No tienes permiso para ver los cambios de las rutinas.' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', p.id, 'version', p.version, 'vigente_desde', p.vigente_desde, 'publicada_en', e.publicada_en,
             'persona', q.nombre, 'motivo', e.motivo, 'regresa_a', e.regresa_a
           ) order by p.version desc), '[]'::jsonb)
      from public.plantillas_rutina p
      left join public.ediciones_plantilla e on e.plantilla_id = p.id
      left join public.personas q on q.id = e.publicada_por
     where p.codigo = p_codigo
  );
end;
$$;

comment on function public.historial_de_plantilla(text) is
  'Versiones de una rutina, de la más nueva a la más vieja, con quién la publicó y por qué.';

-- -----------------------------------------------------------------------------
-- 6. Dos celulares con versiones distintas de la misma rutina
-- -----------------------------------------------------------------------------

-- La captura de una rutina del día lleva el id de su tarea, que no depende de la versión. Si la primera llegó con una
-- versión y la segunda con otra, la segunda se junta campo por campo con la primera, en la versión de esa. Con otra
-- rutina, centro, fecha o lugar sigue fallando igual (0006).
create or replace function public.enviar_captura(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_guardada record;
begin
  perform public.exigir_envio_de(p, 'PT401');
  v_id := public.uuid_o_nulo(p ->> 'id');
  if v_id is not null then
    -- Las dos pueden llegar a la vez.
    perform pg_advisory_xact_lock(hashtextextended('murlotapp.captura.' || v_id::text, 0));
    select c.plantilla_id, c.plantilla_version into v_guardada
      from public.capturas c
      join public.plantillas_rutina suya on suya.id = c.plantilla_id
      join public.plantillas_rutina otra on otra.id = public.uuid_o_nulo(p ->> 'plantilla_id')
       and otra.version::text = p ->> 'plantilla_version' and otra.codigo = suya.codigo and otra.id <> suya.id
     where c.id = v_id and c.centro_id = public.uuid_o_nulo(p ->> 'centro_id');
    if found then
      p := p || jsonb_build_object('plantilla_id', v_guardada.plantilla_id, 'plantilla_version', v_guardada.plantilla_version);
    end if;
  end if;
  return public.enviar_captura_interna(p);
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Permisos. enviar_captura conserva los suyos.
-- -----------------------------------------------------------------------------

revoke all on function public.libertades_de_plantilla(text) from public, anon, authenticated;
revoke all on function public.texto_de_plantilla(text, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.armar_plantilla(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.exigir_editor_de_plantillas(text) from public, anon, authenticated;
revoke all on function public.borrador_de_plantilla(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.guardar_borrador_plantilla(text, uuid, jsonb, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.publicar_plantilla(uuid, timestamptz, text) from public, anon, authenticated;
revoke all on function public.descartar_borrador_plantilla(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.historial_de_plantilla(text) from public, anon, authenticated;

grant execute on function public.libertades_de_plantilla(text) to authenticated;
grant execute on function public.guardar_borrador_plantilla(text, uuid, jsonb, timestamptz, uuid) to authenticated;
grant execute on function public.publicar_plantilla(uuid, timestamptz, text) to authenticated;
grant execute on function public.descartar_borrador_plantilla(uuid, timestamptz) to authenticated;
grant execute on function public.historial_de_plantilla(text) to authenticated;

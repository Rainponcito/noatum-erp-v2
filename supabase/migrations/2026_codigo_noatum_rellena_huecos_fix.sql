-- ==========================================================================
-- Corrige una regresión real: 2026_recepciones_crear_recepcion_consolidado.sql
-- redefine siguiente_codigo_noatum()/siguiente_id_movimiento() con
-- nextval() puro (nunca reutiliza), pisando SIN avisar la versión que
-- rellena huecos de 2026_numeracion_reutiliza_huecos.sql — que existe
-- por un pedido explícito: "el próximo código siempre tiene que ser el
-- número libre más bajo". Como los dos archivos hacen `create or
-- replace function` sobre el MISMO nombre, cuál queda vigente depende
-- del orden en que se corrieron — si el consolidado se aplicó después,
-- la numeración volvió a ser un contador que nunca retrocede aunque
-- haya números libres, y cualquier intento fallido (ej. una línea que
-- no pasó una validación a mitad de una recepción con varias líneas)
-- quema un número para siempre sin que ningún material lo use. Eso es
-- lo que explica un salto tipo "el primer material real quedó en
-- NTM-000003 en vez de NTM-000001".
--
-- Este archivo es SIEMPRE el que queda vigente de acá en adelante
-- (aplicarlo AL FINAL, después de cualquier otro): son las mismas 2
-- funciones que ya define 2026_numeracion_reutiliza_huecos.sql, sin
-- cambios — solo existen en este archivo aparte para que quede
-- clarísimo, con este nombre, cuál es la versión correcta si alguna
-- vez se vuelve a aplicar el consolidado por error. Es 100%
-- idempotente (create or replace) y no toca ningún dato existente:
-- items/movimientos ya creados mantienen su código tal cual, esto solo
-- cambia cómo se calcula el PRÓXIMO. Si en este momento no hay ningún
-- material con NTM-000001 (o NTM-000002, etc.), la próxima recepción
-- que se cree los va a usar automáticamente — no hace falta ningún
-- paso manual aparte de correr este archivo.
create or replace function public.siguiente_codigo_noatum()
returns text
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_next integer;
begin
  perform pg_advisory_xact_lock(hashtext('siguiente_codigo_noatum'));
  select coalesce(min(n), 1) into v_next
  from generate_series(1, (
    select coalesce(max(regexp_replace("codigoNoatum", '^NTM-', '')::integer), 0)
    from public.items
    where "codigoNoatum" ~ '^NTM-\d+$'
  ) + 1) as n
  where n not in (
    select regexp_replace("codigoNoatum", '^NTM-', '')::integer
    from public.items
    where "codigoNoatum" ~ '^NTM-\d+$'
  );
  return 'NTM-' || lpad(v_next::text, 6, '0');
end;
$$;

create or replace function public.siguiente_id_movimiento()
returns text
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_next integer;
  n_text text;
begin
  perform pg_advisory_xact_lock(hashtext('siguiente_id_movimiento'));
  select coalesce(min(n), 1) into v_next
  from generate_series(1, (
    select coalesce(max(regexp_replace(id, '^MV-', '')::integer), 0)
    from public.movimientos
    where id ~ '^MV-\d+$'
  ) + 1) as n
  where n not in (
    select regexp_replace(id, '^MV-', '')::integer
    from public.movimientos
    where id ~ '^MV-\d+$'
  );
  n_text := v_next::text;
  if length(n_text) < 4 then
    n_text := lpad(n_text, 4, '0');
  end if;
  return 'MV-' || n_text;
end;
$$;

revoke all on function public.siguiente_codigo_noatum() from public, anon, authenticated;
grant execute on function public.siguiente_codigo_noatum() to service_role;
revoke all on function public.siguiente_id_movimiento() from public, anon, authenticated;
grant execute on function public.siguiente_id_movimiento() to service_role;

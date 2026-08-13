-- ============================================================================
-- Preparación de secuencias para reemplazar gradualmente MAX()+1
--
-- Esta migración NO cambia todavía el comportamiento de los endpoints/RPC
-- existentes. Solo deja creadas y sembradas secuencias y funciones helpers
-- para migrar después la generación de NTM y MV sin romper compatibilidad.
--
-- Nota: 2026_recepciones_crear_recepcion_consolidado.sql ya conecta estas
-- funciones a crear_recepcion (y las vuelve a crear con IF NOT EXISTS por
-- si este archivo nunca se corrió) — este archivo queda como referencia,
-- no hace falta aplicarlo aparte si ya se aplicó el consolidado.
-- ============================================================================

create sequence if not exists public.codigo_noatum_numero_seq start 1;
create sequence if not exists public.movimiento_numero_seq start 1;

do $$
declare
  v_max_noatum bigint;
  v_max_mov bigint;
begin
  select coalesce(max((regexp_match("codigoNoatum", '^NTM-(\d{6})$'))[1]::bigint), 0)
    into v_max_noatum
  from public.items
  where "codigoNoatum" ~ '^NTM-\d{6}$';

  if v_max_noatum > 0 then
    perform setval('public.codigo_noatum_numero_seq', v_max_noatum, true);
  else
    perform setval('public.codigo_noatum_numero_seq', 1, false);
  end if;

  select coalesce(max((regexp_match(id, '^MV-(\d+)$'))[1]::bigint), 0)
    into v_max_mov
  from public.movimientos
  where id ~ '^MV-\d+$';

  if v_max_mov > 0 then
    perform setval('public.movimiento_numero_seq', v_max_mov, true);
  else
    perform setval('public.movimiento_numero_seq', 1, false);
  end if;
end $$;

create or replace function public.siguiente_codigo_noatum()
returns text
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  n bigint;
begin
  n := nextval('public.codigo_noatum_numero_seq');
  return 'NTM-' || lpad(n::text, 6, '0');
end;
$$;

create or replace function public.siguiente_id_movimiento()
returns text
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  n bigint;
  n_text text;
begin
  n := nextval('public.movimiento_numero_seq');
  n_text := n::text;
  if length(n_text) < 4 then
    n_text := lpad(n_text, 4, '0');
  end if;
  return 'MV-' || n_text;
end;
$$;

revoke all on function public.siguiente_codigo_noatum() from public;
revoke all on function public.siguiente_codigo_noatum() from anon;
revoke all on function public.siguiente_codigo_noatum() from authenticated;
grant execute on function public.siguiente_codigo_noatum() to service_role;

revoke all on function public.siguiente_id_movimiento() from public;
revoke all on function public.siguiente_id_movimiento() from anon;
revoke all on function public.siguiente_id_movimiento() from authenticated;
grant execute on function public.siguiente_id_movimiento() to service_role;

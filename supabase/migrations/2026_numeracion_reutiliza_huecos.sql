-- ==========================================================================
-- Numeración de materiales/movimientos/ejecuciones: rellenar huecos.
--
-- Antes (secuencia de Postgres, nextval()): nunca se repite, pero
-- tampoco reutiliza — si se borra el material #2, el próximo sigue
-- siendo el #4, nunca vuelve a salir el #2.
--
-- Pedido explícito del cliente: quiere que el próximo código sea
-- siempre el número libre más bajo (si se borra el #2, el próximo
-- vuelve a ser el #2). Se deja a propósito FUERA a los protocolos de
-- preservación (protocolo_numero_seq/siguiente_numero_protocolo) — ese
-- número funciona como un correlativo de documento/auditoría (puede
-- haber sido impreso o mandado por correo), reutilizarlo ahí generaría
-- confusión real si dos protocolos distintos terminan compartiendo el
-- mismo número en algún momento.
--
-- El precio de rellenar huecos: encontrar el número libre requiere
-- mirar los códigos ya usados (antes era instantáneo con nextval()).
-- Se hace con una sola consulta SQL dentro de la función — nunca lee la
-- tabla completa a través de PostgREST (que corta en 1000 filas), así
-- que no repite el bug de antes.
--
-- Sobre colisiones: estas funciones se llaman desde el backend en un
-- paso, y el insert real (que usa el código) pasa en un paso SEPARADO
-- (una request HTTP distinta a Supabase) — el advisory lock de acá
-- adentro reduce mucho la chance de que dos creaciones casi
-- simultáneas calculen el mismo número libre, pero no la elimina del
-- todo en ese segundo paso. Por eso el backend (ver
-- app/api/items/route.js, app/api/movimientos/route.js,
-- app/api/ejecuciones/route.js) reintenta UNA vez pidiendo un código
-- nuevo si el insert choca contra el índice único — algo que en la
-- práctica, para un equipo chico, va a pasar rarísima vez.
-- ==========================================================================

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
  -- Mismo criterio que antes: mínimo 4 dígitos, sin truncar si crece más.
  if length(n_text) < 4 then
    n_text := lpad(n_text, 4, '0');
  end if;
  return 'MV-' || n_text;
end;
$$;

create or replace function public.siguiente_id_ejecucion()
returns text
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_next integer;
  n_text text;
begin
  perform pg_advisory_xact_lock(hashtext('siguiente_id_ejecucion'));
  select coalesce(min(n), 1) into v_next
  from generate_series(1, (
    select coalesce(max(regexp_replace(id, '^EJ-', '')::integer), 0)
    from public.ejecuciones
    where id ~ '^EJ-\d+$'
  ) + 1) as n
  where n not in (
    select regexp_replace(id, '^EJ-', '')::integer
    from public.ejecuciones
    where id ~ '^EJ-\d+$'
  );
  n_text := v_next::text;
  if length(n_text) < 4 then
    n_text := lpad(n_text, 4, '0');
  end if;
  return 'EJ-' || n_text;
end;
$$;

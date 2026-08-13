-- ==========================================================================
-- SPRINT MAESTRO — Atomicidad de la finalización + idempotencia de correo
--
-- Migración ADITIVA y NO destructiva, complementaria de
-- 2026_sprint_maestro_protocolo_digital.sql (aplicar DESPUÉS de esa).
-- No hace DROP de tablas, no borra filas, no cambia el tipo de ninguna
-- columna existente. Solo agrega: una secuencia nueva, dos funciones
-- nuevas, una columna nueva (nullable) y dos índices nuevos sobre una
-- tabla ya existente, y reemplaza (no elimina) el CHECK de `estado` en
-- `protocolo_correo_historial` para sumarle un valor nuevo.
--
-- QUÉ RESUELVE:
-- 1) La finalización de un protocolo (antes: 6+ llamadas independientes
--    desde JavaScript en app/api/protocolos/[id]/finalizar/route.js) pasa
--    a ser UNA sola función PL/pgSQL (`finalizar_protocolo_preservacion`)
--    invocada como única sentencia vía RPC. Postgres revierte automáti-
--    camente TODO lo hecho dentro de esa función si cualquier paso falla
--    (una función SQL se ejecuta como parte de la sentencia que la
--    invoca — si esa sentencia produce un error, sus efectos se
--    deshacen enteros, sin necesitar BEGIN/COMMIT explícito).
-- 2) El id de `ejecuciones` (formato "EJ-0001", columna TEXT ya
--    existente, no se cambia el tipo) deja de calcularse con
--    `MAX(id)+1` en cada finalización (inseguro ante concurrencia) y
--    pasa a generarse con una secuencia de Postgres dedicada
--    (`ejecucion_numero_seq`), atómica por diseño.
-- 3) El envío de correo gana una protección mínima de idempotencia a
--    nivel de base de datos (no solo un flag `correoEnviando` en el
--    frontend): una fila "reservada" en estado ENVIANDO antes de llamar
--    a Resend, protegida por un índice único parcial — un segundo
--    intento idéntico (mismo protocolo, mismos destinatarios, misma
--    versión de PDF base) choca con esa restricción y se rechaza con
--    23505 (unique_violation), que la API traduce a 409 DUPLICATE_SEND.
-- ==========================================================================


-- ---------------------------------------------------------------------
-- 1. ID de ejecución seguro ante concurrencia (reemplaza MAX(id)+1)
--
-- No se cambia el tipo de `ejecuciones.id` (sigue siendo TEXT, formato
-- "EJ-0001") para no romper filas existentes ni los `id` ya guardados
-- como referencia en `preservaciones.id` / `protocolo_historial.hint`.
-- En su lugar, se crea una secuencia y una función que la usa — nunca
-- se vuelve a leer MAX(id) en tiempo de ejecución.
--
-- La secuencia se "siembra" UNA sola vez acá, leyendo el máximo actual
-- — esto es un bootstrap de migración (se ejecuta una vez, al aplicar
-- este archivo), NO el patrón de "MAX() en cada finalización" que se
-- está corrigiendo. Después de este `setval`, todo número nuevo sale
-- de `nextval()`, que es atómico y seguro ante escrituras concurrentes.
-- ---------------------------------------------------------------------
create sequence if not exists public.ejecucion_numero_seq start 1;

do $$
declare
  v_max bigint;
begin
  select coalesce(max((regexp_match(id, '^EJ-(\d+)$'))[1]::bigint), 0)
    into v_max
  from public.ejecuciones
  where id ~ '^EJ-\d+$';

  -- setval no acepta 0 (queda fuera del rango de la secuencia, cuyo
  -- mínimo por defecto es 1) — en una base sin filas "EJ-" previas
  -- (proyecto nuevo) v_max da 0, así que hay que tratarlo aparte en vez
  -- de pasarlo directo como valor.
  if v_max > 0 then
    perform setval('public.ejecucion_numero_seq', v_max, true);
  else
    perform setval('public.ejecucion_numero_seq', 1, false);
  end if;
end $$;

create or replace function public.siguiente_id_ejecucion()
returns text
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  n bigint;
  n_text text;
begin
  n := nextval('public.ejecucion_numero_seq');
  n_text := n::text;
  -- lpad trunca por la izquierda si el string ya es más largo que el
  -- padding pedido — con más de 9999 ejecuciones eso cortaría dígitos.
  -- Se evita ese truncamiento (mismo comportamiento que el
  -- `padStart` de JS que reemplaza esta función).
  if length(n_text) < 4 then
    n_text := lpad(n_text, 4, '0');
  end if;
  return 'EJ-' || n_text;
end;
$$;

revoke all on function public.siguiente_id_ejecucion() from public;
revoke all on function public.siguiente_id_ejecucion() from anon;
revoke all on function public.siguiente_id_ejecucion() from authenticated;
grant execute on function public.siguiente_id_ejecucion() to service_role;


-- ---------------------------------------------------------------------
-- 2. RPC atómica de finalización
--
-- SECURITY INVOKER (no DEFINER): el único cliente que llama esta
-- función es el backend de Next.js, que se conecta a Supabase con la
-- service_role key (ver lib/supabase/server.js) — esa conexión YA tiene
-- acceso total a estas tablas (la service_role de Supabase ignora RLS
-- por diseño). No hay ninguna ganancia de seguridad en escalar
-- privilegios con SECURITY DEFINER acá, y sí hay superficie de ataque
-- de más (secuestro de search_path) si se usara sin necesidad. Por
-- eso se deja en INVOKER (el default) y de todas formas se fija
-- `search_path` explícito como buena práctica defensiva, y se
-- restringe el EXECUTE solo a `service_role` con GRANT/REVOKE.
--
-- La función NUNCA recibe del cliente los datos que decide el
-- resultado (instrumentos, actividades, evidencias, ítem, frecuencia):
-- los vuelve a leer todos directamente de la base, adentro de la misma
-- transacción implícita. Los únicos parámetros son el id del protocolo,
-- el usuario ya verificado por `requireRole` en la API (nunca un rol o
-- nombre libre del body), y una observación de cierre opcional.
--
-- Idempotencia / concurrencia: `select ... for update` bloquea la fila
-- del protocolo hasta que termine esta transacción. Si dos peticiones
-- intentan finalizar el mismo protocolo al mismo tiempo, la segunda
-- espera a que la primera termine y, al ver el estado ya en
-- FINALIZADO/APROBADO, aborta con ALREADY_FINALIZED — nunca crea una
-- segunda ejecución/preservación/historial para el mismo protocolo.
-- ---------------------------------------------------------------------
create or replace function public.finalizar_protocolo_preservacion(
  p_protocolo_id uuid,
  p_usuario text,
  p_observacion text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_protocolo public.protocolos_preservacion%rowtype;
  v_item public.items%rowtype;
  v_instrumentos_incompletos integer;
  v_actividades_sin_obs integer;
  v_actividades_sin_evidencia integer;
  v_ejecucion_id text;
  v_fecha text;
  v_hora text;
  v_now timestamptz := now();
  v_total_fotos integer;
  v_codigos_actividades text[];
  v_estado_check text;
  v_freq_dias integer;
  v_proxima_fecha text;
  v_prog_status text;
  v_diff_days integer;
  v_actividades_json text;
  v_prog_exists boolean;
begin
  if p_usuario is null or btrim(p_usuario) = '' then
    raise exception 'VALIDATION_FAILED: usuario requerido';
  end if;
  if p_protocolo_id is null then
    raise exception 'VALIDATION_FAILED: protocolo_id requerido';
  end if;

  -- 1. Existencia + 3(parte DB)/idempotencia: bloquea la fila para que
  -- una segunda finalización concurrente del MISMO protocolo tenga que
  -- esperar a que esta transacción termine.
  select * into v_protocolo
  from public.protocolos_preservacion
  where id = p_protocolo_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: protocolo % no existe', p_protocolo_id;
  end if;

  -- 2. Ya finalizado (aplica también a la segunda petición concurrente,
  -- que llega acá recién cuando la primera ya liberó el lock habiendo
  -- confirmado FINALIZADO).
  if v_protocolo.estado in ('FINALIZADO', 'APROBADO') then
    raise exception 'ALREADY_FINALIZED: el protocolo % ya está finalizado', v_protocolo.numero_protocolo;
  end if;

  v_fecha := to_char(v_now, 'YYYY-MM-DD');
  v_hora := to_char(v_now, 'HH24:MI:SS');

  -- Validaciones de negocio — releídas de la base, no confiadas del
  -- payload del cliente (mismas reglas que existían en el JS anterior).
  select count(*) into v_instrumentos_incompletos
  from public.protocolo_instrumentos
  where protocolo_id = p_protocolo_id
    and aplica = true
    and (instrumento is null or marca is null or serie is null);
  if v_instrumentos_incompletos > 0 then
    raise exception 'VALIDATION_FAILED: % instrumento(s) marcados "Aplica" sin datos completos (instrumento/marca/serie)', v_instrumentos_incompletos;
  end if;

  select count(*) into v_actividades_sin_obs
  from public.protocolo_actividades
  where protocolo_id = p_protocolo_id
    and cumple = 'NO_CUMPLE'
    and (observacion is null or btrim(observacion) = '');
  if v_actividades_sin_obs > 0 then
    raise exception 'VALIDATION_FAILED: % actividad(es) marcadas "No cumple" sin observación obligatoria', v_actividades_sin_obs;
  end if;

  select count(*) into v_actividades_sin_evidencia
  from public.protocolo_actividades pa
  join public.actividades_protocolo_config c on c.codigo = pa.codigo
  where pa.protocolo_id = p_protocolo_id
    and pa.cumple = 'NO_CUMPLE'
    and c.requiere_evidencia_si_no_cumple = true
    and not exists (
      select 1 from public.protocolo_evidencias e where e.actividad_id = pa.id
    );
  if v_actividades_sin_evidencia > 0 then
    raise exception 'VALIDATION_FAILED: hay actividad(es) "No cumple" que requieren evidencia fotográfica obligatoria y no la tienen';
  end if;

  select * into v_item from public.items where id = v_protocolo.item_id;

  select count(*) into v_total_fotos
  from public.protocolo_evidencias
  where protocolo_id = p_protocolo_id;

  select coalesce(array_agg(codigo order by orden), array[]::text[]) into v_codigos_actividades
  from public.protocolo_actividades
  where protocolo_id = p_protocolo_id and cumple is not null and cumple <> 'NO_APLICA';

  select case when exists (
    select 1 from public.protocolo_actividades where protocolo_id = p_protocolo_id and cumple = 'NO_CUMPLE'
  ) then 'NO_OK' else 'OK' end into v_estado_check;

  -- 5. ID de ejecución seguro ante concurrencia (secuencia, nunca MAX).
  v_ejecucion_id := public.siguiente_id_ejecucion();
  v_actividades_json := to_jsonb(v_codigos_actividades)::text;

  -- 4. Crear la ejecución relacionada.
  insert into public.ejecuciones (
    id, "itemId", "descripcionOriginal", "tagOriginal", fecha, protocolo,
    actividades, turno, "estadoCheck", observaciones, vinculo, hint, "fotoCount"
  ) values (
    v_ejecucion_id, v_protocolo.item_id, '', '', v_fecha, null,
    v_actividades_json, '', v_estado_check,
    coalesce(p_observacion, v_protocolo.observaciones, ''),
    'Confirmado', v_protocolo.numero_protocolo, v_total_fotos
  );

  -- 11. Próxima fecha de preservación, a partir de la frecuencia del ítem.
  v_freq_dias := coalesce((regexp_match(coalesce(v_item.frecuencia, ''), '^\d+'))[1]::integer, 0);
  if v_freq_dias > 0 then
    v_proxima_fecha := to_char((v_fecha::date + (v_freq_dias || ' days')::interval), 'YYYY-MM-DD');
  else
    v_proxima_fecha := null;
  end if;

  -- 7. Crear la preservación asociada (mismo id que la ejecución, igual
  -- que hacía el código anterior — no se rediseña esa relación acá).
  insert into public.preservaciones (
    id, item_id, fecha, usuario, protocolos, observacion, ubicacion, proxima_fecha, created_at
  ) values (
    v_ejecucion_id, v_protocolo.item_id, v_fecha, p_usuario,
    array_to_string(v_codigos_actividades, ', '),
    coalesce(p_observacion, v_protocolo.observaciones, ''),
    v_item.ubicacion, v_proxima_fecha,
    to_char(v_now at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );

  -- 8. Crear o actualizar el programa de preservación del ítem.
  if v_proxima_fecha is not null then
    v_diff_days := (v_proxima_fecha::date - v_fecha::date);
    v_prog_status := case when v_diff_days < 0 then 'Vencido' when v_diff_days <= 7 then 'Próximo' else 'En Plazo' end;
  else
    v_prog_status := 'No aplica';
  end if;

  select exists(select 1 from public.programas_preservacion where item_id = v_protocolo.item_id) into v_prog_exists;
  if v_prog_exists then
    update public.programas_preservacion
      set ultima_fecha = v_fecha, proxima_fecha = v_proxima_fecha, estado = v_prog_status
      where item_id = v_protocolo.item_id;
  else
    insert into public.programas_preservacion (
      item_id, frecuencia_dias, tipo_resguardo, protocolos, ultima_fecha, proxima_fecha, estado, activo
    ) values (
      v_protocolo.item_id, v_freq_dias, '', array_to_string(v_codigos_actividades, ', '),
      v_fecha, v_proxima_fecha, v_prog_status, 1
    );
  end if;

  -- 6 + 10. Vincular la ejecución y marcar el protocolo FINALIZADO.
  update public.protocolos_preservacion
    set estado = 'FINALIZADO',
        ejecucion_id = v_ejecucion_id,
        observaciones = coalesce(p_observacion, observaciones),
        finalizado_en = v_now,
        updated_at = v_now,
        usuario_actualizacion = p_usuario
    where id = p_protocolo_id
    returning * into v_protocolo;

  -- 9. Historial de auditoría (append-only, nunca se borra).
  insert into public.protocolo_historial (protocolo_id, tipo_evento, usuario, fecha, hora)
  values (p_protocolo_id, 'FINALIZACION', p_usuario, v_fecha, v_hora);

  -- 12. Resultado completo.
  return jsonb_build_object(
    'protocolo', to_jsonb(v_protocolo),
    'ejecucion_id', v_ejecucion_id,
    'proxima_fecha', v_proxima_fecha,
    'estado_check', v_estado_check
  );
end;
$$;

revoke all on function public.finalizar_protocolo_preservacion(uuid, text, text) from public;
revoke all on function public.finalizar_protocolo_preservacion(uuid, text, text) from anon;
revoke all on function public.finalizar_protocolo_preservacion(uuid, text, text) from authenticated;
grant execute on function public.finalizar_protocolo_preservacion(uuid, text, text) to service_role;


-- ---------------------------------------------------------------------
-- 3. Idempotencia mínima del envío de correo
--
-- Se agrega una columna nueva (nullable, no toca filas existentes) y se
-- amplía el CHECK de `estado` para sumar 'ENVIANDO' (estado transitorio
-- que actúa como "reserva" mientras se genera el PDF y se llama a
-- Resend). Un índice único PARCIAL sobre `idempotency_key` — solo
-- activo mientras estado está en ENVIADO/ENVIANDO — es lo que de
-- verdad impide un envío duplicado: si dos peticiones calculan la
-- misma clave (mismo protocolo, misma versión de PDF base, mismos
-- destinatarios/cc) e intentan insertar la fila de reserva al mismo
-- tiempo, Postgres deja pasar solo una (23505 unique_violation en la
-- otra) — no se depende únicamente del flag `correoEnviando` del
-- frontend.
-- ---------------------------------------------------------------------
alter table public.protocolo_correo_historial
  add column if not exists idempotency_key text;

do $$
declare
  v_con text;
begin
  select conname into v_con
  from pg_constraint
  where conrelid = 'public.protocolo_correo_historial'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%estado%';
  if v_con is not null then
    execute format('alter table public.protocolo_correo_historial drop constraint %I', v_con);
  end if;
end $$;

alter table public.protocolo_correo_historial
  add constraint protocolo_correo_historial_estado_check
  check (estado in ('ENVIADO','PENDIENTE','ERROR','ENVIANDO'));

-- Único MIENTRAS está activo (ENVIADO o en curso ENVIANDO). Una fila en
-- ERROR no cuenta — así un reintento después de una falla real vuelve a
-- poder reservar la misma clave.
create unique index if not exists uq_protocolo_correo_idempotency_activo
  on public.protocolo_correo_historial (idempotency_key)
  where idempotency_key is not null and estado in ('ENVIADO','ENVIANDO');

create index if not exists idx_protocolo_correo_idempotency
  on public.protocolo_correo_historial (idempotency_key);


-- ---------------------------------------------------------------------
-- 4. Consultas de verificación (ejecutar después de aplicar este
-- archivo, para confirmar que quedó bien instalado)
-- ---------------------------------------------------------------------
-- select public.siguiente_id_ejecucion();  -- debe devolver algo como EJ-0001 (o el siguiente número real)
-- select proname, prosecdef from pg_proc where proname in ('finalizar_protocolo_preservacion','siguiente_id_ejecucion');  -- prosecdef debe ser 'f' (false = INVOKER) en ambas
-- select has_function_privilege('anon', 'public.finalizar_protocolo_preservacion(uuid,text,text)', 'execute');      -- debe ser false
-- select has_function_privilege('service_role', 'public.finalizar_protocolo_preservacion(uuid,text,text)', 'execute'); -- debe ser true
-- select column_name from information_schema.columns where table_name = 'protocolo_correo_historial' and column_name = 'idempotency_key'; -- debe existir
-- select indexname from pg_indexes where tablename = 'protocolo_correo_historial' and indexname like 'uq_protocolo_correo%'; -- debe existir


-- ---------------------------------------------------------------------
-- 5. Plan de rollback NO destructivo (solo si hiciera falta deshacer
-- puntualmente este archivo — no borra ninguna fila de datos reales;
-- las filas de ejecuciones/preservaciones/historial ya creadas por
-- finalizaciones reales quedan intactas):
-- ---------------------------------------------------------------------
-- drop index if exists public.idx_protocolo_correo_idempotency;
-- drop index if exists public.uq_protocolo_correo_idempotency_activo;
-- alter table public.protocolo_correo_historial drop constraint if exists protocolo_correo_historial_estado_check;
-- alter table public.protocolo_correo_historial add constraint protocolo_correo_historial_estado_check check (estado in ('ENVIADO','PENDIENTE','ERROR'));
-- alter table public.protocolo_correo_historial drop column if exists idempotency_key;
-- drop function if exists public.finalizar_protocolo_preservacion(uuid, text, text);
-- drop function if exists public.siguiente_id_ejecucion();
-- drop sequence if exists public.ejecucion_numero_seq;
-- (nota: revertir esto obliga a volver también app/api/protocolos/[id]/finalizar/route.js
-- y correo/route.js a su versión anterior en el mismo commit/revert de código)

/*
  Fase 3 del rediseno del Protocolo Digital de Preservacion: la
  calibracion vencida de un instrumento deja de ser solo un aviso
  visual en rojo (frontend) y pasa a bloquear la finalizacion del
  protocolo en el backend, salvo que un Administrador autorice el
  cierre explicitamente.

  NO se aplica sola: ejecutar manualmente en Supabase (SQL Editor)
  DESPUES de 2026_catalogo_maestro_preservacion.sql y de
  2026_sprint_maestro_protocolo_atomicidad.sql (esta migracion
  reemplaza la funcion finalizar_protocolo_preservacion creada ahi).

  Postgres identifica una funcion por nombre + tipos de parametros, asi
  que agregar un parametro nuevo con CREATE OR REPLACE crearia una
  segunda funcion sobrecargada en vez de reemplazar la anterior (y
  Supabase seguiria llamando a la version vieja de 3 parametros, sin
  el chequeo nuevo). Por eso se hace DROP explicito de la firma vieja
  antes de recrearla con el cuarto parametro.
*/

drop function if exists public.finalizar_protocolo_preservacion(uuid, text, text);

create or replace function public.finalizar_protocolo_preservacion(
  p_protocolo_id uuid,
  p_usuario text,
  p_observacion text default null,
  p_forzar_calibracion_vencida boolean default false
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
  v_instrumentos_vencidos integer;
  v_instrumentos_vencidos_nombres text;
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

  select * into v_protocolo
  from public.protocolos_preservacion
  where id = p_protocolo_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: protocolo % no existe', p_protocolo_id;
  end if;

  if v_protocolo.estado in ('FINALIZADO', 'APROBADO') then
    raise exception 'ALREADY_FINALIZED: el protocolo % ya está finalizado', v_protocolo.numero_protocolo;
  end if;

  -- `now()` es un instante UTC — sin convertir a la zona horaria de la
  -- bodega antes de extraer fecha/hora, `to_char` las formatea en UTC
  -- (el timezone de sesión de Supabase), quedando 3-4 horas adelantada
  -- respecto a la hora real en Chile (y a veces directamente un día
  -- después, cerca de la medianoche chilena).
  v_fecha := to_char(v_now at time zone 'America/Santiago', 'YYYY-MM-DD');
  v_hora := to_char(v_now at time zone 'America/Santiago', 'HH24:MI:SS');

  select count(*) into v_instrumentos_incompletos
  from public.protocolo_instrumentos
  where protocolo_id = p_protocolo_id
    and aplica = true
    and (instrumento is null or marca is null or serie is null);
  if v_instrumentos_incompletos > 0 then
    raise exception 'VALIDATION_FAILED: % instrumento(s) marcados "Aplica" sin datos completos (instrumento/marca/serie)', v_instrumentos_incompletos;
  end if;

  /*
    Instrumentos con calibracion vencida usados en el protocolo. No
    basta con el aviso visual del frontend: si alguno esta vencido y
    nadie forzo el cierre (p_forzar_calibracion_vencida), se bloquea
    la finalizacion completa. El unico rol habilitado para forzar es
    Administrador (ver PROTOCOLO_FORZAR_CALIBRACION_ROLES en
    lib/permissions.js) y esa verificacion de rol ocurre en la API
    antes de invocar esta funcion, nunca confiando en el body crudo.
  */
  select count(*), coalesce(string_agg(distinct coalesce(instrumento, 'Instrumento sin nombre'), ', '), '')
    into v_instrumentos_vencidos, v_instrumentos_vencidos_nombres
  from public.protocolo_instrumentos
  where protocolo_id = p_protocolo_id
    and aplica = true
    and fecha_vencimiento_calibracion is not null
    and fecha_vencimiento_calibracion < current_date;

  if v_instrumentos_vencidos > 0 and not p_forzar_calibracion_vencida then
    raise exception 'CALIBRACION_VENCIDA: % instrumento(s) con calibración vencida (%): requiere autorización de un Administrador para finalizar el protocolo', v_instrumentos_vencidos, v_instrumentos_vencidos_nombres;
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

  v_ejecucion_id := public.siguiente_id_ejecucion();
  v_actividades_json := to_jsonb(v_codigos_actividades)::text;

  insert into public.ejecuciones (
    id, "itemId", "descripcionOriginal", "tagOriginal", fecha, protocolo,
    actividades, turno, "estadoCheck", observaciones, vinculo, hint, "fotoCount"
  ) values (
    v_ejecucion_id, v_protocolo.item_id, '', '', v_fecha, null,
    v_actividades_json, '', v_estado_check,
    coalesce(p_observacion, v_protocolo.observaciones, ''),
    'Confirmado', v_protocolo.numero_protocolo, v_total_fotos
  );

  -- items.frecuencia guarda un NOMBRE ('MENSUAL', 'TRIMESTRAL'…), nunca
  -- un número — el regexp_match de un dígito inicial nunca hacía match
  -- contra un nombre, así que v_freq_dias quedaba siempre en 0 y la
  -- próxima fecha de preservación nunca se calculaba. Mismo mapeo que
  -- FRECUENCIAS en lib/constants.js (mantenerlos sincronizados).
  v_freq_dias := case upper(btrim(coalesce(v_item.frecuencia, '')))
    when 'SEMANAL' then 7
    when 'QUINCENAL' then 15
    when 'MENSUAL' then 30
    when 'BIMESTRAL' then 60
    when 'TRIMESTRAL' then 90
    when 'SEMESTRAL' then 180
    when 'ANUAL' then 365
    else 0
  end;
  if v_freq_dias > 0 then
    v_proxima_fecha := to_char((v_fecha::date + (v_freq_dias || ' days')::interval), 'YYYY-MM-DD');
  else
    v_proxima_fecha := null;
  end if;

  insert into public.preservaciones (
    id, item_id, fecha, usuario, protocolos, observacion, ubicacion, proxima_fecha, created_at
  ) values (
    v_ejecucion_id, v_protocolo.item_id, v_fecha, p_usuario,
    array_to_string(v_codigos_actividades, ', '),
    coalesce(p_observacion, v_protocolo.observaciones, ''),
    v_item.ubicacion, v_proxima_fecha,
    to_char(v_now at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );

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

  update public.protocolos_preservacion
    set estado = 'FINALIZADO',
        ejecucion_id = v_ejecucion_id,
        observaciones = coalesce(p_observacion, observaciones),
        finalizado_en = v_now,
        updated_at = v_now,
        usuario_actualizacion = p_usuario
    where id = p_protocolo_id
    returning * into v_protocolo;

  insert into public.protocolo_historial (protocolo_id, tipo_evento, usuario, fecha, hora)
  values (p_protocolo_id, 'FINALIZACION', p_usuario, v_fecha, v_hora);

  /*
    Deja rastro de auditoria explicito cuando se finalizo con
    instrumentos vencidos gracias a una autorizacion: quien lo autorizo
    (p_usuario, ya viene de un Administrador verificado por la API) y
    que instrumentos estaban vencidos en ese momento.
  */
  if v_instrumentos_vencidos > 0 and p_forzar_calibracion_vencida then
    insert into public.protocolo_historial (protocolo_id, tipo_evento, motivo, usuario, fecha, hora)
    values (p_protocolo_id, 'CALIBRACION_VENCIDA_AUTORIZADA', v_instrumentos_vencidos_nombres, p_usuario, v_fecha, v_hora);
  end if;

  return jsonb_build_object(
    'protocolo', to_jsonb(v_protocolo),
    'ejecucion_id', v_ejecucion_id,
    'proxima_fecha', v_proxima_fecha,
    'estado_check', v_estado_check
  );
end;
$$;

revoke all on function public.finalizar_protocolo_preservacion(uuid, text, text, boolean) from public;
revoke all on function public.finalizar_protocolo_preservacion(uuid, text, text, boolean) from anon;
revoke all on function public.finalizar_protocolo_preservacion(uuid, text, text, boolean) from authenticated;
grant execute on function public.finalizar_protocolo_preservacion(uuid, text, text, boolean) to service_role;

/*
  Consultas de verificacion (ejecutar despues de aplicar este archivo):

  select proname, pronargs from pg_proc where proname = 'finalizar_protocolo_preservacion';
  -- debe listar UNA sola fila con pronargs = 4 (la version vieja de 3 quedo eliminada por el DROP de arriba)
*/

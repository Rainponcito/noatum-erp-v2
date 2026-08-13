/*
  Guías a chequear — Fase 1: tablas + numeración + RLS + Realtime.

  Una "guía a chequear" es un documento (PDF o foto) de una guía de
  despacho que alguien sube a la plataforma para que OTRA persona la
  verifique de forma independiente, material por material, antes/aparte
  de que quede registrada como un despacho formal en el sistema. No
  depende de ningún despacho existente en `movimientos`.

  Flujo de estados:
    PENDIENTE   → recién subida, nadie la tomó todavía.
    EN_PROCESO  → alguien la tomó (tomada_por/tomada_en) y está
                  completando el checklist de materiales.
    FINALIZADO  → el chequeo quedó cerrado (finalizada_por/en).

  Roles: solo Admin y Operador pueden subir, tomar y finalizar guías
  (ver lib/permissions.js → GUIAS_DESPACHO_ROLES). Mismo criterio en
  las políticas de Realtime de más abajo.

  NO se aplica sola: ejecutar manualmente en Supabase (SQL Editor).
*/

-- ---------------------------------------------------------------------
-- 1. Numeración — misma técnica que recepcion_numero_seq/
-- protocolo_numero_seq (secuencia real de Postgres, atómica por diseño
-- ante llamadas concurrentes; nunca MAX()+1).
-- ---------------------------------------------------------------------
create sequence if not exists public.guia_numero_seq start 1;

create or replace function public.siguiente_codigo_guia()
returns text
language plpgsql
as $$
declare
  n bigint;
begin
  n := nextval('public.guia_numero_seq');
  return 'GD-' || lpad(n::text, 6, '0');
end;
$$;

revoke all on function public.siguiente_codigo_guia() from public, anon, authenticated;
grant execute on function public.siguiente_codigo_guia() to service_role;

-- ---------------------------------------------------------------------
-- 2. Cabecera de la guía a chequear
-- ---------------------------------------------------------------------
create table if not exists public.guias_despacho (
  id              uuid primary key default gen_random_uuid(),
  codigo          text not null unique default public.siguiente_codigo_guia(),
  nombre_archivo  text not null,
  object_key      text not null,        -- PDF/foto original en R2
  mime_type       text,
  estado          text not null default 'PENDIENTE'
                    check (estado in ('PENDIENTE', 'EN_PROCESO', 'FINALIZADO')),
  observaciones   text,
  subido_por      text not null,
  tomada_por      text,
  tomada_en       timestamptz,
  finalizada_por  text,
  finalizada_en   timestamptz,
  "fotoCount"     integer not null default 0,  -- evidencia general de la guía, ver /api/photos (tipo 'guia')
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists idx_guias_despacho_estado on public.guias_despacho (estado);
alter table public.guias_despacho enable row level security;

-- ---------------------------------------------------------------------
-- 3. Checklist de materiales del chequeo (se completa mientras la guía
-- está EN_PROCESO). "cumple" separado en 3 valores (no true/false) para
-- poder distinguir una fila que todavía no se marcó de una que sí se
-- revisó y no cumplió.
-- ---------------------------------------------------------------------
create table if not exists public.guia_chequeo_items (
  id                  uuid primary key default gen_random_uuid(),
  guia_id             uuid not null references public.guias_despacho(id) on delete cascade,
  descripcion         text not null,
  cantidad_esperada   numeric,
  cantidad_verificada numeric,
  cumple              text not null default 'SIN_MARCAR'
                        check (cumple in ('CUMPLE', 'NO_CUMPLE', 'SIN_MARCAR')),
  observacion         text,
  orden               integer not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists idx_guia_chequeo_items_guia on public.guia_chequeo_items (guia_id);
alter table public.guia_chequeo_items enable row level security;

-- Mantiene guias_despacho.updated_at al día cuando cambia el checklist,
-- para que la lista pueda ordenar/mostrar "última actividad" sin tener
-- que consultar la tabla hija aparte.
create or replace function public.tocar_guia_despacho()
returns trigger
language plpgsql
as $$
begin
  update public.guias_despacho set updated_at = now() where id = new.guia_id;
  return new;
end;
$$;

drop trigger if exists trg_tocar_guia_despacho on public.guia_chequeo_items;
create trigger trg_tocar_guia_despacho
  after insert or update on public.guia_chequeo_items
  for each row execute function public.tocar_guia_despacho();

-- ---------------------------------------------------------------------
-- 4. Configuración de destinatarios de WhatsApp — mismo criterio que
-- correo_configuracion: sin credenciales de Twilio configuradas
-- (TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_WHATSAPP_FROM), el envío
-- queda en estado "no configurado" en vez de romper la subida de la
-- guía (ver lib/whatsapp/twilio.js).
-- ---------------------------------------------------------------------
create table if not exists public.whatsapp_configuracion (
  id             integer generated always as identity primary key,
  destinatarios  text[] not null default '{}',  -- formato E.164, ej. +56912345678
  activo         boolean not null default true,
  updated_at     timestamptz not null default now()
);

insert into public.whatsapp_configuracion (destinatarios, activo)
select '{}', true
where not exists (select 1 from public.whatsapp_configuracion);

alter table public.whatsapp_configuracion enable row level security;

-- ---------------------------------------------------------------------
-- 4b. Suscripciones de notificaciones push del navegador (Web Push) —
-- alternativa práctica a WhatsApp: sin cuenta externa ni aprobación de
-- Meta, cada persona que quiera avisos activa el permiso una vez desde
-- "Guías a chequear" (ver components/business/GuiasDespachoView.jsx) y
-- su suscripción queda acá. Sin VAPID_PRIVATE_KEY/NEXT_PUBLIC_VAPID_
-- PUBLIC_KEY configuradas, el envío queda en estado "no configurado" en
-- vez de romper la subida de la guía (ver lib/push/webpush.js).
-- ---------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id          integer generated always as identity primary key,
  username    text not null,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_username on public.push_subscriptions (username);
alter table public.push_subscriptions enable row level security;

-- ---------------------------------------------------------------------
-- 5. Realtime (Postgres Changes) — mismo patrón "bring your own auth"
-- que 2026_realtime_protocolos_preservacion.sql. Solo Admin/Operador
-- pueden ver cambios de estas 2 tablas.
-- ---------------------------------------------------------------------
drop policy if exists "realtime_select_guias_despacho" on public.guias_despacho;
create policy "realtime_select_guias_despacho"
  on public.guias_despacho for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'operador'));

drop policy if exists "realtime_select_guia_chequeo_items" on public.guia_chequeo_items;
create policy "realtime_select_guia_chequeo_items"
  on public.guia_chequeo_items for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'app_role') in ('admin', 'operador'));

do $$
declare
  tabla text;
begin
  foreach tabla in array array['guias_despacho', 'guia_chequeo_items']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = tabla
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tabla);
    end if;
  end loop;
end $$;

/*
  Verificación (ejecutar después de aplicar este archivo):

  select nextval('guia_numero_seq'); -- debe dar 1 (o el siguiente real)

  select policyname, tablename from pg_policies
  where tablename in ('guias_despacho','guia_chequeo_items');
  -- debe listar las 2 políticas realtime_select_*

  select tablename from pg_publication_tables where pubname = 'supabase_realtime';
  -- debe incluir guias_despacho y guia_chequeo_items

  select * from whatsapp_configuracion; -- debe existir 1 fila (destinatarios vacío)

  select * from push_subscriptions; -- vacío hasta que alguien active los avisos
*/

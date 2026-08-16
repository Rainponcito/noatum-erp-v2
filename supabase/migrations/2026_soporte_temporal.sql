-- Acceso temporal tipo Soporte — a pedido de un usuario: poder prestarle a
-- alguien el rol Soporte (acceso absoluto) por un tiempo elegido, que
-- venza solo sin que nadie tenga que acordarse de sacárselo, y que
-- cualquiera pueda pedir ese acceso (no solo que Soporte lo empuje).
-- NO aplicada automáticamente: ejecutar manualmente en Supabase (SQL
-- Editor). Sin esta tabla, requireRole() sigue funcionando exactamente
-- igual que antes (la consulta a esta tabla se ignora si falla — ver el
-- comentario correspondiente en lib/auth/requireRole.js).
--
-- Un renglón = un ciclo de vida completo: nace en SOLICITADO (si alguien
-- lo pidió) o directo en ACTIVO (si Soporte lo otorgó sin que se lo
-- pidieran), y termina en EXPIRADO/RECHAZADO/REVOCADO — nunca se borra,
-- queda como historial de quién tuvo acceso elevado y cuándo.
create table if not exists public.soporte_temporal (
  id             uuid primary key default gen_random_uuid(),
  username       text not null,                    -- a quién afecta (login, en minúsculas)
  estado         text not null default 'SOLICITADO', -- SOLICITADO | ACTIVO | EXPIRADO | RECHAZADO | REVOCADO
  motivo         text,                              -- por qué lo pidió (opcional, texto libre)
  minutos        integer,                           -- duración elegida al otorgar
  solicitado_en  timestamptz not null default now(),
  resuelto_por   text,                              -- username de Soporte que aprobó/rechazó/otorgó/revocó
  resuelto_en    timestamptz,
  expira_en      timestamptz,                       -- solo tiene sentido mientras estado = 'ACTIVO'
  aviso_enviado  boolean not null default false,     -- push de "se te acaba el tiempo" ya mandado (evita duplicados)
  created_at     timestamptz not null default now()
);

-- Una persona no puede tener dos solicitudes pendientes ni dos grants
-- activos al mismo tiempo (la API igual lo valida antes de insertar, este
-- índice es el respaldo a nivel de base).
create unique index if not exists soporte_temporal_solicitado_unico
  on public.soporte_temporal (username)
  where estado = 'SOLICITADO';
create unique index if not exists soporte_temporal_activo_unico
  on public.soporte_temporal (username)
  where estado = 'ACTIVO';

create index if not exists soporte_temporal_username_idx on public.soporte_temporal (username);
create index if not exists soporte_temporal_estado_idx on public.soporte_temporal (estado);

alter table public.soporte_temporal enable row level security;
-- Sin policies a propósito: mismo criterio que el resto de la base — solo
-- se accede vía service_role desde el backend (ver lib/supabase/server.js),
-- nunca desde el cliente con la clave anon.

comment on table public.soporte_temporal is
  'Ciclo de vida de un acceso temporal tipo Soporte: SOLICITADO (alguien lo pidió) -> ACTIVO (Soporte lo aprobó/otorgó, con expira_en) -> EXPIRADO/REVOCADO, o SOLICITADO -> RECHAZADO. requireRole() trata como Soporte a cualquiera con un renglón ACTIVO cuyo expira_en no haya pasado.';

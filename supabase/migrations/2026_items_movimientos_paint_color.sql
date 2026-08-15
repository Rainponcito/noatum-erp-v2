-- Persiste el color del "bote de pintura" de Materiales/Recepciones/
-- Despachos/Preservación en la base, en vez de vivir solo en memoria del
-- navegador (useState local, se perdía al recargar y nunca lo veían otros
-- dispositivos — ver PaintBucketButton.jsx). Con esta columna, pintar una
-- fila queda igual que editar cualquier otro campo del item/movimiento:
-- se guarda en la base y llega a todos los dispositivos conectados por el
-- mismo canal de Realtime que ya sincroniza items/movimientos (ver
-- lib/hooks/useRealtimeSync.js) — no hace falta agregar nada a
-- REFRESH_TABLES porque items/movimientos ya son las tablas de merge
-- directo.
alter table public.items add column if not exists "paintColor" text;
alter table public.movimientos add column if not exists "paintColor" text;

comment on column public.items."paintColor" is 'Color del bote de pintura (ver lib/constants.js PAINT_PALETTE) — null = sin pintar. Puramente visual, no afecta ninguna lógica de negocio.';
comment on column public.movimientos."paintColor" is 'Color del bote de pintura (ver lib/constants.js PAINT_PALETTE) — null = sin pintar. Puramente visual, no afecta ninguna lógica de negocio.';

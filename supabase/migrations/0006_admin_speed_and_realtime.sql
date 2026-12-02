-- crackers.org.in — Faster admin queues + live updates on the payments screen.
-- Run once, after 0005. Safe to re-run.

begin;

-- Indexes for the screens admins keep open all day
create index if not exists orders_status_submitted_idx on orders (status, payment_submitted_at);
create index if not exists orders_status_created_idx on orders (status, created_at desc);
create index if not exists orders_confirmed_idx on orders (confirmed_at desc) where confirmed_at is not null;
create index if not exists orders_utr_idx on orders (utr) where utr is not null;
create index if not exists orders_phone_idx on orders (ship_phone);
create index if not exists sub_orders_status_idx on sub_orders (status, created_at);
create index if not exists sub_orders_dispatched_idx on sub_orders (dispatched_at) where status = 'dispatched';
create index if not exists sub_orders_delivered_idx on sub_orders (delivered_at) where status = 'delivered';
create index if not exists notifications_status_idx on notifications (status, id);
create index if not exists refunds_status_idx on refunds (status, created_at);
create index if not exists sellers_status_idx on sellers (status, created_at);
create index if not exists payouts_status_idx on payouts (status, created_at);

-- Live updates: the payments screen listens for changes to orders.
-- Realtime respects row level security, so only admins (and each customer for their own orders) receive rows.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders') then
    execute 'alter publication supabase_realtime add table public.orders';
  end if;
end $$;

commit;

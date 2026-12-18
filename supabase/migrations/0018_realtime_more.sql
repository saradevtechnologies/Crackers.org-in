-- 0018: live updates without reloading.
-- Adds the tables behind order progress, shop approval, refunds and payouts to Supabase Realtime
-- (orders was added in 0006). Realtime applies each table's RLS, so a customer only hears about their
-- own orders, a seller about their own shop, and admins about everything. Safe to run more than once.

do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then return; end if;
  foreach t in array array['orders', 'sub_orders', 'sellers', 'refunds', 'payouts'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

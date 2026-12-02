-- crackers.org.in — Admin tools: owner/staff admins, activity log, refunds, invoices, commission and weekly payouts.
-- Run once, after 0003, in the Supabase SQL editor. Runs in one transaction.

begin;

-- =====================================================================
-- 1. Owner / staff admins
-- =====================================================================
alter table profiles add column admin_level text check (admin_level in ('owner', 'staff'));
-- Everyone who is an admin today becomes an owner.
update profiles set admin_level = 'owner' where role = 'admin';
-- admin_level is not in the user-updatable column grant (full_name, phone), so users can't change it.

create or replace function is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin' and admin_level = 'owner');
$$;

-- Owners only. p_level: 'owner' | 'staff' | null (remove admin access).
create or replace function admin_set_admin(p_user_id uuid, p_level text) returns void
language plpgsql security definer set search_path = public as $$
declare v_owners int;
begin
  if not is_owner() then raise exception 'Only an owner can change admins'; end if;
  if p_level is not null and p_level not in ('owner', 'staff') then raise exception 'Unknown admin level'; end if;
  select count(*) into v_owners from profiles where role = 'admin' and admin_level = 'owner' and id <> p_user_id;
  if v_owners = 0 and coalesce(p_level, '') <> 'owner' then
    raise exception 'Keep at least one owner. Make someone else an owner first.';
  end if;
  if p_level is null then
    update profiles
       set role = case when exists (select 1 from sellers where user_id = p_user_id) then 'seller'::user_role else 'customer'::user_role end,
           admin_level = null
     where id = p_user_id;
  else
    update profiles set role = 'admin', admin_level = p_level where id = p_user_id;
  end if;
  perform log_activity('admin.set_level', 'user', p_user_id::text, jsonb_build_object('level', p_level));
end $$;

-- =====================================================================
-- 2. Activity log
-- =====================================================================
create table admin_activity (
  id bigserial primary key,
  actor_id uuid references profiles(id) on delete set null,
  action text not null,                 -- e.g. 'payment.confirm', 'seller.approve'
  target_type text,                     -- 'order', 'seller', 'payout', ...
  target_id text,
  details jsonb,
  created_at timestamptz not null default now()
);
create index admin_activity_created_idx on admin_activity (created_at desc);

-- Records who did what. Callable by admins only (server actions and the functions below use it).
create or replace function log_activity(p_action text, p_target_type text, p_target_id text, p_details jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  insert into admin_activity (actor_id, action, target_type, target_id, details)
  values (auth.uid(), p_action, p_target_type, p_target_id, p_details);
end $$;

-- =====================================================================
-- 3. Settings for commission and "late" thresholds
-- =====================================================================
insert into app_settings (key, value, scope) values
  ('commission_percent', '0'::jsonb, 'admin'),
  ('late_dispatch_days', '2'::jsonb, 'admin'),
  ('late_delivery_days', '10'::jsonb, 'admin')
on conflict (key) do nothing;

-- Only owners change settings now (staff can still read them).
drop policy if exists settings_admin_insert on app_settings;
drop policy if exists settings_admin_update on app_settings;
create policy settings_owner_insert on app_settings for insert with check (is_owner());
create policy settings_owner_update on app_settings for update using (is_owner()) with check (is_owner());

-- =====================================================================
-- 4. Sellers: commission override and payout account
-- =====================================================================
alter table sellers
  add column commission_percent numeric(5,2) check (commission_percent is null or (commission_percent >= 0 and commission_percent <= 100)),
  add column payout_account_name text,
  add column payout_account_number text,
  add column payout_ifsc text;
-- Sellers may edit their own payout account (not their commission).
grant update (payout_account_name, payout_account_number, payout_ifsc) on sellers to authenticated;

create or replace function admin_set_seller_commission(p_seller_id uuid, p_percent numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_owner() then raise exception 'Only an owner can change commission'; end if;
  if p_percent is not null and (p_percent < 0 or p_percent > 100) then raise exception 'Commission must be between 0 and 100'; end if;
  update sellers set commission_percent = p_percent where id = p_seller_id;
  perform log_activity('seller.commission', 'seller', p_seller_id::text, jsonb_build_object('percent', p_percent));
end $$;

-- Commission is fixed when the order is placed, so later changes never rewrite old orders.
alter table sub_orders add column commission_percent numeric(5,2) not null default 0;

create or replace function set_sub_order_commission() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select coalesce(s.commission_percent,
                  (select (value #>> '{}')::numeric from app_settings where key = 'commission_percent'), 0)
    into new.commission_percent
    from sellers s where s.id = new.seller_id;
  new.commission_percent := coalesce(new.commission_percent, 0);
  return new;
end $$;
create trigger sub_orders_commission before insert on sub_orders
for each row execute function set_sub_order_commission();

-- Lets the "add seller" action reuse an existing phone login instead of creating a second one. Service role only.
create or replace function find_user_by_phone(p_phone text) returns uuid
language sql stable security definer set search_path = public, auth as $$
  select id from auth.users
   where regexp_replace(coalesce(phone, ''), '\D', '', 'g') = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')
     and coalesce(phone, '') <> ''
   order by created_at limit 1;
$$;

-- =====================================================================
-- 5. Seller status changes now WhatsApp the seller and are logged
-- =====================================================================
create or replace function admin_set_seller_status(p_seller_id uuid, p_status seller_status, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare s sellers;
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  update sellers set status = p_status, admin_note = p_note where id = p_seller_id returning * into s;
  if s.id is null then raise exception 'Seller not found'; end if;
  perform log_activity('seller.' || p_status::text, 'seller', p_seller_id::text, jsonb_build_object('note', p_note));
  perform queue_message(s.contact_phone, s.company_name,
    case p_status
      when 'approved' then 'your shop ' || s.shop_id || ' is approved on crackers.org.in. Log in and add your products: ' || site_url() || '/seller'
      when 'rejected' then 'your shop registration was not approved: ' || coalesce(p_note, 'no reason given') || '. Fix it and contact support.'
      when 'suspended' then 'your shop ' || s.shop_id || ' is paused: ' || coalesce(p_note, 'contact support') || '.'
      else 'your shop status changed to ' || p_status::text || '.'
    end);
end $$;

-- =====================================================================
-- 6. Invoices (one per shop per order, issued when payment is confirmed)
-- =====================================================================
create table invoice_counters (
  seller_id uuid not null references sellers(id) on delete cascade,
  fy text not null,                     -- '2026-27'
  last int not null default 0,
  primary key (seller_id, fy)
);

create table invoices (
  id uuid primary key default gen_random_uuid(),
  sub_order_id uuid not null unique references sub_orders(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  seller_id uuid not null references sellers(id),
  invoice_no text not null unique,      -- <shop id>/<FY>/<0001>
  issued_at timestamptz not null default now(),
  -- Snapshot so the invoice never changes after it is issued
  seller_name text not null,
  seller_gstin text not null,
  seller_address text not null,
  buyer_name text not null,
  buyer_address text not null,
  buyer_gstin text,
  items jsonb not null,                 -- [{name, qty, price}]
  total numeric(12,2) not null
);
create index invoices_order_idx on invoices (order_id);

create or replace function india_fy(p_at timestamptz default now()) returns text
language sql stable as $$
  select case when extract(month from (p_at at time zone 'Asia/Kolkata')) >= 4
              then extract(year from (p_at at time zone 'Asia/Kolkata'))::int || '-' || lpad(((extract(year from (p_at at time zone 'Asia/Kolkata'))::int + 1) % 100)::text, 2, '0')
              else (extract(year from (p_at at time zone 'Asia/Kolkata'))::int - 1) || '-' || lpad((extract(year from (p_at at time zone 'Asia/Kolkata'))::int % 100)::text, 2, '0')
         end;
$$;

create or replace function issue_invoices(p_order_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare o orders; so record; v_fy text := india_fy(); v_n int; v_count int := 0;
begin
  select * into o from orders where id = p_order_id;
  if o.id is null then return 0; end if;
  for so in
    select s.*, se.shop_id as se_shop, se.company_name, se.gst_number, se.address
      from sub_orders s join sellers se on se.id = s.seller_id
     where s.order_id = p_order_id and s.status <> 'cancelled'
       and not exists (select 1 from invoices i where i.sub_order_id = s.id)
  loop
    insert into invoice_counters (seller_id, fy, last) values (so.seller_id, v_fy, 1)
    on conflict (seller_id, fy) do update set last = invoice_counters.last + 1
    returning last into v_n;
    insert into invoices (sub_order_id, order_id, seller_id, invoice_no, seller_name, seller_gstin, seller_address,
                          buyer_name, buyer_address, buyer_gstin, items, total)
    values (so.id, o.id, so.seller_id, so.se_shop || '/' || v_fy || '/' || lpad(v_n::text, 4, '0'),
            so.company_name, so.gst_number, so.address,
            coalesce(o.buyer_shop_name, o.ship_name),
            o.ship_address || ', ' || o.ship_city || ', ' || o.ship_state || ' ' || o.ship_pincode,
            o.buyer_gstin,
            (select jsonb_agg(jsonb_build_object('name', i.name, 'qty', i.qty, 'price', i.price) order by i.id)
               from order_items i where i.sub_order_id = so.id),
            so.subtotal);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- Confirming a payment now also issues invoices, logs who did it, and sends the invoice link.
create or replace function admin_confirm_payment(p_order_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  update orders set status = 'confirmed', confirmed_at = now()
  where id = p_order_id and status in ('payment_pending', 'payment_submitted');
  if not found then raise exception 'Order is not waiting for payment'; end if;
  update sub_orders set status = 'confirmed' where order_id = p_order_id and status = 'awaiting_payment';
  insert into order_events (order_id, status, note) values (p_order_id, 'confirmed', 'Payment verified');
  perform issue_invoices(p_order_id);
  perform log_activity('payment.confirm', 'order', p_order_id::text);
  perform queue_notification(p_order_id, 'payment received. Your order is confirmed and sent to the shops for packing. Invoices: ' ||
          site_url() || '/orders/' || p_order_id);
end $$;

create or replace function admin_reject_payment(p_order_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  update orders set status = 'rejected', admin_note = p_reason
  where id = p_order_id and status in ('payment_pending', 'payment_submitted');
  if not found then raise exception 'Order is not waiting for payment'; end if;
  update sub_orders set status = 'cancelled', cancel_reason = p_reason where order_id = p_order_id;
  insert into order_events (order_id, status, note) values (p_order_id, 'rejected', p_reason);
  perform log_activity('payment.reject', 'order', p_order_id::text, jsonb_build_object('reason', p_reason));
  perform queue_notification(p_order_id, 'we could not verify your payment (' || coalesce(p_reason, 'no reason given') || '). Please contact support.');
end $$;

-- =====================================================================
-- 7. Refunds (a shop cancels its part after the customer has paid)
-- =====================================================================
create table refunds (
  id uuid primary key default gen_random_uuid(),
  sub_order_id uuid not null unique references sub_orders(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  amount numeric(12,2) not null,
  reason text,
  status text not null default 'pending' check (status in ('pending', 'refunded')),
  reference text,
  refunded_at timestamptz,
  refunded_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

create or replace function sub_order_refund() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status in ('confirmed', 'packed', 'dispatched') then
    insert into refunds (sub_order_id, order_id, amount, reason)
    values (new.id, new.order_id, new.subtotal, new.cancel_reason)
    on conflict (sub_order_id) do nothing;
  end if;
  return new;
end $$;
create trigger sub_orders_refund after update of status on sub_orders
for each row execute function sub_order_refund();

create or replace function admin_mark_refunded(p_id uuid, p_reference text) returns void
language plpgsql security definer set search_path = public as $$
declare r refunds;
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  if coalesce(trim(p_reference), '') = '' then raise exception 'Enter the refund UTR / reference'; end if;
  update refunds set status = 'refunded', reference = trim(p_reference), refunded_at = now(), refunded_by = auth.uid()
   where id = p_id and status = 'pending' returning * into r;
  if r.id is null then raise exception 'This refund is already done'; end if;
  perform log_activity('refund.done', 'refund', p_id::text, jsonb_build_object('amount', r.amount, 'reference', r.reference));
  perform queue_notification(r.order_id, 'we refunded ' || format_inr(r.amount) || ' (ref ' || r.reference || ').');
end $$;

-- =====================================================================
-- 8. Weekly payouts to sellers
-- =====================================================================
create table payouts (
  id uuid primary key default gen_random_uuid(),
  payout_no text not null unique default ('PAY-' || to_char(now() at time zone 'Asia/Kolkata', 'YYMMDD') || '-' || substr(gen_random_uuid()::text, 1, 4)),
  seller_id uuid not null references sellers(id),
  period_end timestamptz not null,
  gross numeric(12,2) not null default 0,
  commission numeric(12,2) not null default 0,
  net numeric(12,2) not null default 0,
  status text not null default 'pending' check (status in ('pending', 'paid')),
  utr text,
  paid_at timestamptz,
  paid_by uuid references profiles(id),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index payouts_seller_idx on payouts (seller_id, created_at desc);

create table payout_items (
  payout_id uuid not null references payouts(id) on delete cascade,
  sub_order_id uuid not null unique references sub_orders(id),
  gross numeric(12,2) not null,
  commission_percent numeric(5,2) not null,
  commission numeric(12,2) not null,
  net numeric(12,2) not null,
  primary key (payout_id, sub_order_id)
);

-- What each shop is owed: dispatched or delivered parts that aren't in a payout yet.
-- security_invoker: callers only see what RLS lets them see (owners/admins see all sub-orders).
create or replace view payable_sub_orders with (security_invoker = true) as
  select s.id as sub_order_id, s.seller_id, s.order_id, s.shop_id, s.subtotal as gross, s.commission_percent,
         round(s.subtotal * s.commission_percent / 100, 2) as commission,
         s.subtotal - round(s.subtotal * s.commission_percent / 100, 2) as net,
         s.dispatched_at, s.status
    from sub_orders s
   where s.status in ('dispatched', 'delivered')
     and not exists (select 1 from payout_items pi where pi.sub_order_id = s.id);
revoke all on payable_sub_orders from anon;

-- Owner: everything owed up to p_until → one pending payout per shop. Returns how many payouts were created.
create or replace function admin_create_payouts(p_until timestamptz default now()) returns int
language plpgsql security definer set search_path = public as $$
declare v_seller uuid; v_payout uuid; v_count int := 0;
begin
  if not is_owner() then raise exception 'Only an owner can create payouts'; end if;
  for v_seller in
    select distinct seller_id from payable_sub_orders where dispatched_at <= p_until
  loop
    insert into payouts (seller_id, period_end, created_by) values (v_seller, p_until, auth.uid()) returning id into v_payout;
    insert into payout_items (payout_id, sub_order_id, gross, commission_percent, commission, net)
    select v_payout, sub_order_id, gross, commission_percent, commission, net
      from payable_sub_orders where seller_id = v_seller and dispatched_at <= p_until;
    update payouts p set gross = t.g, commission = t.c, net = t.n
      from (select sum(gross) g, sum(commission) c, sum(net) n from payout_items where payout_id = v_payout) t
     where p.id = v_payout;
    v_count := v_count + 1;
  end loop;
  perform log_activity('payout.create', 'payout', null, jsonb_build_object('count', v_count, 'until', p_until));
  return v_count;
end $$;

create or replace function admin_mark_payout_paid(p_id uuid, p_utr text) returns void
language plpgsql security definer set search_path = public as $$
declare p payouts; s sellers;
begin
  if not is_owner() then raise exception 'Only an owner can mark payouts paid'; end if;
  if coalesce(trim(p_utr), '') = '' then raise exception 'Enter the UTR / reference of your transfer'; end if;
  update payouts set status = 'paid', utr = upper(trim(p_utr)), paid_at = now(), paid_by = auth.uid()
   where id = p_id and status = 'pending' returning * into p;
  if p.id is null then raise exception 'This payout is already paid'; end if;
  select * into s from sellers where id = p.seller_id;
  perform log_activity('payout.paid', 'payout', p_id::text, jsonb_build_object('net', p.net, 'utr', p.utr));
  perform queue_message(s.contact_phone, s.company_name,
    'we sent your payout ' || p.payout_no || ' of ' || format_inr(p.net) || ' (sales ' || format_inr(p.gross) ||
    ' minus commission ' || format_inr(p.commission) || '). UTR ' || p.utr || '.');
end $$;

-- Undo a pending payout (its orders become payable again).
create or replace function admin_delete_payout(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_owner() then raise exception 'Only an owner can delete payouts'; end if;
  delete from payouts where id = p_id and status = 'pending';
  if not found then raise exception 'Only unpaid payouts can be deleted'; end if;
  perform log_activity('payout.delete', 'payout', p_id::text);
end $$;

-- =====================================================================
-- 9. Row level security
-- =====================================================================
alter table admin_activity enable row level security;
alter table invoice_counters enable row level security;
alter table invoices enable row level security;
alter table refunds enable row level security;
alter table payouts enable row level security;
alter table payout_items enable row level security;

create policy activity_owner_read on admin_activity for select using (is_owner());

create policy invoices_read on invoices for select using (
  is_admin()
  or seller_id = my_seller_id()
  or exists (select 1 from orders o where o.id = order_id and o.customer_id = auth.uid())
);

create policy refunds_admin_read on refunds for select using (is_admin());

create policy payouts_read on payouts for select using (is_owner() or seller_id = my_seller_id());
create policy payout_items_read on payout_items for select using (
  exists (select 1 from payouts p where p.id = payout_id and (is_owner() or p.seller_id = my_seller_id()))
);

-- All writes go through the functions above.
revoke insert, update, delete on admin_activity, invoice_counters, invoices, refunds, payouts, payout_items from anon, authenticated;
revoke all on invoice_counters from anon, authenticated;

revoke execute on function issue_invoices(uuid) from public, anon, authenticated;
revoke execute on function find_user_by_phone(text) from public, anon, authenticated;
revoke execute on function log_activity(text, text, text, jsonb) from public, anon;
revoke execute on function admin_set_admin(uuid, text) from public, anon;
revoke execute on function admin_set_seller_commission(uuid, numeric) from public, anon;
revoke execute on function admin_create_payouts(timestamptz) from public, anon;
revoke execute on function admin_mark_payout_paid(uuid, text) from public, anon;
revoke execute on function admin_delete_payout(uuid) from public, anon;
revoke execute on function admin_mark_refunded(uuid, text) from public, anon;

commit;

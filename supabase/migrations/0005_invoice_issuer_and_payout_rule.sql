-- crackers.org.in — Invoices in the platform's name; payouts only after delivery.
-- Run once, after 0004. Runs in one transaction.

begin;

-- =====================================================================
-- 1. Payouts: a shop's part is payable only once it is DELIVERED
-- =====================================================================
drop view if exists payable_sub_orders;
create view payable_sub_orders with (security_invoker = true) as
  select s.id as sub_order_id, s.seller_id, s.order_id, s.shop_id, s.subtotal as gross, s.commission_percent,
         round(s.subtotal * s.commission_percent / 100, 2) as commission,
         s.subtotal - round(s.subtotal * s.commission_percent / 100, 2) as net,
         s.delivered_at, s.status
    from sub_orders s
   where s.status = 'delivered'
     and not exists (select 1 from payout_items pi where pi.sub_order_id = s.id);
revoke all on payable_sub_orders from anon;

-- Owner, once a week: everything delivered up to p_until → one pending payout per shop.
create or replace function admin_create_payouts(p_until timestamptz default now()) returns int
language plpgsql security definer set search_path = public as $$
declare v_seller uuid; v_payout uuid; v_count int := 0;
begin
  if not is_owner() then raise exception 'Only an owner can create payouts'; end if;
  for v_seller in
    select distinct seller_id from payable_sub_orders where delivered_at <= p_until
  loop
    insert into payouts (seller_id, period_end, created_by) values (v_seller, p_until, auth.uid()) returning id into v_payout;
    insert into payout_items (payout_id, sub_order_id, gross, commission_percent, commission, net)
    select v_payout, sub_order_id, gross, commission_percent, commission, net
      from payable_sub_orders where seller_id = v_seller and delivered_at <= p_until;
    update payouts p set gross = t.g, commission = t.c, net = t.n
      from (select sum(gross) g, sum(commission) c, sum(net) n from payout_items where payout_id = v_payout) t
     where p.id = v_payout;
    v_count := v_count + 1;
  end loop;
  perform log_activity('payout.create', 'payout', null, jsonb_build_object('count', v_count, 'until', p_until));
  return v_count;
end $$;

-- =====================================================================
-- 2. Invoices are issued by crackers.org.in, not by the seller
-- =====================================================================
-- Business details printed on every invoice. Owners edit them in Admin → Settings.
insert into app_settings (key, value, scope) values
  ('invoice_business', '{"name":"crackers.org.in","gstin":"","address":"","phone":"","email":"","prefix":"CRK"}'::jsonb, 'admin')
on conflict (key) do nothing;

alter table invoices rename column seller_name to issuer_name;
alter table invoices rename column seller_gstin to issuer_gstin;
alter table invoices rename column seller_address to issuer_address;
alter table invoices alter column issuer_gstin drop not null;
alter table invoices add column shop_id text;   -- the supplying shop, shown by ID only
update invoices i set shop_id = s.shop_id from sub_orders s where s.id = i.sub_order_id;

-- One running number for the whole platform per financial year: CRK/2026-27/00001
create table invoice_seq (
  fy text primary key,
  last int not null default 0
);
alter table invoice_seq enable row level security;
revoke all on invoice_seq from anon, authenticated;

create or replace function issue_invoices(p_order_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  o orders; so record; v_fy text := india_fy(); v_n int; v_count int := 0;
  b jsonb := coalesce((select value from app_settings where key = 'invoice_business'), '{}'::jsonb);
  v_prefix text := coalesce(nullif(trim(b->>'prefix'), ''), 'CRK');
begin
  select * into o from orders where id = p_order_id;
  if o.id is null then return 0; end if;
  for so in
    select s.* from sub_orders s
     where s.order_id = p_order_id and s.status <> 'cancelled'
       and not exists (select 1 from invoices i where i.sub_order_id = s.id)
     order by s.shop_id
  loop
    insert into invoice_seq (fy, last) values (v_fy, 1)
    on conflict (fy) do update set last = invoice_seq.last + 1
    returning last into v_n;
    insert into invoices (sub_order_id, order_id, seller_id, shop_id, invoice_no, issuer_name, issuer_gstin, issuer_address,
                          buyer_name, buyer_address, buyer_gstin, items, total)
    values (so.id, o.id, so.seller_id, so.shop_id, v_prefix || '/' || v_fy || '/' || lpad(v_n::text, 5, '0'),
            coalesce(nullif(trim(b->>'name'), ''), 'crackers.org.in'),
            nullif(trim(b->>'gstin'), ''),
            concat_ws(' · ', nullif(trim(b->>'address'), ''), nullif(trim(b->>'phone'), ''), nullif(trim(b->>'email'), '')),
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
revoke execute on function issue_invoices(uuid) from public, anon, authenticated;

-- The per-seller counters from 0004 are no longer used.
drop table if exists invoice_counters;

commit;

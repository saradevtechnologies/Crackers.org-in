-- 0012: order details on WhatsApp, the customer's choice, delivery status and the WhatsApp health check.
-- Run after 0011. Safe to re-run.

-- The customer's choice: null = never asked (updates are sent, as before), true = yes, false = no.
alter table profiles add column if not exists whatsapp_opt_in boolean;
grant update (whatsapp_opt_in) on profiles to authenticated;

-- What happened to each message after it left us.
alter table notifications add column if not exists kind text not null default 'update';
alter table notifications add column if not exists wa_message_id text;
alter table notifications add column if not exists attempts int not null default 0;
alter table notifications add column if not exists claimed_at timestamptz;
alter table notifications add column if not exists delivered_at timestamptz;
alter table notifications add column if not exists read_at timestamptz;
alter table notifications drop constraint if exists notifications_status_check;
alter table notifications add constraint notifications_status_check check (status in ('queued', 'sending', 'sent', 'failed'));
create unique index if not exists notifications_wa_id_idx on notifications (wa_message_id);
create index if not exists notifications_order_kind_idx on notifications (order_id, kind);

-- Result of the last health check (one row).
create table if not exists whatsapp_health (
  id int primary key default 1 check (id = 1),
  ok boolean,                          -- null = not checked yet
  checks jsonb not null default '[]'::jsonb,
  checked_at timestamptz,
  last_webhook_at timestamptz,
  manual_test_ok boolean,              -- manual mode: "did the test arrive?"
  manual_test_at timestamptz
);
insert into whatsapp_health (id) values (1) on conflict (id) do nothing;
alter table whatsapp_health enable row level security;
revoke all on whatsapp_health from anon, authenticated;
grant select on whatsapp_health to authenticated;
drop policy if exists whatsapp_health_admin on whatsapp_health;
create policy whatsapp_health_admin on whatsapp_health for select using (is_admin());

-- Order updates respect the customer's choice.
create or replace function queue_notification(p_order_id uuid, p_text text) returns void
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_order_id;
  if o.id is null then return; end if;
  if exists (select 1 from profiles where id = o.customer_id and whatsapp_opt_in is false) then return; end if;
  perform queue_message(o.ship_phone, o.ship_name, p_text, o.id);
end $$;
revoke execute on function queue_notification(uuid, text) from public, anon, authenticated;

-- "Sparkler box × 2; Rocket × 5; +3 more items"
create or replace function order_items_text(p_order_id uuid, p_sub_id uuid default null, p_sep text default '; ') returns text
language sql stable security definer set search_path = public as $$
  with i as (
    select it.name || ' × ' || it.qty as line, row_number() over (order by it.id) as n, count(*) over () as total
      from order_items it join sub_orders s on s.id = it.sub_order_id
     where s.order_id = p_order_id and (p_sub_id is null or s.id = p_sub_id) and s.status <> 'cancelled'
  )
  select coalesce(string_agg(line, p_sep order by n), '')
         || case when max(total) > 12 then p_sep || '+' || (max(total) - 12) || ' more items' else '' end
    from i where n <= 12;
$$;
revoke execute on function order_items_text(uuid, uuid, text) from public, anon, authenticated;

-- Full order details for the customer. Sent once per order; p_again sends another copy.
-- Returns true when a message was queued. Service role only.
create or replace function queue_order_details(p_order_id uuid, p_again boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  o orders;
  v_link text;
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then return false; end if;
  if not p_again then
    if exists (select 1 from profiles where id = o.customer_id and whatsapp_opt_in is false) then return false; end if;
    if exists (select 1 from notifications where order_id = o.id and kind = 'order_details') then return false; end if;
  end if;
  v_link := site_url() || '/orders/' || o.id;
  insert into notifications (order_id, to_phone, to_name, kind, message, template_params)
  values (o.id, o.ship_phone, o.ship_name, 'order_details',
    'Hi ' || o.ship_name || E',\n\n*Order ' || o.order_no || E'*\n' || order_items_text(o.id, null, E'\n')
      || E'\n\n*Total: ' || format_inr(o.total) || E'*\nDeliver to: ' || o.ship_city || ', ' || o.ship_state || ' ' || o.ship_pincode
      || E'\n\nView, pay or track: ' || v_link || E'\n\ncrackers.org.in',
    jsonb_build_array(o.ship_name, o.order_no,
      order_items_text(o.id) || '. Total ' || format_inr(o.total) || '. Deliver to ' || o.ship_city || ' ' || o.ship_pincode
      || '. View, pay or track: ' || v_link));
  return true;
end $$;
revoke execute on function queue_order_details(uuid, boolean) from public, anon, authenticated;
grant execute on function queue_order_details(uuid, boolean) to service_role;

-- A paid order: tell each shop what to pack. No customer phone or street address. A message problem never blocks the payment.
create or replace function notify_shop_order() returns trigger
language plpgsql security definer set search_path = public as $$
declare s sellers; v_no text; v_items text; v_tail text;
begin
  begin
    select * into s from sellers where id = new.seller_id;
    select order_no into v_no from orders where id = new.order_id;
    if s.id is not null and coalesce(btrim(s.contact_phone), '') <> '' then
      v_items := order_items_text(new.order_id, new.id);
      v_tail := 'Total ' || format_inr(new.subtotal) || '. Send to ' || new.ship_city || ' ' || new.ship_pincode
        || '. Pack it here: ' || site_url() || '/seller/orders';
      insert into notifications (order_id, to_phone, to_name, kind, message, template_params)
      values (new.order_id, s.contact_phone, s.company_name, 'shop_order',
        'Hi ' || s.company_name || E',\n\n*New paid order ' || v_no || E'*\n' || order_items_text(new.order_id, new.id, E'\n') || E'\n\n' || v_tail,
        jsonb_build_array(s.company_name, v_no, 'new paid order: ' || v_items || '. ' || v_tail));
    end if;
  exception when others then
    raise warning 'shop order message failed: %', sqlstate;
  end;
  return null;
end $$;
revoke execute on function notify_shop_order() from public, anon, authenticated;

drop trigger if exists sub_order_paid_message on sub_orders;
create trigger sub_order_paid_message after update of status on sub_orders
for each row when (old.status = 'awaiting_payment' and new.status = 'confirmed')
execute function notify_shop_order();

notify pgrst, 'reload schema';

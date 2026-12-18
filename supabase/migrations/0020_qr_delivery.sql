-- 0020: QR delivery confirmation.
-- Each shop's part of an order (sub-order) gets a delivery label when payment is confirmed: a QR token and a
-- 4-digit handover code. The seller prints the label (QR only) and writes the code on the LR. The customer scans
-- the QR at the lorry office while logged in; that part is marked delivered at once. Replaces the "I received it"
-- button, its reminders and "Not received yet" from 0017 (the pickup OTP was already removed in 0019).
--
-- Tokens: the QR token is HMAC(QR_TOKEN_SECRET, sub_order_id:version), computed by the Next.js server. The database
-- stores only sha256(token) (base64url), so nothing here can rebuild a QR. Reprinting recomputes the same token;
-- "regenerate" bumps the version, which makes the old QR stop working.
-- All hashing happens in the app (on Supabase, pgcrypto lives in the extensions schema).
--
-- Run after 0019. One transaction: if anything fails, nothing changes.

begin;

-- =====================================================================
-- 1. Columns on sub_orders
-- =====================================================================
-- 0017's delivered_by (text: seller/customer/admin/auto) becomes delivered_via; delivered_by is now who did it.
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'sub_orders' and column_name = 'delivered_by' and data_type = 'text') then
    alter table sub_orders drop constraint if exists sub_orders_delivered_by_check;
    alter table sub_orders rename column delivered_by to delivered_via;
    update sub_orders set delivered_via = case delivered_via
      when 'seller' then 'otp' when 'customer' then 'button' when 'admin' then 'support' else delivered_via end;
  end if;
end $$;
alter table sub_orders add column if not exists delivered_via text;
-- Delivered before 0017: closed with the old pickup OTP.
update sub_orders set delivered_via = 'otp' where status = 'delivered' and delivered_via is null;
alter table sub_orders drop constraint if exists sub_orders_delivered_via_check;
-- otp / button: history only (old pickup OTP, 0017's "I received it").
alter table sub_orders add constraint sub_orders_delivered_via_check
  check (delivered_via in ('qr', 'code', 'reply', 'support', 'auto', 'otp', 'button'));
alter table sub_orders add column if not exists delivered_by uuid;

alter table sub_orders add column if not exists issue_status text not null default 'none';
alter table sub_orders drop constraint if exists sub_orders_issue_status_check;
alter table sub_orders add constraint sub_orders_issue_status_check check (issue_status in ('none', 'open', 'resolved'));
alter table sub_orders add column if not exists issue_type text;
alter table sub_orders add column if not exists issue_note text;
alter table sub_orders add column if not exists issue_photo_url text;
alter table sub_orders add column if not exists issue_reported_at timestamptz;
alter table sub_orders add column if not exists issue_resolution text;
alter table sub_orders add column if not exists reminder_sent_at timestamptz;
alter table sub_orders add column if not exists reminder_count int not null default 0;

-- 0017's "Not received yet" becomes an open issue.
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'sub_orders' and column_name = 'receipt_issue_at') then
    update sub_orders set issue_status = 'open', issue_type = 'not_received', issue_note = receipt_issue, issue_reported_at = receipt_issue_at
     where receipt_issue_at is not null and status = 'dispatched';
    alter table sub_orders drop column receipt_issue;
    alter table sub_orders drop column receipt_issue_at;
    alter table sub_orders drop column receipt_reminders;
  end if;
end $$;
create index if not exists sub_orders_issue_open_idx on sub_orders (issue_reported_at) where issue_status = 'open';

-- =====================================================================
-- 2. Settings (days count from dispatched_at)
-- =====================================================================
insert into app_settings (key, value, scope) values
  ('delivery_reminder_days', '4'::jsonb, 'admin'),
  ('delivery_auto_confirm_days', '8'::jsonb, 'admin'),
  ('delivery_issue_window_hours', '48'::jsonb, 'admin')
on conflict (key) do nothing;
delete from app_settings where key = 'auto_receive_days';

create or replace function delivery_setting(p_key text, p_default int) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::int from app_settings where key = p_key), p_default);
$$;
revoke execute on function delivery_setting(text, int) from public, anon, authenticated;

-- =====================================================================
-- 3. Delivery labels (no client access; everything goes through the functions below)
-- =====================================================================
create table if not exists delivery_labels (
  sub_order_id uuid primary key references sub_orders(id) on delete cascade,
  token_version int not null default 1,
  token_hash text unique,              -- sha256(token), base64url; set by the server the first time the label is printed
  token_hint text,                     -- first 6 characters of the token, for support lookups
  revoked_hashes text[] not null default '{}',
  handover_code text not null check (handover_code ~ '^\d{4}$'),
  box_count int not null default 1 check (box_count between 1 and 99),
  printed_at timestamptz,
  revoked_at timestamptz,
  code_regenerated_count int not null default 0,
  created_at timestamptz not null default now()
);
alter table delivery_labels enable row level security;
revoke all on delivery_labels from anon, authenticated;

-- Step-up OTP for "QR damaged? Get code": one per customer and sub-order (same rules as otp-core.ts).
create table if not exists delivery_code_otps (
  user_id uuid not null references auth.users on delete cascade,
  sub_order_id uuid not null references sub_orders(id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, sub_order_id)
);
alter table delivery_code_otps enable row level security;
revoke all on delivery_code_otps from anon, authenticated;

-- 4 digits from gen_random_uuid() (a strong random source that needs no extension).
create or replace function random_code4() returns text
language sql volatile as $$
  select lpad((abs(('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 10000)::text, 4, '0');
$$;
revoke execute on function random_code4() from public, anon, authenticated;

-- =====================================================================
-- 4. Message templates: all delivery wording in one place ({name} placeholders; add 'ta'/'hi' rows later)
-- =====================================================================
create table if not exists message_templates (
  key text not null,
  lang text not null default 'en',
  body text not null,
  primary key (key, lang)
);
alter table message_templates enable row level security;
revoke all on message_templates from anon, authenticated;
drop policy if exists message_templates_admin on message_templates;
create policy message_templates_admin on message_templates for select to authenticated using (is_admin());
grant select on message_templates to authenticated;

insert into message_templates (key, lang, body) values
  ('seller_paid', 'en', 'Order {no} is paid. Please pack it: {items}. Total {total}, send to {city}. Handover code: {code}. Write this code on the LR and give it to the lorry office. Do not share it with anyone else. Print the parcel label: {link}'),
  ('customer_dispatched', 'en', 'Your order {no} from Shop {shop} is on its way. Transport: {transport}, LR number: {lr}. To collect: give the LR number at the lorry office, show your mobile number, then scan the QR code on the box with your phone camera. Track: {link}'),
  ('customer_delivered', 'en', 'Thank you! Shop {shop}''s parcel for order {no} is marked delivered. {tail} Something wrong with the parcel? Report within {hours} hours: {link}'),
  ('tail_all_delivered', 'en', 'All parts of your order are delivered. Happy celebrations!'),
  ('tail_more_on_way', 'en', '{n} more parcel(s) still on the way.'),
  ('customer_reminder', 'en', 'Did you collect your parcel for order {no} (Shop {shop}, LR {lr})? Collected: scan the QR on the box, or reply DELIVERED {no}. Not received or a problem: reply PROBLEM {no} or call {support}. If we don''t hear from you, it will be marked delivered on {date}.'),
  ('customer_auto_confirmed', 'en', 'Order {no} (Shop {shop}) is marked delivered. If you did not receive it or something is wrong, contact us within {hours} hours: {support}'),
  ('seller_delivered', 'en', 'Order {no} is delivered to the customer ({via}). It will be added to your payout after {date}.'),
  ('via_qr', 'en', 'scanned by customer'),
  ('via_code', 'en', 'confirmed by customer'),
  ('via_reply', 'en', 'confirmed by customer'),
  ('via_support', 'en', 'confirmed by support'),
  ('via_auto', 'en', 'auto-confirmed'),
  ('problem', 'en', 'Customer reported a problem with order {no}: {type}. Payout for this order is on hold until our team reviews it. We will contact you.'),
  ('seller_label_new', 'en', 'The delivery label for order {no} was replaced. Handover code: {code}. Print the new label and use it instead of the old one: {link}')
on conflict (key, lang) do update set body = excluded.body;

create or replace function render_message(p_key text, p_vars jsonb default '{}'::jsonb, p_lang text default 'en') returns text
language plpgsql stable security definer set search_path = public as $$
declare v text; k text;
begin
  select body into v from message_templates where key = p_key and lang = p_lang;
  if v is null then select body into v from message_templates where key = p_key and lang = 'en'; end if;
  if v is null then raise exception 'Missing message template %', p_key; end if;
  for k in select jsonb_object_keys(coalesce(p_vars, '{}'::jsonb)) loop
    v := replace(v, '{' || k || '}', coalesce(p_vars->>k, ''));
  end loop;
  return v;
end $$;
revoke execute on function render_message(text, jsonb, text) from public, anon, authenticated;

-- One message into the queue. The text is used as is (no "order X:" prefix); WhatsApp templates get it as {{3}}.
create or replace function queue_delivery_text(p_order_id uuid, p_phone text, p_name text, p_kind text, p_text text) returns void
language plpgsql security definer set search_path = public as $$
declare v_no text; v_name text := coalesce(nullif(btrim(p_name), ''), 'there');
begin
  if coalesce(btrim(p_phone), '') = '' then return; end if;
  select order_no into v_no from orders where id = p_order_id;
  insert into notifications (order_id, to_phone, to_name, kind, message, template_params)
  values (p_order_id, p_phone, p_name, p_kind, 'Hi ' || v_name || ', ' || p_text,
          jsonb_build_array(v_name, coalesce(v_no, 'crackers.org.in'), p_text));
end $$;
revoke execute on function queue_delivery_text(uuid, text, text, text, text) from public, anon, authenticated;

create or replace function notify_customer(p_order_id uuid, p_kind text, p_text text) returns void
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_order_id;
  if o.id is null then return; end if;
  if exists (select 1 from profiles where id = o.customer_id and whatsapp_opt_in is false) then return; end if;
  perform queue_delivery_text(o.id, o.ship_phone, o.ship_name, p_kind, p_text);
end $$;
revoke execute on function notify_customer(uuid, text, text) from public, anon, authenticated;

create or replace function notify_seller(p_seller_id uuid, p_order_id uuid, p_kind text, p_text text) returns void
language plpgsql security definer set search_path = public as $$
declare s sellers;
begin
  select * into s from sellers where id = p_seller_id;
  if s.id is null then return; end if;
  perform queue_delivery_text(p_order_id, s.contact_phone, s.company_name, p_kind, p_text);
end $$;
revoke execute on function notify_seller(uuid, uuid, text, text) from public, anon, authenticated;

create or replace function notify_admins(p_order_id uuid, p_kind text, p_text text) returns void
language plpgsql security definer set search_path = public as $$
declare a record;
begin
  for a in select full_name, phone from profiles where role = 'admin' and coalesce(btrim(phone), '') <> '' loop
    perform queue_delivery_text(p_order_id, a.phone, coalesce(a.full_name, 'Admin'), p_kind, p_text);
  end loop;
end $$;
revoke execute on function notify_admins(uuid, text, text) from public, anon, authenticated;

create or replace function support_phone() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif((select value #>> '{}' from app_settings where key = 'contact_phone'), ''), site_url() || '/contact');
$$;
revoke execute on function support_phone() from public, anon, authenticated;

create or replace function ist_date(p_at timestamptz) returns text
language sql stable as $$ select to_char(p_at at time zone 'Asia/Kolkata', 'DD Mon YYYY'); $$;

-- =====================================================================
-- 5. Label on payment confirm, and the seller's paid-order message with the handover code
-- =====================================================================
create or replace function create_delivery_label() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into delivery_labels (sub_order_id, handover_code) values (new.id, random_code4())
  on conflict (sub_order_id) do nothing;
  return null;
end $$;
revoke execute on function create_delivery_label() from public, anon, authenticated;

-- Fires before sub_order_paid_message (triggers run in name order), so the message can include the code.
drop trigger if exists sub_order_paid_label on sub_orders;
create trigger sub_order_paid_label after update of status on sub_orders
for each row when (old.status = 'awaiting_payment' and new.status = 'confirmed')
execute function create_delivery_label();

-- Replaces 0012's version: same message, now with the handover code and the label link (template seller_paid).
create or replace function notify_shop_order() returns trigger
language plpgsql security definer set search_path = public as $$
declare s sellers; v_no text; v_code text;
begin
  begin
    select * into s from sellers where id = new.seller_id;
    select order_no into v_no from orders where id = new.order_id;
    select handover_code into v_code from delivery_labels where sub_order_id = new.id;
    if s.id is not null then
      perform queue_delivery_text(new.order_id, s.contact_phone, s.company_name, 'shop_order',
        render_message('seller_paid', jsonb_build_object(
          'no', v_no, 'items', order_items_text(new.order_id, new.id), 'total', format_inr(new.subtotal),
          'city', new.ship_city || ' ' || new.ship_pincode, 'code', coalesce(v_code, '----'),
          'link', site_url() || '/seller/orders/' || new.id || '/label')));
    end if;
  exception when others then
    raise warning 'shop order message failed: %', sqlstate;
  end;
  return null;
end $$;
revoke execute on function notify_shop_order() from public, anon, authenticated;

-- Paid parts that are not shipped yet get a label now. Parts already dispatched without a label are legacy:
-- admins confirm them with admin_confirm_delivery (reason "legacy OTP order").
insert into delivery_labels (sub_order_id, handover_code)
select id, random_code4() from sub_orders where status in ('confirmed', 'packed')
on conflict (sub_order_id) do nothing;

-- =====================================================================
-- 6. Seller: label and codes
-- =====================================================================
-- Label data for printing. Also records the box count and printed_at. The server then computes the token for
-- token_version and registers its hash with seller_label_register.
create or replace function seller_label(p_sub_id uuid, p_box_count int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s sub_orders; l delivery_labels; v_no text;
begin
  select * into s from sub_orders where id = p_sub_id and seller_id = my_seller_id();
  if s.id is null then raise exception 'Order not found'; end if;
  if s.status not in ('confirmed', 'packed', 'dispatched') then raise exception 'A label is only available for paid orders that are not delivered or cancelled'; end if;
  if p_box_count is not null and (p_box_count < 1 or p_box_count > 99) then raise exception 'Boxes: 1 to 99'; end if;
  update delivery_labels set box_count = coalesce(p_box_count, box_count), printed_at = case when p_box_count is null then printed_at else now() end
   where sub_order_id = p_sub_id returning * into l;
  if l.sub_order_id is null then raise exception 'This order has no delivery label. Contact support.'; end if;
  select order_no into v_no from orders where id = s.order_id;
  return jsonb_build_object('sub_order_id', s.id, 'order_no', v_no, 'shop_id', s.shop_id, 'box_count', l.box_count,
    'handover_code', l.handover_code, 'token_version', l.token_version, 'registered', l.token_hash is not null,
    'status', s.status, 'ship_name', s.ship_name, 'ship_city', s.ship_city, 'ship_pincode', s.ship_pincode,
    'ship_phone_masked', s.ship_phone_masked);
end $$;
revoke execute on function seller_label(uuid, int) from public, anon;
grant execute on function seller_label(uuid, int) to authenticated;

-- The server registers sha256 of the token it computed for this version. Same hash again: fine. Different: refused.
create or replace function seller_label_register(p_sub_id uuid, p_version int, p_token_hash text, p_hint text) returns void
language plpgsql security definer set search_path = public as $$
declare l delivery_labels;
begin
  if not exists (select 1 from sub_orders where id = p_sub_id and seller_id = my_seller_id()) then raise exception 'Order not found'; end if;
  if coalesce(p_token_hash, '') !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'Bad token hash'; end if;
  select * into l from delivery_labels where sub_order_id = p_sub_id for update;
  if l.sub_order_id is null or l.token_version <> p_version then raise exception 'The label changed. Reload the page.'; end if;
  if l.token_hash is null then
    update delivery_labels set token_hash = p_token_hash, token_hint = left(p_hint, 6) where sub_order_id = p_sub_id;
  elsif l.token_hash <> p_token_hash then
    raise exception 'Label token mismatch. Ask support to regenerate the label.';
  end if;
end $$;
revoke execute on function seller_label_register(uuid, int, text, text) from public, anon;
grant execute on function seller_label_register(uuid, int, text, text) to authenticated;

-- Handover codes for the seller's own open parts (order cards).
create or replace function seller_handover_codes(p_sub_ids uuid[]) returns table (sub_order_id uuid, handover_code text, printed_at timestamptz, box_count int)
language sql stable security definer set search_path = public as $$
  select l.sub_order_id, l.handover_code, l.printed_at, l.box_count
    from delivery_labels l join sub_orders s on s.id = l.sub_order_id
   where l.sub_order_id = any(p_sub_ids) and s.seller_id = my_seller_id() and s.status in ('confirmed', 'packed', 'dispatched');
$$;
revoke execute on function seller_handover_codes(uuid[]) from public, anon;
grant execute on function seller_handover_codes(uuid[]) to authenticated;

-- Dispatch: new customer message (template customer_dispatched).
create or replace function seller_dispatch(p_sub_id uuid, p_transport text, p_lr text, p_photo_url text)
returns void language plpgsql security definer set search_path = public as $$
declare v_order uuid; v_shop text; v_no text;
begin
  if coalesce(trim(p_transport), '') = '' or coalesce(trim(p_lr), '') = '' then
    raise exception 'Enter the transport name and LR number';
  end if;
  update sub_orders set status = 'dispatched', dispatched_at = now(),
         transport_name = trim(p_transport), lr_number = trim(p_lr), lr_photo_url = p_photo_url
  where id = p_sub_id and seller_id = my_seller_id() and status in ('confirmed', 'packed')
  returning order_id, shop_id into v_order, v_shop;
  if v_order is null then raise exception 'Order cannot be dispatched'; end if;
  select order_no into v_no from orders where id = v_order;
  insert into order_events (order_id, sub_order_id, status, note)
  values (v_order, p_sub_id, 'dispatched', trim(p_transport) || ' LR ' || trim(p_lr));
  perform notify_customer(v_order, 'dispatched', render_message('customer_dispatched', jsonb_build_object(
    'no', v_no, 'shop', v_shop, 'transport', trim(p_transport), 'lr', trim(p_lr), 'link', site_url() || '/orders/' || v_order)));
end $$;

-- =====================================================================
-- 7. The one place that marks a part delivered
-- =====================================================================
drop function if exists customer_confirm_received(uuid);
drop function if exists customer_report_not_received(uuid, text);
drop function if exists admin_mark_delivered(uuid, text);
drop function if exists process_receipt_reminders();
drop function if exists finish_sub_order(uuid, text, text);

-- Internal (not granted to clients). Returns false when the part was not 'dispatched' (nothing changes).
create or replace function complete_sub_order_delivery(p_sub_id uuid, p_via text, p_by uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare s sub_orders; v_no text; v_left int; v_hours int := delivery_setting('delivery_issue_window_hours', 48);
begin
  if p_via not in ('qr', 'code', 'reply', 'support', 'auto') then raise exception 'Unknown delivery method'; end if;
  update sub_orders set status = 'delivered', delivered_at = now(), delivered_via = p_via, delivered_by = p_by
   where id = p_sub_id and status = 'dispatched'
  returning * into s;
  if s.id is null then return false; end if;
  select order_no into v_no from orders where id = s.order_id;
  insert into order_events (order_id, sub_order_id, status, note)
  values (s.order_id, s.id, 'delivered', render_message('via_' || p_via));

  select count(*) into v_left from sub_orders where order_id = s.order_id and status not in ('delivered', 'cancelled');
  if v_left = 0 then update orders set status = 'completed' where id = s.order_id; end if;

  if p_via = 'auto' then
    perform notify_customer(s.order_id, 'delivered', render_message('customer_auto_confirmed', jsonb_build_object(
      'no', v_no, 'shop', s.shop_id, 'hours', v_hours, 'support', support_phone())));
  else
    perform notify_customer(s.order_id, 'delivered', render_message('customer_delivered', jsonb_build_object(
      'no', v_no, 'shop', s.shop_id, 'hours', v_hours, 'link', site_url() || '/orders/' || s.order_id,
      'tail', case when v_left = 0 then render_message('tail_all_delivered')
                   else render_message('tail_more_on_way', jsonb_build_object('n', v_left)) end)));
  end if;
  perform notify_seller(s.seller_id, s.order_id, 'delivered', render_message('seller_delivered', jsonb_build_object(
    'no', v_no, 'via', render_message('via_' || p_via), 'date', ist_date(now() + make_interval(hours => v_hours)))));
  return true;
end $$;
revoke execute on function complete_sub_order_delivery(uuid, text, uuid) from public, anon, authenticated;

-- What the customer sees after confirming: this part, the order's other parts, and the handover code.
create or replace function delivery_summary(p_sub_id uuid, p_already boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'ok', true, 'already_delivered', p_already,
    'sub_order_id', s.id, 'order_id', o.id, 'order_no', o.order_no, 'shop_id', s.shop_id, 'lr', s.lr_number,
    'items', (select coalesce(sum(qty), 0) from order_items where sub_order_id = s.id),
    'handover_code', l.handover_code, 'delivered_at', s.delivered_at,
    'issue_until', s.delivered_at + make_interval(hours => delivery_setting('delivery_issue_window_hours', 48)),
    'order_completed', o.status = 'completed',
    'others', coalesce((select jsonb_agg(jsonb_build_object('shop_id', x.shop_id, 'status', x.status, 'lr', x.lr_number) order by x.shop_id)
                          from sub_orders x where x.order_id = o.id and x.id <> s.id), '[]'::jsonb))
  from sub_orders s join orders o on o.id = s.order_id left join delivery_labels l on l.sub_order_id = s.id
  where s.id = p_sub_id;
$$;
revoke execute on function delivery_summary(uuid, boolean) from public, anon, authenticated;

-- =====================================================================
-- 8. Customer
-- =====================================================================
-- Scan. p_token_hash = sha256(token) from the server. Never raises for a bad token: returns {"ok": false, "error": ...}
-- error: not_found | revoked | wrong_account | not_dispatched | cancelled. Anyone but the owner learns only wrong_account.
create or replace function customer_confirm_by_token(p_token_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare l delivery_labels; s sub_orders; v_owner uuid;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'error', 'login'); end if;
  select * into l from delivery_labels where token_hash = p_token_hash;
  if l.sub_order_id is null then
    select * into l from delivery_labels where p_token_hash = any(revoked_hashes);
    if l.sub_order_id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    select o.customer_id into v_owner from sub_orders x join orders o on o.id = x.order_id where x.id = l.sub_order_id;
    return jsonb_build_object('ok', false, 'error', case when v_owner = auth.uid() then 'revoked' else 'wrong_account' end);
  end if;
  select x.* into s from sub_orders x where x.id = l.sub_order_id for update;
  select customer_id into v_owner from orders where id = s.order_id;
  if v_owner is distinct from auth.uid() then return jsonb_build_object('ok', false, 'error', 'wrong_account'); end if;
  if s.status = 'delivered' then return delivery_summary(s.id, true); end if;
  if s.status = 'cancelled' then return jsonb_build_object('ok', false, 'error', 'cancelled', 'order_id', s.order_id); end if;
  if s.status <> 'dispatched' then return jsonb_build_object('ok', false, 'error', 'not_dispatched', 'order_id', s.order_id, 'shop_id', s.shop_id); end if;
  perform complete_sub_order_delivery(s.id, 'qr', auth.uid());
  return delivery_summary(s.id, false);
end $$;
revoke execute on function customer_confirm_by_token(text) from public, anon;
grant execute on function customer_confirm_by_token(text) to authenticated;

-- Damaged QR: the server checks the step-up OTP and sets delivery_code_otps.verified_at; these need it within 15 minutes.
create or replace function customer_code_ok(p_sub_id uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from sub_orders s join orders o on o.id = s.order_id
                  where s.id = p_sub_id and o.customer_id = auth.uid()) then
    raise exception 'Order not found';
  end if;
  if not exists (select 1 from delivery_code_otps where user_id = auth.uid() and sub_order_id = p_sub_id
                    and verified_at > now() - interval '15 minutes') then
    raise exception 'Verify your mobile number first';
  end if;
end $$;
revoke execute on function customer_code_ok(uuid) from public, anon, authenticated;

create or replace function customer_get_handover_code(p_sub_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  perform customer_code_ok(p_sub_id);
  if not exists (select 1 from sub_orders where id = p_sub_id and status = 'dispatched') then
    raise exception 'This parcel is not on its way';
  end if;
  select handover_code into v from delivery_labels where sub_order_id = p_sub_id;
  if v is null then raise exception 'This parcel has no delivery label. Contact support.'; end if;
  return v;
end $$;
revoke execute on function customer_get_handover_code(uuid) from public, anon;
grant execute on function customer_get_handover_code(uuid) to authenticated;

create or replace function customer_confirm_by_code(p_sub_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_status text;
begin
  perform customer_code_ok(p_sub_id);
  select status into v_status from sub_orders where id = p_sub_id for update;
  if v_status = 'delivered' then return delivery_summary(p_sub_id, true); end if;
  if v_status <> 'dispatched' then raise exception 'This parcel is not on its way'; end if;
  perform complete_sub_order_delivery(p_sub_id, 'code', auth.uid());
  return delivery_summary(p_sub_id, false);
end $$;
revoke execute on function customer_confirm_by_code(uuid) from public, anon;
grant execute on function customer_confirm_by_code(uuid) to authenticated;

-- Problem with a delivered parcel, within delivery_issue_window_hours. Holds the payout.
create or replace function open_delivery_issue(p_sub_id uuid, p_type text, p_note text, p_photo_url text) returns void
language plpgsql security definer set search_path = public as $$
declare s sub_orders; v_no text; v_text text;
begin
  update sub_orders set issue_status = 'open', issue_type = p_type, issue_note = nullif(left(btrim(coalesce(p_note, '')), 1000), ''),
         issue_photo_url = p_photo_url, issue_reported_at = now(), issue_resolution = null
   where id = p_sub_id returning * into s;
  select order_no into v_no from orders where id = s.order_id;
  insert into order_events (order_id, sub_order_id, status, note) values (s.order_id, s.id, 'problem', p_type || coalesce(': ' || s.issue_note, ''));
  v_text := render_message('problem', jsonb_build_object('no', v_no, 'type', replace(p_type, '_', ' ')));
  perform notify_seller(s.seller_id, s.order_id, 'problem', v_text);
  perform notify_admins(s.order_id, 'problem', v_text || ' (Shop ' || s.shop_id || ')');
end $$;
revoke execute on function open_delivery_issue(uuid, text, text, text) from public, anon, authenticated;

create or replace function customer_report_issue(p_sub_id uuid, p_type text, p_note text, p_photo_url text) returns void
language plpgsql security definer set search_path = public as $$
declare s sub_orders;
begin
  select x.* into s from sub_orders x join orders o on o.id = x.order_id where x.id = p_sub_id and o.customer_id = auth.uid() for update of x;
  if s.id is null then raise exception 'Order not found'; end if;
  if p_type not in ('not_received', 'damaged', 'missing_items', 'wrong_items', 'other') then raise exception 'Choose what went wrong'; end if;
  if s.status <> 'delivered' or s.delivered_at < now() - make_interval(hours => delivery_setting('delivery_issue_window_hours', 48)) then
    raise exception 'Problems can be reported within % hours of delivery. Please contact support.', delivery_setting('delivery_issue_window_hours', 48);
  end if;
  if s.issue_status = 'open' then raise exception 'You have already reported a problem with this parcel'; end if;
  perform open_delivery_issue(p_sub_id, p_type, p_note, p_photo_url);
end $$;
revoke execute on function customer_report_issue(uuid, text, text, text) from public, anon;
grant execute on function customer_report_issue(uuid, text, text, text) to authenticated;

-- WhatsApp replies "DELIVERED <order no>" / "PROBLEM <order no>", only from the order's own number. Service role only.
-- Returns {"ok", "count"}: parts confirmed, or parts with a problem opened.
create or replace function customer_reply(p_phone text, p_order_no text, p_action text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o orders; r record; n int := 0;
begin
  select * into o from orders where upper(order_no) = upper(btrim(p_order_no));
  if o.id is null or right(regexp_replace(o.ship_phone, '\D', '', 'g'), 10) <> right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10) then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if upper(p_action) = 'DELIVERED' then
    for r in select id from sub_orders where order_id = o.id and status = 'dispatched' and issue_status <> 'open' for update loop
      if complete_sub_order_delivery(r.id, 'reply', o.customer_id) then n := n + 1; end if;
    end loop;
  elsif upper(p_action) = 'PROBLEM' then
    for r in select id from sub_orders where order_id = o.id and issue_status <> 'open'
               and (status = 'dispatched' or (status = 'delivered' and delivered_at > now() - make_interval(hours => delivery_setting('delivery_issue_window_hours', 48))))
    loop
      perform open_delivery_issue(r.id, 'reported_by_reply', 'Customer replied PROBLEM on WhatsApp', null);
      n := n + 1;
    end loop;
  else
    return jsonb_build_object('ok', false, 'error', 'unknown_action');
  end if;
  return jsonb_build_object('ok', true, 'count', n, 'order_no', o.order_no);
end $$;
revoke execute on function customer_reply(text, text, text) from public, anon, authenticated;
grant execute on function customer_reply(text, text, text) to service_role;

-- =====================================================================
-- 9. Admin
-- =====================================================================
create or replace function admin_confirm_delivery(p_sub_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Enter a reason'; end if;
  if not complete_sub_order_delivery(p_sub_id, 'support', auth.uid()) then
    raise exception 'Only a dispatched parcel can be confirmed';
  end if;
  update order_events set note = note || ' — ' || btrim(p_reason)
   where id = (select max(id) from order_events where sub_order_id = p_sub_id and status = 'delivered');
  perform log_activity('delivery.confirm', 'sub_order', p_sub_id::text, jsonb_build_object('reason', btrim(p_reason)));
end $$;
revoke execute on function admin_confirm_delivery(uuid, text) from public, anon;
grant execute on function admin_confirm_delivery(uuid, text) to authenticated;

-- New QR (old one stops working), optionally a new handover code. The seller is told to reprint.
create or replace function admin_regenerate_label(p_sub_id uuid, p_new_code boolean) returns void
language plpgsql security definer set search_path = public as $$
declare s sub_orders; l delivery_labels; v_no text;
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  select * into s from sub_orders where id = p_sub_id;
  if s.id is null or s.status not in ('confirmed', 'packed', 'dispatched') then raise exception 'Only paid parts that are not delivered can get a new label'; end if;
  insert into delivery_labels (sub_order_id, handover_code) values (p_sub_id, random_code4()) on conflict (sub_order_id) do nothing;
  update delivery_labels
     set revoked_hashes = case when token_hash is null then revoked_hashes else revoked_hashes || token_hash end,
         token_hash = null, token_hint = null, token_version = token_version + 1, printed_at = null, revoked_at = now(),
         handover_code = case when p_new_code then random_code4() else handover_code end,
         code_regenerated_count = code_regenerated_count + case when p_new_code then 1 else 0 end
   where sub_order_id = p_sub_id returning * into l;
  select order_no into v_no from orders where id = s.order_id;
  perform notify_seller(s.seller_id, s.order_id, 'label', render_message('seller_label_new', jsonb_build_object(
    'no', v_no, 'code', l.handover_code, 'link', site_url() || '/seller/orders/' || p_sub_id || '/label')));
  perform log_activity('delivery.regenerate', 'sub_order', p_sub_id::text, jsonb_build_object('new_code', p_new_code, 'version', l.token_version));
end $$;
revoke execute on function admin_regenerate_label(uuid, boolean) from public, anon;
grant execute on function admin_regenerate_label(uuid, boolean) to authenticated;

create or replace function admin_resolve_issue(p_sub_id uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v_order uuid;
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_note), '') = '' then raise exception 'Say how it was resolved'; end if;
  update sub_orders set issue_status = 'resolved', issue_resolution = btrim(p_note)
   where id = p_sub_id and issue_status = 'open' returning order_id into v_order;
  if v_order is null then raise exception 'There is no open problem on this part'; end if;
  insert into order_events (order_id, sub_order_id, status, note) values (v_order, p_sub_id, 'problem_resolved', btrim(p_note));
  perform log_activity('delivery.resolve', 'sub_order', p_sub_id::text, jsonb_build_object('note', btrim(p_note)));
end $$;
revoke execute on function admin_resolve_issue(uuid, text) from public, anon;
grant execute on function admin_resolve_issue(uuid, text) to authenticated;

-- Label details for the admin order page.
create or replace function admin_delivery_label(p_sub_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare l delivery_labels;
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  select * into l from delivery_labels where sub_order_id = p_sub_id;
  if l.sub_order_id is null then return null; end if;
  return jsonb_build_object('handover_code', l.handover_code, 'token_hint', l.token_hint, 'printed', l.token_hash is not null,
    'printed_at', l.printed_at, 'box_count', l.box_count, 'version', l.token_version, 'regenerated', l.code_regenerated_count);
end $$;
revoke execute on function admin_delivery_label(uuid) from public, anon;
grant execute on function admin_delivery_label(uuid) to authenticated;

-- =====================================================================
-- 10. Daily jobs (service role; /api/cron/delivery)
-- =====================================================================
-- Reminder on day X and X+2 after dispatch. Skips open problems.
create or replace function send_delivery_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_x int := delivery_setting('delivery_reminder_days', 4);
  v_y int := delivery_setting('delivery_auto_confirm_days', 8);
  r record; n int := 0;
begin
  for r in
    select s.id, s.order_id, s.shop_id, s.lr_number, s.dispatched_at, o.order_no
      from sub_orders s join orders o on o.id = s.order_id
     where s.status = 'dispatched' and s.issue_status <> 'open' and s.dispatched_at is not null
       and ((s.reminder_count = 0 and s.dispatched_at <= now() - make_interval(days => v_x))
         or (s.reminder_count = 1 and s.dispatched_at <= now() - make_interval(days => v_x + 2)))
     for update of s skip locked
  loop
    perform notify_customer(r.order_id, 'reminder', render_message('customer_reminder', jsonb_build_object(
      'no', r.order_no, 'shop', r.shop_id, 'lr', coalesce(r.lr_number, '-'), 'support', support_phone(),
      'date', ist_date(greatest(r.dispatched_at + make_interval(days => v_y), now() + interval '1 day')))));
    update sub_orders set reminder_count = reminder_count + 1, reminder_sent_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function send_delivery_reminders() from public, anon, authenticated;
grant execute on function send_delivery_reminders() to service_role;

-- Auto-confirm on day Y. Never with an open problem, and never before the second reminder went out.
create or replace function auto_confirm_deliveries() returns int
language plpgsql security definer set search_path = public as $$
declare v_y int := delivery_setting('delivery_auto_confirm_days', 8); r record; n int := 0;
begin
  for r in
    select s.id from sub_orders s
     where s.status = 'dispatched' and s.issue_status <> 'open' and s.reminder_count >= 2
       and s.dispatched_at <= now() - make_interval(days => v_y)
     for update skip locked
  loop
    if complete_sub_order_delivery(r.id, 'auto', null) then
      insert into admin_activity (actor_id, action, target_type, target_id, details)
      values (null, 'delivery.auto_confirm', 'sub_order', r.id::text, jsonb_build_object('days', v_y));
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke execute on function auto_confirm_deliveries() from public, anon, authenticated;
grant execute on function auto_confirm_deliveries() to service_role;

-- =====================================================================
-- 11. Payouts: delivered more than the problem window ago, and no open problem
-- =====================================================================
drop view if exists payable_sub_orders;
create view payable_sub_orders with (security_invoker = true) as
  select s.id as sub_order_id, s.seller_id, s.order_id, s.shop_id, s.subtotal as gross, s.commission_percent,
         round(s.subtotal * s.commission_percent / 100, 2) as commission,
         s.subtotal - round(s.subtotal * s.commission_percent / 100, 2) as net,
         s.delivered_at, s.status
    from sub_orders s
   where s.status = 'delivered'
     and s.delivered_at < now() - make_interval(hours => delivery_setting('delivery_issue_window_hours', 48))
     and s.issue_status <> 'open'
     and not exists (select 1 from payout_items pi where pi.sub_order_id = s.id);
revoke all on payable_sub_orders from anon;
-- The view runs as the caller (security_invoker), so the caller needs the setting helper.
grant execute on function delivery_setting(text, int) to authenticated, service_role;

-- =====================================================================
-- 12. Photos for problem reports (private; the customer's own folder; admins can read)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('delivery-issues', 'delivery-issues', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists "delivery issue uploads" on storage.objects;
create policy "delivery issue uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'delivery-issues' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "delivery issue read" on storage.objects;
create policy "delivery issue read" on storage.objects for select to authenticated
  using (bucket_id = 'delivery-issues' and ((storage.foldername(name))[1] = auth.uid()::text or is_admin()));

notify pgrst, 'reload schema';

commit;

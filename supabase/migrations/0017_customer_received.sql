-- 0017: customers confirm they received their parcel.
-- The customer taps "I received it" on their order page (no OTP needed). The shop's OTP entry still works.
-- If they forget: WhatsApp reminders 3 and 7 days after dispatch, a last notice the day before, then the part is
-- marked received automatically after auto_receive_days (default 14). A customer who taps "Not received yet"
-- gets no reminders and is never auto-confirmed; admins see it on Order tracking and can mark it delivered.
-- Run after 0016. Safe to run more than once.

alter table sub_orders add column if not exists delivered_by text
  check (delivered_by in ('seller', 'customer', 'admin', 'auto'));
alter table sub_orders add column if not exists receipt_reminders int not null default 0;
alter table sub_orders add column if not exists receipt_issue text;
alter table sub_orders add column if not exists receipt_issue_at timestamptz;
create index if not exists sub_orders_dispatched_idx on sub_orders (dispatched_at) where status = 'dispatched';

insert into app_settings (key, value, scope) values ('auto_receive_days', '14'::jsonb, 'admin')
on conflict (key) do nothing;

-- One place that marks a dispatched part delivered. Internal: callers check who is allowed.
create or replace function finish_sub_order(p_sub_id uuid, p_by text, p_note text default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare s sub_orders; v_seller sellers; v_no text;
begin
  update sub_orders set status = 'delivered', delivered_at = now(), delivered_by = p_by
   where id = p_sub_id and status = 'dispatched'
  returning * into s;
  if s.id is null then return false; end if;
  insert into order_events (order_id, sub_order_id, status, note) values (s.order_id, s.id, 'delivered', p_note);

  -- Tell the shop when someone other than the shop closed it (this is what makes it payable).
  if p_by <> 'seller' then
    select * into v_seller from sellers where id = s.seller_id;
    perform queue_message(v_seller.contact_phone, v_seller.company_name,
      case p_by when 'customer' then 'the customer has confirmed they received your parcel (LR ' || coalesce(s.lr_number, '-') || '). It now counts for your payout.'
                when 'auto' then 'your parcel (LR ' || coalesce(s.lr_number, '-') || ') is marked received: the customer did not report a problem. It now counts for your payout.'
                else 'your parcel (LR ' || coalesce(s.lr_number, '-') || ') is marked delivered by crackers.org.in. It now counts for your payout.' end,
      s.order_id);
  end if;

  if not exists (select 1 from sub_orders where order_id = s.order_id and status not in ('delivered', 'cancelled')) then
    update orders set status = 'completed' where id = s.order_id;
    perform queue_notification(s.order_id, 'all items are delivered. Happy Diwali!');
  end if;
  return true;
end $$;
revoke execute on function finish_sub_order(uuid, text, text) from public, anon, authenticated;

-- The shop: same as before, now through finish_sub_order. Checks the shop owns it before checking the OTP.
create or replace function seller_mark_delivered(p_sub_id uuid, p_otp text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from sub_orders where id = p_sub_id and seller_id = my_seller_id() and status = 'dispatched') then
    raise exception 'Order cannot be marked delivered';
  end if;
  if not exists (select 1 from pickup_otps where sub_order_id = p_sub_id and otp = trim(p_otp)) then
    raise exception 'Pickup OTP does not match';
  end if;
  perform finish_sub_order(p_sub_id, 'seller', 'Pickup OTP checked by the shop');
end $$;

-- The customer: "I received it".
create or replace function customer_confirm_received(p_sub_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from sub_orders s join orders o on o.id = s.order_id
                  where s.id = p_sub_id and o.customer_id = auth.uid()) then
    raise exception 'Order not found';
  end if;
  if not finish_sub_order(p_sub_id, 'customer', 'Customer confirmed they received it') then
    raise exception 'This parcel is not on its way, so it cannot be marked received';
  end if;
end $$;
revoke execute on function customer_confirm_received(uuid) from public, anon;
grant execute on function customer_confirm_received(uuid) to authenticated;

-- The customer: "Not received yet". Stops reminders and the automatic confirmation.
create or replace function customer_report_not_received(p_sub_id uuid, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_order uuid; v_note text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
begin
  update sub_orders s set receipt_issue = coalesce(v_note, 'Not received yet'), receipt_issue_at = now()
    from orders o
   where s.id = p_sub_id and o.id = s.order_id and o.customer_id = auth.uid() and s.status = 'dispatched'
  returning s.order_id into v_order;
  if v_order is null then raise exception 'This parcel is not on its way'; end if;
  insert into order_events (order_id, sub_order_id, status, note)
  values (v_order, p_sub_id, 'not_received', coalesce(v_note, 'Customer says not received yet'));
end $$;
revoke execute on function customer_report_not_received(uuid, text) from public, anon;
grant execute on function customer_report_not_received(uuid, text) to authenticated;

-- Admins: mark delivered after checking with the customer or the transport office.
create or replace function admin_mark_delivered(p_sub_id uuid, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  if not finish_sub_order(p_sub_id, 'admin', coalesce(nullif(btrim(p_note), ''), 'Marked delivered by admin')) then
    raise exception 'Only a dispatched parcel can be marked delivered';
  end if;
  perform log_activity('sub_order.delivered', 'sub_order', p_sub_id::text, jsonb_build_object('note', p_note));
end $$;
revoke execute on function admin_mark_delivered(uuid, text) from public, anon;
grant execute on function admin_mark_delivered(uuid, text) to authenticated;

-- Dispatch message now tells the customer how to confirm.
create or replace function seller_dispatch(p_sub_id uuid, p_transport text, p_lr text, p_photo_url text)
returns void language plpgsql security definer set search_path = public as $$
declare v_order uuid; v_shop text; v_otp text;
begin
  if coalesce(trim(p_transport), '') = '' or coalesce(trim(p_lr), '') = '' then
    raise exception 'Enter the transport name and LR number';
  end if;
  update sub_orders set status = 'dispatched', dispatched_at = now(),
         transport_name = trim(p_transport), lr_number = trim(p_lr), lr_photo_url = p_photo_url
  where id = p_sub_id and seller_id = my_seller_id() and status in ('confirmed', 'packed')
  returning order_id, shop_id into v_order, v_shop;
  if v_order is null then raise exception 'Order cannot be dispatched'; end if;
  select otp into v_otp from pickup_otps where sub_order_id = p_sub_id;
  insert into order_events (order_id, sub_order_id, status, note)
  values (v_order, p_sub_id, 'dispatched', trim(p_transport) || ' LR ' || trim(p_lr));
  perform queue_notification(v_order, 'items from Shop ' || v_shop || ' are dispatched by ' || trim(p_transport) ||
          ', LR ' || trim(p_lr) || '. Your pickup OTP is ' || v_otp ||
          '. After you collect it, tap "I received it" here: ' || site_url() || '/orders/' || v_order);
end $$;

-- Daily job (called by /api/cron/daily-summary): reminders, then automatic confirmation.
-- Returns {"reminded": n, "auto": n}. Service role only.
create or replace function process_receipt_reminders() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_days int := greatest(coalesce((select (value #>> '{}')::int from app_settings where key = 'auto_receive_days'), 14), 3);
  r record;
  v_link text;
  v_rem int := 0;
  v_auto int := 0;
begin
  for r in
    select s.id, s.order_id, s.shop_id, s.lr_number, s.dispatched_at, s.receipt_reminders
      from sub_orders s
     where s.status = 'dispatched' and s.receipt_issue_at is null and s.dispatched_at is not null
     order by s.dispatched_at
     for update of s skip locked
  loop
    v_link := site_url() || '/orders/' || r.order_id;
    if r.dispatched_at <= now() - make_interval(days => v_days) then
      if finish_sub_order(r.id, 'auto', 'Marked received automatically after ' || v_days || ' days') then
        v_auto := v_auto + 1;
      end if;
    elsif r.receipt_reminders < 3 and r.dispatched_at <= now() - make_interval(days => v_days - 1) then
      perform queue_notification(r.order_id, 'we will mark your parcel from Shop ' || r.shop_id || ' (LR ' || coalesce(r.lr_number, '-') ||
        ') as received tomorrow. If it has not reached you, tap "Not received yet" now: ' || v_link);
      update sub_orders set receipt_reminders = 3 where id = r.id;
      v_rem := v_rem + 1;
    elsif (r.receipt_reminders = 0 and r.dispatched_at <= now() - interval '3 days')
       or (r.receipt_reminders = 1 and r.dispatched_at <= now() - interval '7 days') then
      perform queue_notification(r.order_id, 'have you collected your parcel from Shop ' || r.shop_id || ' (LR ' || coalesce(r.lr_number, '-') ||
        ')? Please tap "I received it" here: ' || v_link || ' . If it has not reached you yet, tap "Not received yet".');
      update sub_orders set receipt_reminders = r.receipt_reminders + 1 where id = r.id;
      v_rem := v_rem + 1;
    end if;
  end loop;
  return jsonb_build_object('reminded', v_rem, 'auto', v_auto);
end $$;
revoke execute on function process_receipt_reminders() from public, anon, authenticated;
grant execute on function process_receipt_reminders() to service_role;

notify pgrst, 'reload schema';

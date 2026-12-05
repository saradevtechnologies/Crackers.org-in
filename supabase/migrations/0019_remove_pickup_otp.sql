-- 0019: remove the pickup OTP.
-- The customer and shop can't contact each other, so the shop could never get the code. Customers now
-- confirm receipt themselves (0017), with reminders, automatic confirmation and an admin override.
-- Existing delivered parts keep delivered_by = 'seller'. Run after 0018. Safe to run more than once.

-- Orders no longer create an OTP. Same as 0003, without the pickup_otps insert.
create or replace function place_order(p_items jsonb, p_ship jsonb, p_order_type text default 'retail')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_order_id uuid;
  v_pin text := trim(p_ship->>'pincode');
  v_state text := trim(p_ship->>'state');
  v_total numeric := 0;
  v_min numeric;
  v_seller record;
  v_sub_id uuid;
  v_bulk boolean := p_order_type = 'bulk';
  v_gstin text;
  v_shop_name text;
begin
  if v_uid is null then raise exception 'Sign in to place an order'; end if;
  if p_order_type not in ('retail', 'bulk') then raise exception 'Unknown order type'; end if;
  if v_pin !~ '^\d{6}$' then raise exception 'Enter a valid 6-digit PIN code'; end if;
  if coalesce(trim(p_ship->>'name'), '') = '' or coalesce(p_ship->>'phone', '') !~ '^\+?\d{10,13}$' then
    raise exception 'Enter your name and a valid mobile number';
  end if;
  if exists (select 1 from blocked_areas
             where (kind = 'pincode' and value = v_pin)
                or (kind = 'state' and lower(value) = lower(v_state))) then
    raise exception 'Delivery is not available in your area due to local regulations';
  end if;
  if v_bulk then
    if not is_bulk_buyer() then
      raise exception 'Bulk prices are not active on your account. Place a regular order, or renew your licence from My account.';
    end if;
    select gstin, shop_name into v_gstin, v_shop_name from bulk_applications where user_id = v_uid;
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then raise exception 'Your estimate is empty'; end if;

  -- Price every line on the server. Bulk orders use the bulk price where there is one.
  drop table if exists _lines;
  create temp table _lines on commit drop as
  select p.id as product_id, p.name, p.seller_id, s.shop_id, s.min_order,
         (i->>'qty')::int as qty,
         case when v_bulk then coalesce(b.bulk_price, p.price) else p.price end as unit_price
  from jsonb_array_elements(p_items) i
  join products p on p.id = (i->>'product_id')::uuid
  join sellers s on s.id = p.seller_id
  left join product_bulk_prices b on b.product_id = p.id
  where p.active and p.in_stock and s.status = 'approved' and (i->>'qty')::int > 0;

  if (select count(*) from _lines) <> jsonb_array_length(p_items) then
    raise exception 'Some items are no longer available. Refresh your estimate.';
  end if;

  for v_seller in
    select seller_id, shop_id, min_order, sum(unit_price * qty) as subtotal from _lines group by 1, 2, 3
  loop
    if v_seller.subtotal < v_seller.min_order then
      raise exception 'Shop % needs a minimum order of ₹%', v_seller.shop_id, v_seller.min_order;
    end if;
    v_total := v_total + v_seller.subtotal;
  end loop;

  if v_bulk then
    v_min := bulk_min_order();
    if v_total < v_min then
      raise exception 'Bulk orders must be at least %. Add % more or place a regular order.',
        format_inr(v_min), format_inr(v_min - v_total);
    end if;
  end if;

  insert into orders (order_no, customer_id, ship_name, ship_phone, ship_address, ship_city, ship_state,
                      ship_pincode, order_type, payment_method, buyer_gstin, buyer_shop_name, total)
  values ('ORD-' || nextval('order_no_seq'), v_uid, trim(p_ship->>'name'), p_ship->>'phone',
          trim(p_ship->>'address'), trim(p_ship->>'city'), v_state, v_pin,
          p_order_type, case when v_bulk then 'bank_transfer' else 'upi' end, v_gstin, v_shop_name, v_total)
  returning id into v_order_id;

  for v_seller in
    select seller_id, shop_id, sum(unit_price * qty) as subtotal from _lines group by 1, 2
  loop
    insert into sub_orders (order_id, seller_id, shop_id, subtotal, ship_name, ship_city, ship_pincode, ship_phone_masked,
                            order_type, buyer_gstin, buyer_shop_name)
    values (v_order_id, v_seller.seller_id, v_seller.shop_id, v_seller.subtotal, trim(p_ship->>'name'),
            trim(p_ship->>'city'), v_pin, mask_phone(p_ship->>'phone'), p_order_type, v_gstin, v_shop_name)
    returning id into v_sub_id;

    insert into order_items (sub_order_id, product_id, name, price, qty)
    select v_sub_id, product_id, name, unit_price, qty from _lines where seller_id = v_seller.seller_id;
  end loop;

  insert into order_events (order_id, status, note)
  values (v_order_id, 'payment_pending', case when v_bulk then 'Bulk order placed' else 'Order placed' end);
  return v_order_id;
end $$;
revoke execute on function place_order(jsonb, jsonb, text) from public, anon;

-- Dispatch message without the OTP.
create or replace function seller_dispatch(p_sub_id uuid, p_transport text, p_lr text, p_photo_url text)
returns void language plpgsql security definer set search_path = public as $$
declare v_order uuid; v_shop text;
begin
  if coalesce(trim(p_transport), '') = '' or coalesce(trim(p_lr), '') = '' then
    raise exception 'Enter the transport name and LR number';
  end if;
  update sub_orders set status = 'dispatched', dispatched_at = now(),
         transport_name = trim(p_transport), lr_number = trim(p_lr), lr_photo_url = p_photo_url
  where id = p_sub_id and seller_id = my_seller_id() and status in ('confirmed', 'packed')
  returning order_id, shop_id into v_order, v_shop;
  if v_order is null then raise exception 'Order cannot be dispatched'; end if;
  insert into order_events (order_id, sub_order_id, status, note)
  values (v_order, p_sub_id, 'dispatched', trim(p_transport) || ' LR ' || trim(p_lr));
  perform queue_notification(v_order, 'items from Shop ' || v_shop || ' are dispatched by ' || trim(p_transport) ||
          ', LR ' || trim(p_lr) || '. After you collect it, tap "I received it" here: ' || site_url() || '/orders/' || v_order);
end $$;

-- The shop can no longer mark delivered with a code.
drop function if exists seller_mark_delivered(uuid, text);
drop table if exists pickup_otps;

notify pgrst, 'reload schema';

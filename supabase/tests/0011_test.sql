-- Tests for 0011 (referrals) and 0012 (WhatsApp). Reuses owner A (…a1) and seller S1 (…d1) from earlier fixtures.
reset role;
update sellers set status = 'approved' where id = '10000000-0000-0000-0000-000000000001';

do $$
declare i int; ok boolean := false;
begin
  for i in 1..5 loop
    insert into seller_referrals (referrer_id, company_name, owner_name, mobile, email, gst_number, address, licence_number, licence_expiry, token_hash, token_expires_at)
    values ('10000000-0000-0000-0000-000000000001', 'New ' || i, 'Owner', '+91970000000' || i, 'new' || i || '@t.in', '33AAAAA000' || i || 'Z1Z5', 'Sivakasi', 'RL' || i, '2030-01-01', 'h' || i, now() + interval '7 days');
  end loop;
  begin
    insert into seller_referrals (referrer_id, company_name, owner_name, mobile, email, gst_number, address, licence_number, licence_expiry)
    values ('10000000-0000-0000-0000-000000000001', 'New 6', 'Owner', '+919700000006', 'new6@t.in', '33AAAAA0006Z1Z5', 'Sivakasi', 'RL6', '2030-01-01');
  exception when others then ok := sqlerrm like '%5 referrals%';
  end;
  insert into test_results (name, ok, detail) values ('18a at most 5 referrals can wait', ok, '');

  update seller_referrals set token_expires_at = now() - interval '1 day' where email = 'new1@t.in';
  insert into seller_referrals (referrer_id, company_name, owner_name, mobile, email, gst_number, address, licence_number, licence_expiry, token_expires_at)
  values ('10000000-0000-0000-0000-000000000001', 'New 1', 'Owner', '+919700000001', 'new1@t.in', '33AAAAA0001Z1Z5', 'Sivakasi', 'RL1', '2030-01-01', now() + interval '7 days');
  insert into test_results (name, ok, detail) select '18b an expired referral frees its place', count(*) = 1, count(*)::text from seller_referrals where status = 'expired';

  update seller_referrals set status = 'cancelled' where email = 'new2@t.in';
  ok := false;
  begin
    insert into seller_referrals (referrer_id, company_name, owner_name, mobile, email, gst_number, address, licence_number, licence_expiry)
    values ('10000000-0000-0000-0000-000000000001', 'Dup', 'Owner', '+919700000099', 'NEW3@t.in', '33AAAAA0099Z1Z5', 'Sivakasi', 'RL99', '2030-01-01');
  exception when unique_violation then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('18c the same email cannot wait twice', ok, '');

  ok := false;
  update sellers set status = 'suspended' where id = '10000000-0000-0000-0000-000000000001';
  begin
    insert into seller_referrals (referrer_id, company_name, owner_name, mobile, email, gst_number, address, licence_number, licence_expiry)
    values ('10000000-0000-0000-0000-000000000001', 'S', 'Owner', '+919700000098', 's@t.in', '33AAAAA0098Z1Z5', 'Sivakasi', 'RL98', '2030-01-01');
  exception when others then ok := sqlerrm like '%approved shops%';
  end;
  update sellers set status = 'approved' where id = '10000000-0000-0000-0000-000000000001';
  insert into test_results (name, ok, detail) values ('18d a suspended shop cannot refer', ok, '');
end $$;

select set_config('request.jwt.claim.sub', (select user_id::text from sellers where id = '10000000-0000-0000-0000-000000000001'), false);
set role authenticated;
do $$
declare n int; ok boolean := false;
begin
  select count(*) into n from seller_referrals;
  insert into test_results (name, ok, detail) values ('18e sellers cannot read referrals directly', n = 0, n::text);
  begin
    update seller_referrals set status = 'approved';
  exception when insufficient_privilege then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('18f sellers cannot approve a referral', ok, '');
  ok := false;
  begin
    perform queue_order_details((select id from orders limit 1), true);
  exception when insufficient_privilege then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('19a users cannot queue messages themselves', ok, '');
  select count(*) into n from whatsapp_health;
  insert into test_results (name, ok, detail) values ('19b only admins read the WhatsApp health', n = 0, n::text);
end $$;
reset role;

-- Public registration duplicate check
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000011d1', 'reg@test.in');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000011d1', false);
update sellers set contact_phone = '+919800000001' where id = '10000000-0000-0000-0000-000000000001';
set role authenticated;
do $$
declare ok boolean := false; v text; msg text := '';
begin
  begin
    perform register_seller('Copy', '33AAAAA1234A1Z5', '9800000001', 'copy@test.in', 'Sivakasi', 'NEW-L', 'x', '2030-01-01');
  exception when others then msg := sqlerrm; ok := msg = 'This mobile number is already registered.';
  end;
  insert into test_results (name, ok, detail) values ('18g register refuses a used mobile without naming the shop', ok, msg);
  v := register_seller('Fresh', '33bbbbb1234a1z5', '+91 97111 11111', 'Fresh@Test.in', 'Sivakasi', 'NEW-L', 'x', '2030-01-01');
  insert into test_results (name, ok, detail) values ('18h a fresh shop registers', v ~ '^\d{5}$', v);
end $$;
reset role;

-- WhatsApp messages
do $$
declare v_order uuid; v_cust uuid; v_sub sub_orders; n int; v text; p text; r boolean;
begin
  select s.* into v_sub from sub_orders s join order_items i on i.sub_order_id = s.id where s.status <> 'cancelled' limit 1;
  v_order := v_sub.order_id;
  select customer_id into v_cust from orders where id = v_order;

  update profiles set whatsapp_opt_in = false where id = v_cust;
  r := queue_order_details(v_order);
  select count(*) into n from notifications where order_id = v_order;
  perform queue_notification(v_order, 'test update');
  insert into test_results (name, ok, detail)
    select '19c a customer who said no gets no messages', not r and count(*) = n, count(*)::text from notifications where order_id = v_order;

  update profiles set whatsapp_opt_in = true where id = v_cust;
  r := queue_order_details(v_order);
  insert into test_results (name, ok, detail) values ('19d order details are queued once', r and not queue_order_details(v_order), r::text);
  select message, template_params->>2 into v, p from notifications where order_id = v_order and kind = 'order_details';
  insert into test_results (name, ok, detail) values ('19e details have items, total and link', v like '% × %' and v like '%Total: ₹%' and v like '%/orders/' || v_order || '%', v);
  insert into test_results (name, ok, detail) values ('19f template text has no line breaks', p !~ '[\n\t]' and p like '%Total%', p);

  delete from notifications where kind = 'shop_order';
  update sub_orders set status = 'awaiting_payment' where id = v_sub.id;
  update sub_orders set status = 'confirmed' where id = v_sub.id;
  insert into test_results (name, ok, detail)
    select '19g the shop is told about a paid order, without the customer''s phone', count(*) = 1 and bool_and(message not like '%' || (select right(ship_phone, 10) from orders where id = v_order) || '%'), max(message)
      from notifications where kind = 'shop_order';
end $$;

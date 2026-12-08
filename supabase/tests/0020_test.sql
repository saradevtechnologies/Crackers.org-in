-- Tests for 0020 (QR delivery). Customer C …c1, other customer B …b1, admin A …a1, shops S1 …d1 (11111) and S2 …d2 (22222).
-- Token hashes are made-up 43-character base64url strings: the app computes the real ones.

reset role;
update sellers set status = 'approved', min_order = 0 where id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002');
update profiles set phone = '+919811100000' where id = '00000000-0000-0000-0000-0000000000a1';
insert into products (id, seller_id, name, mrp, price, image_urls) values
  ('20000000-0000-0000-0000-000000000201', '10000000-0000-0000-0000-000000000001', 'Q1 Rockets', 1200, 1000, '{https://x/201.jpg}'),
  ('20000000-0000-0000-0000-000000000202', '10000000-0000-0000-0000-000000000002', 'Q2 Shots', 2500, 2000, '{https://x/202.jpg}');
create function pg_temp.h(p text) returns text language sql as $$ select rpad(p, 43, 'x') $$;
create function pg_temp.sub(p_order text, p_shop text) returns uuid language sql as $$
  select s.id from sub_orders s where s.order_id = (select id from test_ctx where k = p_order) and s.shop_id = p_shop $$;

-- Three orders from C, each with a part from S1 and S2. q1 and q2 get paid now; q3 is for cancellation.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$
declare v uuid; i int;
  ship jsonb := '{"name":"Kumar","phone":"+919876500001","address":"3 St","city":"Chennai","state":"Tamil Nadu","pincode":"600001"}';
begin
  for i in 1..4 loop
    v := place_order('[{"product_id":"20000000-0000-0000-0000-000000000201","qty":2},
                       {"product_id":"20000000-0000-0000-0000-000000000202","qty":1}]', ship, 'retail');
    insert into test_ctx values ('q' || i, v);
    perform submit_payment(v, '20000000000' || i, null);
  end loop;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select admin_confirm_payment((select id from test_ctx where k = 'q' || i)) from generate_series(1, 4) i;
reset role;

-- ---------- 30. Labels on payment confirm ----------
insert into test_results (name, ok, detail)
  select '30a one label per paid part, with a 4-digit code', count(*) = 8 and bool_and(l.handover_code ~ '^\d{4}$') and count(distinct l.sub_order_id) = 8,
         count(*)::text
    from delivery_labels l join sub_orders s on s.id = l.sub_order_id
   where s.order_id in (select id from test_ctx where k like 'q_');
insert into test_results (name, ok, detail)
  select '30b the shop''s paid message has the handover code and label link',
         n.message like '%Handover code: ' || l.handover_code || '. Write this code on the LR%' and n.message like '%/seller/orders/' || l.sub_order_id || '/label',
         left(n.message, 120)
    from delivery_labels l join notifications n on n.order_id = (select id from test_ctx where k = 'q1') and n.kind = 'shop_order' and n.to_phone = '+919800000001'
   where l.sub_order_id = pg_temp.sub('q1', '11111');
insert into test_results (name, ok, detail)
  select '30c clients cannot read labels directly', not has_table_privilege('authenticated', 'delivery_labels', 'select'), '';

-- ---------- 31. Seller label ----------
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
do $$
declare j jsonb; msg text := '';
begin
  j := seller_label(pg_temp.sub('q1', '11111'), 3);
  insert into test_results (name, ok, detail) values ('31a seller gets label data (code, version, boxes) without the customer phone',
    j->>'shop_id' = '11111' and (j->>'box_count')::int = 3 and (j->>'token_version')::int = 1 and j->>'handover_code' ~ '^\d{4}$'
      and j->>'ship_phone_masked' like '******%' and not (j::text like '%9876500001%'), j::text);
  begin perform seller_label(pg_temp.sub('q1', '22222'), 1); exception when others then msg := sqlerrm; end;
  insert into test_results (name, ok, detail) values ('31b seller cannot get another shop''s label', msg = 'Order not found', msg);
  perform seller_label_register(pg_temp.sub('q1', '11111'), 1, pg_temp.h('q1s1'), 'q1s1xx');
  perform seller_label_register(pg_temp.sub('q1', '11111'), 1, pg_temp.h('q1s1'), 'q1s1xx');  -- reprint: same hash is fine
  msg := '';
  begin perform seller_label_register(pg_temp.sub('q1', '11111'), 1, pg_temp.h('other'), 'other'); exception when others then msg := sqlerrm; end;
  insert into test_results (name, ok, detail) values ('31c a different hash for the same version is refused', msg like 'Label token mismatch%', msg);
  perform seller_label_register(pg_temp.sub('q2', '11111'), 1, pg_temp.h('q2s1'), 'q2s1');
  perform seller_label_register(pg_temp.sub('q4', '11111'), 1, pg_temp.h('q4s1'), 'q4s1');
  perform seller_label_register(pg_temp.sub('q3', '11111'), 1, pg_temp.h('q3s1'), 'q3s1');
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', false);
select seller_label_register(pg_temp.sub('q1', '22222'), 1, pg_temp.h('q1s2'), 'q1s2');
select seller_label_register(pg_temp.sub('q2', '22222'), 1, pg_temp.h('q2s2'), 'q2s2');
select seller_label_register(pg_temp.sub('q4', '22222'), 1, pg_temp.h('q4s2'), 'q4s2');
insert into test_results (name, ok, detail)
  select '31d seller sees handover codes for own open parts only', count(*) = 2, count(*)::text
    from seller_handover_codes(array[pg_temp.sub('q1', '22222'), pg_temp.sub('q2', '22222'), pg_temp.sub('q1', '11111')]);

-- ---------- 32. Scanning before dispatch, wrong people ----------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
insert into test_results (name, ok, detail)
  select '32a not dispatched yet is refused', r->>'error' = 'not_dispatched', r::text from (select customer_confirm_by_token(pg_temp.h('q1s1')) r) x;
insert into test_results (name, ok, detail)
  select '32b unknown token', r->>'error' = 'not_found', r::text from (select customer_confirm_by_token(pg_temp.h('nope')) r) x;

-- Dispatch q1, q2 and q4 (both shops).
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select seller_dispatch(pg_temp.sub(k, '11111'), 'KPN', 'LR1' || k, null) from (values ('q1'), ('q2'), ('q4')) v(k);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', false);
select seller_dispatch(pg_temp.sub(k, '22222'), 'ABT', 'LR2' || k, null) from (values ('q1'), ('q2'), ('q4')) v(k);
reset role;
insert into test_results (name, ok, detail)
  select '32c dispatch message: LR, how to collect, no code', count(*) = 1 and bool_and(message not like '%' || l.handover_code || '%'), count(*)::text
    from notifications n, delivery_labels l
   where n.order_id = (select id from test_ctx where k = 'q1') and n.kind = 'dispatched' and n.message like '%LR number: LR1q1. To collect: give the LR number%'
     and l.sub_order_id = pg_temp.sub('q1', '11111');

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
insert into test_results (name, ok, detail)
  select '32d another customer learns nothing', r = '{"ok": false, "error": "wrong_account"}'::jsonb, r::text
    from (select customer_confirm_by_token(pg_temp.h('q1s1')) r) x;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
insert into test_results (name, ok, detail)
  select '32e the seller cannot confirm their own parcel', r->>'error' = 'wrong_account', r::text
    from (select customer_confirm_by_token(pg_temp.h('q1s1')) r) x;
reset role;
insert into test_results (name, ok, detail)
  select '32f still dispatched after the refused scans', status = 'dispatched', status::text from sub_orders where id = pg_temp.sub('q1', '11111');

-- ---------- 33. Two-shop order ----------
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
create temp table _scan1 as select customer_confirm_by_token(pg_temp.h('q1s1')) r;
create temp table _ev1 as select count(*) n from order_events where order_id = (select id from test_ctx where k = 'q1');
create temp table _scan2 as select customer_confirm_by_token(pg_temp.h('q1s1')) r;
reset role;
insert into test_results (name, ok, detail)
  select '33a first scan: this shop delivered, other shop still on the way, code shown',
         (r->>'ok')::boolean and not (r->>'already_delivered')::boolean and r->>'shop_id' = '11111' and (r->>'items')::int = 2
           and r->>'handover_code' = (select handover_code from delivery_labels where sub_order_id = pg_temp.sub('q1', '11111'))
           and r->'others' = '[{"lr": "LR2q1", "status": "dispatched", "shop_id": "22222"}]'::jsonb and not (r->>'order_completed')::boolean,
         r::text from _scan1;
insert into test_results (name, ok, detail)
  select '33b only that part is delivered, via qr by the customer; order still confirmed',
         s.status = 'delivered' and s.delivered_via = 'qr' and s.delivered_by = '00000000-0000-0000-0000-0000000000c1'
           and (select status from sub_orders where id = pg_temp.sub('q1', '22222')) = 'dispatched' and o.status = 'confirmed',
         s.status || '/' || o.status
    from sub_orders s join orders o on o.id = s.order_id where s.id = pg_temp.sub('q1', '11111');
insert into test_results (name, ok, detail)
  select '33c second scan says already delivered and adds nothing',
         (r->>'already_delivered')::boolean and (select n from _ev1) = (select count(*) from order_events where order_id = (select id from test_ctx where k = 'q1')),
         r->>'already_delivered' from _scan2;
insert into test_results (name, ok, detail)
  select '33d customer told 1 more parcel on the way; shop told it is delivered',
         exists (select 1 from notifications where order_id = (select id from test_ctx where k = 'q1') and kind = 'delivered'
                  and message like '%Shop 11111''s parcel for order%1 more parcel(s) still on the way.%')
     and exists (select 1 from notifications where order_id = (select id from test_ctx where k = 'q1') and kind = 'delivered'
                  and to_phone = '+919800000001' and message like '%(scanned by customer). It will be added to your payout after%'), '';

-- ---------- 34. Revoked label ----------
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select admin_regenerate_label(pg_temp.sub('q1', '22222'), true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
insert into test_results (name, ok, detail)
  select '34a old QR after regenerate is refused', r->>'error' = 'revoked', r::text from (select customer_confirm_by_token(pg_temp.h('q1s2')) r) x;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', false);
do $$
declare j jsonb := seller_label(pg_temp.sub('q1', '22222'), null);
begin
  insert into test_results (name, ok, detail) values ('34b new version, not registered yet', (j->>'token_version')::int = 2 and not (j->>'registered')::boolean, j::text);
  perform seller_label_register(pg_temp.sub('q1', '22222'), 2, pg_temp.h('q1s2v2'), 'q1s2v2');
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
create temp table _scan3 as select customer_confirm_by_token(pg_temp.h('q1s2v2')) r;
reset role;
insert into test_results (name, ok, detail)
  select '34c new label works and the second scan completes the order',
         (r->>'order_completed')::boolean and (select status from orders where id = (select id from test_ctx where k = 'q1')) = 'completed', r::text from _scan3;
insert into test_results (name, ok, detail)
  select '34d regenerate is logged and the shop is told', exists (select 1 from admin_activity where action = 'delivery.regenerate' and target_id = pg_temp.sub('q1', '22222')::text)
     and exists (select 1 from notifications where kind = 'label' and to_phone = '+919800000002'), '';

-- ---------- 35. Cancelled part is ignored ----------
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', false);
select seller_cancel_sub_order(pg_temp.sub('q3', '22222'), 'Out of stock');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select seller_dispatch(pg_temp.sub('q3', '11111'), 'KPN', 'LR1q3', null);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
create temp table _scan4 as select customer_confirm_by_token(pg_temp.h('q3s1')) r;
reset role;
insert into test_results (name, ok, detail)
  select '35a a cancelled part does not hold the order open', (select status from orders where id = (select id from test_ctx where k = 'q3')) = 'completed',
         (select status::text from orders where id = (select id from test_ctx where k = 'q3'));

-- ---------- 36. Problems and payouts ----------
-- q1 S1 was delivered "3 days ago" (outside 48 h); q3 S1 just now.
update sub_orders set delivered_at = now() - interval '3 days' where id = pg_temp.sub('q1', '11111');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$
declare msg text := '';
begin
  begin perform customer_report_issue(pg_temp.sub('q1', '11111'), 'damaged', 'Box wet', null); exception when others then msg := sqlerrm; end;
  insert into test_results (name, ok, detail) values ('36a a problem after the window is refused', msg like 'Problems can be reported within 48 hours%', msg);
  perform customer_report_issue(pg_temp.sub('q3', '11111'), 'missing_items', 'One box missing', null);
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
do $$
declare msg text := '';
begin
  begin perform customer_report_issue(pg_temp.sub('q3', '11111'), 'damaged', null, null); exception when others then msg := sqlerrm; end;
  insert into test_results (name, ok, detail) values ('36b others cannot report on your order', msg = 'Order not found', msg);
end $$;
reset role;
insert into test_results (name, ok, detail)
  select '36c the problem is open and the shop and admins are told', s.issue_status = 'open' and s.issue_type = 'missing_items'
     and (select count(*) from notifications where kind = 'problem' and order_id = s.order_id and to_phone in ('+919800000001', '+919811100000')) = 2,
         s.issue_status
    from sub_orders s where s.id = pg_temp.sub('q3', '11111');
update sub_orders set delivered_at = now() - interval '3 days' where id = pg_temp.sub('q3', '11111');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
insert into test_results (name, ok, detail)
  select '36d payable: delivered over 48 h ago without a problem; open problem held back',
         bool_or(sub_order_id = pg_temp.sub('q1', '11111')) and not bool_or(sub_order_id = pg_temp.sub('q3', '11111'))
           and not bool_or(sub_order_id = pg_temp.sub('q1', '22222')),
         string_agg(shop_id, ',')
    from payable_sub_orders;
select admin_resolve_issue(pg_temp.sub('q3', '11111'), 'Shop sent the missing box');
insert into test_results (name, ok, detail)
  select '36e resolved problem becomes payable', count(*) = 1, count(*)::text from payable_sub_orders where sub_order_id = pg_temp.sub('q3', '11111');

-- ---------- 37. Reminders and auto-confirm ----------
-- q2 S1: dispatched 9 days ago. q2 S2: 9 days ago with an open problem. q4 S1: 3 days ago.
reset role;
update sub_orders set dispatched_at = now() - interval '9 days' where id in (pg_temp.sub('q2', '11111'), pg_temp.sub('q2', '22222'));
update sub_orders set dispatched_at = now() - interval '3 days' where id = pg_temp.sub('q4', '11111');
update sub_orders set issue_status = 'open', issue_type = 'not_received', issue_reported_at = now() where id = pg_temp.sub('q2', '22222');
create temp table _j1 as select auto_confirm_deliveries() a, send_delivery_reminders() r;
insert into test_results (name, ok, detail)
  select '37a no auto-confirm before the second reminder; one reminder sent (not to the open problem)', a = 0 and r = 1, a || '/' || r from _j1;
insert into test_results (name, ok, detail)
  select '37b reminder text', exists (select 1 from notifications where order_id = (select id from test_ctx where k = 'q2') and kind = 'reminder'
     and message like '%Did you collect your parcel for order%Shop 11111, LR LR1q2%reply DELIVERED%it will be marked delivered on%'), '';
create temp table _j2 as select send_delivery_reminders() r;
create temp table _j3 as select send_delivery_reminders() r2, auto_confirm_deliveries() a;
insert into test_results (name, ok, detail)
  select '37c second reminder once, then auto-confirm', (select r from _j2) = 1 and r2 = 0 and a = 1, (select r from _j2) || '/' || r2 || '/' || a from _j3;
insert into test_results (name, ok, detail)
  select '37d auto-confirmed and logged; open problem and recent dispatch untouched',
         (select delivered_via from sub_orders where id = pg_temp.sub('q2', '11111')) = 'auto'
     and (select status from sub_orders where id = pg_temp.sub('q2', '22222')) = 'dispatched'
     and (select status from sub_orders where id = pg_temp.sub('q4', '11111')) = 'dispatched'
     and exists (select 1 from admin_activity where action = 'delivery.auto_confirm' and target_id = pg_temp.sub('q2', '11111')::text), '';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$
declare ok boolean := false;
begin
  begin perform auto_confirm_deliveries(); exception when insufficient_privilege then ok := true; end;
  insert into test_results (name, ok, detail) values ('37e customers cannot run the daily jobs', ok, '');
end $$;

-- ---------- 38. Damaged QR: code after step-up OTP ----------
do $$
declare msg text := '';
begin
  begin perform customer_get_handover_code(pg_temp.sub('q4', '11111')); exception when others then msg := sqlerrm; end;
  insert into test_results (name, ok, detail) values ('38a code needs a verified mobile first', msg = 'Verify your mobile number first', msg);
end $$;
reset role;
insert into delivery_code_otps (user_id, sub_order_id, code_hash, expires_at, verified_at)
values ('00000000-0000-0000-0000-0000000000c1', pg_temp.sub('q4', '11111'), 'x', now() + interval '5 minutes', now());
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
create temp table _code as select customer_get_handover_code(pg_temp.sub('q4', '11111')) c;
select customer_confirm_by_code(pg_temp.sub('q4', '11111'));
reset role;
insert into test_results (name, ok, detail)
  select '38b verified: the code is shown', c = (select handover_code from delivery_labels where sub_order_id = pg_temp.sub('q4', '11111')), c from _code;
insert into test_results (name, ok, detail)
  select '38c confirmed with the code', delivered_via = 'code', coalesce(delivered_via, 'null') from sub_orders where id = pg_temp.sub('q4', '11111');

-- ---------- 39. WhatsApp replies (service role) ----------
insert into test_results (name, ok, detail)
  select '39a reply from another number is ignored',
         customer_reply('+919000000000', (select order_no from orders where id = (select id from test_ctx where k = 'q4')), 'DELIVERED')->>'error' = 'not_found', '';
create temp table _reply as
  select customer_reply('919876500001', lower((select order_no from orders where id = (select id from test_ctx where k = 'q4'))), 'delivered') r;
insert into test_results (name, ok, detail)
  select '39b DELIVERED from the order''s number confirms the parts on their way',
         (r->>'count')::int = 1 and (select delivered_via from sub_orders where id = pg_temp.sub('q4', '22222')) = 'reply', r::text from _reply;

-- ---------- 40. Admin confirm, and the old OTP is gone ----------
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$
declare msg text := '';
begin
  begin perform admin_confirm_delivery(pg_temp.sub('q2', '22222'), '  '); exception when others then msg := sqlerrm; end;
  insert into test_results (name, ok, detail) values ('40a admin confirm needs a reason', msg = 'Enter a reason', msg);
  perform admin_confirm_delivery(pg_temp.sub('q2', '22222'), 'Customer confirmed on call');
end $$;
reset role;
insert into test_results (name, ok, detail)
  select '40b admin confirm: via support, logged', s.delivered_via = 'support' and s.delivered_by = '00000000-0000-0000-0000-0000000000a1'
     and exists (select 1 from admin_activity where action = 'delivery.confirm' and target_id = s.id::text), coalesce(s.delivered_via, 'null')
    from sub_orders s where s.id = pg_temp.sub('q2', '22222');
insert into test_results (name, ok, detail)
  select '40c pickup_otps and seller_mark_delivered no longer exist',
         to_regclass('public.pickup_otps') is null and to_regprocedure('seller_mark_delivered(uuid, text)') is null
     and to_regprocedure('customer_confirm_received(uuid)') is null, '';

-- Tests for 0017 (customer confirms receipt, reminders, automatic confirmation, admin override).
-- Customer C is …c1, bulk buyer B is …b1 (another customer), admin A is …a1, shops S1 …d1 and S2 …d2.

-- Own products, so changes made by earlier tests don't matter.
reset role;
update sellers set status = 'approved', min_order = 0 where id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002');
insert into products (id, seller_id, name, mrp, price, image_urls) values
  ('20000000-0000-0000-0000-000000000171', '10000000-0000-0000-0000-000000000001', 'R1 Rockets', 1200, 1000, '{https://x/171.jpg}'),
  ('20000000-0000-0000-0000-000000000172', '10000000-0000-0000-0000-000000000002', 'R2 Shots', 2500, 2000, '{https://x/172.jpg}');

-- Two orders from C, each with a part from S1 and a part from S2, paid and dispatched.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$
declare v_id uuid;
  ship jsonb := '{"name":"Kumar","phone":"+919876500001","address":"3 St","city":"Chennai","state":"Tamil Nadu","pincode":"600001"}';
begin
  v_id := place_order('[{"product_id":"20000000-0000-0000-0000-000000000171","qty":1},
                        {"product_id":"20000000-0000-0000-0000-000000000172","qty":1}]', ship, 'retail');
  insert into test_ctx values ('r1', v_id);
  perform submit_payment(v_id, '170000000001', null);
  v_id := place_order('[{"product_id":"20000000-0000-0000-0000-000000000171","qty":1},
                        {"product_id":"20000000-0000-0000-0000-000000000172","qty":1}]', ship, 'retail');
  insert into test_ctx values ('r2', v_id);
  perform submit_payment(v_id, '170000000002', null);
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select admin_confirm_payment((select id from test_ctx where k = 'r1'));
select admin_confirm_payment((select id from test_ctx where k = 'r2'));
reset role;
insert into test_ctx
  select k || '_' || s.shop_id, s.id from test_ctx c join sub_orders s on s.order_id = c.id where c.k in ('r1', 'r2');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select seller_dispatch((select id from test_ctx where k = 'r1_11111'), 'KPN', 'LR171', null);
select seller_dispatch((select id from test_ctx where k = 'r2_11111'), 'KPN', 'LR172', null);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', false);
select seller_dispatch((select id from test_ctx where k = 'r1_22222'), 'ABT', 'LR173', null);
select seller_dispatch((select id from test_ctx where k = 'r2_22222'), 'ABT', 'LR174', null);

reset role;
insert into test_results (name, ok, detail)
  select '23a dispatch message tells the customer how to confirm', count(*) = 4, count(*)::text
    from notifications where order_id in (select id from test_ctx where k in ('r1', 'r2'))
     and message like '%tap "I received it" here: %/orders/%';

-- Another customer can't confirm or report C's parcel.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
do $$
declare a text := ''; b text := '';
begin
  begin perform customer_confirm_received((select id from test_ctx where k = 'r1_11111'));
  exception when others then a := sqlerrm; end;
  begin perform customer_report_not_received((select id from test_ctx where k = 'r1_11111'), null);
  exception when others then b := sqlerrm; end;
  insert into test_results (name, ok, detail) values ('23b another customer cannot confirm or report it',
    a = 'Order not found' and b = 'This parcel is not on its way', a || ' / ' || b);
end $$;

-- C confirms the S1 part of r1, and reports the S2 part as not received.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
select customer_confirm_received((select id from test_ctx where k = 'r1_11111'));
select customer_report_not_received((select id from test_ctx where k = 'r1_22222'), '  Transport says it has not arrived  ');
do $$
declare msg text := '';
begin
  begin perform customer_confirm_received((select id from test_ctx where k = 'r1_11111'));
  exception when others then msg := sqlerrm; end;
  insert into test_results (name, ok, detail) values ('23c confirming twice is refused', msg like 'This parcel is not on its way%', msg);
end $$;
reset role;
insert into test_results (name, ok, detail)
  select '23d customer confirmation marks it delivered', status = 'delivered' and delivered_by = 'customer' and delivered_at is not null,
         status || '/' || coalesce(delivered_by, 'null')
    from sub_orders where id = (select id from test_ctx where k = 'r1_11111');
insert into test_results (name, ok, detail)
  select '23e the shop is told it is payable', count(*) = 1, count(*)::text
    from notifications where to_phone = '+919800000001' and message like '%confirmed they received your parcel (LR LR171)%';
insert into test_results (name, ok, detail)
  select '23f not received is saved (trimmed) and the order is still open',
         s.receipt_issue = 'Transport says it has not arrived' and s.status = 'dispatched' and o.status = 'confirmed',
         coalesce(s.receipt_issue, 'null') || '/' || o.status
    from sub_orders s join orders o on o.id = s.order_id where s.id = (select id from test_ctx where k = 'r1_22222');

-- Reminders and automatic confirmation. Move dispatch dates back.
update sub_orders set dispatched_at = now() - interval '4 days'  where id = (select id from test_ctx where k = 'r2_11111');
update sub_orders set dispatched_at = now() - interval '15 days' where id = (select id from test_ctx where k = 'r2_22222');
update sub_orders set dispatched_at = now() - interval '30 days' where id = (select id from test_ctx where k = 'r1_22222');
-- Already confirmed by the customer, dispatched long ago: must get nothing.
update sub_orders set dispatched_at = now() - interval '10 days' where id = (select id from test_ctx where k = 'r1_11111');
create temp table _run1 as select process_receipt_reminders() as r;
create temp table _run2 as select process_receipt_reminders() as r;
insert into test_results (name, ok, detail)
  select '23g one reminder and one automatic confirmation; a reported parcel is skipped',
         (r->>'reminded')::int = 1 and (r->>'auto')::int = 1, r::text from _run1;
insert into test_results (name, ok, detail)
  select '23h running again the same day sends nothing', (r->>'reminded')::int = 0 and (r->>'auto')::int = 0, r::text from _run2;
insert into test_results (name, ok, detail)
  select '23i reminder counted and message has the link', s.receipt_reminders = 1 and exists (
           select 1 from notifications n where n.order_id = s.order_id and n.message like '%have you collected your parcel from Shop 11111%/orders/%'),
         s.receipt_reminders::text
    from sub_orders s where s.id = (select id from test_ctx where k = 'r2_11111');
insert into test_results (name, ok, detail)
  select '23j auto confirmation after 14 days', status = 'delivered' and delivered_by = 'auto', status || '/' || coalesce(delivered_by, 'null')
    from sub_orders where id = (select id from test_ctx where k = 'r2_22222');
insert into test_results (name, ok, detail)
  select '23k reported parcel is not auto-confirmed', status = 'dispatched', status::text
    from sub_orders where id = (select id from test_ctx where k = 'r1_22222');

insert into test_results (name, ok, detail)
  select '23s no reminders once the customer has confirmed', count(n.id) = 0 and max(s.receipt_reminders) = 0, count(n.id)::text
    from sub_orders s left join notifications n on n.order_id = s.order_id
     and (n.message like '%have you collected your parcel from Shop 11111%' or n.message like '%as received tomorrow%')
   where s.id = (select id from test_ctx where k = 'r1_11111')
   group by s.id;

-- The day before the automatic confirmation: last notice, once.
update sub_orders set dispatched_at = now() - interval '13 days 1 hour' where id = (select id from test_ctx where k = 'r2_11111');
create temp table _run3 as select process_receipt_reminders() as r;
insert into test_results (name, ok, detail)
  select '23l last notice the day before', (select (r->>'reminded')::int = 1 from _run3) and receipt_reminders = 3 and exists (
           select 1 from notifications n where n.order_id = s.order_id and n.message like '%as received tomorrow%'),
         receipt_reminders::text
    from sub_orders s where s.id = (select id from test_ctx where k = 'r2_11111');

-- Only the service role runs the daily job.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$
declare ok boolean := false;
begin
  begin perform process_receipt_reminders();
  exception when insufficient_privilege then ok := true; end;
  insert into test_results (name, ok, detail) values ('23m customers cannot run the daily job', ok, '');
end $$;

-- Admin override: customers and shops can't use it; an admin can.
do $$
declare msg text := '';
begin
  begin perform admin_mark_delivered((select id from test_ctx where k = 'r1_22222'), null);
  exception when others then msg := sqlerrm; end;
  insert into test_results (name, ok, detail) values ('23n customers cannot use the admin override', msg = 'Not allowed', msg);
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select admin_mark_delivered((select id from test_ctx where k = 'r1_22222'), 'Transport office confirmed pickup');
reset role;
insert into test_results (name, ok, detail)
  select '23o admin marks it delivered and the order completes', s.status = 'delivered' and s.delivered_by = 'admin' and o.status = 'completed',
         s.status || '/' || coalesce(s.delivered_by, 'null') || '/' || o.status
    from sub_orders s join orders o on o.id = s.order_id where s.id = (select id from test_ctx where k = 'r1_22222');
insert into test_results (name, ok, detail)
  select '23p admin override is logged', count(*) = 1, count(*)::text
    from admin_activity where action = 'sub_order.delivered' and target_id = (select id from test_ctx where k = 'r1_22222')::text;

-- 0019: the pickup OTP is gone. No code in new orders or dispatch messages, and the shop can't mark delivered.
reset role;
insert into test_results (name, ok, detail)
  select '23q no pickup OTP table or shop delivery function',
         to_regclass('public.pickup_otps') is null and to_regprocedure('seller_mark_delivered(uuid, text)') is null, '';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$
declare v_id uuid;
begin
  v_id := place_order('[{"product_id":"20000000-0000-0000-0000-000000000171","qty":1}]',
    '{"name":"Kumar","phone":"+919876500001","address":"3 St","city":"Chennai","state":"Tamil Nadu","pincode":"600001"}', 'retail');
  insert into test_ctx values ('r3', v_id);
  perform submit_payment(v_id, '170000000003', null);
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select admin_confirm_payment((select id from test_ctx where k = 'r3'));
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select seller_dispatch((select id from sub_orders where order_id = (select id from test_ctx where k = 'r3')), 'KPN', 'LR175', null);
reset role;
insert into test_results (name, ok, detail)
  select '23r orders still work; dispatch message has no OTP but has the confirm link',
         count(*) = 1, count(*)::text
    from notifications where order_id = (select id from test_ctx where k = 'r3')
     and message like '%LR LR175. After you collect it, tap "I received it" here: %' and message not ilike '%otp%';

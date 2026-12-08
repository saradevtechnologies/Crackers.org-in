-- Tests for 0004_admin_tools.sql. Runs after 0003_test.sql and reuses its fixtures
-- (admin A, customer C, bulk buyer B, sellers S1 = shop 11111, S2 = shop 22222, products P1–P3).

-- Staff admin T
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000f2', 'staff@test.in', '{"full_name":"Staff"}');
update profiles set role = 'admin', admin_level = 'staff' where id = '00000000-0000-0000-0000-0000000000f2';
update profiles set admin_level = 'owner' where id = '00000000-0000-0000-0000-0000000000a1';

-- ---------- 10. Owner vs staff ----------
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
do $$
declare n int; ok boolean := false;
begin
  update app_settings set value = '50' where key = 'commission_percent';
  get diagnostics n = row_count;
  insert into test_results (name, ok, detail) values ('10a staff cannot change settings', n = 0, n::text);
  begin
    perform admin_set_seller_commission('10000000-0000-0000-0000-000000000002', 5);
  exception when others then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('10b staff cannot change commission', ok, '');
  ok := false;
  begin
    perform admin_create_payouts(now());
  exception when others then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('10c staff cannot create payouts', ok, '');
  ok := false;
  begin
    perform admin_set_admin('00000000-0000-0000-0000-0000000000f2', 'owner');
  exception when others then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('10d staff cannot promote themselves', ok, '');
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$
declare n int; ok boolean := false;
begin
  update app_settings set value = '10' where key = 'commission_percent';
  get diagnostics n = row_count;
  insert into test_results (name, ok, detail) values ('10e owner can change settings', n = 1, n::text);
  perform admin_set_seller_commission('10000000-0000-0000-0000-000000000002', 5);
  begin
    perform admin_set_admin('00000000-0000-0000-0000-0000000000a1', 'staff');
  exception when others then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('10f the last owner cannot demote themselves', ok, '');
end $$;

-- ---------- 11. Commission snapshot, invoices on confirm ----------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$
declare v_id uuid;
begin
  v_id := place_order('[{"product_id":"20000000-0000-0000-0000-000000000001","qty":2},
                        {"product_id":"20000000-0000-0000-0000-000000000003","qty":1}]',
    '{"name":"Kumar","phone":"+919876500001","address":"3 St","city":"Chennai","state":"Tamil Nadu","pincode":"600001"}', 'retail');
  insert into test_ctx values ('o4', v_id);
  perform submit_payment(v_id, '998877665544', null);
end $$;
reset role;
insert into test_results (name, ok, detail)
  select '11a commission fixed per shop at order time (default 10%, S2 override 5%)',
         bool_and(case shop_id when '11111' then commission_percent = 10 when '22222' then commission_percent = 5 end),
         string_agg(shop_id || '=' || commission_percent, ' ')
    from sub_orders where order_id = (select id from test_ctx where k = 'o4');

-- Staff confirms both payments
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
select admin_confirm_payment((select id from test_ctx where k = 'o4'));
select admin_confirm_payment((select id from test_ctx where k = 'upi_order'));
reset role;
insert into test_results (name, ok, detail)
  select '11b invoices use one platform-wide number per financial year',
         array_agg(invoice_no order by invoice_no) = array['CRK/' || india_fy() || '/00001', 'CRK/' || india_fy() || '/00002', 'CRK/' || india_fy() || '/00003'],
         string_agg(invoice_no, ' ' order by invoice_no)
    from invoices;
insert into test_results (name, ok, detail)
  select '11c invoice is issued by crackers.org.in, shop shown by ID only', count(*) = 1, max(issuer_name)
    from invoices where order_id = (select id from test_ctx where k = 'o4') and issuer_name = 'CRACKERS.ORG.IN'
     and shop_id = '11111' and issuer_address like '%Naranapuram%' and jsonb_array_length(items) = 1 and total = 2000;
insert into test_results (name, ok, detail)
  select '11d confirm message includes the invoice link', count(*) >= 1, max(message) from notifications
   where order_id = (select id from test_ctx where k = 'o4') and message like '%Invoices: %/orders/%';
insert into test_results (name, ok, detail)
  select '11e staff confirmation is logged with the staff user', count(*) = 2, count(*)::text from admin_activity
   where action = 'payment.confirm' and actor_id = '00000000-0000-0000-0000-0000000000f2';

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
insert into test_results (name, ok, detail)
  select '11f customer reads own invoices', count(*) = 3, count(*)::text from invoices;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
insert into test_results (name, ok, detail)
  select '11g another customer reads none of them', count(*) = 0, count(*)::text from invoices;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', false);
insert into test_results (name, ok, detail)
  select '11h seller reads only their own invoices', count(*) = 1 and bool_and(shop_id = '22222'), count(*)::text from invoices;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
insert into test_results (name, ok, detail)
  select '11i staff cannot read the activity log', count(*) = 0, count(*)::text from admin_activity;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$
declare ok boolean := false;
begin
  begin
    perform log_activity('fake', 'x', 'y');
  exception when others then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('11j customers cannot write to the activity log', ok, '');
end $$;

-- ---------- 12. Refund when a shop cancels after payment ----------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', false);
select seller_cancel_sub_order(
  (select id from sub_orders where order_id = (select id from test_ctx where k = 'o4') and shop_id = '22222'), 'Out of stock');
reset role;
insert into test_results (name, ok, detail)
  select '12a refund owed is created automatically', count(*) = 1 and max(amount) = 2000, coalesce(max(amount)::text, 'none')
    from refunds where order_id = (select id from test_ctx where k = 'o4') and status = 'pending';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
select admin_mark_refunded((select id from refunds where order_id = (select id from test_ctx where k = 'o4')), 'RFND123');
reset role;
insert into test_results (name, ok, detail)
  select '12b refund marked done with reference', status = 'refunded' and reference = 'RFND123', status
    from refunds where order_id = (select id from test_ctx where k = 'o4');

-- ---------- 13. Weekly payouts ----------
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select seller_dispatch(
  (select id from sub_orders where order_id = (select id from test_ctx where k = 'o4') and shop_id = '11111'), 'KPN', 'LR1', null);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
insert into test_results (name, ok, detail)
  select '13a dispatched but not delivered is not payable yet', count(*) = 0, count(*)::text from payable_sub_orders;
-- Delivered (0020: support confirms; QR scans are tested in 0020_test), then past the 48 h problem window.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select admin_confirm_delivery(
  (select id from sub_orders where order_id = (select id from test_ctx where k = 'o4') and shop_id = '11111'), 'Test delivery');
reset role;
update sub_orders set delivered_at = now() - interval '3 days'
 where order_id = (select id from test_ctx where k = 'o4') and shop_id = '11111';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
insert into test_results (name, ok, detail)
  select '13a2 owner sees what S1 is owed once delivered', count(*) = 1 and sum(net) = 1800, coalesce(sum(net)::text, 'none')
    from payable_sub_orders;
insert into test_results (name, ok, detail) select '13b create payouts makes one per shop', admin_create_payouts(now()) = 1, '';
insert into test_results (name, ok, detail) select '13c running it again adds nothing', admin_create_payouts(now()) = 0, '';
insert into test_results (name, ok, detail)
  select '13d payout totals: gross, commission, net', gross = 2000 and commission = 200 and net = 1800 and status = 'pending',
         gross || '/' || commission || '/' || net
    from payouts;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
insert into test_results (name, ok, detail) select '13e seller sees own payout', count(*) = 1, count(*)::text from payouts;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', false);
insert into test_results (name, ok, detail) select '13f other seller sees none', count(*) = 0, count(*)::text from payouts;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
insert into test_results (name, ok, detail) select '13g staff cannot see payouts', count(*) = 0, count(*)::text from payouts;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select admin_mark_payout_paid((select id from payouts limit 1), 'utr555');
reset role;
insert into test_results (name, ok, detail)
  select '13h payout paid, seller told on WhatsApp', p.status = 'paid' and p.utr = 'UTR555'
         and exists (select 1 from notifications n where n.to_phone = '+919800000001' and n.message like '%payout%UTR555%'),
         p.status
    from payouts p;
insert into test_results (name, ok, detail)
  select '13i service role finds a phone login (any format)', find_user_by_phone('+91 98765 00001') = '00000000-0000-0000-0000-0000000000c1', '';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$
declare ok boolean := false;
begin
  begin
    perform find_user_by_phone('919876500001');
  exception when insufficient_privilege then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('13j even admins cannot look up logins by phone from the browser', ok, '');
end $$;
reset role;
insert into test_results (name, ok, detail)
  select '14a orders are published for live updates', count(*) = 1, count(*)::text
    from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'orders';

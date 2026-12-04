-- Tests for 0015 (self-registered shops verify their email before approval). Owner A is …a1.
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000015d1', 'newshop@test.in', '{"full_name":"New Shop"}');
insert into sellers (id, user_id, shop_id, company_name, gst_number, contact_phone, email, address, licence_number, status, email_verify_required) values
  ('10000000-0000-0000-0000-000000000015', '00000000-0000-0000-0000-0000000015d1', '99915', 'New Shop', '33NEWSH0000Z1Z5', '+919800000015', 'newshop@test.in', 'Sivakasi', 'L15', 'pending', true);

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$
declare ok boolean := false; n int;
begin
  select count(*) into n from admin_unverified_seller_ids() x where x = '10000000-0000-0000-0000-000000000015';
  insert into test_results (name, ok, detail) values ('21a admins see the shop as unverified', n = 1, n::text);
  begin
    perform admin_set_seller_status('10000000-0000-0000-0000-000000000015', 'approved', null);
  exception when others then ok := sqlerrm like '%not verified its email%';
  end;
  insert into test_results (name, ok, detail) values ('21b no approval before the email is verified', ok, '');
  perform admin_set_seller_status('10000000-0000-0000-0000-000000000015', 'rejected', 'Licence unclear');
  insert into test_results (name, ok, detail) values ('21c rejecting still works', true, '');
end $$;

reset role;
update auth.users set email_confirmed_at = now() where id = '00000000-0000-0000-0000-0000000015d1';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$
declare s text;
begin
  perform admin_set_seller_status('10000000-0000-0000-0000-000000000015', 'approved', null);
  select status into s from sellers where id = '10000000-0000-0000-0000-000000000015';
  insert into test_results (name, ok, detail) values ('21d approval works once the email is verified', s = 'approved', s);
end $$;

-- Customers can't list unverified shops.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000009d1', false);
do $$
declare ok boolean := false;
begin
  begin
    perform admin_unverified_seller_ids();
  exception when others then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('21e only admins can list unverified shops', ok, '');
end $$;
reset role;

-- Tests for 0009_delete_seller.sql. Reuses owner A (…a1), staff T (…f2) and seller S1 (…d1, has orders) from earlier fixtures.
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000009d1', 'testshop@test.in', '{"full_name":"Test Shop"}');
update profiles set role = 'seller' where id = '00000000-0000-0000-0000-0000000009d1';
insert into sellers (id, user_id, shop_id, company_name, gst_number, contact_phone, email, address, licence_number, status, min_order) values
  ('10000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-0000000009d1', '99999', 'Test Shop', '33ZZZZZ0000Z1Z5', '+919800000099', 'testshop@test.in', 'Sivakasi', 'L9', 'approved', 5000);
insert into products (seller_id, name, mrp, price, image_urls) values ('10000000-0000-0000-0000-000000000009', 'Test rocket', 100, 90, '{https://x/r.jpg}');

set role authenticated;

-- Staff can't delete.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
do $$
declare ok boolean := false;
begin
  begin
    perform admin_delete_seller('10000000-0000-0000-0000-000000000009', '99999');
  exception when others then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('17a staff cannot delete a seller', ok, '');
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$
declare ok boolean; r jsonb; n int;
begin
  ok := false;
  begin
    perform admin_delete_seller('10000000-0000-0000-0000-000000000009', '12345');
  exception when others then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('17b the shop ID must be typed to confirm', ok, '');

  ok := false;
  begin
    perform admin_delete_seller('10000000-0000-0000-0000-000000000001', '11111');
  exception when others then ok := sqlerrm like '%has orders%';
  end;
  insert into test_results (name, ok, detail) values ('17c a shop with orders cannot be deleted', ok, '');

  r := admin_delete_seller('10000000-0000-0000-0000-000000000009', ' 99999 ', ' test shop ');
  insert into test_results (name, ok, detail) values ('17d a test shop is deleted and its login marked for removal',
    (r->>'remove_login')::boolean and r->>'user_id' = '00000000-0000-0000-0000-0000000009d1', r::text);
end $$;
reset role;

insert into test_results (name, ok, detail)
  select '17e the shop and its products are gone',
    not exists (select 1 from sellers where id = '10000000-0000-0000-0000-000000000009')
    and not exists (select 1 from products where seller_id = '10000000-0000-0000-0000-000000000009'), '';
insert into test_results (name, ok, detail)
  select '17f the delete and its reason are in the activity log', count(*) = 1 and max(details->>'reason') = 'test shop', count(*)::text
    from admin_activity where action = 'seller.delete' and target_id = '10000000-0000-0000-0000-000000000009';
insert into test_results (name, ok, detail)
  select '17g the shop with orders is untouched', count(*) = 1, count(*)::text
    from sellers where id = '10000000-0000-0000-0000-000000000001';

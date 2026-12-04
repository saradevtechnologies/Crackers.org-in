-- Tests for 0014 (product photos, pieces per box).
reset role;
do $$
declare ok boolean := false; v text; n int;
begin
  begin
    insert into products (seller_id, name, mrp, price) values ('10000000-0000-0000-0000-000000000001', 'No photo', 10, 9);
  exception when others then ok := sqlerrm like '%at least 1 photo%';
  end;
  insert into test_results (name, ok, detail) values ('20a a listed product needs a photo', ok, '');

  insert into products (seller_id, name, mrp, price, active) values ('10000000-0000-0000-0000-000000000001', 'Draft', 10, 9, false);
  insert into test_results (name, ok, detail) values ('20b a hidden product can be saved without photos', true, '');

  ok := false;
  begin
    insert into products (seller_id, name, mrp, price, image_urls) values ('10000000-0000-0000-0000-000000000001', 'Four', 10, 9, '{a,b,c,d}');
  exception when check_violation then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('20c at most 3 photos', ok, '');

  insert into products (seller_id, name, mrp, price, image_urls) values ('10000000-0000-0000-0000-000000000001', 'Two', 10, 9, '{https://x/a.jpg,https://x/b.jpg}');
  select image_url into v from products where name = 'Two';
  insert into test_results (name, ok, detail) values ('20d the first photo is the main photo', v = 'https://x/a.jpg', v);

  update products set in_stock = false where name = 'P1 Gift box';
  insert into test_results (name, ok, detail) values ('20e other edits to a listed product still work', true, '');
end $$;

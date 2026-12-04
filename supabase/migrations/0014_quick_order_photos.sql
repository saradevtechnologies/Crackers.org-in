-- 0014: product photos (up to 3), pieces per box and offer text for Quick order; Hindi category names;
-- indexes the Supabase performance advisor asked for. Run after 0012. Safe to re-run.

alter table products add column if not exists image_urls text[] not null default '{}';
alter table products add column if not exists pieces_per_box int;
alter table products add column if not exists offer_text text;
alter table products drop constraint if exists products_image_urls_max;
alter table products add constraint products_image_urls_max check (cardinality(image_urls) <= 3);
alter table products drop constraint if exists products_pieces_check;
alter table products add constraint products_pieces_check check (pieces_per_box is null or pieces_per_box between 1 and 100000);
alter table products drop constraint if exists products_offer_len;
alter table products add constraint products_offer_len check (offer_text is null or char_length(offer_text) <= 120);

-- Existing single photo becomes the first of the list.
update products set image_urls = array[image_url] where image_url is not null and cardinality(image_urls) = 0;

-- "1 box = 10 pcs", "1 pkt = 50 pcs", "25 items", "1 pc" -> pieces per box.
update products
   set pieces_per_box = coalesce(
         (regexp_match(pack_info, '=\s*(\d+)\s*(pcs?|pieces?|items?)', 'i'))[1]::int,
         (regexp_match(pack_info, '^\s*(\d+)\s*(pcs?|pieces?|items?)\s*$', 'i'))[1]::int)
 where pieces_per_box is null and pack_info is not null;

-- image_url always mirrors the first photo, so older code keeps working.
-- A product can only be listed (or newly listed) with at least one photo.
create or replace function products_photo_rule() returns trigger
language plpgsql as $$
begin
  new.image_urls := coalesce(new.image_urls, '{}');
  new.image_url := new.image_urls[1];
  if new.active and cardinality(new.image_urls) = 0
     and (tg_op = 'INSERT' or not old.active or old.image_urls is distinct from new.image_urls) then
    raise exception 'Add at least 1 photo before listing this product.';
  end if;
  return new;
end $$;
drop trigger if exists products_photo_rule on products;
create trigger products_photo_rule before insert or update on products
for each row execute function products_photo_rule();

-- Hindi category names (the language switch is now English / Hindi).
alter table categories add column if not exists name_hi text;
update categories c set name_hi = v.hi from (values
  ('sparklers', 'फुलझड़ी'), ('flower-pots', 'अनार'), ('chakkars', 'चकरी'), ('rockets', 'रॉकेट'),
  ('bombs', 'बम'), ('fancy', 'फैंसी और आकाशीय'), ('kids', 'बच्चों के पटाखे'), ('gift-boxes', 'गिफ्ट बॉक्स')
) as v(slug, hi) where c.slug = v.slug and c.name_hi is null;

-- Foreign keys used in joins and deletes.
create index if not exists order_items_sub_order_idx on order_items (sub_order_id);
create index if not exists order_items_product_idx on order_items (product_id);
create index if not exists order_events_order_idx on order_events (order_id);
create index if not exists refunds_order_idx on refunds (order_id);
create index if not exists invoices_seller_idx on invoices (seller_id);
create index if not exists admin_activity_actor_idx on admin_activity (actor_id);
create index if not exists products_active_shop_idx on products (shop_id) where active;

notify pgrst, 'reload schema';

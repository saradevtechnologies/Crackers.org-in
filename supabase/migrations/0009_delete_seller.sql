-- 0009: delete a seller completely (owners only; meant for test shops)
--   Refused when the shop has any orders, invoices or payouts, so money records are never lost.
--   Deletes the shop and everything that hangs off it (products, payout requests, invoice counters).
--   Tells the server whether the login itself can be removed too; the server then deletes the
--   login (auth user, which removes the profile) and the shop's files in storage.
-- Run after 0007 (and 0008 if you have it). Safe to re-run.

create or replace function admin_delete_seller(p_seller_id uuid, p_confirm text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s sellers%rowtype;
  v_role text;
  v_remove_login boolean;
begin
  if not is_owner() then raise exception 'Only an owner can delete a seller.'; end if;
  select * into s from sellers where id = p_seller_id for update;
  if not found then raise exception 'Seller not found.'; end if;
  if upper(btrim(coalesce(p_confirm, ''))) <> upper(s.shop_id) then
    raise exception 'Type the shop ID % exactly to confirm.', s.shop_id;
  end if;
  if exists (select 1 from sub_orders where seller_id = s.id) then
    raise exception 'This shop has orders, so it can''t be deleted. Suspend it instead.';
  end if;
  if exists (select 1 from payouts where seller_id = s.id) or exists (select 1 from invoices where seller_id = s.id) then
    raise exception 'This shop has payouts or invoices, so it can''t be deleted. Suspend it instead.';
  end if;

  select role::text into v_role from profiles where id = s.user_id;
  -- Keep the login if it's an admin's, or if it has placed orders as a customer.
  v_remove_login := coalesce(v_role, '') <> 'admin'
    and not exists (select 1 from orders where customer_id = s.user_id);

  perform log_activity('seller.delete', 'seller', s.id::text,
    jsonb_build_object('shop_id', s.shop_id, 'company', s.company_name, 'login_removed', v_remove_login));

  delete from sellers where id = s.id;
  if not v_remove_login and v_role = 'seller' then
    update profiles set role = 'customer' where id = s.user_id;
  end if;

  return jsonb_build_object('user_id', s.user_id, 'remove_login', v_remove_login, 'shop_id', s.shop_id);
end $$;

revoke execute on function admin_delete_seller(uuid, text) from public, anon;
grant execute on function admin_delete_seller(uuid, text) to authenticated;

-- Clean-up from 0008 (no longer used), in case 0008 isn't run.
drop function if exists user_has_password(uuid);

-- Make the API see the new function straight away.
notify pgrst, 'reload schema';

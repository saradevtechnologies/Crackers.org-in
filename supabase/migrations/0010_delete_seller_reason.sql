-- 0010: optional reason when deleting a seller, kept in the activity log.
-- Same rules as 0009. Run after 0009. Safe to re-run.

drop function if exists admin_delete_seller(uuid, text);

create or replace function admin_delete_seller(p_seller_id uuid, p_confirm text, p_reason text default null)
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
    jsonb_build_object('shop_id', s.shop_id, 'company', s.company_name, 'login_removed', v_remove_login,
                       'reason', nullif(left(btrim(coalesce(p_reason, '')), 500), '')));

  delete from sellers where id = s.id;
  if not v_remove_login and v_role = 'seller' then
    update profiles set role = 'customer' where id = s.user_id;
  end if;

  return jsonb_build_object('user_id', s.user_id, 'remove_login', v_remove_login, 'shop_id', s.shop_id);
end $$;

revoke execute on function admin_delete_seller(uuid, text, text) from public, anon;
grant execute on function admin_delete_seller(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';

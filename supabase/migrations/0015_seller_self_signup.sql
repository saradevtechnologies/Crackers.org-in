-- 0015: seller self-registration from the public /sell/start form.
-- The shop is saved as pending and an email is sent to verify the address. Admins can approve it only
-- after the email is verified. Shops added by admins, or registered while signed in, don't need this.

alter table sellers add column if not exists email_verify_required boolean not null default false;

-- Is this shop still waiting for its owner to verify the email?
create or replace function seller_email_unverified(p_seller_id uuid) returns boolean
language sql stable security definer set search_path = public, auth as $$
  select coalesce((
    select s.email_verify_required
           and exists (select 1 from auth.users u where u.id = s.user_id and u.email_confirmed_at is null)
    from sellers s where s.id = p_seller_id
  ), false);
$$;
revoke execute on function seller_email_unverified(uuid) from public, anon, authenticated;

-- For the admin Sellers list: pending shops whose email isn't verified yet.
create or replace function admin_unverified_seller_ids() returns setof uuid
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  return query
    select s.id from sellers s join auth.users u on u.id = s.user_id
    where s.email_verify_required and u.email_confirmed_at is null;
end $$;
revoke execute on function admin_unverified_seller_ids() from public, anon;
grant execute on function admin_unverified_seller_ids() to authenticated;

-- Same as 0004, plus: no approval before the email is verified.
create or replace function admin_set_seller_status(p_seller_id uuid, p_status seller_status, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare s sellers;
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  if p_status = 'approved' and seller_email_unverified(p_seller_id) then
    raise exception 'This shop has not verified its email yet. Approve it after the seller clicks the link in the verification email.';
  end if;
  update sellers set status = p_status, admin_note = p_note where id = p_seller_id returning * into s;
  if s.id is null then raise exception 'Seller not found'; end if;
  perform log_activity('seller.' || p_status::text, 'seller', p_seller_id::text, jsonb_build_object('note', p_note));
  perform queue_message(s.contact_phone, s.company_name,
    case p_status
      when 'approved' then 'your shop ' || s.shop_id || ' is approved on crackers.org.in. Log in and add your products: ' || site_url() || '/seller'
      when 'rejected' then 'your shop registration was not approved: ' || coalesce(p_note, 'no reason given') || '. Fix it and contact support.'
      when 'suspended' then 'your shop ' || s.shop_id || ' is paused: ' || coalesce(p_note, 'contact support') || '.'
      else 'your shop status changed to ' || p_status::text || '.'
    end);
end $$;

notify pgrst, 'reload schema';

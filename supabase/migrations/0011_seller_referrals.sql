-- 0011: approved sellers can refer new sellers; an admin approves.
--   A referral lives in its own table, so nobody gets a shop or a login before approval.
--   Flow: awaiting_consent (new shop confirms by email link) -> pending (admin) -> approved / rejected.
--   Sellers never read this table directly: the server shows them only their own referrals' name and status.
--   Also adds the missing duplicate and format checks to register_seller (public "Register your shop").
-- Run after 0010. Safe to re-run.

create table if not exists seller_referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid references sellers(id) on delete set null,
  company_name text not null,
  owner_name text not null,
  mobile text not null,               -- +91XXXXXXXXXX
  email text not null,                -- lower case
  gst_number text not null,
  address text not null,
  licence_number text not null,
  licence_expiry date not null,
  licence_path text,                  -- private "licences" bucket, referrals/ folder (admins only)
  status text not null default 'awaiting_consent'
    check (status in ('awaiting_consent', 'pending', 'approving', 'approved', 'rejected', 'declined', 'cancelled', 'expired')),
  token_hash text,
  token_expires_at timestamptz,
  consented_at timestamptz,
  reject_reason text,
  decided_by uuid references profiles(id) on delete set null,
  decided_at timestamptz,
  seller_id uuid references sellers(id) on delete set null,
  created_at timestamptz not null default now()
);

-- The same shop can't be waiting twice, whoever refers it.
create unique index if not exists seller_ref_email_open on seller_referrals (lower(email)) where status in ('awaiting_consent', 'pending', 'approving');
create unique index if not exists seller_ref_mobile_open on seller_referrals (mobile) where status in ('awaiting_consent', 'pending', 'approving');
create unique index if not exists seller_ref_gst_open on seller_referrals (upper(gst_number)) where status in ('awaiting_consent', 'pending', 'approving');
create unique index if not exists seller_ref_licence_open on seller_referrals (lower(licence_number)) where status in ('awaiting_consent', 'pending', 'approving');
create index if not exists seller_ref_referrer_idx on seller_referrals (referrer_id, created_at desc);
create index if not exists seller_ref_status_idx on seller_referrals (status);
create unique index if not exists seller_ref_token_idx on seller_referrals (token_hash);

alter table seller_referrals enable row level security;
revoke all on seller_referrals from anon, authenticated;
grant select on seller_referrals to authenticated;
drop policy if exists seller_ref_admin on seller_referrals;
create policy seller_ref_admin on seller_referrals for select using (is_admin());

-- Only approved shops can refer, and at most 5 can be waiting at once.
create or replace function check_seller_referral() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update seller_referrals set status = 'expired'
   where status = 'awaiting_consent' and token_expires_at < now();
  perform 1 from sellers where id = new.referrer_id and status = 'approved' for update;
  if not found then raise exception 'Only approved shops can refer a seller.'; end if;
  if (select count(*) from seller_referrals
       where referrer_id = new.referrer_id and status in ('awaiting_consent', 'pending', 'approving')) >= 5 then
    raise exception 'You already have 5 referrals waiting. Try again when one is decided.';
  end if;
  return new;
end $$;
revoke execute on function check_seller_referral() from public, anon, authenticated;

drop trigger if exists seller_referral_check on seller_referrals;
create trigger seller_referral_check before insert on seller_referrals
for each row execute function check_seller_referral();

-- Public "Register your shop": same checks as everywhere else. The message never says which shop matched.
create or replace function register_seller(
  p_company_name text, p_gst_number text, p_contact_phone text, p_email text,
  p_address text, p_licence_number text, p_licence_path text, p_licence_expiry date
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_shop text;
  v_ten text := right(regexp_replace(coalesce(p_contact_phone, ''), '\D', '', 'g'), 10);
  v_gst text := upper(regexp_replace(coalesce(p_gst_number, ''), '\s', '', 'g'));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_lic text := btrim(coalesce(p_licence_number, ''));
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from sellers where user_id = auth.uid()) then
    raise exception 'You have already registered a shop';
  end if;
  if v_ten !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a 10-digit mobile number.'; end if;
  if v_gst !~ '^[0-9]{2}[A-Z0-9]{13}$' then raise exception 'Enter a valid 15-character GST number.'; end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then raise exception 'Enter a valid email.'; end if;
  if btrim(coalesce(p_company_name, '')) = '' or btrim(coalesce(p_address, '')) = '' or v_lic = '' then
    raise exception 'Fill in shop name, address and licence number.';
  end if;

  if exists (select 1 from sellers where right(regexp_replace(contact_phone, '\D', '', 'g'), 10) = v_ten) then
    raise exception 'This mobile number is already registered.';
  end if;
  if exists (select 1 from sellers where lower(btrim(email)) = v_email) then raise exception 'This email is already registered.'; end if;
  if exists (select 1 from sellers where upper(gst_number) = v_gst) then raise exception 'This GSTIN is already registered.'; end if;
  if exists (select 1 from sellers where lower(btrim(licence_number)) = lower(v_lic)) then
    raise exception 'This licence number is already registered.';
  end if;

  v_shop := generate_shop_id();
  insert into sellers (user_id, shop_id, company_name, gst_number, contact_phone, email, address,
                       licence_number, licence_path, licence_expiry)
  values (auth.uid(), v_shop, btrim(p_company_name), v_gst, '+91' || v_ten, v_email, btrim(p_address),
          v_lic, p_licence_path, p_licence_expiry);
  update profiles set role = 'seller' where id = auth.uid() and role = 'customer';
  return v_shop;
end $$;

notify pgrst, 'reload schema';

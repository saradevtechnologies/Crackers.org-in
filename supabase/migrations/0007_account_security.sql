-- 0007: account security
--   * The mobile used for password-reset codes can't be changed by the user themselves.
--   * A shop's WhatsApp number, UPI ID and payout bank account can't be edited directly. Bank changes
--     are requests that an owner approves; the shop is alerted on its registered number each time.
-- Run after 0006.

-- ---------- 1. Profiles: only the name is self-editable ----------
revoke update on profiles from authenticated, anon;
grant update (full_name) on profiles to authenticated;

-- ---------- 2. Sellers: money and alert fields are locked ----------
revoke update on sellers from authenticated, anon;
grant update (email, address, min_order, licence_path, licence_expiry) on sellers to authenticated;

-- ---------- 3. Payout account change requests ----------
create table if not exists payout_account_requests (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references sellers(id) on delete cascade,
  account_name text,
  account_number text,
  ifsc text,
  upi_id text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  requested_by uuid,
  created_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  note text
);
create unique index if not exists payout_account_requests_one_pending on payout_account_requests (seller_id) where status = 'pending';
create index if not exists payout_account_requests_status on payout_account_requests (status, created_at);

alter table payout_account_requests enable row level security;
drop policy if exists "par read" on payout_account_requests;
create policy "par read" on payout_account_requests for select to authenticated
  using (is_admin() or seller_id in (select id from sellers where user_id = auth.uid()));
revoke insert, update, delete on payout_account_requests from authenticated, anon;
grant select on payout_account_requests to authenticated;

create or replace function mask_account(p text) returns text
language sql immutable set search_path = public as $$
  select case when p is null or p = '' then null else '••••' || right(p, 4) end
$$;

/** Seller asks to change where their payouts go. Replaces any earlier pending request. */
create or replace function request_payout_change(p_account_name text, p_account_number text, p_ifsc text, p_upi_id text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  s sellers%rowtype;
  v_name text := nullif(btrim(coalesce(p_account_name, '')), '');
  v_no text := nullif(regexp_replace(coalesce(p_account_number, ''), '\s', '', 'g'), '');
  v_ifsc text := nullif(upper(btrim(coalesce(p_ifsc, ''))), '');
  v_upi text := nullif(btrim(coalesce(p_upi_id, '')), '');
  v_id uuid;
  v_what text;
begin
  select * into s from sellers where user_id = auth.uid();
  if not found then raise exception 'Not a seller'; end if;
  if v_no is not null and v_no !~ '^\d{6,20}$' then raise exception 'Account number should be 6 to 20 digits.'; end if;
  if v_ifsc is not null and v_ifsc !~ '^[A-Z]{4}0[A-Z0-9]{6}$' then raise exception 'IFSC is 11 characters, like SBIN0001234.'; end if;
  if v_upi is not null and v_upi !~ '^[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}$' then raise exception 'UPI ID looks wrong, like shopname@okbank.'; end if;
  if (v_name is null) <> (v_no is null) or (v_no is null) <> (v_ifsc is null) then
    raise exception 'Fill in account name, number and IFSC together.';
  end if;
  if v_no is null and v_upi is null then raise exception 'Add a bank account or a UPI ID.'; end if;
  if v_name is not distinct from s.payout_account_name and v_no is not distinct from s.payout_account_number
     and v_ifsc is not distinct from s.payout_ifsc and v_upi is not distinct from s.upi_id then
    raise exception 'These are already your payout details.';
  end if;

  update payout_account_requests set status = 'cancelled', decided_at = now(), note = 'Replaced by a newer request'
   where seller_id = s.id and status = 'pending';
  insert into payout_account_requests (seller_id, account_name, account_number, ifsc, upi_id, requested_by)
  values (s.id, v_name, v_no, v_ifsc, v_upi, auth.uid())
  returning id into v_id;

  v_what := coalesce('bank account ' || mask_account(v_no), 'UPI ' || v_upi);
  perform queue_message(s.contact_phone, s.company_name,
    'a request to change your payout account to ' || v_what || ' was made from your seller login. '
    || 'Payouts keep going to your current account until our team checks it with you. '
    || 'If this wasn''t you, reply to this message or call us straight away.');
  return v_id;
end $$;

create or replace function cancel_payout_change()
returns void language plpgsql security definer set search_path = public as $$
begin
  update payout_account_requests set status = 'cancelled', decided_at = now(), note = 'Cancelled by the seller'
   where status = 'pending' and seller_id in (select id from sellers where user_id = auth.uid());
end $$;

/** Owner approves or rejects a payout account change. Approving copies it onto the shop. */
create or replace function admin_decide_payout_change(p_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  r payout_account_requests%rowtype;
  s sellers%rowtype;
begin
  if not is_owner() then raise exception 'Only an owner can approve payout accounts'; end if;
  select * into r from payout_account_requests where id = p_id for update;
  if not found or r.status <> 'pending' then raise exception 'This request is no longer pending'; end if;
  if not p_approve and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'Enter a reason for the seller.'; end if;
  select * into s from sellers where id = r.seller_id;

  update payout_account_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = auth.uid(), decided_at = now(), note = nullif(btrim(coalesce(p_note, '')), '')
   where id = p_id;

  if p_approve then
    update sellers set payout_account_name = r.account_name, payout_account_number = r.account_number,
                       payout_ifsc = r.ifsc, upi_id = r.upi_id
     where id = r.seller_id;
    perform queue_message(s.contact_phone, s.company_name,
      'your new payout account (' || coalesce('bank ' || mask_account(r.account_number), 'UPI ' || r.upi_id)
      || ') is approved. Weekly payouts will go there from now on.');
  else
    perform queue_message(s.contact_phone, s.company_name,
      'your payout account change was not approved: ' || btrim(p_note) || '. Payouts keep going to your current account.');
  end if;
  perform log_activity(case when p_approve then 'payout_account.approve' else 'payout_account.reject' end,
                       'seller', r.seller_id::text, jsonb_build_object('account', mask_account(r.account_number), 'upi', r.upi_id));
end $$;

/** Admin changes a shop's registered WhatsApp / contact number (sellers can't). */
create or replace function admin_set_seller_phone(p_seller_id uuid, p_phone text)
returns void language plpgsql security definer set search_path = public as $$
declare
  s sellers%rowtype;
  v text := '+91' || right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10);
begin
  if not is_admin() then raise exception 'Not allowed'; end if;
  if v !~ '^\+91[6-9]\d{9}$' then raise exception 'Enter a 10-digit mobile number.'; end if;
  select * into s from sellers where id = p_seller_id for update;
  if not found then raise exception 'Seller not found'; end if;
  if s.contact_phone = v then return; end if;
  update sellers set contact_phone = v where id = p_seller_id;
  -- Tell the old number, so a hijack can't go unnoticed.
  perform queue_message(s.contact_phone, s.company_name,
    'the WhatsApp number for your shop on crackers.org.in was changed to ••••' || right(v, 4) || '. If this wasn''t asked by you, call us.');
  perform log_activity('seller.phone', 'seller', p_seller_id::text, jsonb_build_object('to', '••••' || right(v, 4)));
end $$;

revoke execute on function request_payout_change(text, text, text, text) from public, anon;
revoke execute on function cancel_payout_change() from public, anon;
revoke execute on function admin_decide_payout_change(uuid, boolean, text) from public, anon;
revoke execute on function admin_set_seller_phone(uuid, text) from public, anon;
grant execute on function request_payout_change(text, text, text, text) to authenticated;
grant execute on function cancel_payout_change() to authenticated;
grant execute on function admin_decide_payout_change(uuid, boolean, text) to authenticated;
grant execute on function admin_set_seller_phone(uuid, text) to authenticated;

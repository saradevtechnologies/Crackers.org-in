-- Tests for 0007_account_security.sql. Reuses fixtures from 0003/0004:
-- owner admin A (…a1), staff admin T (…f2), customer C (…c1), seller S1 (…d1, shop 10000000-…-001, +919800000001).

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
do $$
declare ok boolean; n int;
begin
  ok := false;
  begin
    update sellers set payout_account_number = '999999999' where id = '10000000-0000-0000-0000-000000000001';
  exception when insufficient_privilege then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('15a seller cannot edit the payout bank account directly', ok, '');

  ok := false;
  begin
    update sellers set upi_id = 'thief@okbank' where id = '10000000-0000-0000-0000-000000000001';
  exception when insufficient_privilege then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('15b seller cannot edit UPI directly', ok, '');

  ok := false;
  begin
    update sellers set contact_phone = '+919000000000' where id = '10000000-0000-0000-0000-000000000001';
  exception when insufficient_privilege then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('15c seller cannot change the WhatsApp number', ok, '');

  ok := false;
  begin
    update profiles set phone = '+919000000000' where id = '00000000-0000-0000-0000-0000000000d1';
  exception when insufficient_privilege then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('15d nobody can change their own reset mobile', ok, '');

  update sellers set address = 'New godown, Sivakasi' where id = '10000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  insert into test_results (name, ok, detail) values ('15e seller can still edit the address', n = 1, n::text);

  ok := false;
  begin
    perform request_payout_change('S1 Fireworks', '1234567890', 'BAD', null);
  exception when others then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('15f a wrong IFSC is refused', ok, '');

  perform request_payout_change('S1 Fireworks', '1111222233', 'SBIN0001234', null);
  perform request_payout_change('S1 Fireworks', '1234567890', 'SBIN0001234', 's1@okbank');
  select count(*) into n from payout_account_requests where seller_id = '10000000-0000-0000-0000-000000000001' and status = 'pending';
  insert into test_results (name, ok, detail) values ('15g a newer request replaces the pending one', n = 1, n::text);

  select count(*) into n from sellers where id = '10000000-0000-0000-0000-000000000001' and payout_account_number = '1234567890';
  insert into test_results (name, ok, detail) values ('15i the account is unchanged until approved', n = 0, n::text);
end $$;

-- Staff can't approve; the customer can't see requests.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
do $$
declare ok boolean := false; v uuid;
begin
  select id into v from payout_account_requests where status = 'pending' limit 1;
  begin
    perform admin_decide_payout_change(v, true, null);
  exception when others then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('15j staff cannot approve payout accounts', ok, '');
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$
declare n int; ok boolean := false;
begin
  select count(*) into n from payout_account_requests;
  insert into test_results (name, ok, detail) values ('15k customers cannot see payout requests', n = 0, n::text);
  begin
    perform admin_set_seller_phone('10000000-0000-0000-0000-000000000001', '9000000000');
  exception when others then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('15l customers cannot change a shop mobile', ok, '');
end $$;

-- Owner: reject needs a reason, approve copies the account.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$
declare ok boolean := false; v uuid; n int;
begin
  select id into v from payout_account_requests where status = 'pending' limit 1;
  begin
    perform admin_decide_payout_change(v, false, '  ');
  exception when others then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('15m rejecting needs a reason', ok, '');

  perform admin_decide_payout_change(v, true, null);
  select count(*) into n from sellers
   where id = '10000000-0000-0000-0000-000000000001' and payout_account_number = '1234567890' and payout_ifsc = 'SBIN0001234' and upi_id = 's1@okbank';
  insert into test_results (name, ok, detail) values ('15n owner approval updates the shop', n = 1, n::text);

  ok := false;
  begin
    perform admin_decide_payout_change(v, true, null);
  exception when others then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('15o a request can only be decided once', ok, '');
end $$;

-- Staff admin changes the shop mobile; the old number is told.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', false);
do $$
declare n int;
begin
  perform admin_set_seller_phone('10000000-0000-0000-0000-000000000001', '98000 00009');
  select count(*) into n from sellers where id = '10000000-0000-0000-0000-000000000001' and contact_phone = '+919800000009';
  insert into test_results (name, ok, detail) values ('15p admin can change a shop mobile', n = 1, n::text);
end $$;
reset role;
insert into test_results (name, ok, detail)
  select '15q the old number is told about the change', count(*) = 1, count(*)::text
    from notifications where to_phone = '+919800000001' and message like '%was changed to ••••0009%';
insert into test_results (name, ok, detail)
  select '15h each request alerts the shop''s registered number', count(*) = 2, count(*)::text
    from notifications where to_phone = '+919800000001' and message like '%request to change your payout account%';

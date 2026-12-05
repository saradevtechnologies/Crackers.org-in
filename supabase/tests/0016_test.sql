-- Tests for 0016 (contact messages). Owner A is …a1; S1's login …d1 is a seller (not an admin).
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare ok boolean := false; n int;
begin
  insert into contact_messages (name, phone, message) values ('Ravi', '+919876543210', 'Do you deliver to Chennai?');
  insert into test_results (name, ok, detail) values ('22a anyone can send a contact message', true, '');
  begin
    insert into contact_messages (name, phone, message) values ('R', 'abc', 'hi');
  exception when check_violation then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('22b bad name, phone or message is refused', ok, '');
  select count(*) into n from contact_messages;
  insert into test_results (name, ok, detail) values ('22c visitors cannot read messages', n = 0, n::text);
  select count(*) into n from app_settings where key like 'contact_%';
  insert into test_results (name, ok, detail) values ('22d contact details are public', n = 6, n::text);
end $$;

reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
do $$
declare n int;
begin
  select count(*) into n from contact_messages;
  insert into test_results (name, ok, detail) values ('22e non-admins cannot read messages', n = 0, n::text);
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$
declare n int; ok boolean := false;
begin
  select count(*) into n from contact_messages;
  insert into test_results (name, ok, detail) values ('22f admins can read messages', n = 1, n::text);
  begin
    delete from contact_messages;
  exception when insufficient_privilege then ok := true;
  end;
  insert into test_results (name, ok, detail) values ('22g messages cannot be deleted from the app', ok, '');
end $$;
reset role;

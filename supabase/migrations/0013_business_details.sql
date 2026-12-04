-- Fill the invoice issuer with the business address and contacts. Only empty fields are filled,
-- so anything already typed in Admin → Settings is kept. Safe to run more than once.
insert into app_settings (key, value, scope) values
  ('invoice_business', '{"name":"crackers.org.in","gstin":"","address":"","phone":"","email":"","prefix":"CRK"}'::jsonb, 'admin')
on conflict (key) do nothing;

update app_settings
set value = value || jsonb_build_object(
  'name', case when coalesce(trim(value->>'name'), '') in ('', 'crackers.org.in') then 'CRACKERS.ORG.IN' else value->>'name' end,
  'address', coalesce(nullif(trim(value->>'address'), ''),
    'No. 2/532-A, Vinayakar Colony, Thavamuneeswarar Nagar, Naranapuram, Sivakasi - 626189, Tamil Nadu'),
  'phone', coalesce(nullif(trim(value->>'phone'), ''), '9383999222 / 9380300300'),
  'email', coalesce(nullif(trim(value->>'email'), ''), 'sales@crackers.org.in')
)
where key = 'invoice_business';

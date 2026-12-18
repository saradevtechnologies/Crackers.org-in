-- 0016: contact page.
-- Contact details live in app_settings (public, editable by owners in Admin → Settings → Contact details).
-- Messages from the contact form go to contact_messages: anyone can send one, only admins can read them.
-- Safe to run more than once.

insert into app_settings (key, value, scope) values
  ('contact_phone',    '"9383999222"'::jsonb, 'public'),
  ('contact_whatsapp', '"9383999222"'::jsonb, 'public'),
  ('contact_email',    '"sales@crackers.org.in"'::jsonb, 'public'),
  ('contact_address',  '"No. 2/532-A, Vinayakar Colony, Thavamuneeswarar Nagar, Naranapuram, Sivakasi - 626189, Tamil Nadu"'::jsonb, 'public'),
  ('contact_hours',    '"Monday to Saturday, 9:30 AM to 7:00 PM"'::jsonb, 'public'),
  -- Optional: a Google Maps embed link, or coordinates like "9.4533,77.8024". Empty = map of the address.
  ('contact_map',      '""'::jsonb, 'public')
on conflict (key) do nothing;

create table if not exists contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  phone text not null check (phone ~ '^\+?[0-9]{10,13}$'),
  message text not null check (char_length(btrim(message)) between 5 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists contact_messages_created_idx on contact_messages (created_at desc);

alter table contact_messages enable row level security;
drop policy if exists contact_messages_insert on contact_messages;
create policy contact_messages_insert on contact_messages for insert to anon, authenticated with check (true);
drop policy if exists contact_messages_admin_read on contact_messages;
create policy contact_messages_admin_read on contact_messages for select to authenticated using (is_admin());
revoke update, delete on contact_messages from anon, authenticated;

notify pgrst, 'reload schema';

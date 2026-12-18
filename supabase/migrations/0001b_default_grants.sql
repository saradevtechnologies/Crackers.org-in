-- 0001b: table access for the API roles on newer Supabase projects.
-- Supabase projects created from late 2026 no longer give anon/authenticated/service_role access to new tables by
-- default, so every API call fails with "permission denied for table ...". The later migrations assume the classic
-- defaults (grant all, then narrow it down with revoke and column grants), so this restores them.
-- Run on a NEW project only, right after 0001 and before 0002. Do not re-run on a database that already has 0002+:
-- it would undo the column-level limits those migrations set.

alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant execute on functions to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;

-- Same limits as 0001: customers and sellers can only edit these columns of their own row.
revoke update on profiles from authenticated, anon;
grant update (full_name, phone) on profiles to authenticated;
revoke update on sellers from authenticated, anon;
grant update (contact_phone, email, address, upi_id, min_order, licence_path, licence_expiry) on sellers to authenticated;
grant select on public_shops to anon, authenticated;

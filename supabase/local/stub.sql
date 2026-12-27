-- Minimal stand-ins for Supabase objects, ONLY for local tests on plain PostgreSQL.
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
create schema auth; create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
grant usage on schema auth to authenticated;
create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
grant usage on schema public to anon, authenticated;

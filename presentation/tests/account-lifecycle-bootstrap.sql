-- Minimal disposable database for testing the app migrations and RLS.
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
grant usage on schema auth to authenticated;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select (auth.jwt()->>'sub')::uuid
$$;
create table auth.users(
  id uuid primary key,email text,email_confirmed_at timestamptz,raw_app_meta_data jsonb,is_sso_user boolean default false,banned_until timestamptz
);
create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),not_after timestamptz);
create table auth.identities(user_id uuid,provider text);
create table public.persons(id uuid primary key);
create table public.positions(id uuid primary key,title text,org_unit_id uuid);
create table public.assignments(person_id uuid,position_id uuid);
create table public.nama_demo_snapshot(id integer primary key,data jsonb);
insert into public.nama_demo_snapshot values(1,'{"organization":{"id":"fixture"}}');

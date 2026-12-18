create schema auth;
create schema supabase_migrations;
create table auth.users(id uuid primary key, encrypted_password text not null, raw_app_meta_data jsonb);
create table auth.identities(id uuid primary key,user_id uuid references auth.users,provider text,identity_data jsonb);
create table auth.sessions(id uuid primary key,user_id uuid references auth.users);
create table supabase_migrations.schema_migrations(version text primary key,statements text[]);
create table public.organizations(id uuid primary key,name text);
create table public.persons(id uuid primary key,organization_id uuid references organizations,name text);
create table public.positions(id uuid primary key,organization_id uuid references organizations,title text);
create table public.kpis(id uuid primary key,organization_id uuid references organizations,name text);
alter table public.persons enable row level security;
create policy person_scope on public.persons to postgres using (true);
create function public.fixture_identity() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
insert into auth.users values ('11111111-1111-4111-8111-111111111111','synthetic-hash-not-a-real-password','{"provider":"email"}');
insert into auth.identities values ('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','email','{"sub":"11111111-1111-4111-8111-111111111111"}');
insert into supabase_migrations.schema_migrations values ('fixture',array['synthetic migration']);
insert into organizations values
 ('8847c22d-0282-5b07-80b1-d34bc41a4efa','Synthetic target fixture'),
 ('a0000000-0000-4000-8000-000000000001','Synthetic excluded fixture');
insert into persons values
 ('33333333-3333-4333-8333-333333333333','8847c22d-0282-5b07-80b1-d34bc41a4efa','Synthetic person'),
 ('44444444-4444-4444-8444-444444444444','a0000000-0000-4000-8000-000000000001','Excluded person');
insert into positions values ('55555555-5555-4555-8555-555555555555','8847c22d-0282-5b07-80b1-d34bc41a4efa','Synthetic position');
insert into kpis values ('66666666-6666-4666-8666-666666666666','8847c22d-0282-5b07-80b1-d34bc41a4efa','Synthetic KPI');
create table public.kpi_measurements(id bigserial primary key,organization_id uuid references organizations,actual_value numeric,period_start date,revision integer);
insert into kpi_measurements(organization_id,actual_value,period_start,revision) values
 ('8847c22d-0282-5b07-80b1-d34bc41a4efa',0,'2026-01-01',2),
 ('a0000000-0000-4000-8000-000000000001',null,'2026-01-01',1);
create table public.nama_demo_snapshot(id integer primary key,data jsonb);
insert into nama_demo_snapshot values (1,'{"persons":[],"positions":[],"kpis":[],"nodes":[],"profiles":[],"documents":[]}');
create table public.nama_demo_okr(id integer primary key,portfolio jsonb,initial_portfolio jsonb);
insert into nama_demo_okr values (1,'{"objectives":[],"keyResults":[],"cycles":[]}','{"objectives":[],"keyResults":[],"cycles":[]}');

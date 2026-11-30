begin;
create schema if not exists nama_demo_private;
grant usage on schema nama_demo_private to authenticated;

create table public.nama_demo_accounts (
  person_id uuid primary key,
  email text not null unique check (email = lower(trim(email)) and length(email) <= 254),
  sso_provider uuid,
  active boolean not null default true,
  user_id uuid unique references auth.users(id) on delete set null
);
create table public.nama_demo_preferences (
  person_id uuid not null references public.nama_demo_accounts(person_id) on delete cascade,
  section text not null check (section in ('quick-links', 'kpi-cards')),
  value jsonb not null check (jsonb_typeof(value) = 'array' and octet_length(value::text) <= 65536),
  primary key (person_id, section)
);
alter table public.nama_demo_accounts enable row level security;
alter table public.nama_demo_preferences enable row level security;
revoke all on public.nama_demo_accounts, public.nama_demo_preferences from public, anon, authenticated;
grant select on public.nama_demo_accounts to authenticated;
grant insert (person_id, email, sso_provider), update (active) on public.nama_demo_accounts to authenticated;
grant select, insert, update on public.nama_demo_preferences to authenticated;

create function nama_demo_private.is_admin() returns boolean language sql stable set search_path = '' as $$
  select coalesce(auth.jwt()->>'email' = 'admin@nama-demo.example'
    and auth.jwt()->'app_metadata'->'nama_demo_admin' = 'true'::jsonb, false)
$$;

create policy demo_account_read on public.nama_demo_accounts for select to authenticated
using (nama_demo_private.is_admin() or (active and user_id = (select auth.uid())));
create policy demo_account_add on public.nama_demo_accounts for insert to authenticated
with check (nama_demo_private.is_admin() and user_id is null and email <> 'admin@nama-demo.example');
create policy demo_account_status on public.nama_demo_accounts for update to authenticated
using (nama_demo_private.is_admin()) with check (nama_demo_private.is_admin());
create policy demo_preferences_own on public.nama_demo_preferences for all to authenticated
using (exists (select 1 from public.nama_demo_accounts a where a.person_id = nama_demo_preferences.person_id
  and a.active and a.user_id = (select auth.uid())))
with check (exists (select 1 from public.nama_demo_accounts a where a.person_id = nama_demo_preferences.person_id
  and a.active and a.user_id = (select auth.uid())));

create function nama_demo_private.claim_account() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  current_user_id uuid := auth.uid();
  linked_person uuid;
begin
  if current_user_id is null then return null; end if;
  select a.person_id into linked_person from public.nama_demo_accounts a
    where a.user_id = current_user_id and a.active;
  if linked_person is not null then return linked_person; end if;
  update public.nama_demo_accounts a
  set user_id = current_user_id
  from auth.users u
  where u.id = current_user_id and u.email_confirmed_at is not null
    and a.active and a.user_id is null and a.email = lower(u.email)
    and (case when a.sso_provider is null then not u.is_sso_user
      else u.is_sso_user and exists (select 1 from auth.identities i where i.user_id = u.id
        and i.provider = 'sso:' || a.sso_provider::text) end)
  returning a.person_id into linked_person;
  return linked_person;
end
$$;

create function public.nama_demo_claim_account() returns uuid
language sql security invoker set search_path = '' as $$
  select nama_demo_private.claim_account()
$$;
revoke execute on function nama_demo_private.claim_account(), public.nama_demo_claim_account(), nama_demo_private.is_admin() from public, anon;
grant execute on function nama_demo_private.claim_account(), public.nama_demo_claim_account(), nama_demo_private.is_admin() to authenticated;
commit;

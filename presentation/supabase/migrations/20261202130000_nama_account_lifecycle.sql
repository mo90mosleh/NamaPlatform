begin;

alter table public.nama_demo_accounts
  add column username text unique check (username ~ '^[a-z0-9][a-z0-9_.-]{2,63}$' and username not in ('admin','demo')),
  alter column active set default false;

-- Protect new links without requiring historical snapshot-only links to be rewritten.
alter table public.nama_demo_accounts add constraint nama_account_person
  foreign key (person_id) references public.persons(id) on delete restrict not valid;

create function nama_demo_private.live_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from auth.sessions s join auth.users u on u.id = s.user_id
    where s.id::text = auth.jwt()->>'session_id' and u.id = auth.uid()
      and (s.not_after is null or s.not_after > now())
      and (u.banned_until is null or u.banned_until <= now())
      and not exists (select from public.nama_demo_accounts a where a.user_id = u.id and (not a.active or a.email <> lower(u.email)))
  )
$$;
revoke all on function nama_demo_private.live_session() from public, anon;
grant execute on function nama_demo_private.live_session() to authenticated;

create or replace function nama_demo_private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select nama_demo_private.live_session() and exists (
    select from auth.users u where u.id = auth.uid()
      and u.email = 'admin@nama-demo.example' and u.email_confirmed_at is not null
      and u.raw_app_meta_data->'nama_demo_admin' = 'true'::jsonb
  )
$$;

create function public.nama_demo_session_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('admin', nama_demo_private.is_admin(),
    'active', nama_demo_private.live_session() and
      (nama_demo_private.is_admin() or nama_demo_private.is_viewer() or exists (
        select from public.nama_demo_accounts a where a.user_id = auth.uid() and a.active
      )))
$$;
revoke all on function public.nama_demo_session_access() from public, anon;
grant execute on function public.nama_demo_session_access() to authenticated;

create or replace function public.nama_demo_authenticated_snapshot() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select nama_demo_private.authenticated_snapshot() where nama_demo_private.live_session()
$$;
create or replace function public.nama_demo_my_goals() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select nama_demo_private.my_goals() where nama_demo_private.live_session()
$$;
create or replace function public.nama_demo_my_positions() returns setof uuid
language sql stable security invoker set search_path = '' as $$
  select p from nama_demo_private.position_ids() p where nama_demo_private.live_session()
$$;
create or replace function public.nama_demo_claim_account() returns uuid
language sql volatile security invoker set search_path = '' as $$
  select nama_demo_private.claim_account() where nama_demo_private.live_session()
$$;

-- Guard the private functions too. PostgREST is not the only SQL caller.
alter function nama_demo_private.authenticated_snapshot() rename to snapshot_unchecked;
create function nama_demo_private.authenticated_snapshot() returns jsonb
language sql stable security definer set search_path = '' as $$
  select nama_demo_private.snapshot_unchecked() where nama_demo_private.live_session()
$$;
alter function nama_demo_private.my_goals() rename to goals_unchecked;
create function nama_demo_private.my_goals() returns jsonb
language sql stable security definer set search_path = '' as $$
  select nama_demo_private.goals_unchecked() where nama_demo_private.live_session()
$$;
alter function nama_demo_private.position_ids() rename to positions_unchecked;
create function nama_demo_private.position_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p from nama_demo_private.positions_unchecked() p where nama_demo_private.live_session()
$$;
alter function nama_demo_private.claim_account() rename to claim_unchecked;
create function nama_demo_private.claim_account() returns uuid
language sql volatile security definer set search_path = '' as $$
  select nama_demo_private.claim_unchecked() where nama_demo_private.live_session()
$$;
revoke all on function nama_demo_private.snapshot_unchecked(), nama_demo_private.goals_unchecked(),
  nama_demo_private.positions_unchecked(), nama_demo_private.claim_unchecked() from public, anon, authenticated;
revoke all on function nama_demo_private.authenticated_snapshot(), nama_demo_private.my_goals(),
  nama_demo_private.position_ids(), nama_demo_private.claim_account() from public, anon;
grant execute on function nama_demo_private.authenticated_snapshot(), nama_demo_private.my_goals(),
  nama_demo_private.position_ids(), nama_demo_private.claim_account() to authenticated;

drop policy position_access_read on public.nama_demo_position_access;
create policy position_access_read on public.nama_demo_position_access for select to authenticated
using (nama_demo_private.is_admin() or position_id in (select nama_demo_private.position_ids()));
drop policy okr_read on public.nama_demo_okr;
create policy okr_read on public.nama_demo_okr for select to authenticated
using (nama_demo_private.is_admin() or exists (
  select from public.nama_demo_position_access p
  where p.view_okr and p.position_id in (select nama_demo_private.position_ids())
));
grant select,insert,update on public.nama_demo_accounts to service_role;
revoke insert (person_id,email,sso_provider), update (active) on public.nama_demo_accounts from authenticated;
do $$
declare table_name text;
begin
  foreach table_name in array array['nama_demo_accounts','nama_demo_preferences','nama_demo_position_access','nama_demo_okr'] loop
    execute format('create policy live_session_required on public.%I as restrictive for all to authenticated using (nama_demo_private.live_session()) with check (nama_demo_private.live_session())',table_name);
  end loop;
end
$$;

create table public.nama_demo_mail_settings (
  id integer primary key check (id=1),
  settings jsonb not null,
  password_ciphertext text,
  last_delivery text check (last_delivery in ('accepted','failed'))
);
create table public.nama_demo_auth_limits (
  bucket text primary key,
  window_start timestamptz not null,
  attempts integer not null
);
alter table public.nama_demo_mail_settings enable row level security;
alter table public.nama_demo_auth_limits enable row level security;
revoke all on public.nama_demo_mail_settings, public.nama_demo_auth_limits from public, anon, authenticated;
grant select,insert,update on public.nama_demo_mail_settings to service_role;

create function public.nama_demo_consume_limit(p_bucket text, p_limit integer) returns boolean
language sql volatile security definer set search_path = '' as $$
  insert into public.nama_demo_auth_limits as limits (bucket,window_start,attempts) values (p_bucket,now(),1)
  on conflict (bucket) do update set
    attempts = case when limits.window_start <= now()-interval '15 minutes' then 1 else least(1000000,limits.attempts+1) end,
    window_start = case when limits.window_start <= now()-interval '15 minutes' then now() else limits.window_start end
  returning attempts <= p_limit
$$;

-- Supabase access JWTs can outlive a session. The restrictive policies above check its live row.
create function public.nama_demo_revoke_sessions(p_user uuid, p_keep text default null) returns void
language sql volatile security definer set search_path = '' as $$
  delete from auth.sessions where user_id=p_user and (p_keep is null or id::text<>p_keep)
$$;
revoke all on function public.nama_demo_consume_limit(text,integer), public.nama_demo_revoke_sessions(uuid,text) from public,anon,authenticated;
grant execute on function public.nama_demo_consume_limit(text,integer), public.nama_demo_revoke_sessions(uuid,text) to service_role;

commit;

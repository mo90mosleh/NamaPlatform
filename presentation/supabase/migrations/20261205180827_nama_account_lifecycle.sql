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
language plpgsql stable security definer set search_path = '' as $$
declare
  snapshot jsonb;
  assigned text[];
  access jsonb;
  processes text[];
  kpis text[];
  result jsonb;
begin
  if not nama_demo_private.live_session() then return null; end if;
  snapshot := nama_demo_private.snapshot_unchecked();
  if snapshot is null or nama_demo_private.is_admin() or nama_demo_private.is_viewer() then
    return snapshot;
  end if;

  assigned := array(select id::text from nama_demo_private.position_ids() id);
  select jsonb_build_object(
    'all_processes',coalesce(bool_or(all_processes),false),
    'all_kpis',coalesce(bool_or(all_kpis),false),
    'view_okr',coalesce(bool_or(view_okr),false),
    'view_reports',coalesce(bool_or(view_reports),false),
    'all_current_goals',coalesce(bool_or(all_current_goals),false)
  ) into access from public.nama_demo_position_access where position_id::text = any(assigned);

  -- The original demo snapshot predates persisted governance. Its three seeded
  -- RACI/DoA matrices use fixed process and position IDs (process-governance.ts).
  -- An explicit stored matrix, even an empty one, supersedes the demo seed.
  with seed(process_id,position_ids) as (values
    ('b520262c-e963-56aa-97fc-74baa8c7dd6a', array['d8dd58ea-e98f-5f67-88d1-74f9b545e7bc','47533c9d-1b84-5b45-aa6e-35b308a82042','56ee4da0-a334-5242-8a6a-ed29b2b6de63','9717dc7d-f1e9-5ed1-8c25-8cefe9dd9e2a']),
    ('a1801225-303e-5888-b971-ba2dccd556d6', array['8b67d25b-e11c-5acc-b5ed-754190a9a1a3','e314bd6f-a8cd-5f78-949d-d1bbd32e84d5','273d3012-96c2-5a34-b9e1-45d0cac26d0e','9717dc7d-f1e9-5ed1-8c25-8cefe9dd9e2a']),
    ('cd5213a6-04a1-5e9f-be49-5ce191bb4f33', array['9422edd2-1a42-5de1-8b7b-866afcf529bb','47533c9d-1b84-5b45-aa6e-35b308a82042','273d3012-96c2-5a34-b9e1-45d0cac26d0e','9717dc7d-f1e9-5ed1-8c25-8cefe9dd9e2a'])
  )
  select array(select n->>'id' from jsonb_array_elements(snapshot->'nodes') n
    left join seed on seed.process_id=n->>'id'
    cross join lateral (select snapshot->'governance'->(n->>'id') as matrix) g
    where n->>'kind'='PROCESS' and (
      (access->>'all_processes')::boolean or
      (matrix is null and seed.position_ids && assigned) or
      exists(select from jsonb_array_elements(matrix->'raci') r where (r->'roles') ?| assigned) or
      exists(select from jsonb_array_elements(matrix->'doa') d where d->>'position'=any(assigned))
    )) into processes;
  select array(select k->>'id' from jsonb_array_elements(snapshot->'kpis') k
    where (access->>'all_kpis')::boolean or exists (
      select from jsonb_array_elements(snapshot->'kpiOrgLinks') l
      where l->>'kpi_id'=k->>'id' and l->>'position_id'=any(assigned)
    )) into kpis;

  -- Explicit response fields keep new collections private until scoped here.
  select jsonb_object_agg(key,value) into result from jsonb_each(snapshot)
    where key in ('organization','units','positions','persons','assignments');
  with recursive nodes as (select value n,ordinality ord from jsonb_array_elements(snapshot->'nodes') with ordinality),
  visible(id,parent) as (
    select n->>'id',n->>'parent_id' from nodes
    where (access->>'all_processes')::boolean or n->>'id'=any(processes)
    union
    select n->>'id',n->>'parent_id' from nodes join visible on n->>'id'=visible.parent
    where n->>'kind'='GROUP'
  )
  select coalesce(result,'{}') || jsonb_build_object(
    'access',access,
    'nodes',coalesce((select jsonb_agg(n order by ord) from nodes where n->>'id' in (select id from visible)),'[]'),
    'governance',coalesce((select jsonb_object_agg(key,value) from jsonb_each(snapshot->'governance') where key=any(processes)),'{}')
  ) into result;

  select result || jsonb_object_agg(collection,items) into result
  from unnest(array['kpis','profiles','links','kpiOrgLinks','documents','references','relations','requirements','trainingVideos']) collection
  cross join lateral (
    select coalesce(jsonb_agg(item order by ord),'[]') items
    from jsonb_array_elements(snapshot->collection) with ordinality rows(item,ord)
    where case collection
      when 'kpis' then item->>'id'=any(kpis)
      when 'links' then item->>'process_id'=any(processes) and item->>'kpi_id'=any(kpis)
      when 'kpiOrgLinks' then item->>'kpi_id'=any(kpis)
      when 'requirements' then item->>'kpi_id'=any(kpis)
      when 'relations' then item->>'source_process_id'=any(processes) and item->>'target_process_id'=any(processes)
      when 'documents' then item->>'process_id' is null or item->>'process_id'=any(processes)
      else item->>'process_id'=any(processes)
    end
  ) filtered;
  -- Full OKRs and My Goals have separate authorized entry points.
  return result;
end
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

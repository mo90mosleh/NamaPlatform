begin;
create table nama_commercial.deployment (
  singleton boolean primary key default true check(singleton),
  deployment_id text not null unique check(length(btrim(deployment_id)) > 0),
  organization_id uuid not null unique references public.organizations(id),
  generation bigint not null default 0 check(generation >= 0),
  schema_version integer check(schema_version = 1),
  revision text,
  status text not null default 'unavailable' check(status in ('configured','legacy','unavailable')),
  modules jsonb not null default '{}' check(jsonb_typeof(modules) = 'object'),
  check(status <> 'unavailable' or modules = '{}'::jsonb),
  check(status <> 'configured' or (schema_version is not null and length(btrim(coalesce(revision,''))) > 0))
);
alter table nama_commercial.deployment enable row level security;
revoke all on nama_commercial.deployment from public, anon, authenticated;

-- Called by the database operator with the output of the registry compiler.
create function nama_commercial.publish_policy(
  p_deployment text, p_org uuid, p_expected bigint, p_status text, p_revision text, p_modules jsonb
) returns bigint language plpgsql set search_path = '' as $$
declare next_generation bigint;
begin
  if jsonb_typeof(p_modules) <> 'object' or exists (
    select from jsonb_each(p_modules) where jsonb_typeof(value) <> 'boolean'
  ) then raise exception 'Invalid availability projection' using errcode = '22023'; end if;
  update nama_commercial.deployment
  set generation = generation + 1, schema_version = 1, status = p_status, revision = p_revision, modules = p_modules
  where deployment_id = p_deployment and organization_id = p_org and generation = p_expected
  returning generation into next_generation;
  if not found then raise exception 'Deployment scope or generation mismatch' using errcode = '40001'; end if;
  return next_generation;
end $$;

create function nama_commercial.available(p_org uuid, p_module text)
returns boolean language sql stable set search_path = '' as $$
  select exists (select from nama_commercial.deployment d where d.organization_id = p_org
    and d.schema_version=1 and d.status in ('configured','legacy') and d.modules->p_module='true'::jsonb)
$$;
revoke all on all functions in schema nama_commercial from public, anon, authenticated;
commit;

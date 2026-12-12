begin;
create table nama_commercial.reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references nama_commercial.deployment(organization_id),
  name text not null check(length(btrim(name)) between 1 and 120),
  workspace_id uuid not null,
  report_id uuid not null,
  enabled boolean not null default false,
  unique(organization_id,workspace_id,report_id)
);
create table nama_commercial.report_members (
  report_id uuid references nama_commercial.reports(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  primary key (report_id,user_id)
);
alter table nama_commercial.reports enable row level security;
alter table nama_commercial.report_members enable row level security;

create function nama_commercial.report_projection(p_org uuid,p_actor uuid,p_role text,p_modules jsonb)
returns jsonb language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'guide','',
    'embed','https://app.powerbi.com/reportEmbed?reportId='||r.report_id||'&groupId='||r.workspace_id) order by r.name),'[]')
  from nama_commercial.reports r
  where r.organization_id=p_org and r.enabled
    and p_modules->'kpi'='true'::jsonb and p_modules->'kpi.power_bi'='true'::jsonb
    and nama_commercial.available(p_org,'integration.power_bi')
    and nama_commercial.ready(p_org,'kpi.power_bi')
    and (p_role='ADMIN' or exists(select from nama_commercial.report_members where report_id=r.id and user_id=p_actor))
$$;

create or replace function public.nama_commercial_snapshot()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare identity record;
declare snapshot jsonb;
declare reports jsonb;
begin
  select * into identity from nama_commercial.member();
  if not found then raise exception 'Membership required' using errcode='42501'; end if;
  snapshot := nama_commercial.scoped_account_snapshot();
  reports := nama_commercial.report_projection(identity.org,identity.actor,identity.role,snapshot->'moduleAvailability');
  return snapshot || jsonb_build_object('readiness',nama_commercial.runtime(identity.org,identity.actor,identity.role)
    || jsonb_build_object('kpi.power_bi',jsonb_array_length(reports)>0),
    'commercialReports',reports);
end $$;

revoke all on all functions in schema nama_commercial from public,anon,authenticated;
commit;

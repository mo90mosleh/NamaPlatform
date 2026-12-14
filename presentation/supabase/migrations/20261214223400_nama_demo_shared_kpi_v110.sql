-- Demo-only candidate. Apply to a disposable database for review, not the live demo.
begin;
create table nama_demo_private.demo_kpi_jalali_months_v110 (
  ordinal integer primary key,
  start_day date not null unique
);
alter table nama_demo_private.demo_kpi_jalali_months_v110 enable row level security;
revoke all on nama_demo_private.demo_kpi_jalali_months_v110 from public,anon,authenticated;

-- The compact month-length string below is pinned to the same Persian calendar
-- that the application uses. 1 = 31 days, 0 = 30 days, 9 = 29 days.
-- 1200/01/01 through the 1701/01/01 exclusive-end sentinel.
with lengths as (select value, n from regexp_split_to_table(
  '111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000009' ||
  '111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009' ||
  '111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009' ||
  '111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009' ||
  '111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009' ||
  '111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000' ||
  '111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009' ||
  '111111000009111111000000111111000009111111000009111111000009111111000009111111000000111111000009111111000009111111000009' ||
  '111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009' ||
  '111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009' ||
  '111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000009111111000000' ||
  '111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009' ||
  '111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000' ||
  '111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009' ||
  '111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009' ||
  '111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009' ||
  '111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009' ||
  '111111000000111111000009111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000' ||
  '111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009' ||
  '111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000' ||
  '111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000009111111000000111111000009' ||
  '111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009' ||
  '111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009' ||
  '111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009' ||
  '111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000' ||
  '111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009' ||
  '111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000' ||
  '111111000009111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009' ||
  '111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009' ||
  '111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009' ||
  '111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009' ||
  '111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000' ||
  '111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009' ||
  '111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000009' ||
  '111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009' ||
  '111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009' ||
  '111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009' ||
  '111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009' ||
  '111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000' ||
  '111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009' ||
  '111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009' ||
  '111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009' ||
  '111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009' ||
  '111111000000111111000009111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000' ||
  '111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009' ||
  '111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000' ||
  '111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000009111111000000111111000009' ||
  '111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009' ||
  '111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009' ||
  '111111000009111111000009111111000000111111000009111111000009111111000009111111000000111111000009111111000009111111000009' ||
  '111111000009', '') with ordinality as split(value,n)),
starts as (select 0 as n,0 as days union all select n::integer,
  sum(case value when '1' then 31 when '0' then 30 else 29 end) over(order by n)::integer from lengths)
insert into nama_demo_private.demo_kpi_jalali_months_v110
select n,date '1821-03-21'+days from starts;
do $$begin
  if (select count(*) from nama_demo_private.demo_kpi_jalali_months_v110)<>6013
    or (select start_day from nama_demo_private.demo_kpi_jalali_months_v110 where ordinal=6012)<>date '2322-03-21'
  then raise exception 'Invalid Persian calendar block'; end if;
end $$;

create function nama_demo_private.demo_kpi_period_v110(p_day date,p_frequency text)
returns table(period_start date,period_end date)
language plpgsql stable set search_path='' as $$
declare m integer; n integer; stride integer; start_value date; next_value date;
begin
  if p_day is null or not isfinite(p_day) or p_day < date '0001-01-08' or p_day > date '9999-12-24'
  then raise exception 'Invalid KPI measurement date' using errcode='22023'; end if;
  if p_frequency='روزانه' then return query select p_day,p_day; return; end if;
  if p_frequency='هفتگی' then
    start_value := p_day - ((extract(dow from p_day)::integer+1)%7);
    return query select start_value,start_value+6; return;
  end if;
  stride := case p_frequency when 'ماهانه' then 1 when 'فصلی' then 3 when 'سالانه' then 12 else null end;
  if stride is null then raise exception 'KPI requires a supported reporting frequency' using errcode='22023'; end if;
  select ordinal into m from nama_demo_private.demo_kpi_jalali_months_v110 where start_day<=p_day order by start_day desc limit 1;
  if m is null or m>=6012 then raise exception 'Date outside supported Persian calendar' using errcode='22023'; end if;
  n := (m/stride)*stride;
  select start_day into start_value from nama_demo_private.demo_kpi_jalali_months_v110 where ordinal=n;
  select start_day into next_value from nama_demo_private.demo_kpi_jalali_months_v110 where ordinal=n+stride;
  return query select start_value,next_value-1;
end $$;
revoke all on function nama_demo_private.demo_kpi_period_v110(date,text) from public,anon,authenticated;

create table nama_demo_private.kpi_readings_v110 (
  organization_id text not null,
  kpi_id text not null,
  subject_id text not null,
  kind text not null check (kind in ('ACTUAL','TARGET')),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  revision integer not null check (revision > 0),
  value numeric not null check (abs(value) <= 1e100),
  note text check (length(note) <= 300),
  direction text,
  saved_at timestamptz not null default clock_timestamp(),
  saved_by uuid not null,
  check ((kind='ACTUAL' and direction is null) or
         (kind='TARGET' and direction is not null and direction in ('HIGHER','LOWER'))),
  primary key (organization_id,kpi_id,subject_id,kind,period_start,period_end,revision)
);
alter table nama_demo_private.kpi_readings_v110 enable row level security;
revoke all on nama_demo_private.kpi_readings_v110 from public,anon,authenticated;

create table nama_demo_private.kpi_profiles_v110 (
  organization_id text not null,
  kpi_id text not null,
  profile jsonb not null,
  links jsonb not null,
  primary key (organization_id,kpi_id)
);
alter table nama_demo_private.kpi_profiles_v110 enable row level security;
revoke all on nama_demo_private.kpi_profiles_v110 from public,anon,authenticated;

create function nama_demo_private.kpi_catalog_v110()
returns jsonb language sql stable security definer set search_path='' as $$
  with session_scope as materialized (
    select nama_demo_private.authenticated_snapshot() as doc,
           nama_demo_private.is_admin() or nama_demo_private.is_viewer() as unscoped,
           array(select id::text from nama_demo_private.position_ids() id) as positions
    where auth.uid() is not null and nama_demo_private.live_session()
  ), overlays as materialized (
    select o.*,s.unscoped or s.doc#>>'{access,all_kpis}'='true' or
      exists(select 1 from jsonb_array_elements(o.links) l where l->>'position_id'=any(s.positions)) as visible
    from session_scope s join nama_demo_private.kpi_profiles_v110 o
      on o.organization_id=s.doc#>>'{organization,id}'
  )
  select s.doc || jsonb_build_object(
    'kpis',coalesce((select jsonb_agg(k) from (
      select k from jsonb_array_elements(s.doc->'kpis') k where not exists(
        select from overlays o where o.kpi_id=k->>'id')
      union all select o.profile from overlays o where o.visible
    ) q),'[]'::jsonb),
    'kpiOrgLinks',coalesce((select jsonb_agg(l) from (
      select l from jsonb_array_elements(s.doc->'kpiOrgLinks') l where not exists(
        select from overlays o where o.kpi_id=l->>'kpi_id')
      union all select l from overlays o cross join lateral jsonb_array_elements(o.links) l where o.visible
    ) q),'[]'::jsonb))
  from session_scope s where s.doc is not null;
$$;

create function nama_demo_private.read_kpi_catalog_v110() returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('kpis',d->'kpis','kpiOrgLinks',d->'kpiOrgLinks')
 from (select nama_demo_private.kpi_catalog_v110() d) q where d is not null
$$;
revoke all on function nama_demo_private.kpi_catalog_v110(),nama_demo_private.read_kpi_catalog_v110() from public,anon,authenticated;
-- The catalog helper follows existing snapshot scope, but only expose KPI fields via the definer wrapper below.
alter function nama_demo_private.read_kpi_catalog_v110() security definer;
grant execute on function nama_demo_private.read_kpi_catalog_v110() to authenticated;
create function public.nama_demo_kpi_catalog_v110() returns jsonb
language sql stable security invoker set search_path='' as $$select nama_demo_private.read_kpi_catalog_v110()$$;
revoke all on function public.nama_demo_kpi_catalog_v110() from public,anon,authenticated;
grant execute on function public.nama_demo_kpi_catalog_v110() to authenticated;

-- Build subjects only from the authorized server snapshot and current identity.
create function nama_demo_private.kpi_subjects_v110(p_kpi text default null)
returns table(organization_id text,kpi_id text,subject_id text,frequency text,direction text)
language sql stable security definer set search_path='' as $$
  with context as materialized (
    select nama_demo_private.kpi_catalog_v110() as doc,
           nama_demo_private.is_admin() or nama_demo_private.is_viewer() as unscoped,
           (select a.person_id::text from public.nama_demo_accounts a
             where a.active and a.user_id=auth.uid()) as person_id
    where auth.uid() is not null and nama_demo_private.live_session()
  ), linked as (
    select c.*,k->>'id' as kid,k->>'frequency' as freq,k->>'preferred_direction' as dir,
      l->>'position_id' as pos,l->>'org_unit_id' as unit
    from context c
      cross join lateral jsonb_array_elements(c.doc->'kpis') k
      cross join lateral jsonb_array_elements(c.doc->'kpiOrgLinks') l
    where l->>'kpi_id'=k->>'id' and k->>'archived_at' is null and
      (p_kpi is null or p_kpi=k->>'id')
  )
  select distinct c.doc#>>'{organization,id}',c.kid,
    case when c.pos is not null then c.pos||':'||coalesce(a.person,'')||':'||c.kid
      else c.unit||'::'||c.kid end,c.freq,c.dir
  from linked c
  left join lateral (
    select j->>'person_id' as person
    from jsonb_array_elements(c.doc->'assignments') j
    where c.pos is not null and j->>'position_id'=c.pos and
      exists(select 1 from jsonb_array_elements(c.doc->'persons') p where p->>'id'=j->>'person_id')
  ) a on true
  where (c.pos is not null and c.unit is null and
        exists(select 1 from jsonb_array_elements(c.doc->'positions') p where p->>'id'=c.pos)
        and (c.unscoped or a.person=c.person_id))
    or (c.unit is not null and c.pos is null and
        exists(select 1 from jsonb_array_elements(c.doc->'units') u where u->>'id'=c.unit));
$$;
revoke all on function nama_demo_private.kpi_subjects_v110(text) from public,anon,authenticated;

create function nama_demo_private.read_kpi_readings_v110(p_kpi text)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(p) order by p.start,p.kpi_id,p.subject_id,p.kind),'[]'::jsonb) from (
   select r.kpi_id,r.subject_id,r.kind,r.period_start as start,r.period_end as "end",
     max(r.revision) as revision,
     jsonb_agg(jsonb_build_object('revision',r.revision,'value',r.value,'note',r.note,
                                  'direction',r.direction,'saved_at',r.saved_at)
               order by r.revision) as revisions
   from nama_demo_private.kpi_readings_v110 r
   join nama_demo_private.kpi_subjects_v110(p_kpi) s using (organization_id,kpi_id,subject_id)
   group by r.kpi_id,r.subject_id,r.kind,r.period_start,r.period_end
 ) p;
$$;

create function nama_demo_private.write_kpi_reading_v110(
  p_kpi text,p_subject text,p_date date,p_value numeric,p_expected integer,p_kind text,p_note text
) returns integer language plpgsql security definer set search_path='' as $$
declare s record; b record; current_revision integer; org text;
begin
  if auth.uid() is null or not nama_demo_private.is_admin() then
    raise exception 'Demo manager required' using errcode='42501';
  end if;
  select nama_demo_private.authenticated_snapshot()#>>'{organization,id}' into org;
  if org is null then raise exception 'Demo scope not available' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('nama-demo-kpi-v110:'||org,0));
  select * into s from nama_demo_private.kpi_subjects_v110(p_kpi) where subject_id=p_subject;
  if not found or p_value is null or not (abs(p_value)<=1e100) or
      p_expected is null or p_expected<0 or p_expected>=2147483647 or
      p_kind is null or p_kind not in ('ACTUAL','TARGET') or length(p_note)>300 then
    raise exception 'Invalid KPI reading' using errcode='22023';
  end if;
  if p_kind='ACTUAL' and p_date>(statement_timestamp() at time zone 'Asia/Tehran')::date then
    raise exception 'Actual date is in the future' using errcode='22023';
  end if;
  if p_kind='TARGET' and (s.direction is null or s.direction not in ('HIGHER','LOWER')) then
    raise exception 'KPI requires a preferred direction' using errcode='22023';
  end if;
  select * into b from nama_demo_private.demo_kpi_period_v110(p_date,s.frequency);
  select coalesce(max(r.revision),0) into current_revision
  from nama_demo_private.kpi_readings_v110 r
  where (r.organization_id,r.kpi_id,r.subject_id,r.kind,r.period_start,r.period_end)
      =(s.organization_id,p_kpi,p_subject,p_kind,b.period_start,b.period_end);
  if p_expected<>current_revision then
    raise exception 'KPI revision changed' using errcode='40001';
  end if;
  if exists(select from nama_demo_private.kpi_readings_v110 r
    where (r.organization_id,r.kpi_id,r.subject_id,r.kind)=(s.organization_id,p_kpi,p_subject,p_kind)
      and daterange(r.period_start,r.period_end,'[]') && daterange(b.period_start,b.period_end,'[]')
      and (r.period_start,r.period_end)<>(b.period_start,b.period_end)) then
    raise exception 'KPI period overlaps existing history' using errcode='22023';
  end if;
  insert into nama_demo_private.kpi_readings_v110(organization_id,kpi_id,subject_id,kind,period_start,
    period_end,revision,value,note,direction,saved_by)
  values(s.organization_id,p_kpi,p_subject,p_kind,b.period_start,b.period_end,current_revision+1,
    p_value,p_note,case when p_kind='TARGET' then s.direction end,auth.uid());
  return current_revision+1;
end $$;

create function nama_demo_private.import_kpi_readings_v110(p_rows jsonb) returns integer
language plpgsql security invoker set search_path='' as $$
declare r record;
begin
  if not nama_demo_private.is_admin() then raise exception 'Demo manager required' using errcode='42501'; end if;
  if p_rows is null or jsonb_typeof(p_rows)<>'array' then raise exception 'Invalid import' using errcode='22023'; end if;
  if jsonb_array_length(p_rows) not between 1 and 5000 then raise exception 'Invalid import size' using errcode='22023'; end if;
  for r in select * from jsonb_to_recordset(p_rows) x(kpi_id text,subject_id text,date date,value numeric,note text)
  loop
    perform nama_demo_private.write_kpi_reading_v110(r.kpi_id,r.subject_id,r.date,r.value,0,'ACTUAL',r.note);
  end loop;
  return jsonb_array_length(p_rows);
end $$;

create function public.nama_demo_kpi_readings_v110(p_kpi text default null) returns jsonb
language sql stable security invoker set search_path='' as $$
 select nama_demo_private.read_kpi_readings_v110(p_kpi)
$$;
create function public.nama_demo_kpi_record_v110(
 p_kpi text,p_subject text,p_date date,p_value numeric,p_expected integer,p_kind text,p_note text default null
) returns integer language sql security invoker set search_path='' as $$
 select nama_demo_private.write_kpi_reading_v110(p_kpi,p_subject,p_date,p_value,p_expected,p_kind,p_note)
$$;
create function public.nama_demo_kpi_import_v110(p_rows jsonb) returns integer
language sql security invoker set search_path='' as $$
 select nama_demo_private.import_kpi_readings_v110(p_rows)
$$;
revoke all on function nama_demo_private.read_kpi_readings_v110(text),
 nama_demo_private.write_kpi_reading_v110(text,text,date,numeric,integer,text,text),
 nama_demo_private.import_kpi_readings_v110(jsonb),public.nama_demo_kpi_readings_v110(text),
 public.nama_demo_kpi_record_v110(text,text,date,numeric,integer,text,text),
 public.nama_demo_kpi_import_v110(jsonb) from public,anon,authenticated;
grant execute on function nama_demo_private.read_kpi_readings_v110(text),
 nama_demo_private.write_kpi_reading_v110(text,text,date,numeric,integer,text,text),
 nama_demo_private.import_kpi_readings_v110(jsonb),public.nama_demo_kpi_readings_v110(text),
 public.nama_demo_kpi_record_v110(text,text,date,numeric,integer,text,text),
 public.nama_demo_kpi_import_v110(jsonb) to authenticated;
create function nama_demo_private.save_kpi_profile_v110(p_profile jsonb,p_id text,p_expected timestamptz)
returns text language plpgsql security definer set search_path='' as $$
declare doc jsonb; prev jsonb; next_profile jsonb; next_links jsonb;
        org text; new_id text; level text; target_key text; scope text[]; old_scope text[];
begin
 if auth.uid() is null or not nama_demo_private.is_admin() then
   raise exception 'Demo manager required' using errcode='42501';
 end if;
 select nama_demo_private.authenticated_snapshot()#>>'{organization,id}' into org;
 if org is null then raise exception 'Demo scope not available' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('nama-demo-kpi-v110:'||org,0));
 doc:=nama_demo_private.kpi_catalog_v110();
 select k into prev from jsonb_array_elements(doc->'kpis') k where k->>'id'=p_id;
 if p_id is not null and (prev is null or (prev->>'updated_at')::timestamptz is distinct from p_expected or
   prev->>'archived_at' is not null) then raise exception 'KPI revision changed' using errcode='40001'; end if;
 if nullif(btrim(p_profile->>'name'),'') is null or length(p_profile->>'name')>250 or
    nullif(btrim(p_profile->>'code'),'') is null or length(p_profile->>'code')>64 or
    coalesce(p_profile->>'frequency','') not in ('روزانه','هفتگی','ماهانه','فصلی','سالانه') or
    coalesce(p_profile->>'preferred_direction','') not in ('HIGHER','LOWER') or
    coalesce(p_profile->>'readiness_status','') not in ('UNASSESSED','DEFINED','GAP','READY') or
    coalesce(jsonb_typeof(p_profile->'scope_ids'),'')<>'array' or
    exists(select from unnest(array['description','formula_text','unit','data_source']) k
           where length(p_profile->>k)>3000) or
    exists(select from jsonb_array_elements(doc->'kpis') k where k->>'id' is distinct from p_id
           and lower(btrim(k->>'code'))=lower(btrim(p_profile->>'code')))
 then raise exception 'Invalid KPI profile' using errcode='22023'; end if;
 if (prev->>'preferred_direction') in ('HIGHER','LOWER') and
     prev->>'preferred_direction'<>p_profile->>'preferred_direction'
 then raise exception 'KPI direction is fixed' using errcode='22023'; end if;
 level:=p_profile->>'level';
 target_key:=case level when 'POSITION' then 'position_id' when 'DEPARTMENT' then 'org_unit_id' end;
 if target_key is null or jsonb_array_length(p_profile->'scope_ids') not between 1 and 500 then
    raise exception 'Invalid allocation scope' using errcode='22023'; end if;
 select array_agg(v order by v) into scope from jsonb_array_elements_text(p_profile->'scope_ids') v;
 if cardinality(scope)<>(select count(distinct v) from unnest(scope) v) or exists (
   select from unnest(scope) v where not exists(
     select from jsonb_array_elements(doc->(case level when 'POSITION' then 'positions' else 'units' end)) x
     where x->>'id'=v))
 then raise exception 'Invalid allocation IDs' using errcode='22023'; end if;
 if p_id is not null and exists(select from nama_demo_private.kpi_readings_v110 r where r.organization_id=org and r.kpi_id=p_id) then
   select array_agg(l->>target_key order by l->>target_key) into old_scope
   from jsonb_array_elements(doc->'kpiOrgLinks') l where l->>'kpi_id'=p_id;
   if old_scope is distinct from scope or prev->>'frequency' is distinct from p_profile->>'frequency' then
      raise exception 'Recorded allocations and cadence must be preserved' using errcode='22023'; end if;
 end if;
 new_id:=coalesce(p_id,gen_random_uuid()::text);
 next_profile:=coalesce(prev,'{}'::jsonb)||jsonb_build_object('id',new_id,'updated_at',clock_timestamp(),
   'code',btrim(p_profile->>'code'),'name',btrim(p_profile->>'name'),'target_value',prev->'target_value',
   'frequency',p_profile->>'frequency','preferred_direction',p_profile->>'preferred_direction','readiness_status',p_profile->>'readiness_status',
   'description',p_profile->>'description','formula_text',p_profile->>'formula_text',
   'unit',p_profile->>'unit','data_source',p_profile->>'data_source');
 select jsonb_agg(jsonb_build_object('kpi_id',new_id,
    'position_id',case when level='POSITION' then v end,
    'org_unit_id',case when level='DEPARTMENT' then v end) order by v)
 into next_links from unnest(scope) v;
 insert into nama_demo_private.kpi_profiles_v110 values(org,new_id,next_profile,next_links)
 on conflict (organization_id,kpi_id) do update set profile=excluded.profile,links=excluded.links;
 return new_id;
end $$;
create function public.nama_demo_kpi_save_profile_v110(p_profile jsonb,p_id text default null,p_expected timestamptz default null)
returns text language sql security invoker set search_path='' as $$
 select nama_demo_private.save_kpi_profile_v110(p_profile,p_id,p_expected)
$$;
revoke all on function public.nama_demo_kpi_save_profile_v110(jsonb,text,timestamptz),
 nama_demo_private.save_kpi_profile_v110(jsonb,text,timestamptz) from public,anon,authenticated;
grant execute on function public.nama_demo_kpi_save_profile_v110(jsonb,text,timestamptz),
 nama_demo_private.save_kpi_profile_v110(jsonb,text,timestamptz) to authenticated;

commit;

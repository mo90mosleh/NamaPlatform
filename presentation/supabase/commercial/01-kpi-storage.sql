-- Dedicated commercial database only. Apply after schema.sql and Auth bootstrap.
begin;
create schema nama_commercial;
revoke all on schema nama_commercial from public, anon, authenticated;

alter table public.kpis add column archived_at timestamptz;

alter table public.kpi_measurements
  alter column recorded_by drop not null,
  add column auth_actor uuid references auth.users(id),
  add column updated_at timestamptz,
  add column revision integer not null default 1 check (revision > 0),
  add constraint kpi_measurement_has_actor check (recorded_by is not null or auth_actor is not null);

create table nama_commercial.kpi_targets (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null,
  kpi_id uuid not null,
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  revision integer not null check (revision > 0),
  unique (organization_id,kpi_id,period_start,period_end),
  foreign key (organization_id,kpi_id) references public.kpis (organization_id,id)
);

create table nama_commercial.target_revisions (
  target_id uuid not null references nama_commercial.kpi_targets(id),
  revision integer not null check (revision > 0),
  value numeric not null check (abs(value) <= 1e100),
  direction text not null check (direction in ('HIGHER','LOWER')),
  actor uuid not null references auth.users(id),
  saved_at timestamptz not null default clock_timestamp(),
  primary key (target_id,revision)
);
create table nama_commercial.actual_revisions (
  measurement_id uuid not null references public.kpi_measurements(id),
  revision integer not null check (revision > 0),
  value numeric not null,
  note text,
  actor uuid references auth.users(id),
  legacy_actor uuid references public.users(id),
  saved_at timestamptz not null default clock_timestamp(),
  check (actor is not null or legacy_actor is not null),
  primary key (measurement_id,revision)
);
alter table nama_commercial.kpi_targets enable row level security;
alter table nama_commercial.target_revisions enable row level security;
alter table nama_commercial.actual_revisions enable row level security;
revoke all on all tables in schema nama_commercial from public, anon, authenticated;

create function nama_commercial.record_kpi(
  p_org uuid, p_actor uuid, p_kpi uuid, p_kind text, p_start date, p_end date,
  p_value numeric, p_direction text, p_note text, p_expected integer
) returns integer language plpgsql set search_path = '' as $$
declare
  record_id uuid;
  current_revision integer;
  old_actual public.kpi_measurements%rowtype;
begin
  if p_kind is null or p_kind not in ('target','actual') or p_value is null or not (abs(p_value) <= 1e100)
    or p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end)
    or p_start < date '0001-01-01' or p_end > date '9999-12-31'
    or p_end < p_start or p_end - p_start > 366 or p_expected is null or p_expected < 0
    or length(coalesce(p_note,'')) > 300
    or (p_kind = 'target' and (p_direction is null or p_direction not in ('HIGHER','LOWER')))
  then raise exception 'Invalid KPI value or period' using errcode = '22023'; end if;

  -- Serialize interval checks and optimistic writes on the owning definition.
  perform 1 from public.kpis where organization_id = p_org and id = p_kpi and archived_at is null for update;
  if not found then raise exception 'KPI unavailable' using errcode = '42501'; end if;
  if p_kind = 'target' then
    select id, revision into record_id, current_revision from nama_commercial.kpi_targets
      where organization_id=p_org and kpi_id=p_kpi and period_start=p_start and period_end=p_end;
    if exists (select 1 from nama_commercial.kpi_targets t
      where t.organization_id=p_org and t.kpi_id=p_kpi and t.id is distinct from record_id
        and t.period_start <= p_end and t.period_end >= p_start)
      then raise exception 'Overlapping KPI period' using errcode = '23P01';
    end if;
  else
    select * into old_actual from public.kpi_measurements
      where organization_id=p_org and kpi_id=p_kpi and period_start=p_start and period_end=p_end;
    record_id := old_actual.id;
    current_revision := old_actual.revision;
  end if;
  if coalesce(current_revision,0) <> p_expected then
    raise exception 'KPI revision conflict' using errcode = 'PT409';
  end if;
  current_revision := p_expected + 1;
  if p_kind = 'target' then
    if record_id is null then
      insert into nama_commercial.kpi_targets(organization_id,kpi_id,period_start,period_end,revision)
        values(p_org,p_kpi,p_start,p_end,current_revision) returning id into record_id;
    else
      update nama_commercial.kpi_targets set revision=current_revision where id=record_id;
    end if;
    insert into nama_commercial.target_revisions(target_id,revision,value,direction,actor)
      values(record_id,current_revision,p_value,p_direction,p_actor);
  else
    if record_id is null then
      insert into public.kpi_measurements(organization_id,kpi_id,period_start,period_end,actual_value,note,auth_actor,revision,updated_at)
        values(p_org,p_kpi,p_start,p_end,p_value,p_note,p_actor,current_revision,clock_timestamp()) returning id into record_id;
    else
      if old_actual.auth_actor is null then
        insert into nama_commercial.actual_revisions(measurement_id,revision,value,note,legacy_actor,saved_at)
          values(record_id,old_actual.revision,old_actual.actual_value,old_actual.note,old_actual.recorded_by,old_actual.created_at);
      end if;
      update public.kpi_measurements set actual_value=p_value,note=p_note,auth_actor=p_actor,
        revision=current_revision,updated_at=clock_timestamp() where id=record_id;
    end if;
    insert into nama_commercial.actual_revisions(measurement_id,revision,value,note,actor)
      values(record_id,current_revision,p_value,p_note,p_actor);
  end if;
  return current_revision;
end;
$$;
revoke all on all functions in schema nama_commercial from public, anon, authenticated;
commit;

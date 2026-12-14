-- Fictional sample readings for the existing ten public-demo indicator profiles.
-- Never use for a customer's organization or overwrite recorded observations.
begin;
do $$
declare doc jsonb; org text:='13d1ef39-87f0-5178-acda-693893e5d503'; inserted integer;
begin
  select data into doc from public.nama_demo_snapshot where id=1;
  if doc#>>'{organization,id}' is distinct from org then
    raise exception 'Sample data may be loaded only into the public Nama demo';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('nama-demo-kpi-v110:'||org,0));
  with catalog as (
    select distinct k->>'id' as id,k->>'code' as code,k->>'unit' as unit,l->>'org_unit_id' as dept,
           (k->>'target_value')::numeric as goal,k->>'preferred_direction' as direction
    from jsonb_array_elements(doc->'kpis') k
    join lateral jsonb_array_elements(doc->'kpiOrgLinks') l on l->>'kpi_id'=k->>'id'
    where k->>'code' ~ '^K-(0[1-9]|10)$' and k->>'frequency'='ماهانه' and k->>'archived_at' is null
      and k->>'preferred_direction' in ('HIGHER','LOWER') and jsonb_typeof(k->'target_value')='number'
      and (k->>'target_value')::numeric between 0.1 and 1000
      and l->>'position_id' is null and l->>'org_unit_id' is not null
      and exists(select from jsonb_array_elements(doc->'units') u where u->>'id'=l->>'org_unit_id')
  ), months as (
    select start_day as start,lead(start_day) over(order by start_day)-1 as finish
    from nama_demo_private.demo_kpi_jalali_months_v110
  ), prior as (
    select *,row_number() over(order by start desc)::integer as ago
    from months where finish<(statement_timestamp() at time zone 'Asia/Tehran')::date
    order by start desc limit 6
  ), series as (
    select c.*,p.*, case when c.direction='LOWER' then -1 else 1 end as sign,
      greatest(0.1,least(case when c.unit='درصد' then 100 else 1e5 end,
      round(c.goal*(1+(case c.direction when 'LOWER' then -1 else 1 end)*
        ((array[3,-4,-1,2,-5,-8])[p.ago]+((right(c.code,2)::integer%3)-1))::numeric/100),1))) as actual
    from catalog c cross join prior p
  ), revisions as (
    select s.*, 'ACTUAL' as kind,1 as revision,s.actual as reading,null::text as way,
      'مقدار نمونهٔ دمو'::text as note,statement_timestamp() as saved_at from series s
    union all
    select s.*,'TARGET',case when ago=1 then 2 else 1 end,goal,direction,'هدف نمونهٔ دمو',statement_timestamp() from series s
    union all
    select s.*,'TARGET',1,round(goal*(1-sign*0.04),1),direction,'هدف اولیهٔ نمونه پیش از بازنگری',
      statement_timestamp()-interval '2 days' from series s where ago=1
  )
  insert into nama_demo_private.kpi_readings_v110(organization_id,kpi_id,subject_id,kind,period_start,
    period_end,revision,value,note,direction,saved_at,saved_by)
  select org,r.id,r.dept||'::'||r.id,r.kind,r.start,r.finish,r.revision,r.reading,r.note,r.way,
     r.saved_at,'00000000-0000-0000-0000-000000000000'::uuid
  from revisions r
  where not exists(select from nama_demo_private.kpi_readings_v110 e where e.organization_id=org
    and e.kpi_id=r.id and e.subject_id=r.dept||'::'||r.id and e.kind=r.kind
    and daterange(e.period_start,e.period_end,'[]') && daterange(r.start,r.finish,'[]'))
  on conflict do nothing;
  get diagnostics inserted=row_count;
  raise notice 'Loaded % public-demo-only sample revisions',inserted;
end $$;
commit;

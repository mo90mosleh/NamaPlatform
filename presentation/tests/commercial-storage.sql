do $$
declare
  org constant uuid := 'a0000000-0000-4000-8000-000000000001';
  admin constant uuid := 'b0000000-0000-4000-8000-000000000001';
  kpi constant uuid := 'd0000000-0000-4000-8000-000000000001';
  legacy constant uuid := 'd0000000-0000-4000-8000-000000000002';
begin
  insert into public.users(id,organization_id,username,display_name,password_hash,role)
    values(legacy,org,'fixture','Legacy actor','unused','ADMIN');
  insert into public.kpi_measurements(organization_id,kpi_id,period_start,period_end,actual_value,recorded_by)
    values(org,kpi,'2026-01-15','2026-01-15',71,legacy);
  if nama_commercial.record_kpi(org,admin,kpi,'target','2026-01-01','2026-01-31',80,'HIGHER',null,0)<>1 then raise exception 'Target create'; end if;
  if nama_commercial.record_kpi(org,admin,kpi,'target','2026-01-01','2026-01-31',85,'HIGHER',null,1)<>2 then raise exception 'Target edit'; end if;
  if nama_commercial.record_kpi(org,admin,kpi,'actual','2026-01-15','2026-01-15',90,null,'checked',1)<>2 then raise exception 'Actual edit'; end if;
  if (select array_agg(value order by revision) from nama_commercial.actual_revisions) <> array[71,90]::numeric[] then raise exception 'Lost legacy actual'; end if;
  if (select array_agg(value order by revision) from nama_commercial.target_revisions) <> array[80,85]::numeric[] then raise exception 'Lost target history'; end if;
  begin
    perform nama_commercial.record_kpi(org,admin,kpi,'target','2026-01-01','2026-01-31',100,'HIGHER',null,1);
    raise exception 'Accepted stale revision';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform nama_commercial.record_kpi(org,admin,kpi,'target','2026-01-10','2026-02-01',100,'HIGHER',null,0);
    raise exception 'Accepted overlapping target';
  exception when exclusion_violation then null; end;
  begin
    perform nama_commercial.record_kpi(org,admin,kpi,'actual','2026-02-01','2026-01-31',100,null,null,0);
    raise exception 'Accepted invalid period';
  exception when invalid_parameter_value then null; end;
  begin
    perform nama_commercial.record_kpi(legacy,admin,kpi,'actual','2026-02-01','2026-02-01',100,null,null,0);
    raise exception 'Accepted foreign organization';
  exception when insufficient_privilege then null; end;
  update public.kpis set archived_at=clock_timestamp() where id=kpi;
  begin
    perform nama_commercial.record_kpi(org,admin,kpi,'actual','2026-03-01','2026-03-01',100,null,null,0);
    raise exception 'Accepted write for archived KPI';
  exception when insufficient_privilege then null; end;
  if (select count(*) from nama_commercial.target_revisions) <> 2 then raise exception 'Archive removed target history'; end if;
  update public.kpis set archived_at=null where id=kpi;
end $$;

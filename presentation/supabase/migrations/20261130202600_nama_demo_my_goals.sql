begin;
create function nama_demo_private.my_goals() returns jsonb
language sql stable security definer set search_path = '' as $$
  with assigned as (
    select p.id, p.org_unit_id
    from public.positions p
    where p.id in (select nama_demo_private.position_ids())
  ), scope as (
    select exists (
      select 1 from public.nama_demo_position_access grant_row
      join assigned on assigned.id = grant_row.position_id
      where grant_row.all_current_goals
    ) as whole_org
  ), source as (
    select portfolio from public.nama_demo_okr
    where id = 1 and auth.uid() is not null
      and exists (select 1 from public.nama_demo_accounts a where a.user_id = auth.uid() and a.active)
  ), current_cycle as (
    select cycle
    from source, lateral jsonb_array_elements(portfolio->'cycles') cycle
    where cycle->>'status' = 'ACTIVE'
    order by cycle->>'startDate' desc, cycle->>'id'
    limit 1
  ), goals as (
    select goal
    from source, current_cycle, scope, lateral jsonb_array_elements(portfolio->'objectives') goal
    where goal->>'cycleId' = cycle->>'id' and (
      scope.whole_org or (
        goal->>'level' = 'DEPARTMENT'
        and goal->>'ownerUnitId' in (select org_unit_id::text from assigned)
      )
    )
  )
  select jsonb_build_object(
    'wholeOrg', scope.whole_org,
    'unitIds', coalesce((select jsonb_agg(distinct org_unit_id) from assigned), '[]'::jsonb),
    'cycles', coalesce((select jsonb_agg(cycle) from current_cycle), '[]'::jsonb),
    'objectives', coalesce((select jsonb_agg(goal - 'parentId' || '{"parentId":null}'::jsonb) from goals), '[]'::jsonb),
    'keyResults', coalesce((
      select jsonb_agg(result) from source, lateral jsonb_array_elements(portfolio->'keyResults') result
      where result->>'objectiveId' in (select goal->>'id' from goals)
    ), '[]'::jsonb),
    'checkins', '[]'::jsonb
  )
  from scope where exists (select 1 from source)
$$;
create function public.nama_demo_my_goals() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select nama_demo_private.my_goals()
$$;
revoke execute on function nama_demo_private.my_goals(), public.nama_demo_my_goals() from public, anon;
grant execute on function nama_demo_private.my_goals(), public.nama_demo_my_goals() to authenticated;

insert into public.nama_demo_position_access (position_id, all_current_goals)
select id, true from public.positions where id = '47533c9d-1b84-5b45-aa6e-35b308a82042'
on conflict (position_id) do update set all_current_goals = true;
commit;

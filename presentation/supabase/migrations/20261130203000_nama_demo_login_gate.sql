begin;
create function nama_demo_private.is_viewer() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null
      and u.email = 'viewer@nama-demo.example'
      and u.raw_app_meta_data->'nama_demo_viewer' = 'true'::jsonb
  )
$$;
revoke execute on function nama_demo_private.is_viewer() from public, anon;
grant execute on function nama_demo_private.is_viewer() to authenticated;
create policy okr_viewer_read on public.nama_demo_okr for select to authenticated
using (nama_demo_private.is_viewer());

create function nama_demo_private.authenticated_snapshot() returns jsonb
language sql stable security definer set search_path = '' as $$
  select s.data
  from public.nama_demo_snapshot s
  where s.id = 1 and (select auth.uid()) is not null and (
    nama_demo_private.is_admin()
    or exists (
      select 1 from public.nama_demo_accounts a
      where a.active and a.user_id = (select auth.uid())
    )
    or nama_demo_private.is_viewer()
  )
$$;
create function public.nama_demo_authenticated_snapshot() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select nama_demo_private.authenticated_snapshot()
$$;
revoke execute on function nama_demo_private.authenticated_snapshot(), public.nama_demo_authenticated_snapshot() from public, anon;
grant execute on function nama_demo_private.authenticated_snapshot(), public.nama_demo_authenticated_snapshot() to authenticated;
revoke select on public.nama_demo_snapshot from anon, authenticated;
commit;

-- Publish feature categories only. No identity, record, scope or private policy metadata.
begin;
create function public.nama_commercial_public_modules()
returns text[] language plpgsql stable security definer set search_path = '' as $$
begin
  perform set_config('response.headers','[{"Cache-Control":"no-store"}]',true);
  return array(
    select modules.id from nama_commercial.deployment d
    cross join (values ('org_chart',1),('kpi',2)) as modules(id,ordinal)
    where nama_commercial.available(d.organization_id,modules.id) order by modules.ordinal
  );
end $$;
revoke all on function public.nama_commercial_public_modules() from public, anon, authenticated;
grant usage on schema public to anon;
grant execute on function public.nama_commercial_public_modules() to anon,authenticated;
commit;

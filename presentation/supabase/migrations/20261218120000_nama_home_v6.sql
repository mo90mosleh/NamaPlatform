-- Home preferences use a separate table. Legacy preference sections stay intact.
begin;
create table public.nama_demo_home (
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_id text not null,
  revision bigint not null check (revision>0),
  widgets jsonb not null check(jsonb_typeof(widgets)='array' and jsonb_array_length(widgets)<=40),
  primary key(user_id,organization_id)
);
alter table public.nama_demo_home enable row level security;
revoke all on public.nama_demo_home from public,anon,authenticated;
grant select on public.nama_demo_home to authenticated;
create function nama_demo_private.home_organization() returns text language sql stable security definer set search_path='' as $$
 select data->'organization'->>'id' from public.nama_demo_snapshot where id=1 and nama_demo_private.live_session()
$$;
revoke all on function nama_demo_private.home_organization() from public,anon;
grant execute on function nama_demo_private.home_organization() to authenticated;
create policy home_owner on public.nama_demo_home for select to authenticated using (
 user_id=auth.uid() and nama_demo_private.live_session()
 and organization_id=nama_demo_private.home_organization()
);
create function public.nama_home_read() returns jsonb language plpgsql security definer
set search_path='' as $$
declare result jsonb;
begin
 if not nama_demo_private.live_session() then raise insufficient_privilege; end if;
 select jsonb_build_object('version',1,'revision',h.revision,'widgets',h.widgets) into result
 from public.nama_demo_home h where h.user_id=auth.uid()
 and h.organization_id=(select data->'organization'->>'id' from public.nama_demo_snapshot where id=1);
 return result;
end $$;
create function public.nama_home_save(p_expected bigint,p_widgets jsonb) returns jsonb language plpgsql security definer
set search_path='' as $$
declare org text; next_revision bigint; w jsonb; r jsonb; ids text[]='{}';
begin
 if not nama_demo_private.live_session() then raise insufficient_privilege; end if;
 if p_expected is null or p_expected<0 or p_widgets is null or jsonb_typeof(p_widgets)<>'array'
 or jsonb_array_length(p_widgets)>40 or octet_length(p_widgets::text)>100000 then raise exception 'Invalid Home layout' using errcode='22023'; end if;
 for w in select value from jsonb_array_elements(p_widgets) loop
 if jsonb_typeof(w)<>'object' or jsonb_typeof(w->'id') is distinct from 'string' or length(w->>'id') not between 1 and 100
 or w->>'id'=any(ids) or coalesce(w->>'kind','') not in ('links','team','goals','kpis','chart','processes','documents','recents')
 or jsonb_typeof(w->'title') is distinct from 'string' or length(w->>'title')>100
 or jsonb_typeof(w->'width') is distinct from 'number' or jsonb_typeof(w->'height') is distinct from 'number'
 or coalesce(w->>'width','') not in ('1','2','4') or coalesce(w->>'height','') not in ('2','3','4')
 or jsonb_typeof(w->'links') is distinct from 'array' or jsonb_typeof(w->'selected') is distinct from 'array'
 then raise exception 'Invalid Home widget' using errcode='22023'; end if;
 if (w?'chart' and jsonb_typeof(w->'chart')<>'string') or (w?'department' and jsonb_typeof(w->'department')<>'string') then raise exception 'Invalid Home source' using errcode='22023';end if;
 ids=array_append(ids,w->>'id');
 if jsonb_array_length(w->'links')>100 or jsonb_array_length(w->'selected')>200 then raise exception 'Too many references' using errcode='22023';end if;
 for r in select value from jsonb_array_elements(w->'links') loop
 if jsonb_typeof(r)<>'object' or coalesce(r->>'kind','') not in ('process','kpi','objective','powerBi','url')
 or jsonb_typeof(r->'id') is distinct from 'string' or length(r->>'id')>2048
 or (r?'title' and (jsonb_typeof(r->'title')<>'string' or length(r->>'title')>100))
 then raise exception 'Invalid Home link' using errcode='22023';end if;
 end loop;
 for r in select value from jsonb_array_elements(w->'selected') loop
 if jsonb_typeof(r)<>'string' then raise exception 'Invalid Home reference' using errcode='22023';end if;
 end loop;
 end loop;
 select data->'organization'->>'id' into org from public.nama_demo_snapshot where id=1;
 if org is null then raise exception 'Missing organization';end if;
 insert into public.nama_demo_home(user_id,organization_id,revision,widgets) select auth.uid(),org,1,p_widgets where p_expected=0
 on conflict do nothing returning revision into next_revision;
 if next_revision is null then
 update public.nama_demo_home set widgets=p_widgets,revision=revision+1
 where user_id=auth.uid() and organization_id=org and revision=p_expected returning revision into next_revision;
 end if;
 if next_revision is null then raise exception 'Home revision conflict' using errcode='40001';end if;
 return jsonb_build_object('version',1,'revision',next_revision,'widgets',p_widgets);
end $$;
revoke all on function public.nama_home_read(),public.nama_home_save(bigint,jsonb) from public,anon;
grant execute on function public.nama_home_read(),public.nama_home_save(bigint,jsonb) to authenticated;
commit;

-- One transaction updates the normalized organization records and their Demo snapshot.
create function nama_demo_private.save_person(p_org uuid,p_id uuid,p_fields jsonb,p_seats uuid[],p_expected uuid[])
returns uuid language plpgsql security definer set search_path='' as $$
declare
  doc jsonb; person public.persons%rowtype; actual uuid[]; seat_rows jsonb;
  new_id uuid:=coalesce(p_id,gen_random_uuid());
begin
  if auth.uid() is null or nama_demo_private.live_session() is not true or nama_demo_private.is_admin() is not true then
    raise exception 'Administrator required' using errcode='42501';
  end if;
  select data into strict doc from public.nama_demo_snapshot where id=1 for update;
  if p_org is null or doc#>>'{organization,id}' is distinct from p_org::text then
    raise exception 'Unknown organization' using errcode='42501';
  end if;
  if coalesce(cardinality(p_seats),0)<1 or cardinality(p_seats)<>(select count(distinct id) from unnest(p_seats) id)
     or exists(select from unnest(p_seats) chosen(seat) where not exists(
       select from public.positions p where p.id=chosen.seat and p.organization_id=p_org and doc->'positions' @> jsonb_build_array(jsonb_build_object('id',p.id))))
     or coalesce(length(trim(p_fields->>'display_name')),0) not between 1 and 150
     or length(coalesce(p_fields->>'email',''))>254 or length(coalesce(p_fields->>'phone',''))>40
     or coalesce(p_fields->>'extension','') !~ '^[0-9]{0,10}$'
     or (nullif(p_fields->>'avatar_data_url','') is not null and (length(p_fields->>'avatar_data_url')>2000000 or p_fields->>'avatar_data_url' !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$')) then
    raise exception 'Invalid person or positions' using errcode='22023';
  end if;
  if p_id is not null then
    select * into person from public.persons where organization_id=p_org and id=p_id for update;
    if not found or not (doc->'persons' @> jsonb_build_array(jsonb_build_object('id',p_id))) then
      raise exception 'Unknown person' using errcode='22023';
    end if;
  end if;
  select array(select position_id from public.assignments where organization_id=p_org and person_id=new_id order by position_id) into actual;
  if actual is distinct from array(select id from unnest(p_expected) id order by id) then
    raise exception 'Positions changed' using errcode='40001';
  end if;
  person.display_name:=trim(p_fields->>'display_name');
  person.email:=nullif(trim(p_fields->>'email'),''); person.phone:=nullif(trim(p_fields->>'phone'),'');
  person.extension:=nullif(trim(p_fields->>'extension'),''); person.avatar_data_url:=nullif(p_fields->>'avatar_data_url','');
  if p_id is null then
    insert into public.persons(id,organization_id,display_name,email,phone,extension,avatar_data_url)
    values(new_id,p_org,person.display_name,person.email,person.phone,person.extension,person.avatar_data_url) returning * into person;
  else
    update public.persons p set display_name=person.display_name,email=person.email,phone=person.phone,
      extension=person.extension,avatar_data_url=person.avatar_data_url where p.id=p_id and p.organization_id=p_org returning p.* into person;
  end if;
  delete from public.assignments where organization_id=p_org and person_id=new_id and not(position_id=any(p_seats));
  insert into public.assignments(organization_id,person_id,position_id)
    select p_org,new_id,seat from unnest(p_seats) seat where not(seat=any(actual));
  select coalesce(jsonb_agg(to_jsonb(a)-'organization_id' order by a.id),'[]') into seat_rows
    from public.assignments a where organization_id=p_org and person_id=new_id;
  update public.nama_demo_snapshot set data=doc||jsonb_build_object(
    'persons',case when p_id is null then coalesce(doc->'persons','[]')||jsonb_build_array(to_jsonb(person)-'organization_id')
      else (select jsonb_agg(case when p->>'id'=new_id::text then p||(to_jsonb(person)-'organization_id') else p end order by ord)
      from jsonb_array_elements(doc->'persons') with ordinality t(p,ord)) end,
    'assignments',(select coalesce(jsonb_agg(a order by ord),'[]') from jsonb_array_elements(doc->'assignments') with ordinality t(a,ord)
      where a->>'person_id' is distinct from new_id::text)||seat_rows) where id=1;
  return new_id;
end $$;
create function public.nama_demo_save_person(p_org uuid,p_id uuid,p_fields jsonb,p_seats uuid[],p_expected uuid[])
returns uuid language sql security invoker set search_path='' as $$
  select nama_demo_private.save_person(p_org,p_id,p_fields,p_seats,p_expected)
$$;
revoke all on function nama_demo_private.save_person(uuid,uuid,jsonb,uuid[],uuid[]),public.nama_demo_save_person(uuid,uuid,jsonb,uuid[],uuid[]) from public,anon;
grant execute on function nama_demo_private.save_person(uuid,uuid,jsonb,uuid[],uuid[]),public.nama_demo_save_person(uuid,uuid,jsonb,uuid[],uuid[]) to authenticated;

reset role;
begin;
update public.nama_demo_snapshot set data=jsonb_set(data,'{organization,id}','"40000000-0000-0000-0000-000000000001"') where id=1;
update public.positions set organization_id='40000000-0000-0000-0000-000000000001';
insert into public.positions(id,organization_id) values ('30000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001');
update public.nama_demo_snapshot set data=jsonb_set(data,'{positions}',data->'positions'||'[{"id":"30000000-0000-0000-0000-000000000002"}]') where id=1;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000000001","session_id":"10000000-0000-0000-0000-000000000001"}';
do $$
declare
 org uuid:='40000000-0000-0000-0000-000000000001';
 seats uuid[]:=array['30000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002']::uuid[];
 fields jsonb:='{"display_name":"fixture","phone":"123"}'; person uuid; prior text; doc jsonb;
begin
 begin perform public.nama_demo_save_person(org,null,fields,'{}','{}');raise exception 'empty';exception when invalid_parameter_value then null;end;
 begin perform public.nama_demo_save_person(org,null,fields,array[seats[1],seats[1]],'{}');raise exception 'duplicate';exception when invalid_parameter_value then null;end;
 begin perform public.nama_demo_save_person(gen_random_uuid(),null,fields,seats,'{}');raise exception 'foreign tenant';exception when insufficient_privilege then null;end;
 begin perform public.nama_demo_save_person(org,null,fields,array[gen_random_uuid()],'{}');raise exception 'foreign seat';exception when invalid_parameter_value then null;end;
 person:=public.nama_demo_save_person(org,null,fields,seats,'{}');
 doc:=public.nama_demo_authenticated_snapshot();
 select a->>'id' into strict prior from jsonb_array_elements(doc->'assignments') a where a->>'person_id'=person::text and a->>'position_id'=seats[2]::text;
 perform public.nama_demo_save_person(org,person,fields,seats[2:2],seats);
 begin perform public.nama_demo_save_person(org,person,fields,seats,seats);raise exception 'lost update';exception when serialization_failure then null;end;
 doc:=public.nama_demo_authenticated_snapshot();
 if not (doc->'assignments' @> jsonb_build_array(jsonb_build_object('id',prior,'person_id',person))) or
 (select count(*) from jsonb_array_elements(doc->'assignments') a where a->>'person_id'=person::text)<>1 then raise exception 'incorrect assignments';end if;
end $$;
set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000000003","session_id":"10000000-0000-0000-0000-000000000003"}';
do $$ begin
 begin perform public.nama_demo_save_person(null,null,'{}','{}','{}');raise exception 'viewer wrote';exception when insufficient_privilege then null;end;
end $$;
rollback;

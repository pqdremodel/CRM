begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','76eaf234-32f5-4f42-9158-f1e8e6ec4a05',true);
do $test$
declare p public.crm_projects; n integer; c integer;
begin
 select * into p from public.crm_create_project('{"project_name":"Scheduling verification","notes":"Bring material samples","new_client":{"name":"Schedule Test"},"consultation_start":"2026-11-20T20:00:00Z"}'::jsonb);
 if p.notes is distinct from 'Bring material samples' then raise exception 'Project notes not saved'; end if;
 if not exists(select 1 from public.events where project_id=p.id and title='Consultation: Scheduling verification' and start_time='2026-11-20T20:00:00Z'::timestamptz) then raise exception 'Calendar event missing or wrong time'; end if;
 select * into p from public.crm_create_project('{"project_name":"Unscheduled verification","new_client":{"name":"No Schedule Test"}}'::jsonb);
 if exists(select 1 from public.events where project_id=p.id) then raise exception 'Unexpected event for unscheduled project'; end if;
 select count(*) into n from public.crm_projects;
 select count(*) into c from public.crm_contacts;
 begin
  perform public.crm_create_project('{"project_name":"Invalid time","new_client":{"name":"Invalid Schedule Test"},"consultation_start":"invalid"}'::jsonb);
  raise exception 'Invalid time accepted';
 exception when invalid_datetime_format then null;
 end;
 if (select count(*) from public.crm_projects)<>n or (select count(*) from public.crm_contacts)<>c then raise exception 'Failed scheduling left partial records'; end if;
end $test$;
rollback;
select 'PASS: project notes, optional scheduling, calendar link, and atomic rollback; no test data retained' as result;

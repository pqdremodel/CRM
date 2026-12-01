-- Run inside a transaction, then ROLLBACK. No test records remain.
select set_config('request.jwt.claim.sub','76eaf234-32f5-4f42-9158-f1e8e6ec4a05',true);
do $$
declare job public.crm_projects; project_copy jsonb; blocked boolean:=false;
begin
 select * into job from public.crm_create_project('{"project_name":"Rollback handoff test","new_client":{"name":"Rollback contact"}}');
 if not job.awaiting_consultation or job.sales_steps is null then raise exception 'New job missing sales phase'; end if;
 project_copy=job.project_steps;
 insert into public.events(title,project_id,start_time,meeting_workspace)
 values('Rollback consultation',job.id,now(),jsonb_build_object('completed_at',now()::text));
 select * into job from public.crm_projects where id=job.id;
 if not job.awaiting_consultation then raise exception 'Meeting unexpectedly moved job'; end if;
 begin perform public.crm_set_job_phase(job.id,true); exception when others then blocked=true; end;
 if not blocked then raise exception 'Incomplete handoff was accepted'; end if;
 update public.crm_projects p set sales_steps=(select jsonb_agg(s || jsonb_build_object('advanced',true,'tasks',
  (select jsonb_agg(t || '{"completed":true}'::jsonb) from jsonb_array_elements(s->'tasks') t)))
  from jsonb_array_elements(p.sales_steps) s) where p.id=job.id;
 select * into job from public.crm_set_job_phase(job.id,true);
 if job.awaiting_consultation or job.project_steps is distinct from project_copy then raise exception 'Handoff changed project data'; end if;
 select * into job from public.crm_set_job_phase(job.id,false);
 if not job.awaiting_consultation or job.project_steps is distinct from project_copy then raise exception 'Undo lost progress'; end if;
end $$;

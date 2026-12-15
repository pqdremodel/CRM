begin;
-- Recovery copies preserve original per-job progress and default procedure.
create table if not exists crm_handoff_recovery.sales_information_projects as
select id,sales_steps from public.crm_projects;
create table if not exists crm_handoff_recovery.sales_information_defaults as
select id,lead_steps,lead_revision from public.crm_procedure_defaults;
alter table crm_handoff_recovery.sales_information_projects enable row level security;
alter table crm_handoff_recovery.sales_information_defaults enable row level security;
create or replace function public.crm_split_sales_information(original jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare result jsonb='[]'::jsonb; shared jsonb='[]'::jsonb; stage jsonb; task jsonb; remaining jsonb;
begin
 if original is null or jsonb_typeof(original)<>'array' then return original; end if;
 if exists(select 1 from jsonb_array_elements(original) s where s->>'kind'='shared') then return original; end if;
 -- Only reorganize the established three-stage template; retain custom procedures.
 if jsonb_array_length(original)<>3 or not exists(select 1 from jsonb_array_elements(original) s where s->>'id'='lead-onsite') then return original; end if;
 for stage in select value from jsonb_array_elements(original) loop
  remaining='[]'::jsonb;
  for task in select value from jsonb_array_elements(stage->'tasks') loop
   if task->>'id' in ('lead-intake-client-information','lead-intake-project-details','lead-onsite-scope','lead-onsite-feasibility','lead-onsite-documentation','lead-onsite-expectations') then
    if task->>'id'='lead-intake-client-information' then
     task=jsonb_set(task,'{description}',to_jsonb(coalesce(task->>'description','') || ' Verify the client’s first name, last name, email address, and phone number whenever these details become available.'));
    end if;
    shared=shared || jsonb_build_array(task);
   else remaining=remaining || jsonb_build_array(task); end if;
  end loop;
  stage=jsonb_set(stage,'{tasks}',remaining);
  stage=stage || case stage->>'id'
   when 'lead-intake' then '{"title":"Intake"}'::jsonb
   when 'lead-onsite' then '{"title":"Consultation","kind":"consultation"}'::jsonb
   when 'lead-handoff' then '{"title":"Handoff"}'::jsonb else '{}'::jsonb end;
  result=result || jsonb_build_array(stage);
 end loop;
 return result || jsonb_build_array(jsonb_build_object('id','sales-job-information','kind','shared','title','Job information','tasks',shared));
end $$;
revoke all on function public.crm_split_sales_information(jsonb) from public,anon,authenticated;
update public.crm_procedure_defaults set lead_steps=public.crm_split_sales_information(lead_steps),lead_revision=lead_revision+1
where lead_steps is distinct from public.crm_split_sales_information(lead_steps);
update public.crm_projects set sales_steps=public.crm_split_sales_information(sales_steps)
where sales_steps is distinct from public.crm_split_sales_information(sales_steps);
create or replace function public.crm_set_job_phase(job_id uuid, start_project boolean)
returns public.crm_projects language plpgsql security invoker set search_path='' as $$
declare job public.crm_projects; step jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in to update this job'; end if;
 select * into job from public.crm_projects where id=job_id for update;
 if not found then raise exception 'Job not found or access denied'; end if;
 if start_project and job.awaiting_consultation then
  if job.sales_steps is null or jsonb_array_length(job.sales_steps)=0 then raise exception 'Complete the sales procedure first'; end if;
  for step in select value from jsonb_array_elements(job.sales_steps) where value->>'kind' is distinct from 'shared' loop
   if jsonb_typeof(step->'tasks') is distinct from 'array' or exists(
    select 1 from jsonb_array_elements(step->'tasks') t where t->>'completed' is distinct from 'true'
   ) then raise exception 'Complete every sales task before handoff'; end if;
  end loop;
  if not exists(select 1 from public.events where project_id=job_id and nullif(meeting_workspace->>'completed_at','') is not null) then
   raise exception 'Finish the consultation before handoff';
  end if;
 end if;
 if not start_project and job.sales_steps is null then raise exception 'This project has no sales procedure to return to'; end if;
 update public.crm_projects set awaiting_consultation=not start_project where id=job_id returning * into job;
 return job;
end $$;

notify pgrst,'reload schema';
commit;
select 'Shared sales information checklist enabled' as result;

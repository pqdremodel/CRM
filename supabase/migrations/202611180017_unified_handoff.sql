begin;
-- Private recovery snapshots; never expose these through the API.
create schema if not exists crm_handoff_recovery;
revoke all on schema crm_handoff_recovery from public,anon,authenticated;
create table if not exists crm_handoff_recovery.projects as select * from public.crm_projects;
create table if not exists crm_handoff_recovery.leads as select * from public.leads;
create table if not exists crm_handoff_recovery.events as select id,project_id from public.events;
create table if not exists crm_handoff_recovery.functions as
 select oid::regprocedure::text as signature,pg_get_functiondef(oid) as definition from pg_proc
 where oid in ('public.crm_complete_consultation()'::regprocedure);
alter table crm_handoff_recovery.projects enable row level security;
alter table crm_handoff_recovery.leads enable row level security;
alter table crm_handoff_recovery.events enable row level security;
alter table crm_handoff_recovery.functions enable row level security;
alter table public.crm_projects add column if not exists sales_steps jsonb;
alter table public.crm_projects add column if not exists handoff_imported boolean not null default false;
alter table public.leads add column if not exists workspace_job_id uuid references public.crm_projects(id);
-- Meetings no longer change the job phase. They retain their usual history and files.
create or replace function public.crm_complete_consultation() returns trigger
language plpgsql security definer set search_path='' as $$ begin return new; end $$;
create or replace function public.crm_snapshot_job_sales() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.awaiting_consultation and new.sales_steps is null then
  select lead_steps into new.sales_steps from public.crm_procedure_defaults where id=true;
 end if;
 return new;
end $$;
create trigger crm_snapshot_job_sales before insert on public.crm_projects
for each row execute function public.crm_snapshot_job_sales();
update public.crm_projects set sales_steps=(select lead_steps from public.crm_procedure_defaults where id=true)
where awaiting_consultation and sales_steps is null;
-- Preserve completed sales procedures on projects already converted by the old flow.
update public.crm_projects p set sales_steps=l.lead_steps
from public.leads l where p.source_lead_id=l.id and p.sales_steps is null;
-- Existing leads gain a linked workspace record; source records are retained intact.
do $$
declare l public.leads; contact_id uuid; job_id uuid;
begin
 for l in select * from public.leads where workspace_job_id is null loop
  if l.converted_project_id is not null then
   update public.leads set workspace_job_id=l.converted_project_id where id=l.id;
  else
   insert into public.crm_contacts(name,email,phone) values(l.name,l.email,l.phone) returning id into contact_id;
   insert into public.crm_projects(name,project_name,client_id,client_name,type,address,status,notes,project_steps,sales_steps,source_lead_id,created_at)
   values(l.name,l.name,contact_id,l.name,l.service_type,l.address,'Ongoing',l.notes,
     (select steps from public.crm_procedure_defaults where id=true),l.lead_steps,l.id,l.created_at)
   returning id into job_id;
   update public.crm_projects set awaiting_consultation=true,handoff_imported=true where id=job_id;
   update public.leads set workspace_job_id=job_id where id=l.id;
   update public.events set project_id=job_id where lead_id=l.id and project_id is null;
  end if;
 end loop;
end $$;
create or replace function public.crm_set_job_phase(job_id uuid, start_project boolean)
returns public.crm_projects language plpgsql security invoker set search_path='' as $$
declare job public.crm_projects; step jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in to update this job'; end if;
 select * into job from public.crm_projects where id=job_id for update;
 if not found then raise exception 'Job not found or access denied'; end if;
 if start_project and job.awaiting_consultation then
  if job.sales_steps is null or jsonb_array_length(job.sales_steps)=0 then raise exception 'Complete the sales procedure first'; end if;
  for step in select value from jsonb_array_elements(job.sales_steps) loop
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
revoke all on function public.crm_snapshot_job_sales() from public,anon,authenticated;
revoke all on function public.crm_set_job_phase(uuid,boolean) from public,anon;
grant execute on function public.crm_set_job_phase(uuid,boolean) to authenticated;
create or replace function public.crm_record_sales_task_activity() returns trigger
language plpgsql security definer set search_path='' as $$
declare task jsonb; previous jsonb; actor text; step jsonb; begin
 if new.sales_steps is not distinct from old.sales_steps then return new; end if;
 select coalesce(nullif(trim(concat_ws(' ',first_name,last_name)),''),email,'Team member') into actor from public.profiles where id=auth.uid();
 for step in select value from jsonb_array_elements(coalesce(new.sales_steps,'[]')) loop
  for task in select value from jsonb_array_elements(coalesce(step->'tasks','[]')) loop
   previous := null;
   select t.value into previous from jsonb_array_elements(coalesce(old.sales_steps,'[]')) s
    cross join lateral jsonb_array_elements(coalesce(s.value->'tasks','[]')) t where t.value->>'id'=task->>'id' limit 1;
   if coalesce(task->>'completed','false') is distinct from coalesce(previous->>'completed','false') then
    if task->>'completed'='true' then
     insert into public.crm_activity(project_id,actor_id,actor_name,kind,item_name,detail,task_id)
     values(new.id,auth.uid(),coalesce(actor,'Team member'),'task_completed',coalesce(task->>'title','Untitled task'),step->>'title',task->>'id');
    else
     update public.crm_activity set retracted_at=now()
     where project_id=new.id and kind in ('task_completed','task_reopened') and retracted_at is null
      and (task_id=task->>'id' or (task_id is null and item_name=task->>'title' and detail=step->>'title'));
    end if;
   end if;
  end loop;
 end loop;
 return new;
end $$;

create trigger crm_sales_task_activity after update of sales_steps on public.crm_projects for each row execute function public.crm_record_sales_task_activity();
revoke all on function public.crm_record_sales_task_activity() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
select 'Unified job handoff enabled; recovery snapshots retained' as result;

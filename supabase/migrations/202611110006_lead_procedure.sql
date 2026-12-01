begin;
alter table public.leads add column if not exists lead_steps jsonb;
alter table public.leads add column if not exists converted_project_id uuid references public.crm_projects(id);
alter table public.crm_projects add column if not exists source_lead_id uuid references public.leads(id);
alter table public.leads alter column lead_steps set default $procedure$[{"id":"lead-intake","phase":"lead","title":"Intake","advanced":false,"tasks":[{"id":"lead-intake-contact","title":"Confirm client contact information","description":"Record the client’s name, phone number, and email.","template":"","completed":false},{"id":"lead-intake-scope","title":"Capture the project request","description":"Record the project address, requested work, priorities, budget, and desired timing.","template":"","completed":false}]},{"id":"lead-scheduled","phase":"lead","title":"Scheduled Meeting","advanced":false,"tasks":[{"id":"lead-scheduled-schedule","title":"Schedule the consultation","description":"Agree on a meeting date and time and add it to the calendar.","template":"","completed":false},{"id":"lead-scheduled-confirm","title":"Confirm meeting details with the client","description":"Confirm the address, attendees, access instructions, and what the client should have ready.","template":"","completed":false}]},{"id":"lead-onsite","phase":"lead","title":"Onsite Consultation","advanced":false,"tasks":[{"id":"lead-onsite-walkthrough","title":"Walk through the project with the client","description":"During the meeting, confirm the scope, priorities, and expectations.","template":"","completed":false},{"id":"lead-onsite-document","title":"Document measurements and site conditions","description":"Capture the measurements, photos, existing conditions, and constraints needed for the estimate.","template":"","completed":false},{"id":"lead-onsite-questions","title":"Record selections and outstanding questions","description":"Note material preferences, decisions, and anything that requires follow-up.","template":"","completed":false}]},{"id":"lead-completed","phase":"lead","title":"Completed Consultation","advanced":false,"tasks":[{"id":"lead-completed-notes","title":"Finalize consultation notes","description":"Organize the meeting notes, measurements, photos, and agreed scope.","template":"","completed":false},{"id":"lead-completed-followup","title":"Confirm next steps with the client","description":"Confirm outstanding information and the expected estimate timeline before transferring to the project procedure.","template":"","completed":false}]}]$procedure$::jsonb;
update public.leads set lead_steps=$procedure$[{"id":"lead-intake","phase":"lead","title":"Intake","advanced":false,"tasks":[{"id":"lead-intake-contact","title":"Confirm client contact information","description":"Record the client’s name, phone number, and email.","template":"","completed":false},{"id":"lead-intake-scope","title":"Capture the project request","description":"Record the project address, requested work, priorities, budget, and desired timing.","template":"","completed":false}]},{"id":"lead-scheduled","phase":"lead","title":"Scheduled Meeting","advanced":false,"tasks":[{"id":"lead-scheduled-schedule","title":"Schedule the consultation","description":"Agree on a meeting date and time and add it to the calendar.","template":"","completed":false},{"id":"lead-scheduled-confirm","title":"Confirm meeting details with the client","description":"Confirm the address, attendees, access instructions, and what the client should have ready.","template":"","completed":false}]},{"id":"lead-onsite","phase":"lead","title":"Onsite Consultation","advanced":false,"tasks":[{"id":"lead-onsite-walkthrough","title":"Walk through the project with the client","description":"During the meeting, confirm the scope, priorities, and expectations.","template":"","completed":false},{"id":"lead-onsite-document","title":"Document measurements and site conditions","description":"Capture the measurements, photos, existing conditions, and constraints needed for the estimate.","template":"","completed":false},{"id":"lead-onsite-questions","title":"Record selections and outstanding questions","description":"Note material preferences, decisions, and anything that requires follow-up.","template":"","completed":false}]},{"id":"lead-completed","phase":"lead","title":"Completed Consultation","advanced":false,"tasks":[{"id":"lead-completed-notes","title":"Finalize consultation notes","description":"Organize the meeting notes, measurements, photos, and agreed scope.","template":"","completed":false},{"id":"lead-completed-followup","title":"Confirm next steps with the client","description":"Confirm outstanding information and the expected estimate timeline before transferring to the project procedure.","template":"","completed":false}]}]$procedure$::jsonb where lead_steps is null;
create or replace function public.crm_convert_lead(lead_id uuid,project_name text,existing_client uuid default null)
returns uuid language plpgsql security invoker set search_path='' as $fn$
declare source public.leads; created public.crm_projects; payload jsonb; expected jsonb; current_step jsonb; idx integer;
begin
 if auth.uid() is null then raise exception 'Sign in before transferring a lead' using errcode='42501'; end if;
 select * into source from public.leads where id=lead_id for update;
 if not found then raise exception 'Lead not found or access denied'; end if;
 -- The row lock and saved link make retries and simultaneous clicks idempotent.
 if source.converted_project_id is not null then return source.converted_project_id; end if;
 if nullif(trim(project_name),'') is null then raise exception 'Enter a project name'; end if;
 expected=$procedure$[{"id":"lead-intake","phase":"lead","title":"Intake","advanced":false,"tasks":[{"id":"lead-intake-contact","title":"Confirm client contact information","description":"Record the client’s name, phone number, and email.","template":"","completed":false},{"id":"lead-intake-scope","title":"Capture the project request","description":"Record the project address, requested work, priorities, budget, and desired timing.","template":"","completed":false}]},{"id":"lead-scheduled","phase":"lead","title":"Scheduled Meeting","advanced":false,"tasks":[{"id":"lead-scheduled-schedule","title":"Schedule the consultation","description":"Agree on a meeting date and time and add it to the calendar.","template":"","completed":false},{"id":"lead-scheduled-confirm","title":"Confirm meeting details with the client","description":"Confirm the address, attendees, access instructions, and what the client should have ready.","template":"","completed":false}]},{"id":"lead-onsite","phase":"lead","title":"Onsite Consultation","advanced":false,"tasks":[{"id":"lead-onsite-walkthrough","title":"Walk through the project with the client","description":"During the meeting, confirm the scope, priorities, and expectations.","template":"","completed":false},{"id":"lead-onsite-document","title":"Document measurements and site conditions","description":"Capture the measurements, photos, existing conditions, and constraints needed for the estimate.","template":"","completed":false},{"id":"lead-onsite-questions","title":"Record selections and outstanding questions","description":"Note material preferences, decisions, and anything that requires follow-up.","template":"","completed":false}]},{"id":"lead-completed","phase":"lead","title":"Completed Consultation","advanced":false,"tasks":[{"id":"lead-completed-notes","title":"Finalize consultation notes","description":"Organize the meeting notes, measurements, photos, and agreed scope.","template":"","completed":false},{"id":"lead-completed-followup","title":"Confirm next steps with the client","description":"Confirm outstanding information and the expected estimate timeline before transferring to the project procedure.","template":"","completed":false}]}]$procedure$::jsonb;
 if jsonb_typeof(source.lead_steps) is distinct from 'array' or jsonb_array_length(source.lead_steps)<>4 then
  raise exception 'Complete the lead procedure before transferring';
 end if;
 for idx in 0..3 loop
  current_step=source.lead_steps->idx;
  if current_step->>'id' is distinct from expected->idx->>'id'
     or jsonb_typeof(current_step->'tasks') is distinct from 'array'
     or jsonb_array_length(current_step->'tasks')<>jsonb_array_length(expected->idx->'tasks')
     or (idx<3 and current_step->>'advanced' is distinct from 'true') then
   raise exception 'Complete each lead stage before transferring';
  end if;
  if exists(select 1 from jsonb_array_elements(expected->idx->'tasks') t
    where not exists(select 1 from jsonb_array_elements(current_step->'tasks') done
      where done->>'id'=t->>'id' and done->>'completed'='true')) then
   raise exception 'Complete all consultation tasks before transferring';
  end if;
 end loop;
 payload=jsonb_build_object('project_name',trim(project_name),'type',source.service_type,
   'address',source.address,'location',null,'price','','status','Ongoing');
 if existing_client is null then
  payload=payload || jsonb_build_object('new_client',jsonb_build_object('name',source.name,'email',source.email,'phone',source.phone));
 else payload=payload || jsonb_build_object('client_id',existing_client); end if;
 -- Uses the existing project-creation permissions and snapshots the current defaults.
 select * into created from public.crm_create_project(payload);
 if created.id is null then raise exception 'Project could not be created'; end if;
 update public.crm_projects set notes=source.notes,source_lead_id=source.id where id=created.id;
 if not found then raise exception 'Project update access denied'; end if;
 update public.leads set converted_project_id=created.id where id=source.id;
 if not found then raise exception 'Lead update access denied'; end if;
 return created.id;
end $fn$;
revoke all on function public.crm_convert_lead(uuid,text,uuid) from public,anon;
grant execute on function public.crm_convert_lead(uuid,text,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
select 'Lead procedure and project handoff ready' as result;

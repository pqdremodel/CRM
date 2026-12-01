begin;
alter table public.crm_procedure_defaults add column if not exists lead_steps jsonb;
alter table public.crm_procedure_defaults add column if not exists lead_revision integer not null default 1;
update public.crm_procedure_defaults set lead_steps=$seed$[{"id":"lead-intake","phase":"lead","title":"Intake","advanced":false,"tasks":[{"id":"lead-intake-contact","title":"Confirm client contact information","description":"Record the client’s name, phone number, and email.","template":"","completed":false},{"id":"lead-intake-scope","title":"Capture the project request","description":"Record the project address, requested work, priorities, budget, and desired timing.","template":"","completed":false}]},{"id":"lead-scheduled","phase":"lead","title":"Scheduled Meeting","advanced":false,"tasks":[{"id":"lead-scheduled-schedule","title":"Schedule the consultation","description":"Agree on a meeting date and time and add it to the calendar.","template":"","completed":false},{"id":"lead-scheduled-confirm","title":"Confirm meeting details with the client","description":"Confirm the address, attendees, access instructions, and what the client should have ready.","template":"","completed":false}]},{"id":"lead-onsite","phase":"lead","title":"Onsite Consultation","advanced":false,"tasks":[{"id":"lead-onsite-walkthrough","title":"Walk through the project with the client","description":"During the meeting, confirm the scope, priorities, and expectations.","template":"","completed":false},{"id":"lead-onsite-document","title":"Document measurements and site conditions","description":"Capture the measurements, photos, existing conditions, and constraints needed for the estimate.","template":"","completed":false},{"id":"lead-onsite-questions","title":"Record selections and outstanding questions","description":"Note material preferences, decisions, and anything that requires follow-up.","template":"","completed":false}]},{"id":"lead-completed","phase":"lead","title":"Completed Consultation","advanced":false,"tasks":[{"id":"lead-completed-notes","title":"Finalize consultation notes","description":"Organize the meeting notes, measurements, photos, and agreed scope.","template":"","completed":false},{"id":"lead-completed-followup","title":"Confirm next steps with the client","description":"Confirm outstanding information and the expected estimate timeline before transferring to the project procedure.","template":"","completed":false}]}]$seed$::jsonb where lead_steps is null;
alter table public.crm_procedure_defaults alter column lead_steps set not null;
create or replace function public.crm_snapshot_lead_procedure() returns trigger
language plpgsql security definer set search_path='' as $snapshot$
declare defaults jsonb;
begin
 select lead_steps into defaults from public.crm_procedure_defaults where id=true;
 if defaults is null or jsonb_typeof(defaults)<>'array' or jsonb_array_length(defaults)=0 then
  raise exception 'Configure the default lead procedure before adding leads';
 end if;
 new.lead_steps=defaults;
 return new;
end $snapshot$;
revoke all on function public.crm_snapshot_lead_procedure() from public,anon,authenticated;
create trigger crm_snapshot_lead_procedure before insert on public.leads
for each row execute function public.crm_snapshot_lead_procedure();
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
 if jsonb_typeof(source.lead_steps) is distinct from 'array' or jsonb_array_length(source.lead_steps)=0 then
  raise exception 'Complete the lead procedure before transferring';
 end if;
 for idx in 0..jsonb_array_length(source.lead_steps)-1 loop
  current_step=source.lead_steps->idx;
  if jsonb_typeof(current_step->'tasks') is distinct from 'array'
     or jsonb_array_length(current_step->'tasks')=0
     or (idx<jsonb_array_length(source.lead_steps)-1 and current_step->>'advanced' is distinct from 'true')
     or exists(select 1 from jsonb_array_elements(current_step->'tasks') t where t->>'completed' is distinct from 'true') then
   raise exception 'Complete all lead stages and tasks before transferring';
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
select 'Default lead procedure editor ready' as result;

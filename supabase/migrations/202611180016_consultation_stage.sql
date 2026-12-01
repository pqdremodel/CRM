begin;
alter table public.crm_projects add column if not exists awaiting_consultation boolean not null default false;
create or replace function public.crm_create_project(project jsonb)
returns setof public.crm_projects language plpgsql security invoker set search_path = '' as $$
declare contact public.crm_contacts; procedure_steps jsonb; created public.crm_projects; begin
  if auth.uid() is distinct from '76eaf234-32f5-4f42-9158-f1e8e6ec4a05'::uuid then
    raise exception 'This account does not have access to the CRM workspace' using errcode='42501';
  end if;
  if project ? 'new_client' then
    insert into public.crm_contacts(name,email,phone)
    values(trim(project->'new_client'->>'name'),project->'new_client'->>'email',project->'new_client'->>'phone') returning * into contact;
  else
    select * into contact from public.crm_contacts where id=(project->>'client_id')::uuid;
    if not found then raise exception 'Choose an existing client or create a new one'; end if;
  end if;
  select steps into procedure_steps from public.crm_procedure_defaults where id=true;
  if not found then raise exception 'Project procedure is not configured'; end if;
  insert into public.crm_projects(name,project_name,client_id,client_name,type,location,address,price,status,project_steps,notes,awaiting_consultation)
    values(coalesce(nullif(trim(project->>'project_name'),''),contact.name),coalesce(nullif(trim(project->>'project_name'),''),contact.name),contact.id,contact.name,project->>'type',project->>'location',project->>'address',project->>'price',coalesce(project->>'status','Ongoing'),procedure_steps,project->>'notes',true)
    returning * into created;
  if nullif(project->>'consultation_start','') is not null then
    insert into public.events(title,start_time,color,project_id)
    values('Consultation: ' || created.project_name,(project->>'consultation_start')::timestamptz,'#2196f3',created.id);
  end if;
  return next created;
end $$;
revoke all on function public.crm_create_project(jsonb) from public, anon;
grant execute on function public.crm_create_project(jsonb) to authenticated;

create or replace function public.crm_complete_consultation() returns trigger
language plpgsql security definer set search_path='' as $$ begin
 if new.project_id is not null and nullif(new.meeting_workspace->>'completed_at','') is not null then
  update public.crm_projects set awaiting_consultation=false where id=new.project_id and awaiting_consultation=true;
 end if;
 return new;
end $$;
create trigger crm_complete_consultation after insert or update of meeting_workspace,project_id on public.events for each row execute function public.crm_complete_consultation();
-- Existing lead-procedure handoffs already qualify for the Projects page.
create or replace function public.crm_preserve_lead_handoff() returns trigger
language plpgsql set search_path='' as $$ begin
 if new.source_lead_id is not null then new.awaiting_consultation=false; end if;
 return new;
end $$;
create trigger crm_preserve_lead_handoff before insert or update of source_lead_id on public.crm_projects for each row execute function public.crm_preserve_lead_handoff();
notify pgrst,'reload schema';
commit;
select 'New jobs remain on Leads until consultation completion' as result;

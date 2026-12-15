begin;
alter table public.crm_projects add column if not exists referred_by_client_id uuid references public.crm_contacts(id) on delete set null;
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
  insert into public.crm_projects(name,project_name,client_id,client_name,type,location,address,price,status,project_steps,notes,awaiting_consultation,lead_source,referred_by_client_id)
    values(coalesce(nullif(trim(project->>'project_name'),''),contact.name),coalesce(nullif(trim(project->>'project_name'),''),contact.name),contact.id,contact.name,project->>'type',project->>'location',project->>'address',project->>'price',coalesce(project->>'status','Ongoing'),procedure_steps,project->>'notes',true,nullif(trim(project->>'lead_source'),''),case when project->>'lead_source'='Referral' then nullif(project->>'referred_by_client_id','')::uuid else null end)
    returning * into created;
  if nullif(project->>'consultation_start','') is not null then
    insert into public.events(title,start_time,color,project_id)
    values('Consultation: ' || created.project_name,(project->>'consultation_start')::timestamptz,'#2196f3',created.id);
  end if;
  return next created;
end $$;
notify pgrst,'reload schema';
commit;
select 'Client referral saving enabled' as result;

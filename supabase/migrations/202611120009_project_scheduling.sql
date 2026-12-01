begin;
alter table public.events add column if not exists project_id uuid references public.crm_projects(id) on delete cascade;
create or replace function public.crm_create_project(project jsonb)
returns setof public.crm_projects language plpgsql security invoker set search_path = '' as $$
declare contact public.crm_contacts; procedure_steps jsonb; created public.crm_projects; begin
  if auth.uid() is distinct from '76eaf234-32f5-4f42-9158-f1e8e6ec4a05'::uuid then
    raise exception 'This account does not have access to the CRM workspace' using errcode='42501';
  end if;
  if nullif(trim(project->>'project_name'),'') is null then raise exception 'Project name is required'; end if;
  if project ? 'new_client' then
    insert into public.crm_contacts(name,email,phone)
    values(trim(project->'new_client'->>'name'),project->'new_client'->>'email',project->'new_client'->>'phone') returning * into contact;
  else
    select * into contact from public.crm_contacts where id=(project->>'client_id')::uuid;
    if not found then raise exception 'Choose an existing client or create a new one'; end if;
  end if;
  select steps into procedure_steps from public.crm_procedure_defaults where id=true;
  if not found then raise exception 'Project procedure is not configured'; end if;
  insert into public.crm_projects(name,project_name,client_id,client_name,type,location,address,price,status,project_steps)
    values(trim(project->>'project_name'),trim(project->>'project_name'),contact.id,contact.name,project->>'type',project->>'location',project->>'address',project->>'price',coalesce(project->>'status','Ongoing'),procedure_steps)
    returning * into created;
  if nullif(project->>'consultation_start','') is not null then
    insert into public.events(title,start_time,color,project_id)
    values('Consultation: ' || created.project_name,(project->>'consultation_start')::timestamptz,'#2196f3',created.id);
  end if;
  return next created;
end $$;
revoke all on function public.crm_create_project(jsonb) from public, anon;
grant execute on function public.crm_create_project(jsonb) to authenticated;

notify pgrst,'reload schema';
commit;
select 'Project creation and optional consultation scheduling ready' as result;

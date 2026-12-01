begin;
alter table public.crm_projects add column if not exists attachments jsonb not null default '[]'::jsonb check(jsonb_typeof(attachments)='array');
create or replace function public.crm_record_project_upload() returns trigger
language plpgsql security definer set search_path='' as $$
declare file jsonb; actor text; begin
 if new.attachments is not distinct from old.attachments then return new; end if;
 select coalesce(nullif(trim(concat_ws(' ',first_name,last_name)),''),email,'Team member') into actor from public.profiles where id=auth.uid();
 for file in select value from jsonb_array_elements(new.attachments) loop
  if not exists(select 1 from jsonb_array_elements(old.attachments) previous where previous->>'id'=file->>'id') then
   insert into public.crm_activity(project_id,actor_id,actor_name,kind,item_name,detail)
   values(new.id,auth.uid(),coalesce(actor,'Team member'),'file_uploaded',coalesce(file->>'name','Project attachment'),'Added to project files');
  end if;
 end loop;
 return new;
end $$;
drop trigger if exists crm_project_upload_activity on public.crm_projects;
create trigger crm_project_upload_activity after update of attachments on public.crm_projects for each row execute function public.crm_record_project_upload();
notify pgrst,'reload schema';
commit;
select 'Project attachments ready' as result;

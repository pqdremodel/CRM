begin;
create table if not exists public.crm_activity (
 id uuid primary key default gen_random_uuid(),
 project_id uuid references public.crm_projects(id) on delete cascade,
 actor_id uuid, actor_name text not null,
 kind text not null check(kind in ('task_completed','task_reopened','message_sent','file_uploaded')),
 item_name text not null, detail text, created_at timestamptz not null default now()
);
create index if not exists crm_activity_project_time on public.crm_activity(project_id,created_at desc,id);
create index if not exists crm_activity_time on public.crm_activity(created_at desc,id);
alter table public.crm_activity enable row level security;
revoke all on public.crm_activity from public,anon,authenticated;
grant select on public.crm_activity to authenticated;
create policy workspace_owner_read on public.crm_activity for select to authenticated
using ((select auth.uid())='76eaf234-32f5-4f42-9158-f1e8e6ec4a05'::uuid);
alter table public.messages add column if not exists project_id uuid references public.crm_projects(id) on delete set null;
create or replace function public.crm_record_task_activity() returns trigger
language plpgsql security definer set search_path='' as $$
declare task jsonb; previous jsonb; actor text; step jsonb; begin
 if new.project_steps is not distinct from old.project_steps then return new; end if;
 select coalesce(nullif(trim(concat_ws(' ',first_name,last_name)),''),email,'Team member') into actor from public.profiles where id=auth.uid();
 for step in select value from jsonb_array_elements(coalesce(new.project_steps,'[]')) loop
  for task in select value from jsonb_array_elements(coalesce(step->'tasks','[]')) loop
   previous := null;
   select t.value into previous from jsonb_array_elements(coalesce(old.project_steps,'[]')) s
     cross join lateral jsonb_array_elements(coalesce(s.value->'tasks','[]')) t where t.value->>'id'=task->>'id' limit 1;
   if coalesce(task->>'completed','false') is distinct from coalesce(previous->>'completed','false') then
    insert into public.crm_activity(project_id,actor_id,actor_name,kind,item_name,detail)
    values(new.id,auth.uid(),coalesce(actor,'Team member'),case when task->>'completed'='true' then 'task_completed' else 'task_reopened' end,coalesce(task->>'title','Untitled task'),step->>'title');
   end if;
  end loop;
 end loop;
 return new;
end $$;
create trigger crm_task_activity after update of project_steps on public.crm_projects for each row execute function public.crm_record_task_activity();
create or replace function public.crm_record_message_activity() returns trigger
language plpgsql security definer set search_path='' as $$
declare actor text; recipient text; begin
 -- Project attribution is restricted to the existing workspace owner.
 if new.project_id is not null and new.sender_id <> '76eaf234-32f5-4f42-9158-f1e8e6ec4a05'::uuid then
  raise exception 'Only the workspace owner can link messages to projects' using errcode='42501';
 end if;
 if new.sender_id <> '76eaf234-32f5-4f42-9158-f1e8e6ec4a05'::uuid then return new; end if;
 select coalesce(nullif(trim(concat_ws(' ',first_name,last_name)),''),email,'Team member') into actor from public.profiles where id=new.sender_id;
 select coalesce(nullif(trim(concat_ws(' ',first_name,last_name)),''),email,'a team member') into recipient from public.profiles where id=new.receiver_id;
 insert into public.crm_activity(project_id,actor_id,actor_name,kind,item_name,detail)
 values(new.project_id,new.sender_id,coalesce(actor,'Team member'),'message_sent',coalesce(recipient,'a team member'),left(new.content,240));
 if new.attachment_url like 'https://xgnhxdrjcuhnvrmpsxef.supabase.co/storage/v1/object/public/message_attachments/%' then
  insert into public.crm_activity(project_id,actor_id,actor_name,kind,item_name,detail)
  values(new.project_id,new.sender_id,coalesce(actor,'Team member'),'file_uploaded',coalesce(nullif(new.attachment_name,''),'Attachment'),'Attached to a message');
 end if;
 return new;
end $$;
create trigger crm_message_activity after insert on public.messages for each row execute function public.crm_record_message_activity();
revoke all on function public.crm_record_task_activity(),public.crm_record_message_activity() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
select 'Project history enabled' as result;

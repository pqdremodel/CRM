begin;
alter table public.crm_activity add column if not exists task_id text;
alter table public.crm_activity add column if not exists message_id uuid;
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
    insert into public.crm_activity(project_id,actor_id,actor_name,kind,item_name,detail,task_id)
    values(new.id,auth.uid(),coalesce(actor,'Team member'),case when task->>'completed'='true' then 'task_completed' else 'task_reopened' end,coalesce(task->>'title','Untitled task'),step->>'title',task->>'id');
   end if;
  end loop;
 end loop;
 return new;
end $$;
create or replace function public.crm_record_message_activity() returns trigger
language plpgsql security definer set search_path='' as $$
declare actor text; recipient text; begin
 if new.project_id is not null and (auth.uid() is null or new.sender_id is distinct from auth.uid()) then
  raise exception 'Project messages must be sent by the signed-in user' using errcode='42501';
 end if;
 if new.project_id is null then return new; end if;
 select coalesce(nullif(trim(concat_ws(' ',first_name,last_name)),''),email,'Team member') into actor from public.profiles where id=new.sender_id;
 select coalesce(nullif(trim(concat_ws(' ',first_name,last_name)),''),email,'a team member') into recipient from public.profiles where id=new.receiver_id;
 insert into public.crm_activity(project_id,actor_id,actor_name,kind,item_name,detail,message_id)
 values(new.project_id,new.sender_id,coalesce(actor,'Team member'),'message_sent',coalesce(recipient,'a team member'),'Project-linked message',new.id);
 -- Message bodies stay in the private conversation; history records the action only.
 if new.attachment_url like 'https://xgnhxdrjcuhnvrmpsxef.supabase.co/storage/v1/object/public/message_attachments/%' then
  insert into public.crm_activity(project_id,actor_id,actor_name,kind,item_name,detail,message_id)
  values(new.project_id,new.sender_id,coalesce(actor,'Team member'),'file_uploaded',coalesce(nullif(new.attachment_name,''),'Attachment'),'Attached to a project-linked message',new.id);
 end if;
 return new;
end $$;

-- Link older entries only when there is one unambiguous match.
with matches as (
 select a.id,min(t.value->>'id') as task_id from public.crm_activity a
 join public.crm_projects p on p.id=a.project_id
 cross join lateral jsonb_array_elements(p.project_steps) s
 cross join lateral jsonb_array_elements(s.value->'tasks') t
 where a.kind in ('task_completed','task_reopened') and a.task_id is null
 and t.value->>'title'=a.item_name and s.value->>'title'=a.detail
 group by a.id having count(*)=1
) update public.crm_activity a set task_id=m.task_id from matches m where a.id=m.id;
with matches as (
 select a.id,(array_agg(m.id))[1] as message_id from public.crm_activity a
 join public.messages m on m.project_id=a.project_id and m.sender_id=a.actor_id
 and m.created_at=a.created_at
 where a.message_id is null and a.kind in ('message_sent','file_uploaded')
 group by a.id having count(*)=1
) update public.crm_activity a set message_id=m.message_id from matches m where a.id=m.id;
revoke all on function public.crm_record_task_activity(),public.crm_record_message_activity() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
select 'History task and message links enabled' as result;

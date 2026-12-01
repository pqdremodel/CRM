begin;
alter table public.crm_activity add column if not exists retracted_at timestamptz;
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
-- Hide past reopen events and completion entries for tasks currently reopened.
update public.crm_activity set retracted_at=now() where kind='task_reopened' and retracted_at is null;
update public.crm_activity a set retracted_at=now() from public.crm_projects p
where a.project_id=p.id and a.kind='task_completed' and a.retracted_at is null and exists (
 select 1 from jsonb_array_elements(p.project_steps) s cross join lateral jsonb_array_elements(s->'tasks') t
 where coalesce(t->>'completed','false')<>'true' and
 (a.task_id=t->>'id' or (a.task_id is null and a.item_name=t->>'title' and a.detail=s->>'title'))
);
notify pgrst,'reload schema';
commit;
select 'Task history updated' as result;

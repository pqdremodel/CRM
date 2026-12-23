begin;

-- Match the existing Lead, Pre-Construction and Project Completion history.
-- Only log transitions on existing tasks, never a newly applied template.
create or replace function public.crm_record_phase_task_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  before_steps jsonb;
  after_steps jsonb;
  change record;
  actor text;
begin
  if tg_argv[0] = 'production' then
    before_steps := old.production_steps;
    after_steps := new.production_steps;
  else
    before_steps := old.warranty_steps;
    after_steps := new.warranty_steps;
  end if;
  if after_steps is not distinct from before_steps then return new; end if;

  for change in
    with previous as (
      select task->>'id' as task_id, coalesce(task->>'completed','false') as done
      from jsonb_array_elements(before_steps) step
      cross join lateral jsonb_array_elements(step->'tasks') task
    )
    select task->>'id' as task_id, task->>'title' as title, step->>'title' as step_title,
           task->>'completed' = 'true' as done
    from jsonb_array_elements(after_steps) step
    cross join lateral jsonb_array_elements(step->'tasks') task
    join previous on previous.task_id = task->>'id'
    where previous.done <> coalesce(task->>'completed','false')
  loop
    if change.done then
      select coalesce(nullif(trim(concat_ws(' ', first_name, last_name)), ''), email)
        into actor from public.profiles where id = auth.uid();
      insert into public.crm_activity(project_id, actor_id, actor_name, kind, item_name, detail, task_id)
      values (new.id, auth.uid(), coalesce(actor,'Team member'), 'task_completed',
              coalesce(change.title,'Untitled task'), change.step_title, change.task_id);
    else
      update public.crm_activity set retracted_at = now()
      where project_id = new.id and task_id = change.task_id
        and kind = 'task_completed' and retracted_at is null;
    end if;
  end loop;
  return new;
end $$;

revoke all on function public.crm_record_phase_task_activity() from public, anon, authenticated;
create or replace trigger crm_production_task_activity after update of production_steps
  on public.crm_projects for each row execute function public.crm_record_phase_task_activity('production');
create or replace trigger crm_warranty_task_activity after update of warranty_steps
  on public.crm_projects for each row execute function public.crm_record_phase_task_activity('warranty');
commit;

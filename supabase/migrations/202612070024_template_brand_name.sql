begin;
create table if not exists crm_handoff_recovery.brand_defaults as select * from public.crm_procedure_defaults;
create table if not exists crm_handoff_recovery.brand_projects as select id,project_steps,sales_steps,completion_steps from public.crm_projects;
alter table crm_handoff_recovery.brand_defaults enable row level security;
alter table crm_handoff_recovery.brand_projects enable row level security;
create or replace function public.crm_update_template_brand(original jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare result jsonb='[]'; stage jsonb; task jsonb; tasks jsonb; template text;
begin
 if original is null then return original; end if;
 for stage in select value from jsonb_array_elements(original) loop
  tasks='[]';
  for task in select value from jsonb_array_elements(coalesce(stage->'tasks','[]')) loop
   template=task->>'template';
   if template is not null then
    template=replace(template,'Pro Quality Designs','PQD Remodels');
    template=replace(template,E'sent/made payable to:\nPQD Remodels',E'sent/made payable to:\nPro Quality Designs');
    task=jsonb_set(task,'{template}',to_jsonb(template));
   end if;
   tasks=tasks || jsonb_build_array(task);
  end loop;
  stage=jsonb_set(stage,'{tasks}',tasks);
  result=result || jsonb_build_array(stage);
 end loop;
 return result;
end $$;
revoke all on function public.crm_update_template_brand(jsonb) from public,anon,authenticated;
update public.crm_procedure_defaults set steps=public.crm_update_template_brand(steps),revision=revision+1,
 completion_steps=public.crm_update_template_brand(completion_steps),completion_revision=completion_revision+1
where steps is distinct from public.crm_update_template_brand(steps) or completion_steps is distinct from public.crm_update_template_brand(completion_steps);
update public.crm_projects set project_steps=public.crm_update_template_brand(project_steps),completion_steps=public.crm_update_template_brand(completion_steps)
where project_steps is distinct from public.crm_update_template_brand(project_steps) or completion_steps is distinct from public.crm_update_template_brand(completion_steps);
commit;
select 'Template names updated; payment recipient preserved' as result;

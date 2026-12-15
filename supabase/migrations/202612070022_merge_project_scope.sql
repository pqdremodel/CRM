begin;
create table if not exists crm_handoff_recovery.scope_merge_projects as select id,sales_steps from public.crm_projects;
create table if not exists crm_handoff_recovery.scope_merge_defaults as select id,lead_steps,lead_revision from public.crm_procedure_defaults;
alter table crm_handoff_recovery.scope_merge_projects enable row level security;
alter table crm_handoff_recovery.scope_merge_defaults enable row level security;
create or replace function public.crm_merge_scope_information(original jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare result jsonb='[]'; stage jsonb; task jsonb; info jsonb; scope jsonb; merged jsonb; tasks jsonb;
begin
 if original is null then return original; end if;
 for stage in select value from jsonb_array_elements(original) loop
  if stage->>'kind'='shared' then
   select value into info from jsonb_array_elements(stage->'tasks') where value->>'id'='lead-intake-project-details';
   select value into scope from jsonb_array_elements(stage->'tasks') where value->>'id'='lead-onsite-scope';
   if info is not null and scope is not null then
    merged=info || jsonb_build_object(
     'title','Project Details & Scope',
     'description',concat_ws(E'\n\n',nullif(info->>'description',''),nullif(scope->>'description','')),
     'completed',coalesce((info->>'completed')::boolean,false) and coalesce((scope->>'completed')::boolean,false),
     'information_status',case when info->>'completed'='true' and scope->>'completed'='true' then 'complete'
       when info->>'completed'='true' or scope->>'completed'='true' or info->>'information_status'='in_progress' or scope->>'information_status'='in_progress' then 'in_progress' else 'not_started' end,
     'project_notes',concat_ws(E'\n\n',case when nullif(info->>'project_notes','') is not null then 'Project details:' || E'\n' || (info->>'project_notes') end,
       case when nullif(scope->>'project_notes','') is not null then 'Scope:' || E'\n' || (scope->>'project_notes') end),
     'template',concat_ws(E'\n\n',nullif(info->>'template',''),nullif(scope->>'template','')),
     'merged_tasks',jsonb_build_array(info,scope));
    if nullif(merged->>'assigned_to','') is null then merged=merged || jsonb_build_object('assigned_to',scope->'assigned_to','assigned_name',scope->'assigned_name'); end if;
    tasks='[]';
    for task in select value from jsonb_array_elements(stage->'tasks') loop
     if task->>'id'='lead-intake-project-details' then tasks=tasks || jsonb_build_array(merged);
     elsif task->>'id'<>'lead-onsite-scope' then tasks=tasks || jsonb_build_array(task); end if;
    end loop;
    stage=jsonb_set(stage,'{tasks}',tasks);
   end if;
  end if;
  result=result || jsonb_build_array(stage);
 end loop;
 return result;
end $$;
revoke all on function public.crm_merge_scope_information(jsonb) from public,anon,authenticated;
update public.crm_procedure_defaults set lead_steps=public.crm_merge_scope_information(lead_steps),lead_revision=lead_revision+1
where lead_steps is distinct from public.crm_merge_scope_information(lead_steps);
update public.crm_projects set sales_steps=public.crm_merge_scope_information(sales_steps)
where sales_steps is distinct from public.crm_merge_scope_information(sales_steps);
commit;
select 'Project Details & Scope combined; original notes retained' as result;

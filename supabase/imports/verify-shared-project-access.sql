begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','2b924379-ce2e-4100-bd36-d0845136dde2',true);
select set_config('request.jwt.claims','{"sub":"2b924379-ce2e-4100-bd36-d0845136dde2","role":"authenticated"}',true);
do $$
declare found_project uuid; snapshot jsonb; changed integer;
begin
 select id,project_steps into found_project,snapshot from public.crm_projects where id='5fd51a29-e3d2-4e44-b1bf-be89119bf1ec';
 if found_project is null then raise exception 'Non-owner cannot view demo project'; end if;
 update public.crm_projects set project_steps=jsonb_set(snapshot,'{1,tasks,0,assigned_to}',to_jsonb(auth.uid()::text)) where id=found_project;
 get diagnostics changed=row_count;
 if changed<>1 then raise exception 'Non-owner cannot assign a project task'; end if;
 if not exists(select 1 from public.crm_projects where id=found_project and project_steps#>>'{1,tasks,0,assigned_to}'=auth.uid()::text) then raise exception 'Assignment did not persist'; end if;
 update public.crm_projects set project_steps=jsonb_set(project_steps,'{1,tasks,0,completed}','true') where id=found_project;
 if not exists(select 1 from public.crm_projects where id=found_project and project_steps#>>'{1,tasks,0,completed}'='true') then raise exception 'Completion did not persist'; end if;
 if exists(select 1 from public.messages where sender_id<>auth.uid() and receiver_id<>auth.uid()) then raise exception 'Private messages exposed to non-participant'; end if;
 if has_table_privilege('anon','public.crm_projects','SELECT') then raise exception 'Anonymous project access enabled'; end if;
end $$;
rollback;
select 'PASS: non-owner project access, assignment, completion, and private message isolation; changes rolled back' as result;

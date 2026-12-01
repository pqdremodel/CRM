-- Revert behavior while preserving all records and post-rollout work.
-- Pair with tools/undo-handoff.py to restore the previous frontend.
begin;
create table if not exists crm_handoff_recovery.projects_at_undo as select * from public.crm_projects;
create table if not exists crm_handoff_recovery.leads_at_undo as select * from public.leads;
alter table crm_handoff_recovery.projects_at_undo enable row level security;
alter table crm_handoff_recovery.leads_at_undo enable row level security;
-- Preserve newer sales work on the original lead as well as its retained job.
update public.leads l set lead_steps=p.sales_steps,notes=p.notes
from public.crm_projects p where l.workspace_job_id=p.id and p.handoff_imported;
alter table public.crm_projects disable trigger crm_snapshot_job_sales;
alter table public.crm_projects disable trigger crm_sales_task_activity;
do $$ declare saved record; begin
 for saved in select definition from crm_handoff_recovery.functions loop execute saved.definition; end loop;
end $$;
-- Restore meeting-based routing for ordinary jobs, including jobs made after rollout.
update public.crm_projects p set awaiting_consultation=false
where p.awaiting_consultation and not p.handoff_imported and exists(
 select 1 from public.events e where e.project_id=p.id and nullif(e.meeting_workspace->>'completed_at','') is not null
);
-- Imported workspace records, contact records, file links, messages, and events stay
-- in place. The undo frontend hides duplicate imported cards, while the original
-- lead page links to the retained workspace for its meetings/files/project history.
notify pgrst,'reload schema';
commit;
select 'Previous meeting routing restored; all workspace records retained' as result;

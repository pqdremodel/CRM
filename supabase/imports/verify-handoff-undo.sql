-- Run after the undo SQL within the same test transaction.
do $$
declare job public.crm_projects; restored text; saved text;
begin
 select definition into saved from crm_handoff_recovery.functions where signature='crm_complete_consultation()' or signature='public.crm_complete_consultation()';
 select pg_get_functiondef('public.crm_complete_consultation()'::regprocedure) into restored;
 if saved is null or restored is distinct from saved then raise exception 'Original meeting trigger was not restored'; end if;
 if (select count(*) from public.crm_projects) <> (select count(*) from crm_handoff_recovery.projects_at_undo) then raise exception 'Undo lost a job'; end if;
 if exists(select 1 from crm_handoff_recovery.projects_at_undo b left join public.crm_projects p on p.id=b.id where p.id is null or p.notes is distinct from b.notes or p.project_steps is distinct from b.project_steps or p.sales_steps is distinct from b.sales_steps or p.attachments is distinct from b.attachments) then raise exception 'Undo lost job progress or attachments'; end if;
 if exists(select 1 from public.leads l join public.crm_projects p on p.id=l.workspace_job_id where p.handoff_imported and (l.lead_steps is distinct from p.sales_steps or l.notes is distinct from p.notes)) then raise exception 'Sales work did not return to original lead'; end if;
 select * into job from public.crm_create_project('{"project_name":"Rollback old routing test","new_client":{"name":"Rollback contact"}}');
 if not job.awaiting_consultation or job.sales_steps is not null then raise exception 'Original creation behavior not restored'; end if;
 insert into public.events(title,project_id,start_time,meeting_workspace) values('Rollback original meeting',job.id,now(),jsonb_build_object('completed_at',now()::text));
 if (select awaiting_consultation from public.crm_projects where id=job.id) then raise exception 'Original automatic meeting routing not restored'; end if;
end $$;

-- Per-job ownership and progress. Existing task assignments stay in their snapshots.
alter table public.crm_projects
  add column if not exists production_steps jsonb check (jsonb_typeof(production_steps) = 'array'),
  add column if not exists completion_steps jsonb check (jsonb_typeof(completion_steps) = 'array'),
  add column if not exists warranty_steps jsonb check (jsonb_typeof(warranty_steps) = 'array'),
  add column if not exists phase_assignments jsonb not null default '{}'::jsonb check (jsonb_typeof(phase_assignments) = 'object'),
  add column if not exists checklist_revision bigint not null default 1;

-- Compare a single revision on save instead of putting entire checklists into request URLs.
create or replace function public.crm_bump_checklist_revision()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.checklist_revision := old.checklist_revision + 1;
  return new;
end;
$$;
create or replace trigger crm_bump_checklist_revision
before update of sales_steps, project_steps, production_steps, completion_steps, warranty_steps,
  phase_assignments, status, awaiting_consultation on public.crm_projects
for each row execute function public.crm_bump_checklist_revision();
notify pgrst, 'reload schema';

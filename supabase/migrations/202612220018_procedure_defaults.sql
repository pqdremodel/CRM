-- Lead and Pre-Construction retain their existing templates and revision counters.
alter table public.crm_procedure_defaults
    add column if not exists production_steps jsonb not null default '[]'::jsonb
        check (jsonb_typeof(production_steps) = 'array'),
    add column if not exists production_revision integer not null default 1,
    add column if not exists project_completion_steps jsonb not null default '[]'::jsonb
        check (jsonb_typeof(project_completion_steps) = 'array'),
    add column if not exists project_completion_revision integer not null default 1,
    add column if not exists warranty_steps jsonb not null default '[]'::jsonb
        check (jsonb_typeof(warranty_steps) = 'array'),
    add column if not exists warranty_revision integer not null default 1;

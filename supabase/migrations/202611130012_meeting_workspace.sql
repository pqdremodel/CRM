-- Meeting notes use the existing event access policies.
alter table public.events add column if not exists meeting_workspace jsonb;
notify pgrst, 'reload schema';
select 'Meeting workspace ready' as result;

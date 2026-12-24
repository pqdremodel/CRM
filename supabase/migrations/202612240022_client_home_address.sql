-- Optional residential address for a client. Never derive this from a jobsite.
-- Existing contacts remain null until someone explicitly saves an address.
begin;
alter table public.crm_contacts add column if not exists home_address text;
notify pgrst, 'reload schema';
commit;

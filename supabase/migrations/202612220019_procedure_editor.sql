-- Grant the verified editor account access to the five shared procedure templates.
do $$
begin
    if not exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'crm_procedure_defaults'
          and policyname = 'alex_procedure_update'
    ) then
        create policy alex_procedure_update on public.crm_procedure_defaults
            for update to authenticated
            using ((select auth.uid()) = '840faae5-eeec-4506-8ce3-813cfe13552a'::uuid)
            with check ((select auth.uid()) = '840faae5-eeec-4506-8ce3-813cfe13552a'::uuid);
    end if;
end $$;

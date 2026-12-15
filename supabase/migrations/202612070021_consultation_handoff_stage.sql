begin;
-- Completing a visit advances only the consultation stage, never the job into Projects.
create or replace function public.crm_complete_consultation() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.project_id is not null and nullif(new.meeting_workspace->>'completed_at','') is not null then
  update public.crm_projects p set sales_steps=(
   select jsonb_agg(case when s->>'kind'='consultation' then s || '{"advanced":true}'::jsonb else s end order by n)
   from jsonb_array_elements(p.sales_steps) with ordinality as stages(s,n)
  ) where p.id=new.project_id and p.awaiting_consultation
  and exists(select 1 from jsonb_array_elements(p.sales_steps) s where s->>'kind'='consultation' and s->>'advanced' is distinct from 'true');
 end if;
 return new;
end $$;
update public.crm_projects p set sales_steps=(
 select jsonb_agg(case when s->>'kind'='consultation' then s || '{"advanced":true}'::jsonb else s end order by n)
 from jsonb_array_elements(p.sales_steps) with ordinality as stages(s,n)
) where p.awaiting_consultation
and exists(select 1 from jsonb_array_elements(p.sales_steps) s where s->>'kind'='consultation' and s->>'advanced' is distinct from 'true')
and exists(select 1 from public.events e where e.project_id=p.id and nullif(e.meeting_workspace->>'completed_at','') is not null);
commit;
select 'Consultation advances to Handoff when completed' as result;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','76eaf234-32f5-4f42-9158-f1e8e6ec4a05',true);
do $test$
declare previous_leads jsonb; project_defaults jsonb; new_steps jsonb; expected jsonb;
begin
 select jsonb_agg(jsonb_build_object('id',id,'steps',lead_steps) order by id) into previous_leads from public.leads;
 select steps into project_defaults from public.crm_procedure_defaults where id=true;
 update public.crm_procedure_defaults set lead_steps=jsonb_set(lead_steps,'{0,title}','"Verified intake"'),lead_revision=lead_revision+1 where id=true returning lead_steps into expected;
 insert into public.leads(name,status) values('Defaults verification','New') returning lead_steps into new_steps;
 if new_steps is distinct from expected then raise exception 'New lead did not receive saved defaults'; end if;
 if (select steps from public.crm_procedure_defaults where id=true) is distinct from project_defaults then raise exception 'Project defaults were changed'; end if;
 if exists(select 1 from jsonb_array_elements(previous_leads) old join public.leads l on l.id=(old->>'id')::uuid where l.lead_steps is distinct from old->'steps') then raise exception 'Existing lead progress changed'; end if;
end $test$;
rollback;
select 'PASS: saved lead defaults copied to new leads; existing leads and project defaults unchanged; rolled back' as result;

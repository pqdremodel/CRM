begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','76eaf234-32f5-4f42-9158-f1e8e6ec4a05',true);
select set_config('request.jwt.claims','{"sub":"76eaf234-32f5-4f42-9158-f1e8e6ec4a05","role":"authenticated"}',true);
do $test$
declare test_lead uuid; project_id uuid; again uuid; snapshot jsonb; expected jsonb; before_count integer;
begin
 insert into public.leads(name,email,phone,address,notes,service_type,status)
 values('Procedure verification','procedure@example.invalid','',
 '{"street":"Test Street","city":"Sample","state":"WA","zip":"00000"}','Consultation notes retained','Kitchen','New')
 returning id,lead_steps into test_lead,snapshot;
 if snapshot is distinct from (select lead_steps from public.crm_procedure_defaults where id=true) then raise exception 'Missing current default lead stages'; end if;
 begin
  perform public.crm_convert_lead(test_lead,'Should not be created',null);
  raise exception 'Incomplete lead was transferred';
 exception when raise_exception then
  if SQLERRM not like 'Complete%' then raise; end if;
 end;
 select jsonb_agg(jsonb_set(jsonb_set(s.value,'{advanced}','true'),'{tasks}',
   (select jsonb_agg(jsonb_set(t.value,'{completed}','true') order by t.ord)
    from jsonb_array_elements(s.value->'tasks') with ordinality t(value,ord))) order by s.ord)
 into snapshot from jsonb_array_elements(snapshot) with ordinality s(value,ord);
 update public.leads set lead_steps=snapshot where id=test_lead;
 select count(*) into before_count from public.crm_projects;
 project_id=public.crm_convert_lead(test_lead,'Verified consultation project',null);
 again=public.crm_convert_lead(test_lead,'Retry',null);
 if project_id is distinct from again then raise exception 'Retry created a duplicate'; end if;
 if (select count(*) from public.crm_projects)<>before_count+1 then raise exception 'Wrong project count'; end if;
 select steps into expected from public.crm_procedure_defaults where id=true;
 if not exists(select 1 from public.crm_projects where id=project_id and project_steps=expected
   and notes='Consultation notes retained' and source_lead_id=test_lead
   and address='{"street":"Test Street","city":"Sample","state":"WA","zip":"00000"}') then
  raise exception 'Project did not preserve notes, address, source lead, or defaults';
 end if;
 if not exists(select 1 from public.leads where id=test_lead and converted_project_id=project_id) then
  raise exception 'Lead link missing';
 end if;
end $test$;
rollback;
select 'PASS: lead stages, completion gate, handoff, preserved data, and duplicate prevention; test changes rolled back' as result;

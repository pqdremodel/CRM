begin;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"76eaf234-32f5-4f42-9158-f1e8e6ec4a05","role":"authenticated"}',true);
do $$ declare before_count int; after_count int; original jsonb; begin
 select count(*) into before_count from public.crm_activity;
 select project_steps into original from public.crm_projects where id='2fb249ee-6d23-40aa-bb5f-c4bd49451f1e';
 update public.crm_projects set project_steps=jsonb_set(original,'{0,tasks,0,completed}',to_jsonb(not coalesce((original#>>'{0,tasks,0,completed}')::boolean,false))) where id='2fb249ee-6d23-40aa-bb5f-c4bd49451f1e';
 select count(*) into after_count from public.crm_activity;
 if after_count <> before_count+1 then raise exception 'Task transition was not logged exactly once'; end if;
 update public.crm_projects set project_steps=project_steps where id='2fb249ee-6d23-40aa-bb5f-c4bd49451f1e';
 if (select count(*) from public.crm_activity)<>after_count then raise exception 'Unchanged task produced duplicate activity'; end if;
 update public.crm_projects set project_steps=original where id='2fb249ee-6d23-40aa-bb5f-c4bd49451f1e';
 if (select count(*) from public.crm_activity)<>before_count+2 then raise exception 'Reverse transition not logged'; end if;
 insert into public.messages(sender_id,receiver_id,content,project_id,attachment_url,attachment_name)
 values(auth.uid(),auth.uid(),'History verification - rolled back','2fb249ee-6d23-40aa-bb5f-c4bd49451f1e','https://xgnhxdrjcuhnvrmpsxef.supabase.co/storage/v1/object/public/message_attachments/verification.txt','verification.txt');
 if (select count(*) from public.crm_activity)<>before_count+4 then raise exception 'Message and attachment events not logged'; end if;
 if has_table_privilege('authenticated','public.crm_activity','insert') or has_table_privilege('authenticated','public.crm_activity','update') or has_table_privilege('anon','public.crm_activity','select') then raise exception 'Invalid history permissions'; end if;
end $$;
select set_config('request.jwt.claims','{"sub":"2b924379-ce2e-4100-bd36-d0845136dde2","role":"authenticated"}',true);
do $$ begin
 if exists(select 1 from public.crm_activity) then raise exception 'Other account can read history'; end if;
end $$;
rollback;
select 'PASS: task completion/reopening, no duplicates, messages, attachments, access control. Test writes rolled back.' as verification;

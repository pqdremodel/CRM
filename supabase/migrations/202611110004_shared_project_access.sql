-- All authenticated CRM users can read and update projects.
-- Anonymous access, private message policies, project deletion and default edits are unchanged.
begin;
create policy team_project_read on public.crm_projects for select to authenticated using (true);
create policy team_project_update on public.crm_projects for update to authenticated using (true) with check (true);
create policy team_contact_read on public.crm_contacts for select to authenticated using (true);
create policy team_procedure_read on public.crm_procedure_defaults for select to authenticated using (true);
-- General/private conversation activity must never become a shared feed.
create policy team_project_activity_read on public.crm_activity for select to authenticated using (project_id is not null and (kind <> 'message_sent' or actor_id is null or actor_id = (select auth.uid()) or detail = 'Project-linked message'));
create or replace function public.crm_record_message_activity() returns trigger
language plpgsql security definer set search_path='' as $$
declare actor text; recipient text; begin
 if new.project_id is not null and (auth.uid() is null or new.sender_id is distinct from auth.uid()) then
  raise exception 'Project messages must be sent by the signed-in user' using errcode='42501';
 end if;
 if new.project_id is null then return new; end if;
 select coalesce(nullif(trim(concat_ws(' ',first_name,last_name)),''),email,'Team member') into actor from public.profiles where id=new.sender_id;
 select coalesce(nullif(trim(concat_ws(' ',first_name,last_name)),''),email,'a team member') into recipient from public.profiles where id=new.receiver_id;
 insert into public.crm_activity(project_id,actor_id,actor_name,kind,item_name,detail)
 values(new.project_id,new.sender_id,coalesce(actor,'Team member'),'message_sent',coalesce(recipient,'a team member'),'Project-linked message');
 -- Message bodies stay in the private conversation; history records the action only.
 if new.attachment_url like 'https://xgnhxdrjcuhnvrmpsxef.supabase.co/storage/v1/object/public/message_attachments/%' then
  insert into public.crm_activity(project_id,actor_id,actor_name,kind,item_name,detail)
  values(new.project_id,new.sender_id,coalesce(actor,'Team member'),'file_uploaded',coalesce(nullif(new.attachment_name,''),'Attachment'),'Attached to a project-linked message');
 end if;
 return new;
end $$;
revoke all on function public.crm_record_message_activity() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
select 'Signed-in users can view and update projects; private messages remain private' as result;

begin;
alter table public.crm_activity add column if not exists meeting_id uuid;
alter table public.crm_activity drop constraint if exists crm_activity_kind_check;
alter table public.crm_activity add constraint crm_activity_kind_check check(kind in ('task_completed','task_reopened','message_sent','file_uploaded','meeting_completed'));
create unique index if not exists crm_activity_meeting_completed on public.crm_activity(meeting_id) where kind='meeting_completed';
create or replace function public.crm_record_meeting_activity() returns trigger
language plpgsql security definer set search_path='' as $$
declare actor text; begin
 if new.project_id is null or nullif(new.meeting_workspace->>'completed_at','') is null then return new; end if;
 select coalesce(nullif(trim(concat_ws(' ',first_name,last_name)),''),email,'Team member') into actor from public.profiles where id=auth.uid();
 insert into public.crm_activity(project_id,actor_id,actor_name,kind,item_name,detail,meeting_id,created_at)
 values(new.project_id,auth.uid(),coalesce(actor,'Team member'),'meeting_completed',coalesce(new.title,'Meeting'),'Meeting notes and follow-up are ready to review.',new.id,(new.meeting_workspace->>'completed_at')::timestamptz)
 on conflict (meeting_id) where kind='meeting_completed' do nothing;
 return new;
end $$;
create trigger crm_meeting_activity after insert or update of meeting_workspace,project_id on public.events for each row execute function public.crm_record_meeting_activity();
-- Preserve consultation records when a lead becomes a project.
create or replace function public.crm_link_lead_meetings() returns trigger
language plpgsql security definer set search_path='' as $$ begin
 if new.converted_project_id is not null then
 update public.events set project_id=new.converted_project_id where lead_id=new.id and project_id is null;
 end if;
 return new;
end $$;
create trigger crm_lead_meetings after update of converted_project_id on public.leads for each row execute function public.crm_link_lead_meetings();
update public.events e set project_id=l.converted_project_id from public.leads l where e.lead_id=l.id and e.project_id is null and l.converted_project_id is not null;
insert into public.crm_activity(project_id,actor_id,actor_name,kind,item_name,detail,meeting_id,created_at)
select e.project_id,p.id,coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),p.email,'Team member'),'meeting_completed',coalesce(e.title,'Meeting'),'Meeting notes and follow-up are ready to review.',e.id,(e.meeting_workspace->>'completed_at')::timestamptz
from public.events e left join public.profiles p on p.id::text=e.meeting_workspace->>'updated_by'
where e.project_id is not null and nullif(e.meeting_workspace->>'completed_at','') is not null
on conflict (meeting_id) where kind='meeting_completed' do nothing;
revoke all on function public.crm_record_meeting_activity(),public.crm_link_lead_meetings() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
select 'Completed meetings now appear in project history' as result;

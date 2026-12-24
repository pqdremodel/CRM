function leadFact(label, value, extra = '') {
    const field = document.createElement('div');
    field.className = 'lead-card-field ' + extra;
    const caption = document.createElement('span');
    caption.className = 'lead-card-label';
    caption.textContent = label;
    const text = document.createElement('strong');
    text.textContent = value || 'Not set';
    field.append(caption, text);
    return field;
}

function leadCard(name, href) {
    const card = document.createElement('article');
    card.className = 'consultation-lead-card';
    const header = document.createElement('div');
    header.className = 'lead-card-heading';
    const badge = document.createElement('span');
    badge.className = 'lead-card-avatar';
    badge.setAttribute('aria-hidden','true');
    const heading = document.createElement('h3');
    const link = document.createElement('a');
    link.className = 'lead-name-link';
    link.href = href;
    link.textContent = name || 'Untitled lead';
    heading.append(link);
    header.append(badge, heading);
    card.append(header);
    return card;
}

function renderConsultations(jobs, empty) {
 const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
 const list=document.getElementById('consultation-lead-list');
   list.replaceChildren();
   if(!jobs.length && empty)list.append(node('p','No leads yet. Select Add Lead to start the sales procedure.'));
   for(const job of jobs){
    const overview=projectOverview(job);
    const card=leadCard(job.project_name, 'project.html?id=' + encodeURIComponent(job.id));
    globalThis.projectColors?.paint(card, job.id);
    const facts=node('div');facts.className='lead-card-facts';
    let address=job.location;
    if(!address){try{const a=JSON.parse(job.address||'{}');address=[a.street,a.unit,a.city,a.state,a.zip].filter(Boolean).join(', ');}catch(_){address=job.address;}}
    const price=crmDisplay.money(job.price);
    facts.append(leadFact('Client',job.client_name||'Not set'),leadFact('Address',address||'Address not set'),leadFact('Estimated cost',price,'lead-card-cost'));
    const status=node('span','Lead');status.className='lead-card-status';facts.append(status);card.append(facts);
    const progress=node('div');progress.className='lead-card-progress';
    const progressHeading=node('div');progressHeading.className='project-progress-heading';
    const step=node('span');step.className='project-step-value';step.append(node('small',overview.step?'CURRENT STEP · '+(overview.index+1):'SALES PROCEDURE'),node('span',overview.step?.title||'No procedure assigned'));
    progressHeading.append(step,node('strong',overview.tasks.length?overview.percent+'%':'—'));
    const track=node('div');track.className='progress-track';track.setAttribute('role','progressbar');track.setAttribute('aria-label','Sales procedure completion');track.setAttribute('aria-valuenow',overview.percent);track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','100');
    const fill=node('span');fill.style.width=overview.percent+'%';track.append(fill);
    const count=node('p',overview.done+' of '+overview.tasks.length+' tasks complete');count.className='project-progress-count';progress.append(progressHeading,track,count);card.append(progress);
    if (overview.nextTask) {
     const next=node('p',assignmentLabel(overview.owner)+' · '+overview.nextTask.title);
     next.className='project-next-owner';card.append(next);
    }
    list.append(card);
   }
}

document.addEventListener('app:init',async()=>{
 if(!await requireAuth())return;
 const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
 const panel=document.getElementById('consultation-stage');
 if(!panel)return;
 const id=new URLSearchParams(location.search).get('id');
 try{
  const {data:job,error}=await supabaseClient.from('clients').select('id,project_name,status,awaiting_consultation,sales_steps').eq('id',id).single();if(error)throw error;
  if(!job.awaiting_consultation){
   if(job.sales_steps?.length){
    const handoff=node('details');
    handoff.className='sales-handoff-info';
    handoff.append(node('summary','Sales handoff'),node('p','Your consultation, files, notes, and previous sales steps are kept with this project.'));
    document.getElementById('overview-facts')?.append(handoff);
   }
   return;
  }
  panel.hidden=false;panel.append(node('h2','Lead · Sales & consultation'),node('p','Complete the sales steps, then select Start Pre-Construction. Finishing a meeting saves its details without moving this lead out of Leads.'));
  const {data:meetings,error:meetingError}=await supabaseClient.from('events').select('id,title,start_time,meeting_workspace').eq('project_id',id).order('start_time',{ascending:true});if(meetingError)throw meetingError;
  for(const meeting of meetings){const link=node('a',meeting.title+' · '+crmDisplay.timestamp(meeting.start_time,false));link.href='meeting.html?id='+encodeURIComponent(meeting.id);panel.append(link);}
  if(meetings.length)return;
  const form=node('form'),label=node('label','Consultation date & time'),input=node('input');input.type='datetime-local';input.required=true;label.append(input);
  const button=node('button','Schedule meeting');button.type='submit';const status=node('p');status.setAttribute('role','status');form.append(label,button);panel.append(form,status);
  form.addEventListener('submit',async event=>{event.preventDefault();if(button.disabled||!form.reportValidity())return;button.disabled=true;
   try{const {data,error}=await supabaseClient.from('events').insert({title:'Consultation: '+job.project_name,project_id:id,start_time:new Date(input.value).toISOString(),color:'#7450a0'}).select('id').single();if(error)throw error;const link=node('a','Open scheduled meeting →');link.href='meeting.html?id='+encodeURIComponent(data.id);form.replaceWith(link);status.textContent='Meeting scheduled.';}
   catch(_){status.textContent='Could not schedule the meeting. Try again.';button.disabled=false;}
  });
 }catch(_){panel.hidden=false;panel.append(node('p','Consultation details could not be loaded. Refresh to try again.'));}
});

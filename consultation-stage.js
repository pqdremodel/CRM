document.addEventListener('app:init',async()=>{
 if(!await requireAuth())return;
 const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
 const list=document.getElementById('consultation-lead-list');
 if(list){
  globalThis.projectColors?.load();
  try{
   const jobs=[];
   for(let offset=0;;offset+=500){const {data,error}=await supabaseClient.from('clients').select('id,project_name,client_name,location,address,price,sales_steps').eq('awaiting_consultation',true).order('created_at',{ascending:false}).order('id').range(offset,offset+499);if(error)throw error;jobs.push(...data);if(data.length<500)break;}
   list.replaceChildren();
   if(!jobs.length)list.append(node('p','No jobs in the sales procedure.'));
   for(const job of jobs){
    const overview=projectOverview({project_steps:job.sales_steps});
    const card=node('article');card.className='consultation-lead-card';
    globalThis.projectColors?.paint(card, job.id);
    const header=node('div');header.className='lead-card-heading';
    const initials=node('span');initials.className='lead-card-avatar';initials.setAttribute('aria-hidden','true');
    const heading=node('h3'),link=node('a',job.project_name||'Untitled lead');link.href='project.html?id='+encodeURIComponent(job.id);link.className='lead-name-link';
    const arrow=node('i');arrow.className='fa-solid fa-arrow-up-right-from-square';arrow.setAttribute('aria-hidden','true');link.append(arrow);heading.append(link);header.append(initials,heading);card.append(header);
    const facts=node('div');facts.className='lead-card-facts';
    const fact=(label,value,extra='')=>{const field=node('div');field.className='lead-card-field '+extra;const caption=node('span',label);caption.className='lead-card-label';field.append(caption,node('strong',value));return field;};
    let address=job.location;
    if(!address){try{const a=JSON.parse(job.address||'{}');address=[a.street,a.unit,a.city,a.state,a.zip].filter(Boolean).join(', ');}catch(_){address=job.address;}}
    const numeric=Number(String(job.price??'').replace(/[$,]/g,''));
    const price=job.price!==null && job.price!==undefined && String(job.price).trim()!=='' && Number.isFinite(numeric) ? new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(numeric) : job.price||'Not set';
    facts.append(fact('Client',job.client_name||'Not set'),fact('Address',address||'Address not set'),fact('Estimated cost',price,'lead-card-cost'));
    const status=node('span','Lead');status.className='lead-card-status';facts.append(status);card.append(facts);
    const progress=node('div');progress.className='lead-card-progress';
    const progressHeading=node('div');progressHeading.className='project-progress-heading';
    const step=node('span');step.className='project-step-value';step.append(node('small',overview.step?'CURRENT STEP · '+(overview.index+1):'SALES PROCEDURE'),node('span',overview.step?.title||'No procedure assigned'));
    progressHeading.append(step,node('strong',overview.tasks.length?overview.percent+'%':'—'));
    const track=node('div');track.className='progress-track';track.setAttribute('role','progressbar');track.setAttribute('aria-label','Sales procedure completion');track.setAttribute('aria-valuenow',overview.percent);track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','100');
    const fill=node('span');fill.style.width=overview.percent+'%';track.append(fill);
    const count=node('p',overview.done+' of '+overview.tasks.length+' tasks complete');count.className='project-progress-count';progress.append(progressHeading,track,count);card.append(progress);
    list.append(card);
   }
  }catch(_){list.textContent='Unable to load sales jobs. Refresh to try again.';}
  finally { window.crmNavigation?.restore('consultations'); }
 }
 const panel=document.getElementById('consultation-stage');
 if(!panel)return;
 const id=new URLSearchParams(location.search).get('id');
 try{
  const {data:job,error}=await supabaseClient.from('clients').select('id,project_name,status,awaiting_consultation,sales_steps').eq('id',id).single();if(error)throw error;
  if(!job.awaiting_consultation){
   if(job.sales_steps){panel.hidden=false;panel.append(node('h2','Project · '+projectPhase(job).name),node('p','Sales handoff complete. Your consultation, files, notes, and previous sales steps are kept with this job.'));}
   return;
  }
  panel.hidden=false;panel.append(node('h2','Lead · Sales & consultation'),node('p','Complete the sales steps, then select Start Pre-Construction. Finishing a meeting saves its details without moving this job out of Leads.'));
  const {data:meetings,error:meetingError}=await supabaseClient.from('events').select('id,title,start_time,meeting_workspace').eq('project_id',id).order('start_time',{ascending:true});if(meetingError)throw meetingError;
  for(const meeting of meetings){const link=node('a',meeting.title+' · '+new Date(meeting.start_time).toLocaleString());link.href='meeting.html?id='+encodeURIComponent(meeting.id);panel.append(link);}
  if(meetings.length)return;
  const form=node('form'),label=node('label','Consultation date & time'),input=node('input');input.type='datetime-local';input.required=true;label.append(input);
  const button=node('button','Schedule meeting');button.type='submit';const status=node('p');status.setAttribute('role','status');form.append(label,button);panel.append(form,status);
  form.addEventListener('submit',async event=>{event.preventDefault();if(button.disabled||!form.reportValidity())return;button.disabled=true;
   try{const {data,error}=await supabaseClient.from('events').insert({title:'Consultation: '+job.project_name,project_id:id,start_time:new Date(input.value).toISOString(),color:'#7450a0'}).select('id').single();if(error)throw error;const link=node('a','Open scheduled meeting →');link.href='meeting.html?id='+encodeURIComponent(data.id);form.replaceWith(link);status.textContent='Meeting scheduled.';}
   catch(_){status.textContent='Could not schedule the meeting. Try again.';button.disabled=false;}
  });
 }catch(_){panel.hidden=false;panel.append(node('p','Consultation details could not be loaded. Refresh to try again.'));}
});

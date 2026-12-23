document.addEventListener('app:init',async()=>{
 if(!await requireAuth())return;
 const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
 const list=document.getElementById('consultation-lead-list');
 if(list){
  try{
   const jobs=[];
   for(let offset=0;;offset+=500){const {data,error}=await supabaseClient.from('clients').select('id,project_name,client_name,location,address,sales_steps').eq('awaiting_consultation',true).order('created_at',{ascending:false}).order('id').range(offset,offset+499);if(error)throw error;jobs.push(...data);if(data.length<500)break;}
   list.replaceChildren();
   if(!jobs.length)list.append(node('p','No jobs in the sales procedure.'));
   for(const job of jobs){const card=node('article');card.className='consultation-lead-card';const link=node('a','Open lead details →');link.href='project.html?id='+encodeURIComponent(job.id);card.append(node('h3',job.project_name),node('p',job.client_name),node('p',job.location || (()=>{try{const a=JSON.parse(job.address||'{}');return [a.street,a.unit,a.city,a.state,a.zip].filter(Boolean).join(', ');}catch(_){return job.address;}})() || 'Address not set'),node('p',(job.sales_steps || []).find(s=>!s.advanced || s.tasks.some(t=>!t.completed))?.title || 'Sales & consultation'),link);list.append(card);}
  }catch(_){list.textContent='Unable to load sales jobs. Refresh to try again.';}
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

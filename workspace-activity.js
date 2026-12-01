let workspaceActivityExpanded = false;
let workspaceActivityBusy = false;
let workspaceActivityRenderedExpanded = false;
async function loadWorkspaceActivity() {
    const list=document.getElementById('recent-activity-list');
    const status=document.getElementById('recent-activity-status');
    const refresh=document.getElementById('recent-activity-refresh');
    const toggle=document.getElementById('recent-activity-toggle');
    if(!list || !refresh || workspaceActivityBusy)return;
    workspaceActivityBusy=true;refresh.disabled=true;
    if(toggle){toggle.disabled=true;toggle.onclick=()=>{workspaceActivityExpanded=!workspaceActivityExpanded;loadWorkspaceActivity();};}
    try {
        const rows=[];
        for(let offset=0;;offset+=500){
            const {data,error}=await supabaseClient.from('crm_activity').select('*').is('retracted_at',null).neq('kind','task_reopened').order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,workspaceActivityExpanded?offset+499:3);
            if(error)throw error;
            rows.push(...data);
            if(!workspaceActivityExpanded || data.length<500)break;
        }
        const data=workspaceActivityExpanded?rows:rows.slice(0,3);
        const ids=[...new Set(data.map(row=>row.project_id).filter(Boolean))];
        const names=new Map();
        for(let offset=0;offset<ids.length;offset+=100){const projects=await supabaseClient.from('clients').select('id,project_name,name').in('id',ids.slice(offset,offset+100));if(projects.error)throw projects.error;for(const p of projects.data||[])names.set(p.id,p.project_name||p.name);}
        list.replaceChildren();
        for(const entry of data){
            const item=document.createElement('li');
            const types={
                meeting_completed:{category:'meeting',label:'Meeting',icon:'fa-calendar-check'},
                message_sent:{category:'message',label:'Message',icon:'fa-comment-dots'},
                task_completed:{category:'procedure',label:'Procedure · Task completed',icon:'fa-list-check'},
                task_reopened:{category:'procedure',label:'Procedure · Task reopened',icon:'fa-rotate-left'},
                file_uploaded:{category:'file',label:'File upload',icon:'fa-file-arrow-up'}
            };
            const type=types[entry.kind]||{category:'other',label:'Activity',icon:'fa-clock-rotate-left'};
            item.className='recent-activity-item activity-'+type.category;
            const icon=document.createElement('span');icon.className='recent-activity-icon';icon.setAttribute('aria-hidden','true');
            const symbol=document.createElement('i');symbol.className='fa-solid '+type.icon;icon.append(symbol);
            const badge=document.createElement('span');badge.className='recent-activity-type';badge.textContent=type.label;
            const body=document.createElement('div');
            const link=historyAction(entry,(names.get(entry.project_id)||'Project')+' ↗');
            const description=document.createElement('p');
            const actions={task_completed:'completed',task_reopened:'reopened',message_sent:'sent a message to',file_uploaded:'uploaded',meeting_completed:'completed meeting'};
            description.textContent=`${entry.actor_name||'Team member'} ${actions[entry.kind]||'updated'} ${entry.item_name||'an item'}`;
            const time=document.createElement('time');time.dateTime=entry.created_at;time.textContent=new Date(entry.created_at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
            body.className='recent-activity-body';
            const heading=document.createElement('div');heading.className='recent-activity-heading';heading.append(link,badge);
            body.append(heading,description);
            if(entry.detail){const detail=document.createElement('p');detail.textContent=entry.detail;detail.className="recent-message-preview";body.append(detail);}
            body.append(time);item.append(icon,body);list.append(item);
        }
        workspaceActivityRenderedExpanded=workspaceActivityExpanded;
        if(toggle){toggle.hidden=rows.length<=3;toggle.textContent=workspaceActivityExpanded?'Show less':'Show all';toggle.setAttribute('aria-expanded',String(workspaceActivityExpanded));}
        if(status)status.textContent=data.length?(workspaceActivityExpanded?'All project activity.':'Latest project messages, meetings, and task completions.'):'No recent activity yet.';
    }catch(error){workspaceActivityExpanded=workspaceActivityRenderedExpanded;if(status)status.textContent='Recent activity could not be loaded. Select Refresh to try again.';console.error(error);}
    finally{workspaceActivityBusy=false;refresh.disabled=false;if(toggle)toggle.disabled=false;}
}

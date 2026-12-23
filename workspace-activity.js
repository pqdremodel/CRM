let workspaceActivityExpanded = false;
let workspaceActivityRequest = 0;
let workspaceActivityRenderedExpanded = false;

function activityUndoTarget(entry, projects, userId) {
    if (!userId || entry?.actor_id !== userId || entry.kind !== 'task_completed' ||
        entry.retracted_at || !entry.id || !entry.task_id) return null;
    const project = projects.find(p => p.id === entry.project_id);
    if (!project) return null;
    const {phase, step, complete} = projectOverview(project);
    if (complete || !step || step.advanced) return null;
    // Activity stores a task ID but no phase. Never guess between duplicate IDs.
    const matches = task => task.id != null && String(task.id) === String(entry.task_id);
    const task = step.tasks?.find(matches);
    if (!task?.completed || task.not_applicable) return null;
    const allTasks = procedurePhases.flatMap(p => project[p.field] || []).flatMap(s => s.tasks || []);
    return allTasks.filter(matches).length === 1 ? {project, phase, step, task} : null;
}

async function reopenActivityTask(entry, projects, userId) {
    const target = activityUndoTarget(entry, projects, userId);
    if (!target) return false;
    // A reopen followed by a new checkoff can leave the same task looking complete.
    const {data, error} = await supabaseClient.from('crm_activity').select('id')
        .eq('actor_id', userId).eq('kind', 'task_completed').is('retracted_at', null)
        .order('created_at', {ascending:false}).order('id', {ascending:false}).range(0, 0);
    if (error) throw error;
    if (data?.[0]?.id !== entry.id) return false;
    const {project, phase, step, task} = target;
    const steps = project[phase.field];
    const next = checklistWithCompletion(steps, phase, steps.indexOf(step), step.tasks.indexOf(task), false);
    await saveChecklistChanges(project, phase.field, {[phase.field]: next});
    return true;
}

async function loadWorkspaceActivity(context, notice) {
    const list=document.getElementById('recent-activity-list');
    const status=document.getElementById('recent-activity-status');
    const refresh=document.getElementById('recent-activity-refresh');
    const toggle=document.getElementById('recent-activity-toggle');
    if(!list || !refresh)return;
    const request = ++workspaceActivityRequest;
    refresh.disabled=true;
    list.inert=true;
    if(toggle){toggle.disabled=true;toggle.onclick=()=>{workspaceActivityExpanded=!workspaceActivityExpanded;loadWorkspaceActivity(context);};}
    try {
        const rows=[];
        for(let offset=0;;offset+=500){
            const {data,error}=await supabaseClient.from('crm_activity').select('*').is('retracted_at',null).neq('kind','task_reopened').order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,workspaceActivityExpanded?offset+499:3);
            if(error)throw error;
            rows.push(...data);
            if(!workspaceActivityExpanded || data.length<500)break;
        }
        const data=workspaceActivityExpanded?rows:rows.slice(0,3);
        const names=new Map(context.projects.map(p => [p.id, p.project_name || p.name]));
        const ids=[...new Set(data.map(row=>row.project_id).filter(id=>id && !names.has(id)))];
        for(let offset=0;offset<ids.length;offset+=100){const projects=await supabaseClient.from('clients').select('id,project_name,name').in('id',ids.slice(offset,offset+100));if(projects.error)throw projects.error;for(const p of projects.data||[])names.set(p.id,p.project_name||p.name);}
        if (request !== workspaceActivityRequest) return;
        const latest = data.find(row => row.kind === 'task_completed' && row.actor_id === context.userId);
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
            if (entry === latest && activityUndoTarget(entry, context.projects, context.userId)) {
                const footer = document.createElement('div');
                footer.className = 'recent-activity-footer';
                const undo = document.createElement('button');
                undo.type = 'button';
                undo.id = 'recent-activity-undo';
                const arrow = document.createElement('i');
                arrow.className = 'fa-solid fa-rotate-left';
                arrow.setAttribute('aria-hidden', 'true');
                undo.append(arrow, 'Undo');
                undo.setAttribute('aria-label', `Undo completion of ${entry.item_name} for ${names.get(entry.project_id) || 'this project'}`);
                undo.onclick = () => context.undo(entry, undo);
                footer.append(time, undo);
                body.append(footer);
            } else body.append(time);
            item.append(icon,body);list.append(item);
        }
        workspaceActivityRenderedExpanded=workspaceActivityExpanded;
        if(toggle){toggle.hidden=rows.length<=3;toggle.textContent=workspaceActivityExpanded?'Show less':'Show all';toggle.setAttribute('aria-expanded',String(workspaceActivityExpanded));}
        if(status)status.textContent=notice || (data.length?(workspaceActivityExpanded?'All project activity.':'Latest project messages, meetings, and task completions.'):'No recent activity yet.');
    } catch(error) {
        if (request !== workspaceActivityRequest) return;
        workspaceActivityExpanded=workspaceActivityRenderedExpanded;
        document.getElementById('recent-activity-undo')?.remove();
        if(status)status.textContent=(notice ? notice + ' ' : '') + 'Recent activity could not be loaded. Select Refresh to try again.';
        console.error(error);
    } finally {
        if (request === workspaceActivityRequest) {
            list.inert=false;
            refresh.disabled=false;
            if(toggle)toggle.disabled=false;
        }
    }
}

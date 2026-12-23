/* Job-owned information stays available before, during, and after sales handoff. */
window.mountSalesInformation = function(job, host) {
    let steps = job.sales_steps;
    const demoSuggestion='Demo consultation: verify measurements onsite, photograph existing conditions, and confirm selections with the client.';
    const suggestion='Verify measurements onsite, photograph existing conditions, and confirm selections with the client.';
    const isDemoNote=text=>[demoSuggestion,'Scope:\n'+demoSuggestion].includes((text || '').trim());
    const noteText=task=>isDemoNote(task.project_notes)?'':task.project_notes || '';
    const noteHint=task=>task.note_suggestion || (isDemoNote(task.project_notes)?suggestion:'');
    if (!host || !steps?.some(s => s.kind === 'shared')) return;
    host.hidden = false;
    let busy = false;
    const opened = new Set(), drafts = new Map(), checklistInputs = new Map();
    const linked = new URLSearchParams(location.search).get('task');
    if(linked) opened.add(linked);
    const node = (tag,text,cls) => {const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
    const message=node('p','','sales-info-message');message.setAttribute('role','status');
    async function save(i,j,patch) {
        if(busy)return;
        busy=true;
        host.querySelectorAll('button,select,textarea').forEach(el=>el.disabled=true);
        document.getElementById?.('visit-job-notes')?.querySelectorAll('textarea').forEach(el=>el.disabled=true);
        const next=JSON.parse(JSON.stringify(steps));
        next.filter(s=>s.kind==='shared').forEach(s=>s.tasks.forEach(task=>{
            if(isDemoNote(task.project_notes)){task.project_notes='';task.note_suggestion=suggestion;}
        }));
        if ('assigned_to' in patch) setAssignment(next[i].tasks[j], patch.assigned_to, patch.assigned_name);
        else Object.assign(next[i].tasks[j],patch);
        try {
            const query = supabaseClient.from('clients').update({sales_steps:next}).eq('id',job.id);
            const {data,error} = await (job.checklist_revision == null
                ? query.eq('sales_steps',JSON.stringify(steps)).select('sales_steps')
                : query.eq('checklist_revision',job.checklist_revision).select('sales_steps,checklist_revision')).single();
            if(error || !data)throw Error(error?.code==='PGRST116'?'This job changed elsewhere. Reload before saving.':'Unable to save. Please try again.');
            Object.assign(job,data);
            steps=job.sales_steps;
            if('project_notes' in patch)drafts.delete(next[i].tasks[j].id);
            window.dispatchEvent(new CustomEvent('sales-checklist-saved',{detail:{id:job.id,steps}}));
            window.refreshProjectHistory?.();render();message.textContent='Saved.';return true;
        }catch(error){render();message.textContent=error.message;return false;}
        finally{busy=false;host.querySelectorAll('button,select,textarea').forEach(el=>el.disabled=false);}
    }
    function renderLinkedNotes() {
        const target=document.getElementById?.('visit-job-notes');
        if(!target)return;
        target.replaceChildren();
        const tasks=steps.filter(s=>s.kind==='shared').flatMap(s=>s.tasks);
        const entries=tasks.filter(task=>(drafts.get(task.id) ?? noteText(task)).trim());
        target.hidden=!entries.length;
        if(!entries.length)return;
        entries.forEach(task=>{
            const item=node('section',undefined,'linked-job-note');
            const label=node('label',task.title), input=node('textarea'), feedback=node('small',drafts.has(task.id)?'Not yet saved':'');
            input.rows=3;input.value=drafts.get(task.id) ?? noteText(task);input.placeholder=noteHint(task);
            input.setAttribute('aria-label','Notes for '+task.title);
            input.addEventListener('input',()=>{
                drafts.set(task.id,input.value);feedback.textContent='Not yet saved';
                const other=checklistInputs.get(task.id);if(other)other.value=input.value;
            });
            label.append(input);item.append(label,feedback);
            const remove=node('button','Delete note','note-delete');remove.type='button';
            remove.addEventListener('click',()=>{
                if(busy || !window.confirm('Delete this note? The checklist task will remain. Save notes to apply the deletion.'))return;
                drafts.set(task.id,'');
                const other=checklistInputs.get(task.id);if(other)other.value='';
                renderLinkedNotes();
            });
            item.append(remove);
            target.append(item);
        });
    }
    host.hasPendingNotes = () => drafts.size > 0;
    host.savePendingNotes = async function() {
        if(busy)return false;
        for(const [taskId,text] of [...drafts]) {
            const i=steps.findIndex(s=>s.kind==='shared' && s.tasks.some(t=>t.id===taskId));
            if(i>=0 && !await save(i,steps[i].tasks.findIndex(t=>t.id===taskId),{project_notes:text}))return false;
        }
        return true;
    };
    function render() {
        renderLinkedNotes();
        host.replaceChildren();checklistInputs.clear();
        const tasks=steps.filter(s=>s.kind==='shared').flatMap(s=>s.tasks);
        const heading=node('div',undefined,'sales-info-heading');
        heading.append(node('h2','Job information'),node('span',tasks.filter(t=>t.completed).length+'/'+tasks.length+' complete'));
        const progress=node('progress');progress.max=tasks.length;progress.value=tasks.filter(t=>t.completed).length;progress.setAttribute('aria-label','Job information completed');
        host.append(heading,progress,node('p','Collect and confirm these details whenever they become available.','sales-info-help'),message);
        steps.forEach((step,i)=>{
            if(step.kind!=='shared')return;
            step.tasks.forEach((task,j)=>{
                const card=node('details',undefined,'sales-info-task');card.open=opened.has(task.id) || task.merged_tasks?.some(t=>t.id===linked);
                card.addEventListener('toggle',()=>card.open?opened.add(task.id):opened.delete(task.id));
                const summary=node('summary');
                card.dataset.status=task.completed?'complete':task.information_status==='in_progress'?'in_progress':'not_started';
                const status=task.completed?'Complete':task.information_status==='in_progress'?'In progress':'Not started';
                const mark=node('button',task.completed?'✓':task.information_status==='in_progress'?'◐':'○','sales-info-mark');
                mark.type='button';mark.setAttribute('aria-label',(task.completed?'Reopen ':'Complete ')+task.title);mark.setAttribute('aria-pressed',String(!!task.completed));
                mark.addEventListener('click',event=>{
                    event.preventDefault();event.stopPropagation();
                    if (busy) return;
                    mark.setAttribute('aria-pressed', String(!task.completed));
                    return save(i,j,{completed:!task.completed,information_status:task.completed?'not_started':'complete'});
                });
                const name=node('span',undefined,'sales-info-name');name.append(node('strong',task.title),node('span',status,'sales-info-status '+(task.completed?'is-complete':'')));
                const lead = procedurePhases[0];
                const assignee = projectAssignment(job, lead, step, task);
                name.append(node('small',assignmentLabel(assignee),'task-assignee'));
                summary.append(mark,name);
                card.append(summary);
                const body=node('div',undefined,'sales-info-body');
                body.append(node('p',task.description || ''));
                const label=node('label','Status');
                const select=node('select');select.setAttribute('aria-label','Status for '+task.title);
                [['not_started','Not started'],['in_progress','In progress'],['complete','Complete']].forEach(([value,text])=>select.append(new Option(text,value)));
                select.value=task.completed?'complete':task.information_status || 'not_started';
                select.addEventListener('change',()=>save(i,j,{completed:select.value==='complete',information_status:select.value}));
                label.append(select);body.append(label);
                const noteLabel=node('label','Notes for this job');
                const notes=node('textarea');notes.rows=3;checklistInputs.set(task.id,notes);notes.value=drafts.get(task.id) ?? noteText(task);notes.placeholder=noteHint(task);
                notes.addEventListener('input',()=>{drafts.set(task.id,notes.value);renderLinkedNotes();});noteLabel.append(notes);
                const button=node('button','Save notes','btn btn-outline');button.type='button';button.addEventListener('click',()=>save(i,j,{project_notes:notes.value}));
                body.append(noteLabel,button);
                if(task.template)body.append(node('pre',task.template));
                card.append(body);host.append(card);
                window.addTaskAssignment?.(card,task,(assigned_to,assigned_name)=>save(i,j,{assigned_to,assigned_name}),projectAssignment(job,lead,step));
            });
        });
    }
    window.addEventListener('sales-checklist-saved',event=>{
        if(event.detail.id===job.id && (event.detail.steps!==steps || event.detail.refreshAssignments)){steps=event.detail.steps;render();}
    });
    render();
};

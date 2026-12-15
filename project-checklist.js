window.loadProjectChecklist = function(client) {
    const salesMode = client.awaiting_consultation && Array.isArray(client.sales_steps);
    const requestedId=new URLSearchParams(window.location?.search || '').get('task');
    const linkedCompletion=client.completion_steps?.some(s=>s.tasks.some(t=>t.id===requestedId));
    const linkedOriginal=client.project_steps?.some(s=>s.tasks.some(t=>t.id===requestedId));
    const completionMode = !salesMode && Array.isArray(client.completion_steps) && (linkedCompletion || (client.status==='Project Completion' && !linkedOriginal));
    const field = completionMode ? 'completion_steps' : salesMode ? "sales_steps" : "project_steps";
    const phaseName = completionMode ? 'Project Completion' : salesMode ? "Sales" : "Project";
    const procedureTitle = document.querySelector?.(".procedure-focus .card-header h3");
    if(procedureTitle) procedureTitle.textContent = phaseName + " procedure";
    const list = document.getElementById('project-task-list');
    const message = document.getElementById('project-task-message');
    const count = document.getElementById('project-task-count');
    const apply = document.getElementById('apply-project-defaults');
    const edit = document.getElementById('edit-project-procedure');
    edit.href = `project-defaults.html?project=${encodeURIComponent(client.id)}&phase=${completionMode ? "completion" : salesMode ? "sales" : "project"}`;
    let steps = client[field];
    let busy = false;
    let consultation = null, consultationLoaded = false;
    const sharedLayout = salesMode && steps?.some(s=>s.kind==='shared');
    const sharedHost = document.getElementById('sales-information');
    window.mountSalesInformation?.(client,sharedHost);
    window.addEventListener?.('sales-checklist-saved',event=>{
        if(salesMode && event.detail.id===client.id){steps=event.detail.steps;render();}
    });
    if(sharedLayout) {
        supabaseClient.from('events').select('id,title,start_time,meeting_workspace').eq('project_id',client.id).order('start_time',{ascending:false}).then(({data,error})=>{
            consultationLoaded=!error;
            consultation=data?.find(m=>m.meeting_workspace?.completed_at) || data?.[0] || null;
            render();
        });
    }
    const openTasks = new Set();
    const noteDrafts = new Map();
    const linkedTask = new URLSearchParams(window.location?.search || '').get('task');
    const archivedTask = !salesMode && client.sales_steps?.some(step=>step.kind!=='shared' && step.tasks.some(t=>t.id===linkedTask)) ? linkedTask : null;
    const requestedTask = archivedTask ? null : linkedTask;
    if (requestedTask) openTasks.add(requestedTask);
    let previewTask = requestedTask;
    let previewStage = null;
    function render() {
        list.replaceChildren();
        apply.hidden = steps !== null;
        edit.hidden = !Array.isArray(steps);
        if (steps === undefined) {
            message.textContent = 'Project checklists are not available yet. Ask your administrator to finish setup.';
            return;
        }
        if (steps === null) {
            message.textContent = 'This project predates default checklists. Apply the current defaults to start a checklist.';
            return;
        }
        const tasks = steps.filter(step=>step.kind!=='shared').flatMap(step => step.tasks);
        count.textContent = `${tasks.filter(task => task.completed).length}/${tasks.length} complete`;
        message.textContent = steps.length ? '' : 'This project has an empty checklist.';
        const procedureDone = !completionMode && !salesMode && tasks.length > 0 && tasks.every(t=>t.completed) && steps.filter(s=>s.kind!=='shared').slice(0,-1).every(s=>s.advanced);
        const completionPhase=procedureDone && client.status==='Project Completion';
        const phaseLabel=completionPhase?'PROJECT COMPLETION':'ONGOING PROJECT';
        const statusBadge=document.getElementById('client-status-display');
        if(statusBadge)statusBadge.textContent=procedureDone?phaseLabel:client.status || 'Ongoing';
        if(procedureDone && previewStage===null && !previewTask) {
            count.textContent=phaseLabel;
            const panel=document.createElement('section');panel.className='project-ongoing-panel';
            const title=document.createElement('h3');title.textContent=phaseLabel;
            const text=document.createElement('p');text.textContent=completionPhase?'No project completion steps or tasks have been added yet.':'The project procedure is complete. No ongoing project tasks have been added yet.';
            const review=document.createElement('button');review.type='button';review.className='btn btn-outline';review.textContent='Review completed procedure';
            review.addEventListener('click',()=>{previewStage=steps.length-1;render();});
            const advance=document.createElement('button');advance.type='button';advance.className=completionPhase?'btn btn-outline':'btn btn-primary';
            advance.textContent=completionPhase?'Return to Ongoing Project':'Move to Project Completion →';
            advance.addEventListener('click',()=>persist(steps,completionPhase?'Ongoing':'Project Completion'));
            panel.append(title,text,advance,review);list.append(panel);return;
        }
        if(procedureDone) {
            const back=document.createElement('button');back.type='button';back.className='btn btn-outline';back.textContent=completionPhase?'Back to project completion':'Back to ongoing project';
            back.addEventListener('click',()=>{previewStage=null;previewTask=null;render();});list.append(back);
        }
        if(completionMode) {
            const back=document.createElement('button');back.type='button';back.className='btn btn-outline';back.textContent='Return to Ongoing Project';
            back.addEventListener('click',()=>persist(steps,'Ongoing'));list.append(back);
        }
        // Advancement is explicit and saved with this project's checklist snapshot.
        const firstPending = steps.findIndex(step => step.kind!=='shared' && (step.kind==='consultation' ? !consultation?.meeting_workspace?.completed_at || step.tasks.some(task=>!task.completed) : !step.advanced || step.tasks.some(task => !task.completed)));
        const activeIndex = firstPending < 0 ? steps.map(s=>s.kind!=='shared').lastIndexOf(true) : firstPending;
        const requestedIndex = previewTask ? steps.findIndex(step => step.kind!=='shared' && step.tasks.some(task => task.id === previewTask)) : -1;
        const viewIndex = previewStage ?? (requestedIndex >= 0 ? requestedIndex : activeIndex);
        const preview = viewIndex !== activeIndex;
        if (previewTask && requestedIndex < 0 && !steps.some(s=>s.kind==='shared' && s.tasks.some(t=>t.id===previewTask))) message.textContent = 'This task is no longer in the project procedure.';
        if (preview) {
            message.textContent = 'Viewing a task from another step. Current project progress is unchanged.';
            const back = document.createElement('button'); back.type='button'; back.className='btn btn-outline';back.textContent='Back to current step';
            back.addEventListener('click',()=>{previewTask=null;previewStage=null;render();});list.append(back);
        }
        steps.forEach((step, i) => {
            if (step.kind==='shared' || i !== viewIndex) return;
            const progress = document.createElement('p'); progress.className = 'project-step-progress';
            progress.textContent = `Step ${i + 1} of ${steps.filter(s=>s.kind!=='shared').length} · ${step.tasks.filter(task => task.completed).length}/${step.tasks.length} tasks complete`;
            if(step.kind==='consultation' && !step.tasks.length) progress.textContent='Step '+(i+1)+' of '+steps.filter(s=>s.kind!=='shared').length+' · Onsite consultation';
            const section = document.createElement('section'); section.className = 'project-procedure-step';
            const header = document.createElement('header'); header.className = 'project-procedure-header';
            header.append(progress);
            section.append(header); list.append(section);
            const heading = document.createElement('h4'); heading.textContent = `${i + 1}. ${step.title}`;
            header.append(heading);
            if(step.kind==='consultation') {
                const meeting=document.createElement('a');meeting.className='sales-consultation-link';
                meeting.href=consultation?'meeting.html?id='+encodeURIComponent(consultation.id):'calendar.html';
                meeting.textContent=consultation?'Open consultation workspace →':consultationLoaded?'Schedule consultation in Calendar →':'Loading consultation…';
                section.append(meeting);
                const help=document.createElement('p');help.className='project-procedure-task-body';
                help.textContent='Use Job information throughout the visit. Completing the meeting moves the job to Handoff.';
                section.append(help);
            }
            step.tasks.forEach((task, j) => {
                const card = document.createElement('details'); card.className = 'workflow-task-block project-procedure-task';
                card.open = openTasks.has(task.id);
                card.dataset.completed = String(!!task.completed);
                card.addEventListener('toggle', () => { if (card.open) openTasks.add(task.id); else openTasks.delete(task.id); });
                const summary = document.createElement('summary'); summary.className = 'workflow-task-summary';
                const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = !!task.completed;
                checkbox.disabled = preview;
                checkbox.setAttribute('aria-label', `Mark ${task.title} complete`);
                checkbox.addEventListener('click', event => event.stopPropagation());
                const title = document.createElement('span'); title.className = 'workflow-task-title'; title.textContent = task.title;
                if (task.assigned_to) {
                    const assignee = document.createElement('small'); assignee.className='task-assignee';
                    assignee.textContent=`Assigned to ${task.assigned_name || 'team member'}`; title.append(assignee);
                }
                const arrow = document.createElement('span'); arrow.className = 'workflow-task-arrow'; arrow.textContent = '+'; arrow.setAttribute('aria-hidden', 'true');
                summary.append(checkbox, title, arrow); card.append(summary); section.append(card);
                if (!preview) window.addTaskAssignment?.(card, task, async (assignedTo, assignedName) => {
                    if (busy) return;
                    const next = JSON.parse(JSON.stringify(steps));
                    next[i].tasks[j].assigned_to = assignedTo;
                    next[i].tasks[j].assigned_name = assignedName;
                    await persist(next);
                });
                const notes = document.createElement('details'); notes.className='task-tool task-notes';
                notes.open = noteDrafts.has(task.id);
                const notesToggle = document.createElement('summary'); notesToggle.textContent=task.project_notes ? 'Notes · Added' : 'Notes';
                const notesBody = document.createElement('div'); notesBody.className='task-notes-body';
                const noteLabel = document.createElement('label'); noteLabel.textContent='Notes for this project only';
                const noteInput = document.createElement('textarea'); noteInput.rows=4;
                noteInput.value=noteDrafts.get(task.id) ?? task.project_notes ?? '';
                noteInput.placeholder='Add details, decisions, or follow-up for this task…';
                noteInput.setAttribute('aria-label', `Project notes for ${task.title}`);
                noteInput.addEventListener('input',()=>noteDrafts.set(task.id,noteInput.value));
                const saveNote = document.createElement('button'); saveNote.type='button'; saveNote.className='btn btn-outline'; saveNote.textContent='Save notes';
                saveNote.addEventListener('click',async()=>{
                    if(busy)return;
                    noteDrafts.set(task.id,noteInput.value);
                    const next=JSON.parse(JSON.stringify(steps)); next[i].tasks[j].project_notes=noteInput.value;
                    if(await persist(next)) noteDrafts.delete(task.id);
                });
                noteLabel.append(noteInput); notesBody.append(noteLabel,saveNote); notes.append(notesToggle,notesBody); card.append(notes);
                checkbox.addEventListener('change', () => {
                    const next = JSON.parse(JSON.stringify(steps));
                    next[i].tasks[j].completed = checkbox.checked;
                    next[i].tasks[j].not_applicable = false;
                    persist(next);
                });
                if(completionMode && !preview) {
                    const skip=document.createElement('button');skip.type='button';skip.className='btn btn-outline';
                    skip.textContent=task.not_applicable?'Not applicable · Undo':'Mark not applicable';
                    skip.addEventListener('click',()=>{const next=JSON.parse(JSON.stringify(steps));next[i].tasks[j].not_applicable=!task.not_applicable;next[i].tasks[j].completed=!task.not_applicable;persist(next);});
                    card.append(skip);
                }
                if (task.description || task.template) {
                    const details = document.createElement('div'); details.className = 'project-procedure-task-body';
                    if (task.description) { const description = document.createElement('p'); description.textContent = task.description; details.append(description); }
                    if (task.template) {
                        const template = document.createElement('pre'); template.textContent = task.template;
                        const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'btn btn-outline'; copy.textContent = 'Copy email template';
                        copy.addEventListener('click', async () => {
                            try { await navigator.clipboard.writeText(task.template); message.textContent = 'Template copied. Replace placeholders before using it.'; }
                            catch (error) { message.textContent = 'Could not copy. Select and copy the template text manually.'; }
                        });
                        const email = document.createElement('details'); email.className = 'project-task-details';
                        const emailHeading = document.createElement('summary'); emailHeading.textContent = 'Email template';
                        email.append(emailHeading, template, copy); details.append(email);
                    }
                    card.append(details);
                } else {
                    const empty = document.createElement('p'); empty.className = 'project-procedure-task-body'; empty.textContent = 'No additional details.'; card.append(empty);
                }
            });
            if (preview) return;
            const navigation = document.createElement('div'); navigation.className = 'project-step-navigation';
            list.append(navigation);
            if (i > 0) {
                const previous = document.createElement('button');
                previous.type = 'button'; previous.className = 'btn btn-outline';
                previous.textContent = '← Return to previous step';
                previous.addEventListener('click', () => {
                    if (busy) return;
                    const next = JSON.parse(JSON.stringify(steps));
                    if(sharedLayout && steps[i-1].kind==='consultation' && consultation?.meeting_workspace?.completed_at) {
                        previewStage=i-1;render();return;
                    }
                    // Move the saved position back without changing task completion.
                    next.slice(i - 1).forEach(item => item.advanced = false);
                    persist(next);
                });
                navigation.append(previous);
            }
            if (step.tasks.every(task => task.completed) && (step.kind!=='consultation' || consultation?.meeting_workspace?.completed_at)) {
                if (i < steps.map(s=>s.kind!=='shared').lastIndexOf(true)) {
                    const nextButton = document.createElement('button');
                    nextButton.type = 'button'; nextButton.className = 'btn btn-primary project-next-step';
                    nextButton.textContent = 'Next step →';
                    nextButton.addEventListener('click', () => {
                        if (busy) return;
                        const next = JSON.parse(JSON.stringify(steps));
                        next[i].advanced = true;
                        persist(next);
                    });
                    navigation.append(nextButton);
                } else {
                    const complete = document.createElement('p'); complete.className = 'project-procedure-complete';
                    complete.textContent = salesMode ? 'Handoff tasks complete. Job information and outstanding notes carry into Projects.' : 'Project procedure complete. All tasks are finished.';
                    if(completionMode)complete.textContent='Project Completion procedure finished, including review follow-up.';
                    if(salesMode) {
                        const handoff=document.createElement('button'); handoff.type='button'; handoff.className='btn btn-primary'; handoff.textContent='Start project procedure →';
                        handoff.addEventListener('click',async()=>{
                            if(busy)return; busy=true; handoff.disabled=true;
                            try {
                                const {error}=await supabaseClient.rpc('crm_set_job_phase',{job_id:client.id,start_project:true});
                                if(error)throw error;
                                window.location.reload();
                            } catch(error) {message.textContent=error.message || 'Unable to start the project procedure. Try again.';}
                            finally {busy=false;handoff.disabled=false;}
                        });
                        list.append(handoff);
                    }
                    list.append(complete);
                }
            }
        });
    }
    async function persist(next, status) {
        if (busy) return;
        busy = true; apply.disabled = true;
        list.querySelectorAll('input, button, select, textarea').forEach(input => input.disabled = true);
        message.textContent = 'Saving checklist…';
        try {
            let query = supabaseClient.from('clients').update({ [field]: next, ...(status?{status}: {}) }).eq('id', client.id);
            // Refuse to overwrite progress changed by another teammate.
            query = steps === null ? query.is(field, null) : query.eq(field, JSON.stringify(steps));
            if(status)query=client.status==null?query.is('status',null):query.eq('status',client.status);
            const { data, error } = await query.select(field).single();
            if (error || !data) throw new Error(error?.code === 'PGRST116'
                ? 'This checklist changed elsewhere. Reload the page before trying again.'
                : 'Unable to save. Check your connection and try again.');
            steps = data[field];
            if(status){client.status=status;window.location.reload?.();}
            if(salesMode && window.dispatchEvent) window.dispatchEvent(new CustomEvent('sales-checklist-saved',{detail:{id:client.id,steps}}));
            render(); message.textContent = 'Checklist saved.'; window.refreshProjectHistory?.(); return true;
        } catch (error) { render(); message.textContent = error.message; return false; }
        finally { busy = false; apply.disabled = false; list.querySelectorAll('input, button').forEach(input => input.disabled = false); }
    }
    apply.addEventListener('click', async () => {
        if (busy || steps !== null) return;
        apply.disabled = true;
        try {
            const { data, error } = await supabaseClient.from('project_defaults').select('steps').eq('id', true).single();
            if (error) throw error;
            await persist(data.steps);
        } catch (error) { message.textContent = 'Unable to load defaults. Please try again.'; }
        finally { apply.disabled = false; }
    });
    if (!salesMode && Array.isArray(client.sales_steps)) {
        const archive=document.createElement('details'); archive.className='sales-archive';
        const summary=document.createElement('summary');summary.textContent='Previous steps · Sales & consultation';archive.append(summary);archive.open=!!archivedTask;
        client.sales_steps.filter(step=>step.kind!=='shared').forEach(step=>{
            const section=document.createElement('details'),title=document.createElement('summary');title.textContent=step.title;section.append(title);section.open=step.tasks.some(t=>t.id===archivedTask);
            step.tasks.forEach(task=>{const item=document.createElement('p');item.textContent=(task.completed?'✓ ':'○ ')+task.title;
                if(task.id===archivedTask){item.className='history-task-target';item.setAttribute('tabindex','-1');}
                if(task.description){const desc=document.createElement('small');desc.textContent=task.description;item.append(document.createElement('br'),desc);}
                if(task.project_notes){const note=document.createElement('small');note.textContent=task.project_notes;item.append(document.createElement('br'),note);}section.append(item);});
            archive.append(section);
        });
        const undo=document.createElement('button');undo.type='button';undo.className='btn btn-outline';undo.textContent='Return job to sales';
        undo.addEventListener('click',async()=>{
            if(!window.confirm('Return this job to Leads? All project progress, files, notes, and meetings will be kept.'))return;
            undo.disabled=true;const {error}=await supabaseClient.rpc('crm_set_job_phase',{job_id:client.id,start_project:false});
            if(error){message.textContent=error.message;undo.disabled=false;}else window.location.reload();
        });
        archive.append(undo);list.after(archive);
        if(archivedTask) setTimeout(()=>archive.querySelector('.history-task-target')?.scrollIntoView({block:'center'}),0);
    }
    render();
};

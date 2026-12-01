window.loadProjectChecklist = function(client) {
    const salesMode = client.awaiting_consultation && Array.isArray(client.sales_steps);
    const field = salesMode ? "sales_steps" : "project_steps";
    const phaseName = salesMode ? "Sales" : "Project";
    const procedureTitle = document.querySelector?.(".procedure-focus .card-header h3");
    if(procedureTitle) procedureTitle.textContent = phaseName + " procedure";
    const list = document.getElementById('project-task-list');
    const message = document.getElementById('project-task-message');
    const count = document.getElementById('project-task-count');
    const apply = document.getElementById('apply-project-defaults');
    const edit = document.getElementById('edit-project-procedure');
    edit.href = `project-defaults.html?project=${encodeURIComponent(client.id)}&phase=${salesMode ? "sales" : "project"}`;
    let steps = client[field];
    let busy = false;
    const openTasks = new Set();
    const noteDrafts = new Map();
    const linkedTask = new URLSearchParams(window.location?.search || '').get('task');
    const archivedTask = !salesMode && client.sales_steps?.some(step=>step.tasks.some(t=>t.id===linkedTask)) ? linkedTask : null;
    const requestedTask = archivedTask ? null : linkedTask;
    if (requestedTask) openTasks.add(requestedTask);
    let previewTask = requestedTask;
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
        const tasks = steps.flatMap(step => step.tasks);
        count.textContent = `${tasks.filter(task => task.completed).length}/${tasks.length} complete`;
        message.textContent = steps.length ? '' : 'This project has an empty checklist.';
        // Advancement is explicit and saved with this project's checklist snapshot.
        const firstPending = steps.findIndex(step => !step.advanced || step.tasks.some(task => !task.completed));
        const activeIndex = firstPending < 0 ? steps.length - 1 : firstPending;
        const requestedIndex = previewTask ? steps.findIndex(step => step.tasks.some(task => task.id === previewTask)) : -1;
        const viewIndex = requestedIndex >= 0 ? requestedIndex : activeIndex;
        const preview = viewIndex !== activeIndex;
        if (previewTask && requestedIndex < 0) message.textContent = 'This task is no longer in the project procedure.';
        if (preview) {
            message.textContent = 'Viewing a task from another step. Current project progress is unchanged.';
            const back = document.createElement('button'); back.type='button'; back.className='btn btn-outline';back.textContent='Back to current step';
            back.addEventListener('click',()=>{previewTask=null;render();});list.append(back);
        }
        steps.forEach((step, i) => {
            if (i !== viewIndex) return;
            const progress = document.createElement('p'); progress.className = 'project-step-progress';
            progress.textContent = `Step ${i + 1} of ${steps.length} · ${step.tasks.filter(task => task.completed).length}/${step.tasks.length} tasks complete`;
            const section = document.createElement('section'); section.className = 'project-procedure-step';
            const header = document.createElement('header'); header.className = 'project-procedure-header';
            header.append(progress);
            section.append(header); list.append(section);
            const heading = document.createElement('h4'); heading.textContent = `${i + 1}. ${step.title}`;
            header.append(heading);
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
                    persist(next);
                });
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
                    // Move the saved position back without changing task completion.
                    next.slice(i - 1).forEach(item => item.advanced = false);
                    persist(next);
                });
                navigation.append(previous);
            }
            if (step.tasks.every(task => task.completed)) {
                if (i < steps.length - 1) {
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
                    complete.textContent = salesMode ? 'Sales tasks complete. Ready for handoff after the consultation is finished.' : 'Project procedure complete. All tasks are finished.';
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
    async function persist(next) {
        if (busy) return;
        busy = true; apply.disabled = true;
        list.querySelectorAll('input, button, select, textarea').forEach(input => input.disabled = true);
        message.textContent = 'Saving checklist…';
        try {
            let query = supabaseClient.from('clients').update({ [field]: next }).eq('id', client.id);
            // Refuse to overwrite progress changed by another teammate.
            query = steps === null ? query.is(field, null) : query.eq(field, JSON.stringify(steps));
            const { data, error } = await query.select(field).single();
            if (error || !data) throw new Error(error?.code === 'PGRST116'
                ? 'This checklist changed elsewhere. Reload the page before trying again.'
                : 'Unable to save. Check your connection and try again.');
            steps = data[field]; render(); message.textContent = 'Checklist saved.'; window.refreshProjectHistory?.(); return true;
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
        client.sales_steps.forEach(step=>{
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

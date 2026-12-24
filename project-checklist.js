window.loadProjectChecklist = function(client) {
    const activePhase = projectPhase(client);
    const linkedTask = new URLSearchParams(window.location?.search || '').get('task');
    const containsTask = p => linkedTask && client[p.field]?.some(s => s.tasks.some(t => t.id === linkedTask));
    const phase = activePhase.key !== 'sales' && !containsTask(activePhase)
        ? procedurePhases.find(p => p.key !== 'sales' && containsTask(p)) || activePhase : activePhase;
    const completionMode = phase.key === 'completion';
    const salesMode = phase.key === 'sales';
    const {field, name: phaseName} = phase;
    const procedureTitle = document.querySelector?.(".procedure-focus .card-header h3");
    if(procedureTitle) procedureTitle.textContent = phaseName + " procedure";
    const list = document.getElementById('project-task-list');
    const message = document.getElementById('project-task-message');
    const count = document.getElementById('project-task-count');
    const apply = document.getElementById('apply-project-defaults');
    const edit = document.getElementById('edit-project-procedure');
    const editToggle = document.getElementById('project-edit-toggle');
    const editMenu = document.getElementById('project-edit-menu');
    const editTools = document.getElementById('project-edit-tools');
    function showEditMenu(open) {
        editMenu.hidden = !open;
        editToggle.setAttribute('aria-expanded', String(open));
    }
    showEditMenu(false);
    editToggle.addEventListener('click', () => showEditMenu(editMenu.hidden));
    editMenu.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        showEditMenu(false);
        editToggle.focus();
    });
    edit.href = `project-defaults.html?project=${encodeURIComponent(client.id)}&phase=${phase.key}`;
    let steps = client[field];
    let busy = false;
    const openTasks = new Set();
    const noteDrafts = new Map();
    let consultation = null, consultationLoaded = false;
    const sharedLayout = salesMode && steps?.some(s=>s.kind==='shared');
    const sharedHost = document.getElementById('sales-information');
    window.mountSalesInformation?.(client,sharedHost);
    window.addEventListener?.('sales-checklist-saved',event=>{
        if (salesMode && !busy && event.detail.id === client.id) { steps = client.sales_steps = event.detail.steps; render(); }
    });
    if(sharedLayout) {
        supabaseClient.from('events').select('id,title,start_time,meeting_workspace').eq('project_id',client.id).order('start_time',{ascending:false}).then(({data,error})=>{
            consultationLoaded=!error;
            consultation=data?.find(m=>m.meeting_workspace?.completed_at) || data?.[0] || null;
            render();
        });
    }
    const archivedTask = !salesMode && client.sales_steps?.some(step=>step.kind!=='shared' && step.tasks.some(t=>t.id===linkedTask)) ? linkedTask : null;
    const requestedTask = archivedTask ? null : linkedTask;
    if (requestedTask) openTasks.add(requestedTask);
    let previewTask = requestedTask;
    let previewStage = null;
    function render() {
        list.replaceChildren();
        editTools.replaceChildren();
        const overview = projectOverview(client, phase);
        window.addProjectAssignments?.(editTools, client, phase, (id, name, replace, scope) => {
            if (busy) return;
            return saveChanges(assignmentChanges(client, scope.phase, scope.stepIndex, scope.taskIndex, id, name, replace), 'Assignment saved.');
        });
        if (!salesMode && !overview.complete) window.addPhaseSwitcher?.(editTools, activePhase, startPhase);
        apply.hidden = steps !== null && !(phase.status && phase.key !== 'project' && steps?.length === 0);
        edit.hidden = !Array.isArray(steps);
        editToggle.hidden = edit.hidden && !editTools.children.length;
        if (steps === undefined) {
            message.textContent = 'Project checklists are not available yet. Ask your administrator to finish setup.';
            return;
        }
        if (steps === null) {
            message.textContent = 'Apply the current defaults to start this phase.';
            return;
        }
        const {tasks} = overview;
        count.textContent = `${tasks.filter(task => task.completed).length}/${tasks.length} complete`;
        message.textContent = steps.length ? '' : 'This project has an empty checklist.';
        const procedureDone = overview.ongoingProject && !overview.complete && phase === activePhase;
        if (procedureDone && previewStage === null && !previewTask) {
            const panel = document.createElement('section'); panel.className = 'project-ongoing-panel';
            const title = document.createElement('h3'); title.textContent = overview.phaseLabel;
            const text = document.createElement('p'); text.textContent = 'Pre-Construction complete. Choose the next phase for this job.';
            const review = document.createElement('button'); review.type = 'button'; review.className = 'btn btn-outline';
            review.textContent = 'Review completed procedure';
            review.addEventListener('click', () => { previewStage = steps.length - 1; render(); });
            panel.append(title, text);
            for (const target of procedurePhases.filter(p => ['production','completion'].includes(p.key))) {
                const advance = document.createElement('button'); advance.type = 'button';
                advance.className = target.key === 'production' ? 'btn btn-primary' : 'btn btn-outline';
                advance.textContent = 'Move to ' + target.name + ' →';
                advance.addEventListener('click', () => startPhase(target));
                panel.append(advance);
            }
            panel.append(review); list.append(panel); return;
        }
        if (procedureDone) {
            const back = document.createElement('button'); back.type = 'button'; back.className = 'btn btn-outline';
            back.textContent = 'Back to ongoing project';
            back.addEventListener('click', () => { previewStage = null; previewTask = null; render(); }); list.append(back);
        }
        const activeIndex = steps.indexOf(overview.step);
        const requestedIndex = previewTask ? steps.findIndex(step => step.kind!=='shared' && step.tasks.some(task => task.id === previewTask)) : -1;
        const viewIndex = previewStage ?? (requestedIndex >= 0 ? requestedIndex : activeIndex);
        const preview = viewIndex !== activeIndex || phase !== activePhase;
        if (previewTask && requestedIndex < 0 && !steps.some(s=>s.kind==='shared' && s.tasks.some(t=>t.id===previewTask))) message.textContent = 'This task is no longer in the project procedure.';
        if (preview) {
            message.textContent = 'Viewing a task from another step. Current project progress is unchanged.';
            const back = document.createElement('button'); back.type='button'; back.className='btn btn-outline';back.textContent='Back to current step';
            back.addEventListener('click',()=>{if (phase !== activePhase) {
                    window.location.href = 'project.html?id=' + encodeURIComponent(client.id);
                    return;
                }
                previewTask=null;previewStage=null;render();});list.append(back);
        }
        const navigation = document.createElement('div');
        navigation.className = 'project-step-navigation';
        if (completionMode && !preview && !overview.complete && overview.index === 0) {
            const back = document.createElement('button'); back.type = 'button'; back.className = 'btn btn-outline';
            back.textContent = 'Return to Ongoing Project';
            back.addEventListener('click', () => startPhase(procedurePhases.find(p => p.key === 'project')));
            navigation.append(back);
        }
        steps.forEach((step, i) => {
            if (step.kind==='shared' || i !== viewIndex) return;
            const number = overview.steps.indexOf(step) + 1;
            const progress = document.createElement('p'); progress.className = 'project-step-progress';
            progress.textContent = `Step ${number} of ${overview.steps.length} · ${step.tasks.filter(task => task.completed).length}/${step.tasks.length} tasks complete`;
            const section = document.createElement('section'); section.className = 'project-procedure-step';
            const header = document.createElement('header'); header.className = 'project-procedure-header';
            header.append(progress);
            section.append(header); list.append(section);
            const heading = document.createElement('h4'); heading.textContent = `${number}. ${step.title}`;
            const stepOwner = document.createElement('p'); stepOwner.className = 'project-step-progress';
            stepOwner.textContent = 'Step assignee · ' + assignmentLabel(projectAssignment(client,phase,step));
            header.append(heading, stepOwner);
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
                if (!preview && task === overview.nextTask) card.classList.add('next-project-task');
                card.open = openTasks.has(task.id);
                card.dataset.completed = String(!!task.completed);
                card.addEventListener('toggle', () => { if (card.open) openTasks.add(task.id); else openTasks.delete(task.id); });
                const summary = document.createElement('summary'); summary.className = 'workflow-task-summary';
                const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = !!task.completed;
                checkbox.disabled = preview;
                checkbox.setAttribute('aria-label', `Mark ${task.title} complete`);
                checkbox.addEventListener('click', event => event.stopPropagation());
                const title = document.createElement('span'); title.className = 'workflow-task-title'; title.textContent = task.title;
                const owner = projectAssignment(client, phase, step, task);
                const assignee = document.createElement('small'); assignee.className='task-assignee';
                assignee.textContent = owner.assigned_to ? 'Assigned to ' + assignmentLabel(owner) : 'Unassigned';
                title.append(assignee);
                const arrow = document.createElement('span'); arrow.className = 'workflow-task-arrow'; arrow.textContent = '+'; arrow.setAttribute('aria-hidden', 'true');
                const target = document.createElement('label');
                target.className = 'task-check';
                target.addEventListener('click', event => event.stopPropagation());
                target.append(checkbox);
                summary.append(target, title, arrow); card.append(summary); section.append(card);
                if (!preview) window.addTaskAssignment?.(card, task, async (assignedTo, assignedName) => {
                    if (busy) return;
                    return saveChanges(assignmentChanges(client,phase,i,j,assignedTo,assignedName), 'Assignment saved.');
                }, projectAssignment(client,phase,step));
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
                checkbox.addEventListener('change', async () => {
                    const focused = document.activeElement === checkbox;
                    await persist(checklistWithCompletion(steps, phase, i, j, checkbox.checked));
                    if (focused && document.activeElement === document.body) {
                        const replacement = list.querySelectorAll('.workflow-task-summary input[type=checkbox]')[j];
                        if (replacement?.getAttribute('aria-label') === checkbox.getAttribute('aria-label')) {
                            replacement.focus({preventScroll: true});
                        }
                    }
                });
                if(completionMode && !preview) {
                    const skip=document.createElement('button');skip.type='button';skip.className='btn btn-outline task-not-applicable';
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
            list.append(navigation);
            if (number > 1) {
                const previous = document.createElement('button');
                previous.type = 'button'; previous.className = 'btn btn-outline';
                previous.textContent = '← Return to previous step';
                previous.addEventListener('click', () => {
                    if (busy) return;
                    const next = JSON.parse(JSON.stringify(steps));
                    const prior = overview.steps[number - 2];
                    if (prior.kind === 'consultation' && consultation?.meeting_workspace?.completed_at) {
                        previewStage = steps.indexOf(prior); render(); return;
                    }
                    // Move the saved position back without changing task completion.
                    previewTask = null;
                    next.slice(steps.indexOf(prior)).forEach(item => item.advanced = false);
                    persist(next);
                });
                navigation.append(previous);
            }
            if (step.tasks.every(task => task.completed) && (step.kind !== 'consultation' || consultation?.meeting_workspace?.completed_at)) {
                if (number < overview.steps.length) {
                    const nextButton = document.createElement('button');
                    nextButton.type = 'button'; nextButton.className = 'btn btn-primary project-next-step';
                    nextButton.textContent = 'Next step →';
                    nextButton.addEventListener('click', () => {
                        if (busy) return;
                        const next = JSON.parse(JSON.stringify(steps));
                        next[i].advanced = true;
                        previewTask = null;
                        persist(next);
                    });
                    navigation.append(nextButton);
                } else {
                    const complete = document.createElement('p'); complete.className = 'project-procedure-complete';
                    complete.textContent = salesMode ? 'Sales tasks complete. Ready for handoff after the consultation is finished.' : `${phaseName} complete. All tasks are finished.`;
                    if(salesMode) {
                        const handoff=document.createElement('button'); handoff.type='button'; handoff.className='btn btn-primary'; handoff.textContent='Start Pre-Construction →';
                        handoff.addEventListener('click',async()=>{
                            if(busy)return; busy=true; handoff.disabled=true;
                            try {
                                const {error}=await supabaseClient.rpc('crm_set_job_phase',{job_id:client.id,start_project:true});
                                if(error)throw error;
                                window.location.reload();
                            } catch(error) {message.textContent = phaseError(error, 'start Pre-Construction');}
                            finally {busy=false;handoff.disabled=false;}
                        });
                        list.append(handoff);
                    }
                    list.append(complete);
                }
            }
        });
        if (!overview.steps.length && navigation.children.length) list.append(navigation);
    }
    function persist(next) {
        return saveChanges({ [field]: next }, 'Checklist saved.');
    }
    async function saveChanges(changes, success) {
        if (busy) return;
        busy = true; apply.disabled = true;
        for (const container of [list, editTools]) {
            container.querySelectorAll('input, button, select, textarea').forEach(input => input.disabled = true);
        }
        message.textContent = 'Saving checklist…';
        try {
            const data = await saveChecklistChanges(client, field, changes);
            if (window.dispatchEvent && (data.sales_steps || data.phase_assignments)) {
                window.dispatchEvent(new CustomEvent('sales-checklist-saved', {detail:{id:client.id,steps:client.sales_steps,refreshAssignments:!!data.phase_assignments}}));
            }
            steps = client[field]; render(); message.textContent = success; window.refreshProjectHistory?.(); return true;
        } catch (error) { render(); message.textContent = error.message; return false; }
        finally { busy = false; apply.disabled = false; }
    }
    async function loadTemplate(target) {
        const read = key => supabaseClient.from('project_defaults').select(key).eq('id', true).single();
        let key = target.defaults;
        let result = await read(key);
        if (target.key === 'completion' && ['42703','PGRST204'].includes(result.error?.code)) {
            key = 'project_completion_steps';
            result = await read(key);
        }
        if (result.error || !Array.isArray(result.data?.[key])) throw new Error('Unable to load defaults. Please try again.');
        return result.data[key];
    }
    function phaseError(error, action) {
        // Keep actionable handoff requirements visible without displaying raw service errors.
        const instructions = [
            'Sign in to update this job', 'Job not found or access denied',
            'Complete the sales procedure first', 'Complete every sales task before handoff',
            'Finish the consultation before handoff', 'This project has no sales procedure to return to'
        ];
        return instructions.includes(error?.message) ? error.message
            : 'Could not ' + action + '. Check your access and connection, then retry.';
    }
    async function startPhase(target) {
        if (busy || !window.confirm(`Move this job to ${target.name}? Current progress will be saved. Only the new phase will appear in assigned tasks.`)) return;
        const changes = {status:target.status};
        try {
            if (client[target.field] == null) changes[target.field] = await loadTemplate(target);
            if (await saveChanges(changes, 'Phase changed.')) window.location.href = 'project.html?id=' + encodeURIComponent(client.id);
        } catch (error) { message.textContent = error.message; }
    }
    apply.addEventListener('click', async () => {
        if (busy || apply.hidden) return;
        apply.disabled = true;
        try {
            const defaults = await loadTemplate(phase);
            if (!defaults.length) message.textContent = 'No default steps yet. Edit the procedure here or add defaults in Settings.';
            else await persist(defaults);
        } catch (error) { message.textContent = error.message; }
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
            undo.disabled = true;
            try {
                const {error} = await supabaseClient.rpc('crm_set_job_phase',{job_id:client.id,start_project:false});
                if (error) throw error;
                window.location.reload();
            } catch (error) {
                message.textContent = phaseError(error, 'return this job to Leads');
                undo.disabled = false;
            }
        });
        archive.append(undo);list.after(archive);
        if(archivedTask) setTimeout(()=>archive.querySelector('.history-task-target')?.scrollIntoView({block:'center'}),0);
    }
    render();
};

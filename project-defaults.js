document.addEventListener('app:init', async () => {
    const params = new URLSearchParams(window.location.search);
    const projectId = params.get('project');
    const leadDefaults = document.body?.dataset?.procedure === 'lead';
    const legacyCompletion = document.body?.dataset?.procedure === 'completion';
    const projectMode = !leadDefaults && !legacyCompletion && projectId !== null;
    const phase = procedurePhases.find(item => item.key === params.get('phase')) || procedurePhases[1];
    const projectField = phase.field;
    let projectRevision;
    const procedures = new Map([
        ['lead', { name: 'Lead', prefix: 'lead_', description: 'New leads receive a copy of these steps and tasks.' }],
        ['pre-construction', { name: 'Pre-Construction', prefix: '', description: 'New projects receive a copy of these steps and tasks.' }],
        ['production', { name: 'Production', prefix: 'production_', description: 'Organize the tasks your team performs during construction.' }],
        ['project-completion', { name: 'Project Completion', prefix: 'completion_', description: 'Manage the walkthrough, final payment, job costing, and review follow-up.' }],
        ['warranty', { name: 'Warranty', prefix: 'warranty_', description: 'Organize warranty requests, repairs, and follow-up.' }]
    ]);
    const procedureKey = leadDefaults ? 'lead' : legacyCompletion ? 'project-completion' : params.get('procedure') ?? 'pre-construction';
    const message = document.getElementById('workflow-message');
    if (!procedures.has(procedureKey) || (params.has('procedure') && (projectMode || procedureKey === 'lead'))) {
        message.textContent = 'Unknown procedure. Open a procedure from Settings.';
        message.dataset.error = 'true';
        return;
    }
    // Pre-Construction keeps the original steps and revision columns.
    const procedure = procedures.get(procedureKey);
    const completionDefaults = procedureKey === 'project-completion';
    let stepsField = procedure.prefix + 'steps';
    let revisionField = procedure.prefix + 'revision';
    async function loadDefaults() {
        const selectDefaults = () => supabaseClient.from('project_defaults')
            .select(`${stepsField},${revisionField}`).eq('id', true).single();
        const result = await selectDefaults();
        // Older installations of the five-procedure editor may only have the longer names.
        // An intentionally empty original checklist is still authoritative.
        if (completionDefaults && ['42703', 'PGRST204'].includes(result.error?.code)) {
            stepsField = 'project_completion_steps';
            revisionField = 'project_completion_revision';
            return selectDefaults();
        }
        return result;
    }
    const ownerPhase = projectMode ? phase : procedurePhases.find(item => item.name === procedure.name);
    const title = projectMode
        ? `Edit ${phase.name} Procedure`
        : procedure.name + ' Procedure';
    document.title = title + ' · PQD Remodels';
    document.getElementById('procedure-page-title').textContent = title;
    if (!projectMode) {
        document.getElementById('procedure-description').textContent = procedure.description;
        status(`Loading ${title}…`);
    }
    const form = document.getElementById('workflow-form');
    const container = document.getElementById('workflow-steps');
    const save = document.getElementById('workflow-save');
    let steps = [], revision = 0, dirty = false, editing = false, savedSteps = [];
    const scope = document.getElementById('workflow-scope');
    scope.textContent = 'Editing company defaults · Existing project checklists stay unchanged.';
    const bar = form.querySelector('.workflow-toolbar');
    function sizeEditor() {
        if (!editing || !bar) return;
        const view = window.visualViewport;
        const keyboard = view && view.scale === 1 ? Math.max(0,innerHeight-view.height-view.offsetTop) : 0;
        document.body.style.setProperty('--editor-keyboard',keyboard+'px');
        document.body.style.setProperty('--editor-space', (bar.offsetHeight+keyboard+16)+'px');
    }
    window.visualViewport?.addEventListener('resize',sizeEditor);
    if (window.ResizeObserver && bar) new ResizeObserver(sizeEditor).observe(bar);
    const openTasks = new Set();
    let draggedTaskId = null;
    let pointerMove = null;
    let dragVisual = null, scrollFrame = null;
    function clearDrag() {
        if (scrollFrame !== null) window.cancelAnimationFrame(scrollFrame);
        scrollFrame = null;
        if (dragVisual) {
            dragVisual.source.classList.remove('is-drag-source');
            dragVisual.source.style.width = '';
            dragVisual.ghost.remove(); dragVisual.placeholder.remove();
            dragVisual = null;
        }
        draggedTaskId = null;
        container.dataset.dragging = 'false';
        container.querySelectorAll('.workflow-drop-zone').forEach(zone => zone.classList.remove('is-over'));
    }
    function startDragVisual() {
        const source = pointerMove.block;
        const rect = source.getBoundingClientRect();
        const ghost = source.cloneNode(true);
        ghost.classList.add('workflow-drag-ghost');
        ghost.setAttribute('aria-hidden', 'true'); ghost.inert = true;
        ghost.style.width = `${rect.width}px`;
        ghost.style.left = `${rect.left}px`; ghost.style.top = `${rect.top}px`;
        const placeholder = document.createElement('div'); placeholder.className = 'workflow-drag-placeholder';
        placeholder.style.height = `${rect.height}px`;
        placeholder.setAttribute('aria-hidden', 'true');
        source.parentNode.insertBefore(placeholder, source);
        source.style.width = `${rect.width}px`; source.classList.add('is-drag-source');
        document.body.append(ghost);
        dragVisual = { source, ghost, placeholder, offsetX: pointerMove.x - rect.left, offsetY: pointerMove.y - rect.top, target: null };
    }
    function positionDrag(x, y) {
        if (!dragVisual) return;
        dragVisual.ghost.style.left = `${x - dragVisual.offsetX}px`;
        dragVisual.ghost.style.top = `${y - dragVisual.offsetY}px`;
        const zone = dropTarget(x, y);
        if (!zone || zone === dragVisual.target) return;
        dragVisual.target = zone;
        const cards = [...container.querySelectorAll('.workflow-task-block')].filter(card => card !== dragVisual.source);
        const before = cards.map(card => card.getBoundingClientRect());
        zone.parentNode.insertBefore(dragVisual.placeholder, zone);
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            cards.forEach((card, i) => {
                const after = card.getBoundingClientRect();
                const dy = before[i].top - after.top;
                if (dy) card.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: 180, easing: 'ease-out' });
            });
        }
    }
    function autoScroll() {
        if (!pointerMove?.moving || !dragVisual) return;
        const y = pointerMove.lastY;
        const delta = y < 80 ? -12 : y > window.innerHeight - 80 ? 12 : 0;
        if (delta) { window.scrollBy(0, delta); positionDrag(pointerMove.lastX, y); }
        scrollFrame = window.requestAnimationFrame(autoScroll);
    }
    function beginMove(task) {
        if (!editing || save.disabled) return false;
        draggedTaskId = task.id;
        container.dataset.dragging = 'true';

        return true;
    }
    function moveTask(targetStepId, beforeTaskId) {
        if (!editing || save.disabled || !draggedTaskId) return;
        const source = steps.find(step => step.tasks.some(task => task.id === draggedTaskId));
        const target = steps.find(step => step.id === targetStepId);
        if (!source || !target || beforeTaskId === draggedTaskId) { clearDrag(); return; }
        const sourceIndex = source.tasks.findIndex(task => task.id === draggedTaskId);
        if (source === target && (target.tasks[sourceIndex + 1]?.id || null) === beforeTaskId) { clearDrag(); return; }
        const [task] = source.tasks.splice(sourceIndex, 1);
        const index = beforeTaskId === null ? target.tasks.length : target.tasks.findIndex(task => task.id === beforeTaskId);
        target.tasks.splice(index < 0 ? target.tasks.length : index, 0, task);
        clearDrag(); changed(); render();
        status(`Moved “${task.title || 'New task'}” to ${target.title || 'the selected step'}. Save changes to keep this order.`);
    }
    function dropZone(step, beforeTask = null) {
        const zone = document.createElement('div');
        zone.className = 'workflow-drop-zone';
        zone.setAttribute('aria-hidden', 'true');
        zone.dataset.stepId = step.id;
        zone.dataset.beforeTaskId = beforeTask?.id || '';
        return zone;
    }
    function dropTarget(x, y) {
        const hit = document.elementFromPoint(x, y);
        const direct = hit?.closest('.workflow-drop-zone');
        if (direct) return direct;
        if (hit?.closest('.workflow-drag-placeholder')) return dragVisual?.target || null;
        const section = hit?.closest('.workflow-step');
        if (!section) return null;
        const zones = [...section.querySelectorAll('.workflow-drop-zone')];
        const cards = [...section.querySelectorAll('.workflow-task-block')].filter(card => card !== dragVisual?.source);
        const next = cards.find(card => {
            const rect = card.getBoundingClientRect();
            return y < rect.top + rect.height / 2;
        });
        return next ? zones.find(zone => zone.dataset.beforeTaskId === next.dataset.taskId) : zones[zones.length - 1];
    }
    document.addEventListener('pointermove', event => {
        if (!pointerMove || pointerMove.id !== event.pointerId) return;
        if (!pointerMove.moving && Math.hypot(event.clientX - pointerMove.x, event.clientY - pointerMove.y) < 6) return;
        if (!pointerMove.moving) {
            pointerMove.moving = beginMove(pointerMove.task);
            if (pointerMove.moving) { startDragVisual(); scrollFrame = window.requestAnimationFrame(autoScroll); }
        }
        if (!pointerMove.moving) return;
        event.preventDefault();
        pointerMove.lastX = event.clientX; pointerMove.lastY = event.clientY;
        positionDrag(event.clientX, event.clientY);
    });
    document.addEventListener('pointerup', event => {
        if (!pointerMove || pointerMove.id !== event.pointerId) return;
        if (pointerMove.moving) {
            const zone = dropTarget(event.clientX, event.clientY) || dragVisual?.target;
            if (zone) moveTask(zone.dataset.stepId, zone.dataset.beforeTaskId || null);
            else { pointerMove = null; clearDrag(); status('Task move canceled.'); }
        }
        pointerMove = null;
    });
    document.addEventListener('pointercancel', () => { pointerMove = null; clearDrag(); });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && draggedTaskId) { pointerMove = null; clearDrag(); status('Task move canceled.'); }
    });
    function status(text, error = false) {
        message.textContent = text;
        message.dataset.error = String(error);
        if (error && editing) {
            document.getElementById('workflow-dirty').textContent = dirty ? 'Unsaved changes' : '';
            message.scrollIntoView?.({block:'center'});
        }
    }
    function changed() {
        dirty = true;
        document.getElementById('workflow-dirty').textContent = 'Unsaved changes';
        count();
    }
    function count() {
        const tasks = steps.reduce((sum, step) => sum + step.tasks.length, 0);
        document.getElementById('workflow-count').textContent =
            `${steps.length} ${steps.length === 1 ? 'step' : 'steps'} · ${tasks} ${tasks === 1 ? 'task' : 'tasks'}`;
    }
    function button(text, label, action, disabled = false) {
        const el = document.createElement('button');
        el.type = 'button'; el.textContent = text;
        el.setAttribute('aria-label', label); el.title = label; el.disabled = disabled;
        el.addEventListener('click', action);
        return el;
    }
    function tools(items, index, label, reorder = true) {
        const group = document.createElement('div'); group.className = 'workflow-tools'; group.hidden = !editing;
        const move = offset => {
            if (!editing || save.disabled) return;
            [items[index], items[index + offset]] = [items[index + offset], items[index]];
            changed(); render();
        };
        if (reorder) group.append(button('↑', `Move ${label} up`, () => move(-1), index === 0));
        if (reorder) group.append(button('↓', `Move ${label} down`, () => move(1), index === items.length - 1));
        const remove = button(reorder ? 'Remove' : '', `Remove ${label}`, () => {
            if (!editing || save.disabled) return;
            const target = items[index].title || label;
            if (!window.confirm(projectMode ? `Remove “${target}” from this project's procedure?` : `Remove “${target}” from the ${procedure.name} defaults?`)) return;
            items.splice(index, 1); changed(); render();
        });
        if (!reorder) {
            remove.className = 'remove-step';
            const icon = document.createElement('i');
            icon.className = 'fa-solid fa-trash-can';
            icon.setAttribute('aria-hidden','true');
            remove.append(icon);
        }
        group.append(remove);
        return group;
    }
    function input(value, label, change, singleLine = false) {
        if (!editing) {
            const text = document.createElement('p'); text.textContent = value; return text;
        }
        const el = document.createElement(singleLine ? 'input' : 'textarea');
        if (singleLine) {
            el.type = 'text';
            el.addEventListener('keydown', event => {
                if (event.key === 'Enter' && !event.isComposing) {
                    event.preventDefault();
                    el.blur();
                }
            });
        } else el.rows = 1;
        el.value = value; el.required = true; el.maxLength = 200;
        el.setAttribute('aria-label', label); el.placeholder = label;
        el.addEventListener('input', () => {
            el.value = el.value.replace(/[\r\n]+/g,' ');
            if (!singleLine) growTitle(el);
            change(el.value); changed();
        });
        return el;
    }
    function textArea(value, caption, accessibleName, onChange) {
        const label = document.createElement('label'); label.className = 'workflow-text-field';
        const title = document.createElement('span'); title.textContent = caption;
        if (!editing) {
            const text = document.createElement('p'); text.className = 'workflow-read-text'; text.textContent = value || 'No description provided.';
            label.append(title, text); return label;
        }
        const field = document.createElement('textarea'); field.value = value || ''; field.rows = caption === 'Description' ? 4 : 12;
        field.setAttribute('aria-label', accessibleName);
        field.addEventListener('input', () => { onChange(field.value); changed(); });
        label.append(title, field); return label;
    }
    function growTitle(field) {
        if (!field.offsetWidth) return;
        field.style.height = 'auto';
        field.style.height = (field.scrollHeight + 3) + 'px';
    }
    function fitTitles() {
        container.querySelectorAll('textarea.workflow-task-title').forEach(growTitle);
    }
    window.addEventListener('resize',fitTitles);
    document.fonts?.ready.then(fitTitles);
    const phasePanel = document.getElementById('workflow-phase-owner');
    let projectOwners = {};
    const assign = document.getElementById('workflow-assign');
    function assignmentData(item) {
        if (!hasAssignment(item)) return {};
        if (!item.assigned_to) return {unassigned:true, assigned_to:null, assigned_name:null};
        return {assigned_to:item.assigned_to, assigned_name:item.assigned_name};
    }

    function ownerText(step, task) {
        const owner = projectAssignment({[ownerPhase.field]:steps, phase_assignments:projectOwners},ownerPhase,step,task);
        const text = document.createElement('span');
        text.className = 'owner-line';
        text.textContent = owner.assigned_to ? 'Assigned to ' + assignmentLabel(owner) : 'Unassigned';
        return text;
    }
    async function saveDefaults(snapshot) {
        const {data,error} = await supabaseClient.from('project_defaults')
            .update({[stepsField]:snapshot,[revisionField]:revision+1})
            .eq('id',true).eq(revisionField,revision).select(revisionField).single();
        if (error || !data) throw new Error(saveError(error));
        revision = data[revisionField];
    }
    function saveError(error) {
        if (error?.code === 'PGRST116') return 'Another teammate changed the procedure. Reload this page before editing again; your changes have not been saved.';
        if (error?.code === '42501') return 'You do not have permission to edit this procedure.';
        return 'Check your connection and edit access, then retry.';
    }
    if (!projectMode) window.setupProcedureEditor({
        trigger:assign, phase:ownerPhase, getDefaults:() => steps,
        async save(draft) {
            const next = draft[ownerPhase.field].slice();
            const phaseOwner = draft.phase_assignments?.[ownerPhase.key];
            if (phaseOwner) next[0] = {...next[0], phase_default:assignmentData(phaseOwner)};
            await saveDefaults(next);
            steps = next;
            savedSteps = JSON.parse(JSON.stringify(next));
            render();
            status(ownerPhase.name + ' assignments saved. Existing project checklists stay unchanged.');
        }
    });

    function render() {
        form.dataset.editing = String(editing);
        scope.hidden = !editing;
        window.crmNavigation?.focus('procedure', editing);
        pointerMove = null; clearDrag();
        assign.hidden = editing || projectMode;
        phasePanel.hidden = editing;
        if (!editing) {
            const phaseLabel = document.createElement('strong');
            phaseLabel.textContent = ownerPhase.name + ' · Phase owner';
            phasePanel.replaceChildren(phaseLabel,ownerText());
        }
        container.replaceChildren(); count();
        save.hidden = !editing;
        document.getElementById('workflow-cancel').hidden = !editing;
        document.getElementById('workflow-add').hidden = !editing;
        document.getElementById('workflow-edit').hidden = editing;
        if (!steps.length) {
            const empty = document.createElement('p'); empty.className = 'workflow-empty';
            empty.textContent = editing ? 'Select Add step to begin.' : 'No steps yet. Select Edit steps & tasks to begin.';
            container.append(empty);
        }
        steps.forEach((step, i) => {
            const section = document.createElement('section'); section.className = 'workflow-step';
            const header = document.createElement('header');
            const number = document.createElement('h3'); number.className = 'workflow-number'; number.textContent = step.kind === "shared" ? "" : `${i + 1}.`;
            header.append(number);
            const name = input(step.title, `Step ${i + 1} name`, value => step.title = value, true);
            name.className = 'workflow-step-name';
            header.append(name, tools(steps, i, `step ${i + 1}`, false));
            section.append(header);
            if (!editing) section.append(ownerText(step));
            if(step.kind==='shared' || step.kind==='consultation') {
                const help=document.createElement('p');help.className='workflow-empty';
                help.textContent=step.kind==='shared'?'Available during Intake, Consultation, Handoff, and in Projects.':'Use the meeting workspace and shared Job information checklist. Completing the meeting advances to Handoff.';
                section.append(help);
            }
            step.tasks.forEach((task, j) => {
                if (editing) section.append(dropZone(step, task));
                const block = document.createElement('details'); block.className = 'workflow-task-block'; block.dataset.taskId = task.id;
                block.open = openTasks.has(task.id) || !task.title;
                block.addEventListener('toggle', () => {
                    if (block.open) {
                        openTasks.add(task.id);
                        if (editing) growTitle(taskTitle);
                    } else openTasks.delete(task.id);
                });
                const taskSummary = document.createElement('summary'); taskSummary.className = 'workflow-task-summary';
                const titlePreview = document.createElement('span');
                titlePreview.className = 'workflow-task-title workflow-task-title-preview';
                titlePreview.textContent = task.title || 'New task';
                const taskTitle = editing
                    ? input(task.title, `Step ${i + 1}, task ${j + 1}`, value => { task.title = value; titlePreview.textContent = value || 'New task'; })
                    : document.createElement('span');
                taskTitle.className = 'workflow-task-title';
                if (!editing) taskTitle.textContent = task.title || 'New task';
                else {
                    taskTitle.addEventListener('invalid', () => { block.open = true; });
                    taskTitle.addEventListener('click', event => event.stopPropagation());
                    taskTitle.addEventListener('keydown', event => {
                        event.stopPropagation();
                        if (event.key === 'Enter') { event.preventDefault(); taskTitle.blur(); }
                    });
                }
                const arrow = document.createElement('span'); arrow.className = 'workflow-task-arrow'; arrow.textContent = '+'; arrow.setAttribute('aria-hidden', 'true');
                if (editing) {
                    const handle = button('⠿', `Move ${task.title || 'new task'}`, event => {
                        event.preventDefault(); event.stopPropagation();
                    });
                    handle.className = 'workflow-drag-handle';
                    handle.title = '';
                    handle.addEventListener('pointerdown', event => {
                        if (event.button !== 0 || !editing || save.disabled) return;
                        pointerMove = { task, block, id: event.pointerId, x: event.clientX, y: event.clientY, moving: false };
                        handle.setPointerCapture(event.pointerId);
                    });
                    taskSummary.append(handle);
                }
                if (editing) taskSummary.append(titlePreview);
                taskSummary.append(taskTitle, arrow);
                const body = document.createElement('div'); body.className = 'workflow-task-body';
                const row = document.createElement('div'); row.className = 'workflow-task';
                row.hidden = !editing;
                row.append(tools(step.tasks, j, `task ${j + 1} in step ${i + 1}`));
                if (!editing) body.append(ownerText(step,task));
                body.append(row, textArea(task.description, 'Description', `Step ${i + 1}, task ${j + 1} description`, value => task.description = value));
                const details = document.createElement('details'); details.className = 'workflow-template';
                const templateType = completionDefaults ? 'Message' : 'Email';
                const summary = document.createElement('summary');
                summary.textContent = task.template ? `${templateType} template` : `Add ${templateType.toLowerCase()} template`;
                const field = textArea(task.template, `${templateType} template (including subject, if provided)`, `Step ${i + 1}, task ${j + 1} ${templateType.toLowerCase()} template`, value => task.template = value);
                const copy = button('Copy template', `Copy template for task ${j + 1} in step ${i + 1}`, async () => {
                    try { await navigator.clipboard.writeText(task.template || ''); status('Template copied. Replace placeholders before using it.'); }
                    catch (error) { status('Could not copy. Select and copy the template text manually.', true); }
                });
                copy.className = 'btn btn-outline'; details.append(summary, field, copy);
                details.hidden = !editing && !task.template;
                body.append(details); block.append(taskSummary, body); section.append(block);
            });
            if (editing) section.append(dropZone(step));
            const add = button('+ Add task', `Add task to step ${i + 1}`, () => {
                if (!editing || save.disabled) return;
                step.tasks.push({ id: crypto.randomUUID(), title: '' }); changed(); render();
                container.children[i].querySelectorAll('textarea.workflow-task-title')[step.tasks.length-1].focus();
            });
            add.className = 'btn btn-outline'; add.hidden = !editing; section.append(add); container.append(section);
        });
        if (editing) window.requestAnimationFrame(() => { fitTitles(); sizeEditor(); });
    }
    window.addEventListener('beforeunload', event => {
        if (dirty) { event.preventDefault(); event.returnValue = ''; }
    });
    document.getElementById('workflow-edit').addEventListener('click', () => {
        if (editing || save.disabled) return;
        editing = true;
        render();
        status(steps.length ? 'Drag a task by its handle to reorder it or move it to another step. Save changes to apply, or cancel to discard.' : '');
    });
    document.getElementById('workflow-cancel').addEventListener('click', () => {
        if (save.disabled) return;
        if (dirty && !window.confirm('Discard unsaved changes to this procedure?')) return;
        steps = JSON.parse(JSON.stringify(savedSteps)); editing = false; dirty = false;
        document.getElementById('workflow-dirty').textContent = '';
        render(); status(projectMode ? 'Changes canceled. This project’s saved procedure is unchanged.' : 'Changes canceled. Saved defaults are unchanged.');
    });
    document.getElementById('workflow-add').addEventListener('click', () => {
        if (!editing || save.disabled) return;
        steps.push({ id: crypto.randomUUID(), title: '', tasks: [] }); changed(); render();
        container.lastElementChild.querySelector('.workflow-step-name').focus();
    });
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (!editing || save.disabled || !form.reportValidity()) return;
        const preserveFields = projectMode || completionDefaults;
        const snapshot = steps.map(step => ({
            ...(preserveFields ? step : assignmentData(step)),
            ...(leadDefaults && step.kind ? {kind: step.kind} : {}),
            id: step.id,
            title: step.title.trim(),
            tasks: step.tasks.map(task => ({
                ...(preserveFields ? task : assignmentData(task)),
                id: task.id,
                title: task.title.trim(),
                description: task.description || '',
                template: task.template || ''
            }))
        }));
        // Keep one copy of template metadata, independent of step order and exceptions.
        for (const step of snapshot) delete step.phase_default;
        const templateOwner = savedSteps[0]?.phase_default;
        if (snapshot.length && hasAssignment(templateOwner)) snapshot[0].phase_default = assignmentData(templateOwner);
        const projectUpdate = {[projectField]:snapshot};
        if (leadDefaults && (!snapshot.length || snapshot.some(step=>!['consultation','shared'].includes(step.kind) && !step.tasks.length))) {
            status('Each lead stage needs at least one task, and the procedure needs at least one stage.',true); return;
        }
        if (snapshot.some(step => !step.title || step.tasks.some(task => !task.title))) {
            status('Give every step and task a name before saving.', true); return;
        }
        // Freeze editing until this exact snapshot has been acknowledged.
        const controls = [...form.querySelectorAll('button, input, textarea, select')];
        const disabled = controls.map(control => control.disabled);
        controls.forEach(control => control.disabled = true);
        document.getElementById('workflow-dirty').textContent = 'Saving…';
        status(projectMode ? 'Saving changes…' : 'Saving defaults…');
        try {
            if (projectMode) {
                const {data,error} = await supabaseClient.from('clients').update(projectUpdate).eq('id', projectId).eq(
                    projectRevision == null ? projectField : 'checklist_revision', projectRevision ?? JSON.stringify(savedSteps)
                ).select(projectRevision == null ? projectField : 'checklist_revision').single();
                if (error || !data) throw new Error(saveError(error));
                projectRevision = data.checklist_revision;
            } else await saveDefaults(snapshot);
            steps = snapshot; dirty = false; editing = false;
            savedSteps = JSON.parse(JSON.stringify(steps));
            render();
            document.getElementById('workflow-dirty').textContent = 'All changes saved';
            status(projectMode ? 'Procedure saved for this project.' : `${procedure.name} defaults saved.`);
        } catch (error) { status(`Could not save changes. ${error.message}`, true); }
        finally { controls.forEach((control, i) => control.disabled = disabled[i]); }
    });
    try {
        const user = await requireAuth();
        if (!user) return;
        if (projectMode) {
            globalThis.projectColors?.load();
            globalThis.projectColors?.paint(document.body, projectId);
        }
        document.getElementById('profile-email').textContent = user.getDisplayName();
        document.getElementById('profile-avatar').src = user.getAvatarUrl();
        const { data, error } = await (projectMode
            ? supabaseClient.from('clients').select('*').eq('id', projectId).single()
            : loadDefaults());
        if (error || !data) throw error || new Error('Procedure not found.');
        if (projectMode) {
            if (!Array.isArray(data[projectField])) throw new Error('This project has no procedure yet. Apply a procedure from its project page first.');
            window.crmNavigation?.job(data.awaiting_consultation);
            steps = data[projectField]; projectRevision = data.checklist_revision;
            projectOwners = data.phase_assignments || {};
            editing = true;
            const jobName = data.project_name || data.name || 'this project';
            scope.textContent = 'Editing this project only · ' + jobName;
            document.getElementById('procedure-description').textContent =
                `Changes apply only to ${jobName}. The default procedure and other projects stay unchanged.`;
            const back = document.getElementById('procedure-back');
            back.href = `project.html?id=${encodeURIComponent(projectId)}`; back.hidden = false;
        } else {
            steps = data[stepsField];
            revision = data[revisionField];
            if (!Array.isArray(steps) || !Number.isInteger(revision)) throw new Error('Invalid procedure defaults.');
        }
        savedSteps = JSON.parse(JSON.stringify(steps));
        render(); form.hidden = false;
        status(projectMode ? 'Edit this project’s steps and tasks, then save your changes.' : (steps.length ? 'Open a task for details or select Assignments to change owners.' : ''));
    } catch (error) {
        if (!projectMode && ['42703', 'PGRST204'].includes(error.code)) {
            status(`${procedure.name} needs a database update. Ask your administrator to apply the procedure migration.`, true);
        } else {
            status(projectMode ? 'Couldn’t open this project procedure. Check the project and your access, then reload.' : 'Procedure defaults could not be loaded. Check your connection or ask your administrator to finish setup.', true);
        }
        console.error('Loading project defaults:', error);
    }
}, { once: true });

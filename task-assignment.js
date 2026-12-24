// Shared by company templates and the project Edit dialog. A draft contains
// only changed checklist columns. The owning page performs its revision check.
(() => {
    function node(tag, text, cls) {
        const el = document.createElement(tag);
        if (text != null) el.textContent = text;
        if (cls) el.className = cls;
        return el;
    }
    function button(text, cls, action) {
        const el = node('button', text, cls);
        el.type = 'button';
        el.addEventListener('click', action);
        return el;
    }
    function icon(name) {
        const el = node('i', null, 'fa-solid fa-' + name);
        el.setAttribute('aria-hidden', 'true');
        return el;
    }
    function choice(el, symbol, title, description) {
        el.className = 'procedure-option';
        const copy = node('span');
        copy.append(node('strong', title), node('small', description));
        el.replaceChildren(icon(symbol), copy, icon('chevron-right'));
        return el;
    }
    function phaseField(label, phases, selected) {
        const field = node('label', label, 'procedure-phase-field');
        const select = node('select');
        for (const phase of phases) {
            const option = node('option', phase.name);
            option.value = phase.key;
            select.append(option);
        }
        select.value = selected.key;
        field.append(select);
        return {field, select};
    }

    window.setupProcedureEditor = ({trigger, phase, project, stepsLink, getDefaults, save, move}) => {
        const dialog = document.getElementById('project-edit-menu');
        const template = !project;
        const section = node('div', null, 'procedure-window');
        const title = node('h2');
        title.id = 'procedure-edit-title';
        const heading = node('div');
        heading.append(title, node('p', template ? 'Company defaults · Existing checklists stay unchanged.' :
            project.project_name || project.name || 'This project only'));
        const closeButton = button('', 'procedure-close', dismiss);
        closeButton.setAttribute('aria-label', 'Close editor');
        closeButton.append(icon('xmark'));
        const header = node('header');
        header.append(heading, closeButton);
        const body = node('div', null, 'procedure-content');
        const footer = node('footer');
        const note = node('p', '', 'procedure-feedback');
        note.setAttribute('role', 'status');
        section.append(header, body, note, footer);
        dialog.replaceChildren(section);
        let busy = false, draft = {}, previous, popup, generation = 0;
        const dirty = () => Object.keys(draft).length > 0;

        function hideChoices(focus = false) {
            if (!popup) return;
            const {menu, control} = popup;
            popup = null;
            menu.remove();
            control.setAttribute('aria-expanded', 'false');
            if (focus) control.focus({preventScroll:true});
        }
        // Handle the inner menu before the dialog's Escape handler.
        dialog.addEventListener('keydown', event => {
            if (popup && event.key === 'Escape') {
                event.preventDefault();
                event.stopImmediatePropagation();
                hideChoices(true);
            }
        }, true);
        function outside(event) {
            if (popup && !popup.anchor.contains(event.target)) hideChoices();
        }
        dialog.addEventListener('pointerdown', outside);
        dialog.addEventListener('focusin', outside);
        const modal = leadDialog(dialog, trigger, close, () => busy, dirty, 'Discard unsaved assignments?');
        function close() {
            generation++;
            hideChoices();
            draft = {};
            previous = null;
            modal.close();
            window.crmNavigation?.focus('procedure-dialog', false);
        }
        function dismiss() {
            if (!busy && (!dirty() || window.confirm('Discard unsaved assignments?'))) close();
        }
        function feedback(text, error = false) {
            note.textContent = text;
            note.dataset.error = String(error);
        }
        function screen(name, mode) {
            generation++;
            hideChoices();
            title.textContent = name;
            dialog.dataset.mode = mode;
            body.replaceChildren();
            body.scrollTop = 0;
            footer.replaceChildren();
            feedback('');
        }
        function lock(value) {
            busy = value;
            section.querySelectorAll('button,select').forEach(el => el.disabled = value);
        }
        const cancel = () => button('Cancel', 'btn btn-outline', dismiss);
        function menu() {
            screen('Edit procedure', 'choices');
            const active = projectPhase(project);
            const change = choice(button('', '', phaseScreen), 'layer-group','Active phase', active.name);
            const completed = projectOverview(project).complete;
            if (active.key === 'sales' || completed) {
                change.disabled = true;
                change.querySelector('small').textContent = completed ? 'This project is closed.' :
                    'Use the Lead handoff after completing the sales checklist and consultation.';
            }
            const owners = choice(button('', '', assignments), 'user-group','Assignments','Assign a phase, step or individual task');
            body.append(change);
            if (!stepsLink.hidden) body.append(choice(stepsLink, 'list-check','Steps & tasks',phase.name + ' procedure'));
            else {
                const unavailable = choice(button('', '', () => {}),'list-check','Steps & tasks','Apply the procedure to this project first.');
                unavailable.disabled = true;
                body.append(unavailable);
            }
            body.append(owners);
            footer.hidden = true;
        }
        function phaseScreen() {
            screen('Active phase', 'phase');
            const active = projectPhase(project);
            const targets = procedurePhases.filter(p => p.status && p !== active);
            const {field,select} = phaseField('Move project to', targets, procedurePhases[procedurePhases.indexOf(active)+1] || targets[0]);
            body.append(node('p', 'Current phase · ' + active.name), field);
            const apply = button('Change phase', 'btn btn-primary', async () => {
                if (busy) return;
                const target = targets.find(p => p.key === select.value);
                if (!target) return;
                lock(true);
                try {
                    const result = await move(target);
                    if (result === true) close();
                    else if (result) feedback(result, true);
                } catch { feedback('Could not change the phase. Try again.',true); }
                finally { lock(false); }
            });
            footer.hidden = false;
            footer.append(cancel(), apply);
            select.focus();
        }

        async function assignments() {
            screen('Assignments', 'assignments');
            const token = generation;
            const snapshot = template ? {[phase.field]:getDefaults()} : {...project};
            let current = phase;
            const rows = node('div',null,'owner-list');
            let phaseSelect;
            if (!template) {
                const {field,select} = phaseField('View assignments for',procedurePhases,current);
                phaseSelect = select;
                select.disabled = true;
                select.addEventListener('change', () => {
                    current = procedurePhases.find(p => p.key === select.value);
                    render();
                });
                body.append(field);
            }
            body.append(rows);
            const undo = button('Undo', 'btn btn-outline assignment-undo', () => {
                if (!previous || busy) return;
                draft = previous.draft;
                current = previous.phase;
                if (phaseSelect) phaseSelect.value = current.key;
                const index = previous.index;
                previous = null;
                render(index);
                feedback('Last assignment undone.');
            });
            const submit = button('Save', 'btn btn-primary assignment-save', async () => {
                if (busy || !dirty()) return;
                hideChoices();
                lock(true);
                feedback('Saving assignments…');
                try {
                    await save(draft, snapshot);
                    close();
                } catch (error) {
                    feedback(error.message || 'Could not save assignments. Try again.', true);
                } finally {
                    lock(false);
                    syncActions();
                }
            });
            function syncActions() {
                undo.disabled = !previous;
                submit.disabled = !dirty();
            }
            footer.hidden = false;
            footer.append(undo, cancel(), submit);
            syncActions();
            feedback('Loading team…');
            closeButton.focus();
            let team;
            try { team = await assignmentPeople(!template); }
            catch {
                if (generation !== token) return;
                feedback('Could not load team members.', true);
                body.append(button('Retry', 'btn btn-outline', assignments));
                return;
            }
            if (generation !== token) return;
            if (phaseSelect) phaseSelect.disabled = false;
            function render(focusIndex) {
                hideChoices();
                const scrollTop = focusIndex == null ? 0 : body.scrollTop;
                rows.replaceChildren();
                const record = {...snapshot, ...draft};
                const steps = record[current.field] || [];
                const missing = !steps.length && template;
                function row(label, name, i, j) {
                    const level = i == null ? 'phase' : j == null ? 'step' : 'task';
                    const item = node('div', null, 'owner-row owner-' + level);
                    const text = node('div', null, 'owner-text');
                    text.append(node('small',label), node('span',name));
                    const field = node('div',null,'owner-field');
                    if (level === 'phase') field.append(node('small','Assigned to'));
                    const anchor = node('div',null,'owner-anchor');
                    const owner = projectAssignment(record,current,steps[i],steps[i]?.tasks[j]);
                    const id = owner.assigned_to;
                    const selected = team.profileIds.get(id?.toLowerCase()) || id || null;
                    const choices = new Map(team.choices);
                    if (selected && !choices.has(selected)) choices.set(selected,assignmentLabel(owner));
                    choices.set(null,'Unassigned');
                    const control = button('', 'owner-choice', () => {
                        if (popup?.control === control) return hideChoices(true);
                        hideChoices();
                        const options = node('div',null,'owner-options');
                        options.setAttribute('role','group');
                        options.setAttribute('aria-label','Assign ' + name);
                        let active;
                        for (const [key,display] of choices) {
                            const option = button(display, 'owner-option', () => {
                                const index = [...rows.querySelectorAll('.owner-choice')].indexOf(control);
                                const update = assignmentChanges(record,current,i,j,key,key ? display : null);
                                previous = {draft,phase:current,index};
                                draft = {...draft,...update};
                                render(index);
                                feedback(level === 'phase' ? 'All steps and tasks · ' + display :
                                    level === 'step' ? label + ' and its tasks · ' + display : label + ' · ' + display);
                            });
                            option.setAttribute('aria-pressed',String(key === selected));
                            if (key === selected) active = option;
                            options.append(option);
                        }
                        popup = {menu:options,control,anchor};
                        anchor.append(options);
                        control.setAttribute('aria-expanded','true');
                        const r = anchor.getBoundingClientRect(), bounds = body.getBoundingClientRect();
                        const above = r.top - bounds.top, below = bounds.bottom - r.bottom;
                        if (below < options.offsetHeight + 6 && above > below) options.classList.add('above');
                        options.style.maxHeight = Math.max(90,Math.max(above,below) - 8) + 'px';
                        options.addEventListener('keydown', event => {
                            if (!['ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
                            event.preventDefault();
                            const buttons = [...options.children];
                            const pos = buttons.indexOf(event.target);
                            const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length-1 :
                                (pos + (event.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length;
                            buttons[next].focus();
                        });
                        active.focus();
                    });
                    control.disabled = missing;
                    control.setAttribute('aria-expanded','false');
                    control.setAttribute('aria-label',label + ' · ' + name + ' · Assigned to ' + choices.get(selected));
                    control.append(node('span',choices.get(selected)),icon('chevron-down'));
                    anchor.append(control);
                    field.append(anchor);
                    item.append(text,field);
                    rows.append(item);
                }
                row('Phase',current.name,null,null);
                steps.forEach((step,i)=>{
                    row('Step ' + (i+1), step.title, i, null);
                    step.tasks.forEach((task,j)=>row((i+1)+'.'+(j+1),task.title,i,j));
                });
                if (!steps.length) rows.append(node('p',missing?'Add a step before assigning this procedure.':
                    'This phase has no steps yet. You can still set its owner.', 'owner-empty'));
                syncActions();
                feedback(dirty() ? 'Unsaved assignments' : 'Changing a phase or step reassigns all tasks within it.');
                body.scrollTop = scrollTop;
                if (focusIndex != null) {
                    const control = rows.querySelectorAll('.owner-choice')[focusIndex];
                    control.focus({preventScroll:true});
                    control.scrollIntoView?.({block:'nearest'});
                }
            }
            render();
        }
        trigger.addEventListener('click', () => {
            if (dialog.open || trigger.disabled || trigger.hidden) return;
            if (template) assignments();
            else menu();
            window.crmNavigation?.focus('procedure-dialog', true);
            modal.open();
        });
    };
})();

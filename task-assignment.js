(() => {
    let peoplePromise;
    async function people() {
        if (!peoplePromise) peoplePromise = supabaseClient.from('profiles')
            .select('id,first_name,last_name,email').order('email',{ascending:true})
            .then(({data,error}) => {
                if (error) throw error;
                const choices = new Map(Object.entries(procedureOwners).map(([name,email]) => [email,name]));
                for (const profile of data || []) {
                    const email = profile.email?.toLowerCase();
                    const name = choices.get(email) || [profile.first_name,profile.last_name].filter(Boolean).join(' ') || profile.email || 'Team member';
                    choices.delete(email);
                    choices.set(profile.id, name);
                }
                return choices;
            }).catch(error => { peoplePromise = null; throw error; });
        return peoplePromise;
    }
    function node(tag, text, className) {
        const el = document.createElement(tag);
        if (text) el.textContent = text;
        if (className) el.className = className;
        return el;
    }
    function dropdown(container, title) {
        const label = node('label',title);
        const select = node('select');
        label.append(select);
        container.append(label);
        return select;
    }
    function picker(parent, label, scope, save, setup) {
        const disclosure = node('details', '', 'task-tool assignment-tool');
        const container = node('div', '', 'task-assignment');
        disclosure.append(node('summary', label), container);
        parent.append(disclosure);
        const readScope = setup ? setup(container, refresh) : () => scope;
        const select = dropdown(container, 'Assigned to');
        const replaceLabel = node('label', '', 'replace-assignments');
        const replace = node('input');
        replace.type = 'checkbox';
        replaceLabel.append(replace, node('span', 'Replace individual assignments too'));
        const button = node('button', 'Save assignment', 'btn btn-outline');
        button.type = 'button';
        const status = node('span', '', 'task-assignment-status');
        status.setAttribute('role','status');
        container.append(replaceLabel, button, status);
        let choices;
        function refresh() {
            const {item, inherited, exceptions} = readScope();
            replace.checked = false;
            replaceLabel.hidden = !exceptions;
            button.disabled = select.disabled = !choices;
            select.replaceChildren(new Option('Use default · ' + assignmentLabel(inherited), 'inherit'), new Option('Unassigned', ''));
            if (!choices) return;
            for (const [id,name] of choices) select.append(new Option(name, id));
            if (item?.assigned_to && !choices.has(item.assigned_to)) select.append(new Option(assignmentLabel(item), item.assigned_to));
            select.value = hasAssignment(item) ? item.assigned_to || '' : 'inherit';
            status.textContent = exceptions ? 'Existing exceptions will be kept unless you choose to replace them.' : '';
        }
        disclosure.addEventListener('toggle', async () => {
            if (!disclosure.open || choices) return;
            refresh();
            status.textContent = 'Loading team…';
            try { choices = await people(); refresh(); }
            catch { status.textContent = 'Team unavailable. Close and reopen to retry.'; }
        });
        button.addEventListener('click', async () => {
            const id = select.value === 'inherit' ? undefined : select.value || null;
            button.disabled = true;
            try { await save(id, id ? select.selectedOptions[0].textContent : null, replace.checked, readScope()); }
            finally { button.disabled = false; }
        });
    }
    window.addTaskAssignment = (card, task, save, inherited) => {
        picker(card, 'Change assignee', {item: task, inherited}, save);
    };
    window.addProjectAssignments = (parent, project, active, save) => {
        const owner = assignmentLabel(projectAssignment(project,active));
        picker(parent, 'Manage assignments · ' + active.name + ' · ' + owner, null, save, (container, refresh) => {
            const phaseSelect = dropdown(container,'Phase for this job');
            for (const phase of procedurePhases) phaseSelect.append(new Option(phase.name, phase.key));
            phaseSelect.value = active.key;
            const stepSelect = dropdown(container,'Step');
            const taskSelect = dropdown(container,'Task');
            const selectedPhase = () => procedurePhases.find(p => p.key === phaseSelect.value);
            const steps = () => project[selectedPhase().field] || [];
            function loadTasks() {
                const step = steps()[stepSelect.value];
                taskSelect.replaceChildren(new Option('Entire step',''));
                step?.tasks.forEach((task, j) => taskSelect.append(new Option(task.title, j)));
                taskSelect.parentNode.hidden = !step;
            }
            function loadSteps() {
                stepSelect.replaceChildren(new Option('Entire phase',''));
                steps().forEach((step, i) => stepSelect.append(new Option(step.title, i)));
                loadTasks();
            }
            loadSteps();
            phaseSelect.addEventListener('change', () => { loadSteps(); refresh(); });
            stepSelect.addEventListener('change', () => { loadTasks(); refresh(); });
            taskSelect.addEventListener('change', refresh);
            container.append(node('small', 'Only this job changes. Selecting a phase here keeps the current phase active.'));
            return () => {
                const phase = selectedPhase();
                const stepIndex = stepSelect.value || null;
                const taskIndex = taskSelect.value || null;
                const step = steps()[stepIndex];
                const task = step?.tasks[taskIndex];
                const item = task || step || project.phase_assignments?.[phase.key];
                const inherited = step ? projectAssignment(project,phase,task ? step : null) : defaultAssignment(phase);
                const exceptions = !task && (step ? step.tasks.some(hasAssignment)
                    : steps().some(s => hasAssignment(s) || s.tasks.some(hasAssignment)));
                return {phase, stepIndex, taskIndex, item, inherited, exceptions};
            };
        });
    };
    window.addPhaseSwitcher = (parent, active, start) => {
        const panel = node('details', '', 'task-tool assignment-tool');
        const box = node('div', '', 'task-assignment');
        const select = dropdown(box, 'Move project to');
        for (const phase of procedurePhases.filter(p => p.status && p !== active)) select.append(new Option(phase.name, phase.key));
        const next = procedurePhases[procedurePhases.indexOf(active)+1];
        if (next) select.value = next.key;
        const move = node('button', 'Change phase', 'btn btn-outline');
        move.type = 'button';
        move.addEventListener('click', () => start(procedurePhases.find(p => p.key === select.value)));
        box.append(move);
        panel.append(node('summary','Change active phase'), box);
        parent.append(panel);
    };
})();

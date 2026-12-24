// These built-in owners apply wherever no explicit or copied assignment exists.
const procedurePhases = [
    { key: 'sales', name: 'Lead', field: 'sales_steps', defaults: 'lead_steps', owner: 'Val' },
    { key: 'project', name: 'Pre-Construction', field: 'project_steps', defaults: 'steps', owner: 'Alex', status: 'Ongoing' },
    { key: 'production', name: 'Production', field: 'production_steps', defaults: 'production_steps', owner: 'Vadim', status: 'Production' },
    { key: 'completion', name: 'Project Completion', field: 'completion_steps', defaults: 'completion_steps', owner: 'Vadim', status: 'Project Completion' },
    { key: 'warranty', name: 'Warranty', field: 'warranty_steps', defaults: 'warranty_steps', status: 'Warranty' }
];
const procedureOwners = {
    Val: 'val@pqdremodels.com', Alex: 'alex@pqdremodels.com', Vadim: 'vadim@pqdremodels.com'
};
// Use the same profile IDs and display names in default and per-project controls.
async function assignmentPeople(includePhaseOwners = true) {
    const {data, error} = await supabaseClient.from('profiles')
        .select('id,first_name,last_name,email').order('email', {ascending:true});
    if (error) throw error;
    const owners = new Map(Object.entries(procedureOwners).map(([name,email]) => [email,name]));
    const choices = new Map(includePhaseOwners ? owners : []);
    // Resolve legacy email assignments to the same option as the profile ID.
    const profileIds = new Map();
    for (const profile of data || []) {
        const email = profile.email?.toLowerCase();
        const name = owners.get(email) || [profile.first_name,profile.last_name].filter(Boolean).join(' ') || profile.email || 'Team member';
        if (email) profileIds.set(email,profile.id);
        choices.delete(email);
        choices.set(profile.id, name);
    }
    return {choices, profileIds};
}
function projectPhase(project) {
    if (project.awaiting_consultation) return procedurePhases[0];
    const status = String(project.status || '').trim().toLowerCase();
    return procedurePhases.find(phase => phase.name.toLowerCase() === status) || procedurePhases[1];
}
function defaultAssignment(phase) {
    return { assigned_to: procedureOwners[phase.owner] || null, assigned_name: phase.owner || null };
}
function hasAssignment(item) {
    // Old cleared assignments had a null ID. Only a deliberate opt-out blocks inheritance.
    return !!item?.assigned_to || item?.unassigned === true;
}
// A template's phase owner travels with the copied checklist, never via a live defaults lookup.
function checklistDefault(phase, steps) {
    const configured = steps?.[0]?.phase_default;
    return hasAssignment(configured) ? configured : defaultAssignment(phase);
}
function projectAssignment(project, phase, step, task) {
    return [task, step, project.phase_assignments?.[phase.key]].find(hasAssignment)
        || checklistDefault(phase, project[phase.field]);
}
function assignmentLabel(assignment) {
    return assignment.assigned_name || (assignment.assigned_to ? 'Team member' : 'Unassigned');
}
function setAssignment(item, id, name) {
    delete item.unassigned;
    if (id === undefined) {
        delete item.assigned_to;
        delete item.assigned_name;
    } else {
        item.assigned_to = id;
        item.assigned_name = name;
        if (id === null) item.unassigned = true;
    }
}
function projectOverview(project, phase = projectPhase(project)) {
    const steps = (Array.isArray(project[phase.field]) ? project[phase.field] : []).filter(s => s.kind !== 'shared');
    const tasks = steps.flatMap(step => Array.isArray(step.tasks) ? step.tasks : []);
    const done = tasks.filter(task => task.completed === true).length;
    let index = steps.findIndex(step => !step.advanced || (step.tasks || []).some(task => !task.completed));
    if (index < 0) index = Math.max(0, steps.length - 1);
    const step = steps[index];
    const nextTask = step?.tasks?.find(task => !task.completed);
    const owner = projectAssignment(project, phase, step, nextTask);
    const ongoingProject = phase.key === 'project' && tasks.length > 0 && done === tasks.length &&
        steps.slice(0,-1).every(s => s.advanced);
    const phaseLabel = phase.key === 'completion' ? 'PROJECT COMPLETION' : ongoingProject ? 'ONGOING PROJECT' : null;
    return { phase, steps, tasks, done, index, step, nextTask, owner, ongoingProject, phaseLabel,
        percent: tasks.length ? Math.round(done / tasks.length * 100) : 0,
        complete: ['complete', 'completed', 'closed', 'cancelled', 'canceled'].includes(String(project.status || '').trim().toLowerCase()) };
}

function clearAssignmentOverrides(steps, wholePhase) {
    for (const step of steps) {
        if (wholePhase) setAssignment(step, undefined);
        for (const task of step.tasks) setAssignment(task, undefined);
    }
}

// A broader choice always replaces assignments below it. Work on a copy so
// Cancel and Undo can restore even deliberate unassigned exceptions.
function assignmentChanges(project, phase, stepIndex, taskIndex, id, name) {
    const changes = {};
    const phaseLevel = stepIndex == null;
    const taskLevel = taskIndex != null;
    if (phaseLevel) {
        const assignments = {...project.phase_assignments};
        if (id === undefined) delete assignments[phase.key];
        else {
            assignments[phase.key] = {};
            setAssignment(assignments[phase.key], id, name);
        }
        changes.phase_assignments = assignments;
    }
    if (!phaseLevel || project[phase.field]?.length) {
        const steps = JSON.parse(JSON.stringify(project[phase.field]));
        if (taskLevel) setAssignment(steps[stepIndex].tasks[taskIndex], id, name);
        else if (!phaseLevel) setAssignment(steps[stepIndex], id, name);
        if (!taskLevel) {
            clearAssignmentOverrides(phaseLevel ? steps : [steps[stepIndex]], phaseLevel);
        }
        changes[phase.field] = steps;
    }
    return changes;
}

// Keep the displayed snapshot intact until the database accepts the change.
function checklistWithCompletion(steps, phase, stepIndex, taskIndex, completed) {
    const next = steps.slice();
    const tasks = steps[stepIndex].tasks.slice();
    tasks[taskIndex] = {...tasks[taskIndex], completed};
    if (phase.key === 'completion') tasks[taskIndex].not_applicable = false;
    next[stepIndex] = {...steps[stepIndex], tasks};
    return next;
}

async function saveChecklistChanges(client, field, changes) {
    const steps = client[field];
    let query = supabaseClient.from('clients').update(changes).eq('id', client.id);
    // Refuse to overwrite progress changed by another teammate.
    if (client.checklist_revision != null) query = query.eq('checklist_revision', client.checklist_revision);
    else query = steps === null ? query.is(field, null) : query.eq(field, JSON.stringify(steps));
    const columns = Object.keys(changes);
    if (client.checklist_revision != null) columns.push('checklist_revision');
    const { data, error } = await query.select(columns.join(',')).single();
    if (error || !data) {
        const failure = new Error(error?.code === 'PGRST116'
            ? 'This checklist changed elsewhere. Reload the page before trying again.'
            : 'Unable to save. Check your connection and try again.');
        failure.code = error?.code;
        throw failure;
    }
    Object.assign(client, data);
    return data;
}

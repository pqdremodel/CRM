/* The dashboard reads saved projects; no illustrative metrics or activity. */
function projectOverview(project) {
    const completionMode=project.status==='Project Completion' && Array.isArray(project.completion_steps);
    const source=completionMode?project.completion_steps:project.project_steps;
    const steps = Array.isArray(source) ? source.filter(step=>step.kind!=='shared') : [];
    const tasks = steps.flatMap(step => Array.isArray(step.tasks) ? step.tasks : []);
    const done = tasks.filter(task => task.completed === true).length;
    let index = steps.findIndex(step => !step.advanced || (step.tasks || []).some(task => !task.completed));
    if (index < 0) index = Math.max(0, steps.length - 1);
    const step = steps[index];
    const ongoingProject = !completionMode && !project.awaiting_consultation && tasks.length > 0 && done === tasks.length && steps.slice(0,-1).every(s=>s.advanced);
    const phaseLabel = ongoingProject ? (project.status==='Project Completion'?'PROJECT COMPLETION':'ONGOING PROJECT') : null;
    const nextTask = step?.tasks?.find(task => !task.completed);
    return { phaseLabel, ongoingProject, steps, tasks, done, index, step, nextTask, percent: tasks.length ? Math.round(done / tasks.length * 100) : 0,
        complete: ['complete', 'completed'].includes(String(project.status || '').toLowerCase()) };
}

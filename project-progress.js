/* The dashboard reads saved projects; no illustrative metrics or activity. */
function projectOverview(project) {
    const steps = Array.isArray(project.project_steps) ? project.project_steps : [];
    const tasks = steps.flatMap(step => Array.isArray(step.tasks) ? step.tasks : []);
    const done = tasks.filter(task => task.completed === true).length;
    let index = steps.findIndex(step => !step.advanced || (step.tasks || []).some(task => !task.completed));
    if (index < 0) index = Math.max(0, steps.length - 1);
    const step = steps[index];
    const nextTask = step?.tasks?.find(task => !task.completed);
    return { steps, tasks, done, index, step, nextTask, percent: tasks.length ? Math.round(done / tasks.length * 100) : 0,
        complete: ['complete', 'completed'].includes(String(project.status || '').toLowerCase()) };
}

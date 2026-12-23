function dashboardNode(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
}
document.addEventListener('app:init', async () => {
    const user = await requireAuth();
    if (!user) return;
    document.getElementById('recent-activity-refresh').addEventListener('click', loadWorkspaceActivity);
    loadWorkspaceActivity();
    document.getElementById('account-name').textContent = user.getDisplayName();
    document.getElementById('today').textContent = new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'long', day: 'numeric' });
    const list = document.getElementById('project-list');
    const personal = startPersonalUpNext(user);
    const meetings = startMeetingReminders(user);
    const status = document.getElementById('load-status');
    const errorBox = document.getElementById('load-error');
    const activity = document.getElementById('project-list');
    const retry = document.getElementById('retry');
    async function load() {
        document.getElementById('up-next-refresh').disabled = true;
        const messagesLoaded = Promise.all([personal.loadMessages(), meetings.refresh()]);
        retry.disabled = true; errorBox.hidden = true; status.textContent = 'Loading your workspace…';
        activity.setAttribute('aria-busy', 'true');
        try {
            // Fetch every page so summaries do not silently stop at Supabase's row limit.
            const projects = [];
            for (let offset = 0; ; offset += 500) {
                const { data, error } = await supabaseClient.from('clients')
                    .select('id,project_name,name,client_name,location,status,project_steps,sales_steps,production_steps,completion_steps,warranty_steps,phase_assignments,awaiting_consultation,created_at')
                    .order('created_at', { ascending: false }).order('id', { ascending: true }).range(offset, offset + 499);
                if (error) throw error;
                projects.push(...data);
                if (data.length < 500) break;
            }
            const active = projects.map(project => ({project, overview: projectOverview(project)}))
                .filter(({overview}) => !overview.complete);
            list.replaceChildren();
            for (const {project, overview} of active) {
                const link = dashboardNode('a', undefined, 'project-item');
                link.href = `project.html?id=${encodeURIComponent(project.id)}`;
                const top = dashboardNode('div', undefined, 'project-top');
                const name = dashboardNode('div');
                name.append(dashboardNode('h3', project.project_name || project.name || 'Untitled project'), dashboardNode('p', [project.client_name, project.location].filter(Boolean).join(' · ') || 'No client details added'));
                top.append(name, dashboardNode('span', '↗', 'project-arrow'));
                const phaseNumber = procedurePhases.indexOf(overview.phase) + 1;
                const phase = dashboardNode('p', `Phase ${phaseNumber} of ${procedurePhases.length} · ${overview.phase.name}`, 'project-phase');
                const step = dashboardNode('div', undefined, 'project-step');
                step.append(dashboardNode('span', overview.ongoingProject ? overview.phaseLabel : overview.step ? `Step ${overview.index + 1} of ${overview.steps.length} · ${overview.step.title}` : 'No steps set up yet', 'step-label'), dashboardNode('span', overview.tasks.length ? `${overview.percent}%` : '—'));
                const track = dashboardNode('div', undefined, 'progress-track');
                track.setAttribute('role', 'progressbar'); track.setAttribute('aria-label', 'Procedure completion'); track.setAttribute('aria-valuenow', overview.percent); track.setAttribute('aria-valuemin', 0); track.setAttribute('aria-valuemax', 100);
                const fill = dashboardNode('span'); fill.style.width = `${overview.percent}%`; track.append(fill);
                const foot = dashboardNode('div', undefined, 'project-foot');
                foot.append(dashboardNode('span', `${overview.done} of ${overview.tasks.length} tasks complete in this phase`));
                link.append(top, phase, step);
                if (overview.tasks.length) link.append(track, foot);
                const next = overview.nextTask?.title || (!overview.step ? 'Phase owner'
                    : overview.step.kind === 'consultation' && !overview.step.advanced ? 'Consultation pending'
                    : overview.index < overview.steps.length - 1 ? 'Ready for the next step' : 'Phase tasks complete');
                link.append(dashboardNode('p', `${assignmentLabel(overview.owner)} · ${next}`, 'project-next-owner'));
                list.append(link);
            }
            if (!active.length) list.append(dashboardNode('p', projects.length ? 'No active projects. View all projects to revisit completed work, or start a new project.' : 'No projects yet. Create your first project to get started.', 'empty'));
            personal.setProjects(projects);
            status.textContent = 'Live project overview';
            document.getElementById('refresh-time').textContent = `Updated ${new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
        } catch (error) {
            console.error('Dashboard load failed:', error);
            status.textContent = 'Workspace unavailable'; errorBox.hidden = false;
            list.replaceChildren(dashboardNode('p', 'Project details are unavailable until the connection is restored.', 'empty'));
            personal.taskError();
        } finally { await messagesLoaded; retry.disabled = false; document.getElementById('up-next-refresh').disabled = false; activity.setAttribute('aria-busy', 'false'); }
    }
    retry.addEventListener('click', load);
    document.getElementById('up-next-refresh').addEventListener('click', load);
    window.addEventListener('pageshow', event => { if (event.persisted) load(); });
    await load();
}, { once: true });

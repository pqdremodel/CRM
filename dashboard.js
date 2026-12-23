function dashboardNode(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
}
document.addEventListener('app:init', async () => {
    const user = await requireAuth();
    if (!user) return;
    const activityRefresh = document.getElementById('recent-activity-refresh');
    const activityStatus = document.getElementById('recent-activity-status');
    const queue = document.getElementById('up-next-tasks');
    const queueRefresh = document.getElementById('up-next-refresh');
    document.getElementById('account-name').textContent = user.getDisplayName();
    document.getElementById('today').textContent = new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'long', day: 'numeric' });
    const list = document.getElementById('project-list');
    let projects = [];
    const personal = startPersonalUpNext(user, () => {
        renderActiveProjects();
        refreshActivity();
    });
    const meetings = startMeetingReminders(user);
    const status = document.getElementById('load-status');
    const errorBox = document.getElementById('load-error');
    const activity = document.getElementById('project-list');
    const retry = document.getElementById('retry');
    function refreshActivity(notice) {
        return loadWorkspaceActivity({userId: user.id, projects, undo: undoTask}, notice);
    }
    async function undoTask(entry, button, oldRow) {
        if (queue.inert || personal.isSaving()) {
            activityStatus.textContent = 'Wait for the current tasks to finish saving or loading, then try again.';
            return;
        }
        const toggle = document.getElementById('recent-activity-toggle');
        const focused = document.activeElement === button;
        const controls = [queueRefresh, activityRefresh, toggle, button];
        queue.inert = true;
        controls.forEach(control => control.disabled = true);
        activityStatus.textContent = 'Reopening task…';
        const changed = 'This task or your latest activity changed. Select Refresh before undoing.';
        try {
            if (!await reopenActivityTask(entry, projects, user.id)) {
                activityStatus.textContent = changed;
                return;
            }
            renderActiveProjects();
            personal.setProjects(projects);
            // Keep the row in place until the refreshed list is ready.
            await refreshActivity(`Reopened “${entry.item_name}”.`);
            oldRow.remove();
        } catch (error) {
            activityStatus.textContent = error?.code === 'PGRST116' ? changed
                : 'Couldn’t undo this task. Check your connection and try again.';
        } finally {
            queue.inert = false;
            controls.forEach(control => control.disabled = false);
            if (focused && document.activeElement === document.body) {
                (button.hidden ? activityRefresh : button).focus({preventScroll:true});
            }
        }
    }
    function renderActiveProjects() {
        const previousWidths = new Map();
        if (window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) {
            for (const link of list.querySelectorAll('.project-item')) {
                previousWidths.set(link.href, link.querySelector('.progress-track span')?.style.width);
            }
        }
        const active = projects.map(project => ({project, overview: projectOverview(project)}))
            .filter(({overview}) => !overview.complete);
        list.replaceChildren();
        for (const {project, overview} of active) {
            const link = dashboardNode('a', undefined, 'project-item');
            globalThis.projectColors?.paint(link, project.id);
            link.href = `project.html?id=${encodeURIComponent(project.id)}`;
            const top = dashboardNode('div', undefined, 'project-top');
            const name = dashboardNode('div');
            name.append(dashboardNode('h3', project.project_name || project.name || 'Untitled project'), dashboardNode('p', [project.client_name, project.location].filter(Boolean).join(' · ') || 'No client details added'));
            const arrow = dashboardNode('span', undefined, 'project-arrow');
            arrow.setAttribute('aria-hidden', 'true');
            top.append(name, arrow);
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
            const previous = previousWidths.get(link.href);
            if (previous && overview.tasks.length && previous !== fill.style.width) {
                fill.animate?.([{width: previous}, {width: fill.style.width}], {duration: 260, easing: 'ease-out'});
            }
        }
        if (!active.length) list.append(dashboardNode('p', projects.length ? 'No active projects. View all projects to revisit completed work, or start a new project.' : 'No projects yet. Create your first project to get started.', 'empty'));
    }
    async function load() {
        if (queue.inert || personal.isSaving()) return;
        queue.inert = true;
        queueRefresh.disabled = true;
        const messagesLoaded = Promise.all([personal.loadMessages(), meetings.refresh()]);
        retry.disabled = true; errorBox.hidden = true; status.textContent = 'Loading your workspace…';
        activity.setAttribute('aria-busy', 'true');
        try {
            // Fetch every page so summaries do not silently stop at Supabase's row limit.
            const loaded = [];
            for (let offset = 0; ; offset += 500) {
                const { data, error } = await supabaseClient.from('clients')
                    .select('id,project_name,name,client_name,location,status,project_steps,sales_steps,production_steps,completion_steps,warranty_steps,phase_assignments,awaiting_consultation,checklist_revision,created_at')
                    .order('created_at', { ascending: false }).order('id', { ascending: true }).range(offset, offset + 499);
                if (error) throw error;
                loaded.push(...data);
                if (data.length < 500) break;
            }
            projects = loaded;
            globalThis.projectColors?.buildDirectory(projects);
            renderActiveProjects();
            personal.setProjects(projects);
            status.textContent = 'Live project overview';
            document.getElementById('refresh-time').textContent = `Updated ${new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
        } catch (error) {
            projects = [];
            console.error('Dashboard load failed:', error);
            status.textContent = 'Workspace unavailable'; errorBox.hidden = false;
            list.replaceChildren(dashboardNode('p', 'Project details are unavailable until the connection is restored.', 'empty'));
            personal.taskError();
        } finally {
            refreshActivity();
            await messagesLoaded;
            queue.inert = false;
            retry.disabled = false;
            queueRefresh.disabled = false;
            activity.setAttribute('aria-busy', 'false');
        }
    }
    retry.addEventListener('click', load);
    queueRefresh.addEventListener('click', load);
    activityRefresh.addEventListener('click', load);
    window.addEventListener('pageshow', event => { if (event.persisted) load(); });
    await load();
    window.crmNavigation?.restore();
}, { once: true });

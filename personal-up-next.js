function assignedReadyTasks(projects, userId, userEmail) {
    const email = userEmail?.trim().toLowerCase();
    return projects.flatMap(project => {
        const {complete, step, index, phase} = projectOverview(project);
        if (complete || !step) return [];
        return step.tasks.filter(task => {
            const {assigned_to} = projectAssignment(project, phase, step, task);
            return !task.completed && assigned_to && (assigned_to === userId || assigned_to.toLowerCase() === email);
        }).map(task => ({ project, task, phase, step, stepNumber: index + 1 }));
    });
}
function unreadConversations(messages, userId) {
    const groups = new Map();
    for (const message of messages) {
        if (message.receiver_id !== userId || message.is_read !== false) continue;
        const key = JSON.stringify([message.sender_id, message.project_id ?? null]);
        const existing = groups.get(key);
        if (!existing) groups.set(key, { latest: message, count: 1 });
        else {
            existing.count++;
            if (message.created_at > existing.latest.created_at) existing.latest = message;
        }
    }
    return [...groups.values()].sort((a,b) => b.latest.created_at.localeCompare(a.latest.created_at));
}
function assignedProjectCard({project, phase, step, stepNumber, tasks}, completeTask) {
    const card = dashboardNode('article', undefined, 'up-next-item assigned-project');
    globalThis.projectColors?.paint(card, project.id);
    const projectUrl = `project.html?id=${encodeURIComponent(project.id)}`;
    const heading = dashboardNode('h4');
    const name = dashboardNode('a', project.project_name || project.name || 'Untitled project', 'up-next-project');
    name.href = projectUrl;
    const count = dashboardNode('span', `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`, 'assigned-count');
    heading.append(name, count);

    const context = [phase.name, `Step ${stepNumber}`, step.title].filter(Boolean).join(' · ');
    const list = dashboardNode('ul');
    const status = dashboardNode('p', '', 'assigned-save-status');
    status.setAttribute('role', 'status');
    for (const task of tasks) {
        const row = dashboardNode('li');
        const targetArea = dashboardNode('label', undefined, 'assigned-check');
        const checkbox = dashboardNode('input');
        checkbox.type = 'checkbox';
        checkbox.setAttribute('aria-label', `Mark ${task.title || 'Untitled task'} complete for ${name.textContent}`);
        checkbox.addEventListener('change', () => {
            if (checkbox.checked) return completeTask({project, phase, step, task, checkbox, card, status});
        });
        targetArea.append(checkbox);
        const link = dashboardNode('a', task.title || 'Untitled task');
        const target = task.id == null ? '' : `&task=${encodeURIComponent(task.id)}`;
        link.href = `${projectUrl}${target}#project-task-list`;
        row.append(targetArea, link);
        list.append(row);
    }
    card.append(heading, dashboardNode('small', context), list, status);
    return card;
}
function startPersonalUpNext(user, onSaved) {
    const tasks = document.getElementById('up-next-tasks');
    const messages = document.getElementById('up-next-messages');
    const refresh = document.getElementById('up-next-refresh');
    const pending = new Set();
    function emptyQueue() {
        tasks.append(dashboardNode('p', 'You’re caught up on tasks in the current steps.', 'up-next-empty'));
    }
    function projectCard(project) {
        const ready = assignedReadyTasks([project], user.id, user.email);
        if (!ready.length) return null;
        return assignedProjectCard({...ready[0], tasks: ready.map(row => row.task)}, completeTask);
    }
    async function collapseSavedTask(card, checkbox, lastInProject) {
        if (document.hidden || !card.animate || !window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return;
        const item = lastInProject ? card : checkbox.closest('li');
        const height = item.offsetHeight;
        // Leave room for the empty-queue message when the last project disappears.
        const end = lastInProject && tasks.children.length === 1 ? 20 : 0;
        const animation = item.animate([
            {height: height + 'px', opacity: 1, overflow: 'hidden'},
            {height: end + 'px', opacity: 0, overflow: 'hidden', paddingBlock: '0px', marginTop: '0px'}
        ], {duration: 200, delay: 80, easing: 'cubic-bezier(.3,0,.2,1)', fill: 'forwards'});
        const finish = () => animation.finish();
        document.addEventListener('visibilitychange', finish, {once: true});
        try { await animation.finished; }
        finally { document.removeEventListener('visibilitychange', finish); }
    }
    async function completeTask({project, phase, step, task, checkbox, card, status}) {
        if (pending.has(project.id)) return;
        pending.add(project.id);
        refresh.disabled = true;
        const inputs = [...card.querySelectorAll('input')];
        const index = inputs.indexOf(checkbox);
        const focused = document.activeElement === checkbox;
        inputs.forEach(input => input.disabled = true);
        status.setAttribute('data-saving', 'true');
        status.textContent = 'Saving…';
        try {
            // Use the stored indexes: Lead can have a shared information step before the visible steps.
            const steps = project[phase.field];
            const next = checklistWithCompletion(steps, phase, steps.indexOf(step), step.tasks.indexOf(task), true);
            await saveChecklistChanges(project, phase.field, {[phase.field]: next});
            // Cancelling a visual transition must never undo a successful save.
            await collapseSavedTask(card, checkbox, inputs.length === 1).catch(() => {});
        } catch (error) {
            status.setAttribute('data-saving', 'false');
            checkbox.checked = false;
            inputs.forEach(input => input.disabled = false);
            status.textContent = error?.code === 'PGRST116'
                ? 'This project changed. Select Refresh to see the latest tasks.'
                : 'Couldn’t save this task. Check your connection and try again.';
            if (focused) checkbox.focus({preventScroll: true});
            return;
        } finally {
            pending.delete(project.id);
            refresh.disabled = pending.size > 0;
        }

        const updated = projectCard(project);
        const neighbor = card.nextElementSibling || card.previousElementSibling;
        if (updated) card.replaceWith(updated);
        else card.remove();
        if (!tasks.children.length) emptyQueue();
        if (focused && document.activeElement === document.body) {
            const remaining = updated?.querySelectorAll('input');
            (remaining?.[index] || remaining?.[index - 1] || neighbor?.querySelector('input') || refresh).focus({preventScroll:true});
        }
        onSaved?.();
    }
    function taskError() { tasks.replaceChildren(dashboardNode('p', 'Assigned tasks couldn’t be loaded. Refresh to try again.', 'up-next-empty')); }
    function setProjects(projects) {
        tasks.replaceChildren();
        for (const project of projects) {
            const card = projectCard(project);
            if (card) tasks.append(card);
        }
        if (!tasks.children.length) emptyQueue();
    }
    async function loadMessages() {
        if (!messages.children.length) messages.append(dashboardNode('p', 'Loading unread messages…', 'up-next-empty'));
        try {
            const unread = [];
            for (let start=0; ;start+=500) {
                const {data,error} = await supabaseClient.from('messages')
                    .select('id,sender_id,receiver_id,content,attachment_name,is_read,created_at,project_id')
                    .eq('receiver_id',user.id).eq('is_read',false)
                    .order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+499);
                if(error) throw error;
                unread.push(...data); if(data.length<500) break;
            }
            const groups = unreadConversations(unread,user.id);
            const names = new Map();
            if(groups.length) {
                const {data} = await supabaseClient.from('profiles').select('id,first_name,last_name,email').in('id',groups.map(group=>group.latest.sender_id));
                for(const profile of data || []) names.set(profile.id, [profile.first_name,profile.last_name].filter(Boolean).join(' ') || profile.email || 'Team member');
            }
            messages.replaceChildren();
            for(const {latest,count} of groups) {
                const item=dashboardNode('a',undefined,'up-next-item up-next-message');
                globalThis.projectColors?.paint(item, latest.project_id);
                item.href=`messages.html?user=${encodeURIComponent(latest.sender_id)}`;
                const sender = names.get(latest.sender_id) || 'Team member';
                if (latest.project_id) {
                    item.href += '&message=' + encodeURIComponent(latest.id);
                    const project = dashboardNode('span', 'Project', 'up-next-project');
                    globalThis.projectColors?.label(project, latest.project_id);
                    item.append(project, dashboardNode('strong', sender, 'up-next-sender'));
                } else item.append(dashboardNode('span', sender, 'up-next-project'));
                item.append(
                    dashboardNode('span',`${count} unread`,'up-next-unread'),
                    dashboardNode('p',latest.content || latest.attachment_name || 'Attachment','up-next-preview'),
                    dashboardNode('small','Open conversation →'));
                messages.append(item);
            }
            let demoUnreadCount=0;
            try {
                for(const demo of await loadDemoConversations()) {
                    const unread=unreadDemoMessages(demo,user.id);
                    if(!unread.length) continue;
                    demoUnreadCount++;
                    const latest=unread.at(-1);
                    const item=dashboardNode('a',undefined,'up-next-item up-next-message');
                    globalThis.projectColors?.paint(item, demo.id);
                    item.href='messages.html?demo='+encodeURIComponent(demo.id);
                    item.append(dashboardNode('span',demo.project.replace(/^DEMO\s*[—–-]\s*/i,''),'up-next-project'),
                        dashboardNode('strong',demo.name.replace(/^Demo(?: Client)?\s*[—–-]\s*/i,''),'up-next-sender'),
                        dashboardNode('span',unread.length+' unread','up-next-unread'),
                        dashboardNode('p',latest.detail.replace(/^\[DEMO\]\s*/,''),'up-next-preview'),
                        dashboardNode('small','Demo · Open →'));
                    messages.append(item);
                }
            } catch(error) {
                console.error('Demo unread messages unavailable:',error);
                messages.append(dashboardNode('p','Demo conversations couldn’t be loaded.','up-next-empty'));
                demoUnreadCount++;
            }
            if(!groups.length && !demoUnreadCount) messages.append(dashboardNode('p','You’re caught up on messages.','up-next-empty'));
        } catch(error) {
            console.error('Unread messages load failed:',error);
            messages.replaceChildren(dashboardNode('p','Unread messages couldn’t be loaded. Refresh to try again.','up-next-empty'));
        }
    }
    window.addEventListener('pageshow',event=>{ if(event.persisted) loadMessages(); });
    return {setProjects,taskError,loadMessages,isSaving: () => pending.size > 0};
}

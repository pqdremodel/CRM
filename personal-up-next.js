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
        const existing = groups.get(message.sender_id);
        if (!existing) groups.set(message.sender_id, { latest: message, count: 1 });
        else {
            existing.count++;
            if (message.created_at > existing.latest.created_at) existing.latest = message;
        }
    }
    return [...groups.values()].sort((a,b) => b.latest.created_at.localeCompare(a.latest.created_at));
}
function assignedProjectCard({project, phase, step, stepNumber, tasks}) {
    const card = dashboardNode('article', undefined, 'up-next-item assigned-project');
    const projectUrl = `project.html?id=${encodeURIComponent(project.id)}`;
    const heading = dashboardNode('h4');
    const name = dashboardNode('a', project.project_name || project.name || 'Untitled project', 'up-next-project');
    name.href = projectUrl;
    const count = dashboardNode('span', `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`, 'assigned-count');
    heading.append(name, count);

    const context = [phase.name, `Step ${stepNumber}`, step.title].filter(Boolean).join(' · ');
    const list = dashboardNode('ul');
    for (const task of tasks) {
        const row = dashboardNode('li');
        const link = dashboardNode('a', task.title || 'Untitled task');
        const target = task.id == null ? '' : `&task=${encodeURIComponent(task.id)}`;
        link.href = `${projectUrl}${target}#project-task-list`;
        row.append(link);
        list.append(row);
    }
    card.append(heading, dashboardNode('small', context), list);
    return card;
}
function startPersonalUpNext(user) {
    const tasks = document.getElementById('up-next-tasks');
    const messages = document.getElementById('up-next-messages');
    function taskError() { tasks.replaceChildren(dashboardNode('p', 'Assigned tasks couldn’t be loaded. Refresh to try again.', 'up-next-empty')); }
    function setProjects(projects) {
        tasks.replaceChildren();
        const groups = new Map();
        for (const {project, task, phase, step, stepNumber} of assignedReadyTasks(projects, user.id, user.email)) {
            if (!groups.has(project.id)) groups.set(project.id, {project, phase, step, stepNumber, tasks: []});
            groups.get(project.id).tasks.push(task);
        }
        for (const group of groups.values()) tasks.append(assignedProjectCard(group));
        if (!groups.size) tasks.append(dashboardNode('p', 'You’re caught up on tasks in the current steps.', 'up-next-empty'));
    }
    async function loadMessages() {
        messages.replaceChildren(dashboardNode('p', 'Loading unread messages…', 'up-next-empty'));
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
                item.href=`messages.html?user=${encodeURIComponent(latest.sender_id)}`;
                item.append(dashboardNode('span',names.get(latest.sender_id)||'Team member','up-next-project'),
                    dashboardNode('span',`${count} unread message${count===1?'':'s'}`,'up-next-unread'),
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
    return {setProjects,taskError,loadMessages};
}

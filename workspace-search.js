// Keep the directory in memory only for the lifetime of an open search.
// Messages stay on the server until a participant searches for a specific term.
const workspaceSearch = (() => {
    const projectFields = 'id,name,project_name,client_name,client_id,location,address,awaiting_consultation,contact:crm_contacts!client_id(name)';
    const projectName = p => p.project_name || p.name || 'Untitled project';
    const join = (...parts) => parts.filter(Boolean).join(' · ');
    const projectUrl = id => 'project.html?id=' + encodeURIComponent(id);
    const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    function address(p) {
        if (p.location) return p.location;
        try {
            const a = typeof p.address === 'string' ? JSON.parse(p.address) : p.address;
            return [a.street,a.unit,a.city,a.state,a.zip].filter(Boolean).join(', ');
        } catch { return typeof p.address === 'string' ? p.address : ''; }
    }

    async function rows(table, fields, filter = q => q) {
        const all = [];
        const size = 200;
        for (let offset = 0; ; offset += size) {
            const q = filter(supabaseClient.from(table).select(fields)).order('id', {ascending:true});
            const {data, error} = await (q.range ? q.range(offset, offset + size - 1) : q);
            if (error) throw error;
            all.push(...data);
            if (!q.range || data.length < size) return all;
        }
    }
    async function projects() {
        const list = await rows('clients', projectFields);
        for (const job of list) job.client_name = job.contact?.name || job.client_name;
        return list.sort((a,b) => projectName(a).localeCompare(projectName(b)));
    }
    async function directory() {
        const sources = {
            projects: projects(),
            clients: rows('client_contacts', '*'),
            tasks: rows('clients', 'id,' + procedurePhases.map(p => p.field).join(',')),
            leads: rows('leads','id,name,phone,email,service_type,address', q => q.is('workspace_job_id', null).is('converted_project_id', null)),
            meetings: rows('events', 'id,title,project_id,start_time')
        };
        const errors = [];
        const result = {errors};
        await Promise.all(Object.entries(sources).map(async ([name, promise]) => {
            try { result[name] = await promise; }
            catch { result[name] = []; errors.push(name); }
        }));
        if (errors.includes('projects')) errors.push('tasks');
        return result;
    }

    function find(data, term) {
        const words = normalize(term).trim().split(/\s+/);
        const matches = (...fields) => {
            const text = normalize(join(...fields));
            return words.every(word => text.includes(word));
        };
        const groups = {Projects:[], Clients:[], Leads:[], Tasks:[], Meetings:[]};
        const jobs = new Map(data.projects.map(p => [p.id, p]));
        const contacts = new Map(data.clients.map(c => [c.id,c]));
        const phone = term.replace(/\D/g,'');
        const contactMatch = c => matches(c.name,c.phone,c.email,c.home_address) ||
            (phone.length >= 3 && /^[+\d(). -]+$/.test(term) && String(c.phone).replace(/\D/g,'').includes(phone));
        for (const p of jobs.values()) {
            const name = projectName(p), href = projectUrl(p.id);
            const client = contacts.get(p.client_id) || {name:p.client_name};
            if (matches(name,address(p)) || (!client.id && contactMatch(client))) {
                groups[p.awaiting_consultation ? 'Leads' : 'Projects'].push({title:name,detail:join(client.name,address(p)),href});
            }
        }
        for (const client of contacts.values()) {
            if (contactMatch(client)) groups.Clients.push({
                title:client.name,detail:join(crmDisplay.phone(client.phone),client.email,client.home_address),
                href:'contacts.html?id=' + encodeURIComponent(client.id)
            });
        }
        for (const lead of data.leads) {
            if (contactMatch(lead) || matches(lead.service_type,address(lead))) {
                groups.Leads.push({title:lead.name,detail:join(lead.service_type,address(lead),crmDisplay.phone(lead.phone),lead.email),
                    href:'lead-details.html?id=' + encodeURIComponent(lead.id)});
            }
        }
        for (const snapshot of data.tasks) {
            const project = jobs.get(snapshot.id);
            if (!project) continue;
            for (const phase of procedurePhases) {
                for (const step of Array.isArray(snapshot[phase.field]) ? snapshot[phase.field] : []) {
                    for (const task of Array.isArray(step?.tasks) ? step.tasks : []) {
                        if (!task?.id || !matches(task.title,task.assigned_name,task.description,step.title)) continue;
                        groups.Tasks.push({title:task.title,detail:join(projectName(project),phase.name,step.title,task.completed && 'Completed'),
                            href:projectUrl(project.id) + '&task=' + encodeURIComponent(task.id) + '#project-task-list'});
                    }
                }
            }
        }
        for (const event of data.meetings) {
            const project = jobs.get(event.project_id);
            if (matches(event.title)) groups.Meetings.push({title:event.title,
                detail:join(project && projectName(project),crmDisplay.timestamp(event.start_time,false)),
                href:'meeting.html?id=' + encodeURIComponent(event.id)});
        }
        return groups;
    }

    async function messages(user, term, signal) {
        if (!user || !term.trim()) return [];
        const pattern = '%' + term.replace(/[\\%_]/g, char => '\\' + char) + '%';
        const result = [];
        for (let offset=0; ; offset+=100) {
            const q = supabaseClient.from('messages').select('id,content,created_at,project_id,sender_id,receiver_id')
                .or('sender_id.eq.' + user + ',receiver_id.eq.' + user)
                .ilike('content',pattern).order('created_at',{ascending:false}).order('id',{ascending:false})
                .range(offset,offset+99);
            const {data,error} = await (q.abortSignal ? q.abortSignal(signal) : q);
            if (error) throw error;
            for (const row of data) {
                if (row.sender_id === user || row.receiver_id === user) result.push(row);
            }
            if (data.length < 100 || signal.aborted) return result;
        }
    }
    return {projects,projectName,projectUrl,address,normalize,join,directory,find,messages,rows};
})();

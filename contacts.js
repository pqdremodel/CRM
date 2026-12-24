// Project addresses and copied client names are historical project data.
const clientRecords = (() => {
    function matches(person, term) {
        const query = workspaceSearch.normalize(term.trim());
        const values = [person.name, person.email, person.phone, person.home_address];
        const text = workspaceSearch.normalize(values.filter(Boolean).join(' '));
        const digits = query.replace(/\D/g, '');
        return query.split(/\s+/).every(word => text.includes(word)) ||
            (!!digits && /^[\d()+ .-]+$/.test(query) && String(person.phone || '').replace(/\D/g,'').includes(digits));
    }
    function group(projects) {
        const clients = new Map();
        for (const project of projects) {
            if (!project.client_id) continue;
            if (!clients.has(project.client_id)) clients.set(project.client_id, {ongoing:[], previous:[], leads:[]});
            const kind = project.awaiting_consultation ? 'leads' : projectOverview(project).complete ? 'previous' : 'ongoing';
            clients.get(project.client_id)[kind].push(project);
        }
        return clients;
    }
    // Shared contact details are hints for review, never links between people.
    function duplicateIds(people) {
        const seen = new Map(), duplicates = new Set();
        for (const person of people) {
            const phone = (person.phone || '').replace(/\D/g,'').replace(/^1(?=\d{10}$)/,'');
            const email = (person.email || '').trim().toLowerCase();
            for (const key of [email && 'email:'+email, phone.length >= 10 && 'phone:'+phone]) {
                if (!key) continue;
                if (seen.has(key)) {
                    duplicates.add(seen.get(key));
                    duplicates.add(person.id);
                }
                seen.set(key,person.id);
            }
        }
        return duplicates;
    }
    function nameParts(name) {
        const [first, ...rest] = name.trim().split(/\s+/);
        return [first, rest.join(' ')];
    }
    return {matches, group, nameParts, duplicateIds};
})();

document.addEventListener('app:init', async () => {
    const user = await requireAuth();
    if (!user) return;
    const $ = id => document.getElementById(id);
    const id = new URLSearchParams(location.search).get('id');
    const status = $(id ? 'contact-detail-status' : 'contacts-status');
    const refresh = $(id ? 'contact-refresh' : 'directory-refresh');
    const historyFilter = $('contact-history');
    const search = $('contact-search'), sort = $('contact-sort');
    const form = $('contact-form'), save = $('contact-save'), edit = $('contact-edit');
    const dialog = $('contact-dialog');
    const {rows, join, projectName, projectUrl, address} = workspaceSearch;
    const {matches, group, nameParts} = clientRecords;
    const node = (tag, text, style) => {
        const el = document.createElement(tag);
        if (text != null) el.textContent = text;
        if (style) el.className = style;
        return el;
    };
    const link = (title, href) => {
        const el = node('a',title);
        el.href = href;
        return el;
    };
    $('profile-email').textContent = user.getDisplayName();
    crmDisplay.setAvatar($('profile-avatar'),user.getDisplayName(),user.profile?.avatar_url);
    $('contact-toolbar').hidden = !!id;
    $('contacts-back').parentNode.hidden = !id;
    $('contact-detail-status').hidden = !id;
    if (id) {
        $('contacts-title').textContent = 'Client Details';
        document.title = 'Client Details · PQD Remodels';
    }

    let duplicates = new Set(), people = [], legacy = [], projects = new Map(), current, warning = '', loaded = false;
    // A client can span several projects, so the directory uses a neutral badge.
    function contactCard(person, href) {
        const row = node('li',null,'contact-row');
        const title = link('',href);
        title.className = 'contact-open';
        const badge = node('span',crmDisplay.initials(person.name || ''),'contact-badge');
        badge.setAttribute('aria-hidden','true');
        if (!badge.textContent) badge.append(node('i',null,'fa-regular fa-user'));
        const chevron = node('i',null,'fa-solid fa-chevron-right');
        chevron.setAttribute('aria-hidden','true');
        const name = node('span',person.name || 'View lead');
        if (duplicates.has(person.id)) name.append(node('small','Shared phone or email · Review'));
        title.append(badge,name,chevron);
        const lines = node('div',null,'contact-lines');
        for (const [kind, symbol] of [['phone','phone'],['email','envelope'],['home_address','location-dot']]) {
            if (kind === 'home_address' && !(kind in person)) continue;
            const value = kind === 'home_address'
                ? node('span',person.home_address || 'No home address provided','home-address')
                : crmDisplay.contactLink(kind,person[kind]);
            const icon = node('i',null,'fa-solid fa-'+symbol);
            icon.setAttribute('aria-hidden','true');
            value.prepend(icon);
            lines.append(value);
        }
        row.append(title,lines);
        return row;
    }
    const updateToolbar = !id && directoryToolbar(search, sort, [historyFilter], () => {
        if (loaded) renderDirectory();
    });
    function renderDirectory() {
        const filtering = updateToolbar();
        const kind = historyFilter.value;
        const filtered = people.filter(person => (!kind || projects.get(person.id)?.[kind]?.length) &&
            matches(person,search.value));
        const older = !kind || kind === 'unlinked' ? legacy.filter(person => matches(person,search.value)) : [];
        const count = person => projects.get(person.id)?.ongoing.length || 0;
        function compare(a,b) {
            const alpha = a.name.localeCompare(b.name, 'en', {sensitivity:'base'});
            if (sort.value === 'active') return count(b) - count(a) || alpha;
            return sort.value === 'za' ? -alpha : alpha;
        }
        const list = $('contact-rows');
        list.replaceChildren();
        for (const person of filtered.sort(compare)) {
            const related = projects.get(person.id);
            const row = contactCard(person,'contacts.html?id='+encodeURIComponent(person.id));
            const totals = node('div',null,'contact-totals');
            for (const [key,label] of [['ongoing','Ongoing'],['previous','Previous']]) {
                const amount = projectsAvailable ? related?.[key].length || 0 : '—';
                const count = node('span',label+' ');
                count.append(node('strong',amount));
                totals.append(count);
            }
            row.append(totals);
            list.append(row);
        }
        $('unlinked').hidden = !older.length;
        $('legacy-rows').replaceChildren();
        for (const person of older.sort(compare)) {
            $('legacy-rows').append(contactCard(person,'lead-details.html?id='+encodeURIComponent(person.id)));
        }
        const result = filtered.length || older.length
            ? filtered.length + (filtered.length === 1 ? ' client' : ' clients') +
                (older.length ? ' · ' + older.length + ' unlinked ' + (older.length === 1 ? 'lead' : 'leads') : '')
            : warning ? '' : filtering ? 'No matches. Select Reset to clear the search and filters.' : 'No clients yet. Create a lead to add a client.';
        status.textContent = join(warning,result);
        $('contact-directory').hidden = false;
    }

    function renderContact(person) {
        current = person;
        document.title = person.name + ' · PQD Remodels';
        $('contact-name').textContent = person.name;
        const info = $('contact-info');
        info.replaceChildren();
        for (const [label,value] of [['Phone',crmDisplay.contactLink('phone',person.phone)],
            ['Email',crmDisplay.contactLink('email',person.email)],
            ['Home address',node('span','home_address' in person ? person.home_address || 'Not provided' : 'Unavailable in this workspace')]]) {
            const pair = node('div'), detail = node('dd');
            detail.append(value);
            pair.append(node('dt',label),detail);
            info.append(pair);
        }
        $('contact-details').hidden = false;
    }

    function projectRow(job,kind) {
        const overview = projectOverview(job);
        const row = node('li'), card = link('',projectUrl(job.id));
        projectColors.paint(card,job.id);
        card.className = 'client-job';
        const details = node('div');
        details.append(node('strong',projectName(job)),node('span',join(job.type || 'Type not set',address(job) || 'Project address not set')));
        if (kind === 'previous') {
            const finished = job.completed_at || job.completion_date;
            details.append(node('span',join(job.status,finished && crmDisplay.date(finished))));
        } else {
            const owner = overview.owner.assigned_to ? 'Assigned to ' + assignmentLabel(overview.owner) : 'Unassigned';
            details.append(node('span',join(overview.phase.name,overview.step?.title,owner)));
            if (overview.tasks.length) {
                const progress = node('progress');
                progress.max = overview.tasks.length;
                progress.value = overview.done;
                progress.setAttribute('aria-label',overview.phase.name+' progress');
                const line = node('div',null,'contact-progress');
                line.append(progress,node('span',overview.percent+'%'));
                details.append(line);
            } else details.append(node('span','No tasks in this phase'));
        }
        const arrow = node('i',null,'fa-solid fa-chevron-right');
        arrow.setAttribute('aria-hidden','true');
        card.append(details,arrow);
        row.append(card);
        return row;
    }

    function renderProjects(jobs) {
        const host = $('client-relationships');
        host.replaceChildren();
        const related = group(jobs).get(id);
        for (const [kind,label] of [['ongoing','Ongoing projects'],['previous','Previous projects'],['leads','Associated leads']]) {
            const records = related?.[kind] || [];
            const section = node('section');
            section.append(node('h2',label + ' (' + records.length + ')'));
            if (records.length) {
                const list = node('ul');
                for (const job of records) list.append(projectRow(job,kind));
                section.append(list);
            } else section.append(node('p','No ' + label.toLowerCase() + '.'));
            host.append(section);
        }
    }

    let projectsAvailable = false;
    async function load() {
        if (refresh.disabled || dialog.open) return;
        refresh.disabled = edit.disabled = true;
        status.textContent = loaded ? 'Refreshing…' : id ? 'Loading client…' : 'Loading clients…';
        try {
            if (id) {
                const [contact,jobs] = await Promise.all([
                    supabaseClient.from('client_contacts').select('*').eq('id',id).single(),
                    rows('clients','*',q=>q.eq('client_id',id)).catch(()=>null),
                    projectColors.load(true)
                ]);
                if (contact.error || !contact.data) throw contact.error || new Error();
                renderContact(contact.data);
                if (jobs) {
                    renderProjects(jobs.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)));
                    status.textContent = '';
                } else {
                    $('client-relationships').replaceChildren();
                    status.textContent = 'Couldn’t load projects and leads. Select Refresh to retry.';
                }
            } else {
                const [contacts,jobs,older] = await Promise.all([
                    rows('client_contacts','*'),
                    rows('clients','id,client_id,status,awaiting_consultation').catch(()=>null),
                    rows('leads','id,name,email,phone', q=>q.is('workspace_job_id',null).is('converted_project_id',null)).catch(()=>null)
                ]);
                people = contacts;
                duplicates = clientRecords.duplicateIds(contacts);
                legacy = older || [];
                projectsAvailable = !!jobs;
                for (const option of historyFilter.options) {
                    option.disabled = option.value === 'unlinked' ? !older : !!option.value && !jobs;
                }
                sort.querySelector('[value="active"]').disabled = !jobs;
                projects = group(jobs || []);
                warning = join(!jobs && 'Project totals unavailable. Select Refresh to retry.',
                    !older && 'Older leads unavailable. Select Refresh to retry.');
                renderDirectory();
            }
            loaded = true;
            window.crmNavigation?.restore();
        } catch {
            warning = loaded ? 'Refresh failed. Showing previous results. Select Refresh to retry.' :
                'Couldn’t open ' + (id ? 'this client' : 'clients') + '. Check your access and connection, then select Refresh.';
            status.textContent = warning;
        } finally {
            refresh.disabled = false;
            edit.disabled = !current;
            if (!id) {
                for (const key of ['search','filter','sort']) $('directory-'+key).disabled = !loaded;
            }
        }
    }

    const editor = leadDialog(dialog,edit,closeEditor,()=>save.disabled,undefined,'Discard unsaved client changes?');
    function closeEditor() {
        editor.close();
        window.crmNavigation?.focus('contact',false);
    }
    edit.onclick = () => {
        const [first,last] = nameParts(current.name);
        $('contact-first').value = first;
        $('contact-last').value = last;
        $('contact-phone').value = current.phone || '';
        $('contact-email').value = current.email || '';
        $('contact-home').value = current.home_address || '';
        $('contact-home').disabled = !('home_address' in current);
        $('address-help').textContent = $('contact-home').disabled ? 'Home address storage is unavailable in this workspace.' :
            'Changing this address leaves project addresses unchanged.';
        $('contact-error').textContent = '';
        window.crmNavigation?.focus('contact',true);
        editor.open();
    };
    form.onsubmit = async event => {
        event.preventDefault();
        if (save.disabled || !current) return;
        const first = $('contact-first').value.trim(), last = $('contact-last').value.trim();
        const errorBox = $('contact-error');
        if (!first) {
            errorBox.textContent = 'Enter a first name.';
            $('contact-first').focus();
            return;
        }
        const [oldFirst,oldLast] = nameParts(current.name);
        const changes = {};
        if (first !== oldFirst || last !== oldLast) changes.name = [first,last].filter(Boolean).join(' ');
        for (const [field,key] of [['phone','phone'],['email','email'],['home_address','home']]) {
            const input = $('contact-'+key);
            if (input.disabled || input.value === (current[field] || '')) continue;
            const value = input.value.trim();
            if (value !== (current[field] || '').trim()) changes[field] = value || null;
        }
        if (!Object.keys(changes).length) return closeEditor();
        const inputs = [...form.querySelectorAll('input,textarea,button')].filter(el=>!el.disabled);
        inputs.forEach(el=>el.disabled=true);
        errorBox.textContent = '';
        save.textContent = 'Saving…';
        try {
            let request = supabaseClient.from('client_contacts').update(changes).eq('id',id);
            for (const field of Object.keys(changes)) {
                request = current[field] == null ? request.is(field,null) : request.eq(field,current[field]);
            }
            const {data,error} = await request.select('*').single();
            if (error || !data) throw error || new Error();
            renderContact(data);
            closeEditor();
            status.textContent = 'Client saved.';
        } catch (error) {
            errorBox.textContent = error?.code === '42501' ? 'Your account cannot edit this client.' :
                error?.code === 'PGRST116' ? 'The record changed or you don’t have edit access. Check your changes before refreshing.' :
                'Couldn’t save this client. Check your connection and retry.';
            errorBox.scrollIntoView({block:'nearest'});
        } finally {
            inputs.forEach(el=>el.disabled=false);
            save.textContent = 'Save changes';
        }
    };
    refresh.onclick = load;
    $('contact-add').onclick = () => location.assign('leads.html?create=1');
    window.addEventListener('pageshow',event=>{ if (event.persisted) load(); });
    await load();
});

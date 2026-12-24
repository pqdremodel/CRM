// Each directory keeps the existing record routes and permission-scoped reads.
async function directoryRows(table, fields, restrict) {
    const records = [];
    for (let start = 0; ; start += 500) {
        const query = restrict(supabaseClient.from(table).select(fields))
            .order('created_at', { ascending: false }).order('id');
        const { data, error } = await (query.range ? query.range(start, start + 499) : query);
        if (error) throw error;
        records.push(...data);
        if (!query.range || data.length < 500) return records;
    }
}

function legacyStepTitle(record) {
    const steps = Array.isArray(record.lead_steps) ? record.lead_steps : [];
    const step = steps.find(s => !s.advanced || s.tasks?.some(t => !t.completed)) || steps.at(-1);
    return step?.title || 'Intake';
}

// Each search operates on the complete loaded directory before pagination.
function directoryMatches(row, query) {
    const {record} = row;
    const text = workspaceSearch.normalize(workspaceSearch.join(row.name, row.client,
        workspaceSearch.address(record), record.email, record.phone, row.phase, row.step));
    return workspaceSearch.normalize(query).trim().split(/\s+/).every(word => text.includes(word));
}

function directoryToolbar(search, sort, filters, onChange) {
    const get = id => document.getElementById('directory-' + id);
    const reset = get('reset');
    const panels = [['search','searching'], ['filter','filters'], ['sort','sorting']];
    const setOpen = (key, panel, open) => {
        panel.hidden = !open;
        get(key).setAttribute('aria-expanded',String(open));
    };
    for (const [key, panelId] of panels) {
        const button = get(key), panel = get(panelId);
        button.addEventListener('click', () => {
            const open = panel.hidden;
            if (key !== 'search') {
                for (const [other, id] of panels.slice(1)) setOpen(other, get(id), false);
            }
            setOpen(key, panel, open);
            if (open) panel.querySelector('input,select').focus();
            else if (key === 'search' && search.value) {
                search.value = '';
                onChange();
            }
        });
        panel.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            button.click();
            button.focus();
        });
    }
    search.addEventListener('input', onChange);
    for (const field of [...filters, sort]) field.addEventListener('change', onChange);
    reset.onclick = () => {
        search.value = '';
        for (const field of [...filters, sort]) field.selectedIndex = 0;
        onChange();
        (get('searching').hidden ? get('filter') : search).focus();
    };
    return () => {
        const count = filters.filter(field => field.value).length;
        get('count').textContent = count ? String(count) : '';
        const filterLabel = count ? 'Filter · ' + count + ' active' : 'Filter';
        get('filter').setAttribute('aria-label', filterLabel);
        get('filter').title = filterLabel;
        get('sort').classList.toggle('directory-selected',sort.selectedIndex > 0);
        reset.hidden = !count && !search.value && sort.selectedIndex <= 0;
        return count > 0 || !!search.value.trim();
    };
}

function startDirectory(load, render) {
    const get = id => document.getElementById('directory-' + id);
    const refresh = get('refresh'), status = get('status'), search = get('query');
    const sort = get('order'), phase = get('phase'), step = get('step');
    const isLeads = !!document.getElementById('leads-body');
    const updateToolbar = directoryToolbar(search,sort,[phase,step],() => apply());
    let groups = [];
    let warning = '';
    document.addEventListener('pointerdown', event => {
        const menu = document.querySelector('.record-actions[open]');
        if (menu && !menu.contains(event.target)) menu.open = false;
    });
    const names = new Intl.Collator(undefined, {numeric:true, sensitivity:'base'});
    const compare = {
        newest: (a,b) => b.date - a.date,
        oldest: (a,b) => a.date - b.date,
        name: (a,b) => names.compare(a.name,b.name),
        client: (a,b) => names.compare(a.client,b.client),
        progress: (a,b) => b.progress - a.progress
    };
    function describe(record, legacy) {
        // Prefer current contact details without updating the historical project copy.
        if (record.contact?.name) record = {...record, client_name:record.contact.name};
        const overview = legacy ? null : projectOverview(record);
        return {record, date: Date.parse(record.created_at) || 0,
            name:record.project_name || record.name || '', client:record.client_name || record.name || '',
            phase:legacy ? record.status || 'No status' : overview.complete ? record.status : overview.phase.name,
            step:legacy ? legacyStepTitle(record) : overview.step?.title || 'No procedure assigned', progress:overview?.percent || 0};
    }
    function populate(select, key) {
        const saved = select.value;
        const choices = Array.from(new Set(groups.flat().map(row => row[key]))).sort(names.compare);
        select.replaceChildren(new Option('All',''), ...choices.map(v => new Option(v,v)));
        if (choices.includes(saved)) select.value = saved;
    }
    function apply(firstPage = true, feedback = '') {
        const result = groups.map(rows => rows.filter(row =>
            (!phase.value || row.phase === phase.value) && (!step.value || row.step === step.value) &&
            (!search.value || directoryMatches(row, search.value)))
            .sort(compare[sort.value]).map(row => row.record));
        const total = result.reduce((n, rows) => n + rows.length, 0);
        const filtered = updateToolbar();
        render(result, firstPage, filtered, !!warning);
        status.textContent = warning + feedback + (warning && !total ? '' : filtered && !total ? 'No matches. Select Reset to clear the search and filters.' :
            total + (isLeads ? (total === 1 ? ' lead' : ' leads') : (total === 1 ? ' project' : ' projects')));
    }
    async function refreshList(initial = false) {
        if (refresh.disabled) return;
        refresh.disabled = true;
        status.textContent = initial ? 'Loading…' : 'Refreshing…';
        try {
            globalThis.projectColors?.load(!initial);
            const results = await Promise.allSettled(load());
            if (results.every(result => result.status === 'rejected')) throw results[0].reason;
            const partial = results.some(result => result.status === 'rejected');
            groups = results.map((result,i) => result.status === 'fulfilled'
                ? result.value.map(record => describe(record,isLeads && i === 0))
                : groups[i] || []);
            warning = partial ? 'Some leads could not be updated. Select Refresh to retry. ' : '';
            populate(phase,'phase');
            populate(step,'step');
            apply(false, initial || partial ? '' : 'Refreshed · ');
        } catch (error) {
            console.error('Directory unavailable',error);
            warning = (groups.length ? 'Showing previous results. ' : '') +
                'Couldn’t load records. Check your connection and select Refresh to retry. ';
            status.textContent = warning;
            const list = document.getElementById('consultation-lead-list');
            if (list && !groups.length) list.replaceChildren();
        } finally {
            refresh.disabled = false;
            for (const button of [get('search'), get('filter'), get('sort')]) button.disabled = !groups.length;
        }
    }
    refresh.onclick = () => refreshList();
    return refreshList(true);
}

// Keep destructive actions separate from opening a record.
function recordActions(cell, table, record) {
    const name = record.project_name || record.name || (table === 'leads' ? 'this lead' : 'this project');
    const menu = document.createElement('details');
    menu.className = 'record-actions';
    menu.name = 'record-actions';
    const handle = document.createElement('summary');
    handle.setAttribute('aria-label','Actions for ' + name);
    handle.title = 'Actions for ' + name;
    handle.textContent = '•••';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = table === 'leads' ? 'Delete lead' : 'Delete project';
    menu.append(handle,remove);
    cell.append(menu);
    menu.addEventListener('keydown',event => {
        if (event.key === 'Escape') { menu.open = false; handle.focus(); }
    });
    menu.addEventListener('focusout',event => {
        if (event.relatedTarget && !menu.contains(event.relatedTarget) && !remove.disabled) menu.open = false;
    });
    remove.onclick = async () => {
        const refresh = document.getElementById('directory-refresh');
        if (refresh.disabled) return;
        const warning = table === 'leads' ? 'This removes the lead record and cannot be undone.'
            : 'This permanently deletes the project and its history. This cannot be undone.';
        if (!window.confirm('Delete ' + name + '?\n\n' + warning)) return;
        remove.disabled = refresh.disabled = true;
        remove.textContent = 'Deleting…';
        try {
            const {error} = await supabaseClient.from(table).delete().eq('id',record.id);
            if (error) throw error;
            refresh.disabled = false;
            refresh.focus();
            refresh.click();
        } catch (error) {
            document.getElementById('directory-status').textContent = 'Couldn’t delete ' + name + '. Check access and retry.';
            refresh.disabled = remove.disabled = false;
            remove.textContent = 'Retry deletion';
            menu.open = true;
            remove.focus();
        }
    };
}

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

function startDirectory(load, render) {
    const get = id => document.getElementById('directory-' + id);
    const refresh = get('refresh'), status = get('status'), filters = get('filters');
    const sort = get('order'), phase = get('phase'), step = get('step');
    const isLeads = !!document.getElementById('leads-body');
    const reset = get('reset');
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
        const overview = legacy ? null : projectOverview(record);
        const current = legacy ? record.lead_steps?.find(s => !s.advanced || s.tasks?.some(t => !t.completed)) || record.lead_steps?.at(-1) : overview.step;
        return {record, date: Date.parse(record.created_at) || 0,
            name:record.project_name || record.name || '', client:record.client_name || record.name || '',
            phase:legacy ? record.status || 'No status' : overview.complete ? record.status : overview.phase.name,
            step:current?.title || (legacy ? 'Intake' : 'No procedure assigned'), progress:overview?.percent || 0};
    }
    function populate(select, key) {
        const saved = select.value;
        const choices = Array.from(new Set(groups.flat().map(row => row[key]))).sort(names.compare);
        select.replaceChildren(new Option('All',''), ...choices.map(v => new Option(v,v)));
        if (choices.includes(saved)) select.value = saved;
    }
    function apply(firstPage = true, feedback = '') {
        const result = groups.map(rows => rows.filter(row =>
            (!phase.value || row.phase === phase.value) && (!step.value || row.step === step.value))
            .sort(compare[sort.value]).map(row => row.record));
        const total = result.reduce((n, rows) => n + rows.length, 0);
        const count = Number(!!phase.value) + Number(!!step.value);
        get('count').textContent = count ? ' (' + count + ')' : '';
        get('sort').classList.toggle('directory-selected',sort.value !== 'newest');
        reset.hidden = !count && sort.value === 'newest';
        render(result, firstPage, !!count);
        status.textContent = warning + feedback + (count && !total ? 'No matching records.' :
            total + (isLeads ? (total === 1 ? ' lead' : ' leads') : (total === 1 ? ' project' : ' projects')));
    }
    for (const [button, panel] of [[get('filter'),filters],[get('sort'),get('sorting')]]) {
        button.addEventListener('click', () => {
            const open = panel.hidden;
            for (const other of [filters,get('sorting')]) {
                other.hidden = true;
                document.querySelector('[aria-controls="' + other.id + '"]').setAttribute('aria-expanded','false');
            }
            panel.hidden = !open;
            button.setAttribute('aria-expanded',String(open));
            if (open) panel.querySelector('select').focus();
        });
        panel.addEventListener('keydown',event => {
            if (event.key === 'Escape') { button.click(); button.focus(); }
        });
        panel.addEventListener('change',() => apply());
    }
    reset.onclick = () => {
        phase.value = step.value = '';
        sort.value = 'newest';
        apply();
        get('filter').focus();
    };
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
            for (const button of [get('filter'), get('sort')]) button.disabled = !groups.length;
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

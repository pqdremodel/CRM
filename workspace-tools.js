(() => {
    const nav = document.getElementById('main-navigation');
    if (!nav) return;
    const navigation = window.crmNavigation;
    const {icon} = navigation;
    const {join, projectUrl, projectName} = workspaceSearch;
    // Narrow desktop windows keep the drawer but use the desktop header tools.
    const desktop = matchMedia('(min-width: 901px), (min-width: 769px) and (pointer: fine)');
    const params = new URLSearchParams(location.search);
    const currentProject = location.pathname.endsWith('/project.html') ? params.get('id') : params.get('project');
    const paths = {
        grid:'M5 3h4a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a2 2 0 0 1 2-2ZM14 4a1 1 0 0 1 1-1h4a2 2 0 0 1 2 2v4a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1ZM3 15a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2ZM14 15a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v4a2 2 0 0 1-2 2h-4a1 1 0 0 1-1-1Z',
        plus:'M12 5v14M5 12h14',
        close:'M6 6l12 12M18 6 6 18',
        search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
        back:'M11 5l-7 7 7 7M4 12h16',
        menu:'M4 6h16M4 12h16M4 18h16',
        upload:'M12 16V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5'
    };
    function node(tag, cls, text) {
        const el = document.createElement(tag);
        if (cls) el.className = cls;
        if (text) el.textContent = text;
        return el;
    }
    function button(name, glyph, action, label = false) {
        const btn = node('button','tool-button');
        btn.type = 'button';
        btn.setAttribute('aria-label',name);
        btn.title = name;
        btn.append(icon(paths[glyph] || glyph));
        if (label) btn.append(node('span','tool-label',name));
        btn.addEventListener('click',action);
        return btn;
    }
    const tools = node('div','workspace-tools');
    const search = button('Search','search',() => openPanel('search'),true);
    const plus = button('Quick actions','plus',() => openPanel('actions'),true);
    for (const btn of [search,plus]) btn.setAttribute('aria-haspopup','dialog');
    plus.classList.add('tool-plus');
    tools.id = 'workspace-tools';
    let headerSearch;
    function placeTools() {
        if (desktop.matches) {
            headerSearch ||= createHeaderSearch();
            tools.replaceChildren(headerSearch.field,plus);
            document.querySelector('.crm-header-brand').after(tools);
        } else {
            headerSearch?.dismiss();
            tools.replaceChildren(search,plus);
            nav.after(tools);
        }
    }
    placeTools();
    desktop.addEventListener('change',placeTools);

    // Keep the full header in normal flow. Compact controls never move the content.
    const banner = document.querySelector('.home-overview, .crm-header');
    const compact = node('div','compact-banner');
    const title = node('span','compact-title');
    compact.append(button('Open navigation','menu',() => document.getElementById('mobile-menu-btn').click()),title);
    if (document.querySelector('.home-account-link')) {
        compact.append(button('My Account','account',() => location.assign('account.html')));
    }
    compact.inert = true;
    document.body.append(compact);
    const bottomBar = matchMedia('(max-width:900px) and (min-height:481px), (max-width:559px)');
    const reveal = button('Show navigation, search and quick actions','grid',event => {
        pivot = Math.max(0,scrollY);
        setDockCompact(false, event.detail === 0);
    });
    reveal.classList.add('dock-reveal');
    reveal.setAttribute('aria-controls', nav.id + ' ' + tools.id);
    reveal.setAttribute('aria-expanded','true');
    reveal.inert = true;
    nav.before(reveal);

    function setDockCompact(value, focusLink = false) {
        if (document.body.classList.contains('dock-compact') === value) return;
        document.body.classList.toggle('dock-compact',value);
        nav.inert = tools.inert = value;
        reveal.inert = !value;
        reveal.setAttribute('aria-expanded',String(!value));
        if (focusLink) {
            const link = nav.querySelector('a[aria-current]:not([data-section=settings])') || nav.querySelector('a');
            link.focus({preventScroll:true});
        }
    }
    let pivot = 0, frame = 0;
    function updateScroll() {
        frame = 0;
        const y = Math.max(0,Math.min(scrollY,document.documentElement.scrollHeight - innerHeight));
        const mobile = !desktop.matches && !nav.hidden;
        const collapsed = mobile && y >= Math.max(48,banner.offsetHeight - 4);
        if (collapsed && compact.inert) {
            title.textContent = document.getElementById('client-name-display')?.textContent ||
                banner.querySelector('h1')?.textContent || 'PQD';
        }
        compact.inert = !collapsed;
        const body = document.body;
        body.classList.toggle('banner-compact',collapsed);
        // Measure travel from the last change of direction. A tap resets the
        // starting point so a resize or a little scroll bounce won't undo it.
        const minimized = body.classList.contains('dock-compact');
        if (!mobile || !bottomBar.matches || y < 24 || (minimized && y <= pivot - 8)) {
            setDockCompact(false);
            pivot = y;
        } else if (minimized) {
            pivot = Math.max(pivot,y);
        } else if (y >= pivot + 24) {
            if (!document.querySelector('dialog[open], .workspace-nav :focus-visible, .workspace-tools :focus-visible')) {
                setDockCompact(true);
            }
            pivot = y;
        } else {
            pivot = Math.min(pivot,y);
        }
    }
    function queueScroll() {
        if (!frame) frame = requestAnimationFrame(updateScroll);
    }
    desktop.addEventListener('change',updateScroll);
    bottomBar.addEventListener('change',updateScroll);
    window.addEventListener('scroll',queueScroll,{passive:true});
    document.addEventListener('focusin', event => {
        const field = event.target;
        if (desktop.matches || !bottomBar.matches || !field.closest('main') || field.closest('dialog')) return;
        requestAnimationFrame(() => {
            if (document.activeElement !== field || nav.hidden) return;
            const bounds = field.getBoundingClientRect();
            const bottom = document.body.classList.contains('dock-compact')
                ? reveal.getBoundingClientRect().top : Math.min(nav.getBoundingClientRect().top,tools.getBoundingClientRect().top);
            if (bounds.bottom > bottom - 12 || bounds.top < 58) field.scrollIntoView({block:'center'});
        });
    });
    window.addEventListener('resize',queueScroll);
    window.addEventListener('pageshow',queueScroll);
    new MutationObserver(queueScroll).observe(nav,{attributes:true,attributeFilter:['hidden']});
    updateScroll();

    const panel = node('dialog','workspace-panel');
    panel.setAttribute('aria-labelledby','tool-heading');
    document.body.append(panel);
    // Keep the sheet above software keyboards that only resize the visual viewport.
    function fitPanel() {
        const viewport = window.visualViewport;
        if (!viewport || !panel.open || viewport.scale !== 1) return;
        const covered = Math.max(0,innerHeight - viewport.offsetTop - viewport.height);
        panel.style.setProperty('--keyboard-height',covered + 'px');
        panel.style.setProperty('--available-height',viewport.height + 'px');
    }
    window.visualViewport?.addEventListener('resize',fitPanel);
    window.visualViewport?.addEventListener('scroll',fitPanel);
    let busy = false, dispose, generation = 0;
    function clearPanel() {
        generation++;
        dispose?.();
        dispose = null;
        panel.replaceChildren();
    }
    function close() {
        if (!busy) panel.close();
    }
    panel.addEventListener('cancel',event => { if (busy) event.preventDefault(); });
    panel.addEventListener('close',() => { if (!panel.open) clearPanel(); });
    panel.addEventListener('click',event => {
        if (event.target !== panel) return;
        const r = panel.getBoundingClientRect();
        if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) close();
    });
    document.addEventListener('keydown',event => {
        if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' ||
            event.altKey || event.shiftKey || document.querySelector('dialog[open],.modal-overlay.active') ||
            nav.hidden || event.target.closest('input,textarea,select,[contenteditable=true]')) return;
        event.preventDefault();
        if (desktop.matches && headerSearch.input.getBoundingClientRect().top >= 0) {
            headerSearch.input.focus();
        } else {
            // Don't lose the user's scroll position when the header is off screen.
            openPanel('search');
        }
    });
    const actions = [
        ['lead','New lead','leads'],
        ['meeting','Schedule meeting','calendar'],
        ['message','New message','messages'],
        ['upload','Upload file','upload']
    ];
    function openPanel(mode) {
        if (busy) return;
        headerSearch?.dismiss();
        if (mode === 'lead') {
            close();
            const add = document.getElementById('btn-add-lead');
            if (add && location.pathname.endsWith('leads.html')) add.click();
            else location.assign('leads.html?create=1');
            return;
        }
        clearPanel();
        const version = generation;
        const current = () => version === generation && panel.open;
        panel.dataset.mode = mode;
        const heading = node('header','tool-heading');
        const h2 = node('h2','',mode === 'search' ? 'Search CRM' : mode === 'actions' ? 'Quick actions' :
            actions.find(([key]) => key === mode)[1]);
        h2.id = 'tool-heading';
        const dismiss = button('Close','close',close);
        if (!['actions','search'].includes(mode)) heading.append(button('Back to actions','back',() => openPanel('actions')));
        heading.append(h2,dismiss);
        const body = node('div','tool-body');
        panel.append(heading,body);
        if (!panel.open) panel.showModal();
        fitPanel();
        panel.scrollTop = 0;
        if (mode === 'actions') {
            for (const [key,label,glyph] of actions) {
                const item = button(label,glyph,() => openPanel(key),true);
                body.append(item);
            }
            body.firstElementChild.focus({preventScroll:true});
        } else if (mode === 'search') {
            const controls = queryInput(body,'Search by name, address or keyword');
            dispose = connectSearch(controls,body,current);
        } else if (mode === 'message') recipients(body,current);
        else projectForm(body,current,mode);
    }

    function queryInput(body,placeholder,focus = true) {
        const input = node('input','tool-query');
        input.type = 'search';
        input.placeholder = placeholder;
        input.setAttribute('aria-label',placeholder);
        input.autocomplete = 'off';
        input.maxLength = 120;
        input.spellcheck = false;
        const status = node('p','tool-status');
        status.setAttribute('role','status');
        const results = node('div','tool-results');
        body.append(input,status,results);
        if (focus) input.focus({preventScroll:true});
        return {input,status,results};
    }
    function renderGroup(container,name,items) {
        if (!items.length) return;
        const group = node('section','tool-group');
        group.append(node('h3','',name + ' (' + items.length + ')'));
        let index = 0;
        const more = node('button','tool-more','Show more');
        more.type = 'button';
        function next() {
            more.remove();
            const start = index;
            for (const {title,detail,href} of items.slice(index,index+6)) {
                const row = node(href ? 'a' : 'div','tool-result');
                if (href) {
                    row.href = href;
                    row.addEventListener('click',event => {
                        if (!event.metaKey && !event.ctrlKey && !event.shiftKey) close();
                    });
                }
                row.append(node('strong','',title));
                if (detail) row.append(node('span','',detail));
                group.append(row);
                index++;
            }
            if (index < items.length) group.append(more);
            if (start) group.children[start+1].focus();
        }
        more.addEventListener('click',next);
        next();
        container.append(group);
    }
    async function recipients(body,current) {
        const {input,status,results} = queryInput(body,'Find a team member');
        status.textContent = 'Loading team…';
        try {
            const profiles = await workspaceSearch.rows('profiles','id,full_name,email');
            if (!current()) return;
            function show() {
                results.replaceChildren();
                const people = profiles.filter(p => p.id !== navigation.accountId &&
                    join(p.full_name,p.email).toLowerCase().includes(input.value.trim().toLowerCase()))
                    .map(p => ({title:p.full_name || p.email, detail:p.full_name && p.email,
                        href:'messages.html?user=' + encodeURIComponent(p.id)}));
                status.textContent = people.length ? 'Choose who to message.' : 'No team members found.';
                renderGroup(results,'Team',people);
            }
            input.oninput = show;
            show();
        } catch { if (current()) status.textContent = 'Could not load the team. Please try again.'; }
    }
    function excerpt(content,term) {
        const offset = Math.max(0,content.toLowerCase().indexOf(term.toLowerCase()) - 24);
        return (offset ? '…' : '') + content.slice(offset);
    }
    function createHeaderSearch() {
        const field = node('div','header-search');
        field.setAttribute('role','search');
        const dropdown = node('div','search-dropdown');
        dropdown.id = 'crm-search-results';
        dropdown.hidden = true;
        const controls = queryInput(dropdown,'Search CRM',false);
        const {input,results,status} = controls;
        input.setAttribute('aria-controls',dropdown.id);
        input.setAttribute('aria-keyshortcuts','Control+k Meta+k');
        const mac = /Mac|iPhone|iPad/.test(navigator.platform);
        const hint = node('kbd','search-hint',mac ? '⌘ K' : 'Ctrl K');
        hint.setAttribute('aria-hidden','true');
        field.append(icon(paths.search),input,hint,dropdown);

        let disconnect;
        function show() {
            if (!dropdown.hidden) return;
            dropdown.hidden = false;
            disconnect = connectSearch(controls,dropdown,() => !dropdown.hidden);
        }
        function dismiss() {
            if (dropdown.hidden) return;
            dropdown.hidden = true;
            disconnect();
            disconnect = null;
            input.value = '';
            results.replaceChildren();
            status.textContent = '';
        }
        input.addEventListener('focus',show);
        input.addEventListener('click',show);
        field.addEventListener('focusout',() => requestAnimationFrame(() => {
            if (!field.contains(document.activeElement)) dismiss();
        }));
        document.addEventListener('pointerdown',event => {
            if (!field.contains(event.target)) dismiss();
        });
        window.addEventListener('pagehide',dismiss);
        field.addEventListener('keydown',event => {
            if (event.isComposing) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                dismiss();
                input.blur();
                return;
            }
            if (!['ArrowDown','ArrowUp','Enter'].includes(event.key)) return;
            if (event.key === 'Enter') {
                if (event.target === input) {
                    event.preventDefault();
                    results.querySelector('a')?.click();
                }
                return;
            }
            const choices = [input,...results.querySelectorAll('a,button')];
            event.preventDefault();
            const next = choices.indexOf(event.target) + (event.key === 'ArrowDown' ? 1 : -1);
            choices[next]?.focus();
        });
        return {field,input,dismiss};
    }

    // Desktop and phone searches share matching, cancellation and result links.
    function connectSearch({input,status,results},body,current) {
        let directory, timer, request;
        const cancel = () => { clearTimeout(timer); request?.abort(); };
        function update() {
            cancel();
            results.replaceChildren();
            body.scrollTop = 0;
            const term = input.value.trim();
            if (!term) {
                status.textContent = 'Find projects, clients, leads, tasks, meetings and messages.';
                return;
            }
            status.textContent = 'Searching…';
            const controller = request = new AbortController();
            const valid = () => current() && !controller.signal.aborted;
            timer = setTimeout(async () => {
                directory ||= workspaceSearch.directory();
                const inbox = workspaceSearch.messages(navigation.accountId,term,controller.signal).catch(() => null);
                const data = await directory;
                if (!valid()) return;
                const groups = workspaceSearch.find(data,term);
                let count = 0;
                for (const [name,items] of Object.entries(groups)) {
                    renderGroup(results,name,items);
                    count += items.length;
                }
                status.textContent = 'Checking messages…';
                const messages = await inbox;
                if (!valid()) return;
                const errors = new Set(data.errors);
                if (messages) {
                    const names = new Map(data.projects.map(p => [p.id,projectName(p)]));
                    renderGroup(results,'Messages',messages.map(row => ({
                        title:excerpt(row.content,term),
                        detail:join(names.get(row.project_id),row.sender_id === navigation.accountId ? 'Sent' : 'Received',
                            crmDisplay.timestamp(row.created_at)),
                        href:'messages.html?message=' + encodeURIComponent(row.id)
                    })));
                    count += messages.length;
                } else errors.add('messages');
                status.textContent = (count ? count + (count === 1 ? ' result.' : ' results.') : errors.size ? 'Search incomplete.' : 'No results for “' + term + '”. Try a different name or address.') +
                    (errors.size ? ' Could not search ' + [...errors].join(', ') + '.' : '');
            },220);
        }
        input.addEventListener('input',update);
        update();
        return () => {
            cancel();
            input.removeEventListener('input',update);
        };
    }

    async function projectForm(body,current,mode) {
        const meeting = mode === 'meeting';
        const form = node('form','tool-form');
        function field(label, type) {
            const wrap = node('label','',label);
            const control = node(type === 'select' ? 'select' : 'input');
            if (type !== 'select') control.type = type;
            control.required = true;
            wrap.append(control);
            form.append(wrap);
            return control;
        }
        const project = field('Project or lead','select');
        project.add(new Option('Loading projects…',''));
        project.disabled = true;
        const input = meeting ? field('Meeting title','text') : field('File','file');
        if (meeting) {
            input.maxLength = 160;
            input.placeholder = 'e.g. Design review';
        }
        const start = meeting && field('Date and time','datetime-local');
        const status = node('p','tool-status');
        status.setAttribute('role','status');
        const save = node('button','tool-submit',meeting ? 'Schedule meeting' : 'Upload file');
        save.type = 'submit';
        save.disabled = true;
        form.append(status,save);
        body.append(form);
        let entry;
        try {
            const projects = await workspaceSearch.projects();
            if (!current()) return;
            project.replaceChildren(new Option('Choose a project or lead',''));
            for (const p of projects) project.add(new Option(join(projectName(p),p.client_name || p.location),p.id));
            if (currentProject && projects.some(p => p.id === currentProject)) project.value = currentProject;
            if (!projects.length) {
                status.textContent = 'Create a lead first to use this action.';
                return;
            }
            project.disabled = save.disabled = false;
            if (!project.value) project.focus({preventScroll:true});
        } catch {
            if (current()) status.textContent = 'Projects could not be loaded. Please try again.';
            return;
        }
        form.addEventListener('submit',async event => {
            event.preventDefault();
            if (busy || !current() || !form.reportValidity()) return;
            const id = project.value;
            if (!navigation.accountId) {
                status.textContent = 'Please sign in again.';
                return;
            }
            if (meeting && !input.value.trim()) {
                status.textContent = 'Enter a meeting title.';
                input.focus();
                return;
            }
            if (meeting && new Date(start.value).getTime() <= Date.now()) {
                status.textContent = 'Choose a future date and time.';
                start.focus();
                return;
            }
            busy = true;
            const controls = [...panel.querySelectorAll('input,select,button')];
            controls.forEach(c => c.disabled = true);
            status.textContent = meeting ? 'Scheduling…' : 'Uploading…';
            try {
                let href, linkText;
                if (meeting) {
                    const {data,error} = await supabaseClient.from('events').insert([{
                        project_id:id,title:input.value.trim(),start_time:new Date(start.value).toISOString(),color:'#205674'
                    }]).select('id').single();
                    if (error) throw error;
                    href = 'meeting.html?id=' + encodeURIComponent(data.id);
                    linkText = 'View meeting';
                    document.dispatchEvent(new Event('workspace:meeting-scheduled'));
                    document.getElementById('up-next-refresh')?.click();
                } else {
                    const file = input.files[0];
                    if (!entry || entry.file !== file || entry.project !== id) entry = {project:id,file};
                    await uploadProjectAttachment(id,entry,navigation.accountId);
                    href = projectUrl(id) + '#project-files-title';
                    linkText = 'View project files';
                    if (id === currentProject) document.getElementById('project-files-refresh')?.click();
                }
                const link = node('a','tool-submit',linkText);
                link.href = href;
                link.addEventListener('click',close);
                status.textContent = meeting ? 'Meeting scheduled.' : 'File uploaded.';
                form.replaceWith(status,link);
                link.focus();
            } catch {
                status.textContent = meeting ? 'Could not schedule the meeting. Please try again.' :
                    'Upload incomplete. Check your connection and retry.';
                save.textContent = meeting ? 'Schedule meeting' : 'Retry upload';
            } finally {
                busy = false;
                controls.forEach(c => c.disabled = false);
            }
        });
    }
})();

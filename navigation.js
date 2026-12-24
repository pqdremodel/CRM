(() => {
    const nav = document.getElementById('main-navigation');
    if (!nav) return;
    const drawer = document.getElementById('mobile-drawer');
    const toggle = document.getElementById('desktop-menu-toggle');
    const openDrawer = document.getElementById('mobile-menu-btn');
    const desktop = matchMedia('(min-width: 901px)');
    const phone = matchMedia('(max-width: 768px)');
    const page = location.pathname.split('/').pop() || 'index.html';
    const params = new URLSearchParams(location.search);
    const routes = [
        ['home', 'Home', 'index.html', 'M3 10 12 3l9 7v9a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2Z'],
        ['leads', 'Leads', 'leads.html', 'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1M19 6v6m-3-3h6'],
        ['projects', 'Projects', 'clients.html', 'M2 7a2 2 0 0 1 2-2h5l2.5 2.5H20a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2ZM2 11h20'],
        ['messages', 'Messages', 'messages.html', 'M8 18l-5 3V9a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v4a5 5 0 0 1-5 5ZM8 10h8m-8 4h5'],
        ['calendar', 'Calendar', 'calendar.html', 'M7 3v4m10-4v4M3 10h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm3 9h.3m4 0h.3m4 0h.3M8 17h.3m4 0h.3'],
        ['settings', 'Settings', 'settings.html', 'M3 7h4m6 0h8M3 17h8m6 0h4M13 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm4 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z'],
        ['account', 'My profile', 'settings.html#profile-title', 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1']
    ];
    const roots = Object.fromEntries(routes.map(([key,,href]) => [key,href]));
    const root = routes.find(([,,href]) => page === href)?.[0];
    const job = page === 'project-defaults.html' && params.get('project');
    let current = root || (page === 'lead-details.html' ? 'leads' :
        page === 'project.html' || job ? 'projects' : 'settings');

    // Paths are bundled so the essential controls work without a font request.
    function symbol(path) {
        const icon = document.createElement('span');
        icon.className = 'nav-symbol';
        icon.setAttribute('aria-hidden', 'true');
        icon.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
        return icon;
    }
    const icons = Object.fromEntries(routes.map(([key,,,path]) => [key,path]));
    for (const [selector,path] of [
        ['#desktop-menu-toggle i, #mobile-menu-btn i', 'M4 6h16M4 12h16M4 18h16'],
        ['#global-back-btn i, #mobile-back-btn i', 'M11 5l-7 7 7 7M4 12h16'],
        ['.drawer-header button i', 'M6 6l12 12M18 6 6 18'],
        ['.home-account-link i', icons.account]
    ]) {
        document.querySelectorAll(selector).forEach(el => el.replaceWith(symbol(path)));
    }
    function destination([key,label,href,path]) {
        const link = document.createElement('a');
        link.href = href;
        link.dataset.section = key;
        link.className = 'nav-destination';
        const name = document.createElement('span');
        name.textContent = label;
        link.append(symbol(path), name);
        return link;
    }
    nav.replaceChildren(...routes.map(destination));
    drawer.querySelector('nav').replaceChildren(...routes.slice(0,6).map(destination));
    const links = [...document.querySelectorAll('.nav-destination')];
    function select(key) {
        current = key;
        for (const a of links) {
            if (a.dataset.section === key) a.setAttribute('aria-current', root === key ? 'page' : 'location');
            else a.removeAttribute('aria-current');
        }
    }
    select(current);
    if (root === 'settings') {
        const syncSection = () => {
            const profile = location.hash === '#profile-title' && desktop.matches;
            select(profile ? 'account' : 'settings');
        };
        window.addEventListener('hashchange',syncSection);
        desktop.addEventListener('change',syncSection);
        syncSection();
    }
    function showUnread(count) {
        if (!Number.isSafeInteger(count) || count < 0) return;
        for (const link of links.filter(a => a.dataset.section === 'messages')) {
            let badge = link.querySelector('.nav-count');
            if (!count) {
                badge?.remove();
                link.removeAttribute('aria-label');
            } else {
                if (!badge) {
                    badge = document.createElement('span');
                    badge.className = 'nav-count';
                    badge.setAttribute('aria-hidden','true');
                    link.append(badge);
                }
                badge.textContent = count > 99 ? '99+' : String(count);
                link.setAttribute('aria-label', 'Messages, ' + count + ' unread');
            }
        }
    }

    let collapsed = false;
    try { collapsed = localStorage.getItem('crm-sidebar-collapsed') === 'true'; } catch {}
    function renderSidebar() {
        document.body.classList.toggle('desktop-menu-collapsed', collapsed);
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.title = collapsed ? 'Show side menu' : 'Hide side menu';
        toggle.setAttribute('aria-label', toggle.title);
    }
    toggle.addEventListener('click', () => {
        document.body.classList.add('menu-interacted');
        collapsed = !collapsed;
        try { localStorage.setItem('crm-sidebar-collapsed',String(collapsed)); } catch {}
        renderSidebar();
    });
    renderSidebar();
    openDrawer.addEventListener('click', () => {
        drawer.showModal();
        drawer.scrollTop = 0;
        openDrawer.setAttribute('aria-expanded', 'true');
    });
    drawer.addEventListener('close', () => openDrawer.setAttribute('aria-expanded', 'false'));
    drawer.addEventListener('click', event => {
        if (event.target.closest('button, a') ||
            (event.target === drawer && event.clientX >= drawer.getBoundingClientRect().right)) drawer.close();
    });
    desktop.addEventListener('change', () => drawer.close());

    // Back follows an actual in-app visit. A direct link has its own parent.
    const previous = document.referrer && new URL(document.referrer);
    const parentPages = new Set([...Object.values(roots), 'project.html', 'lead-details.html',
        'meeting.html', 'project-defaults.html', 'lead-defaults.html', 'completion-defaults.html']);
    const back = document.getElementById('global-back-btn');
    back?.addEventListener('click', () => {
        if (history.length > 1 && previous && previous.origin === location.origin &&
            parentPages.has(previous.pathname.split('/').pop() || 'index.html')) {
            history.back();
        } else {
            location.assign(job ? 'project.html?id=' + encodeURIComponent(job) : root ? roots.home : roots[current]);
        }
    });

    // Leave native edge navigation in charge. Only handle a completed swipe
    // when the browser passes the entire touch sequence through to this page.
    if (back) {
        let swipe;
        const cancelSwipe = () => { swipe = null; };
        const overlayOpen = () => document.querySelector('dialog[open], .modal-overlay.active, [aria-modal=true]:not([hidden])');
        document.addEventListener('touchstart', event => {
            cancelSwipe();
            if (desktop.matches || event.defaultPrevented || event.touches.length !== 1) return;
            const touch = event.touches[0];
            if (touch.clientX > 28 || overlayOpen() || window.visualViewport?.scale > 1) return;
            if (event.target.closest('input, textarea, select, button, [contenteditable], [role=slider], video, canvas, .workflow-drag-handle')) return;
            for (let el = event.target; el && el !== document.body; el = el.parentElement) {
                if (el.scrollWidth > el.clientWidth && /auto|scroll/.test(getComputedStyle(el).overflowX)) return;
            }
            const thread = phone.matches && document.body.classList.contains('mobile-chat-active');
            if (nav.hidden && !thread) return;
            swipe = { x:touch.clientX, y:touch.clientY, scroll:scrollY,
                button:thread ? document.getElementById('mobile-back-btn') : back };
        }, {passive:true});
        document.addEventListener('touchmove', event => {
            if (!swipe) return;
            const touch = event.touches[0];
            if (event.touches.length !== 1 || event.defaultPrevented ||
                touch.clientX < swipe.x - 8 || Math.abs(touch.clientY - swipe.y) > 44) cancelSwipe();
        }, {passive:true});
        document.addEventListener('touchend', event => {
            const start = swipe;
            cancelSwipe();
            if (!start || event.defaultPrevented || desktop.matches || event.touches.length || overlayOpen()) return;
            const touch = event.changedTouches[0];
            const dx = touch.clientX - start.x;
            if (dx >= 72 && dx > 2 * Math.abs(touch.clientY - start.y) && Math.abs(scrollY - start.scroll) < 8) {
                start.button?.click();
            }
        }, {passive:true});
        document.addEventListener('touchcancel', cancelSwipe, {passive:true});
        window.addEventListener('popstate', cancelSwipe);
        window.addEventListener('pagehide', cancelSwipe);
    }

    // Store only list coordinates and calendar choices, scoped to the signed-in account.
    let userId, saved = {}, ready = false;
    const waitingFor = new Set(root === 'leads' ? ['leads', 'consultations'] : []);
    const prefix = () => 'pqd-view:' + userId + ':';
    const inbox = document.getElementById('contact-list');
    function account(id) {
        if (!id || id === userId) return;
        userId = id;
        saved = {};
        if (!root || location.hash || params.has('create')) return;
        try { saved = JSON.parse(sessionStorage.getItem(prefix() + root)) || {}; } catch {}
    }
    function save() {
        if (!userId || !root || !ready) return;
        if (!document.body.classList.contains('mobile-chat-active') || !phone.matches) {
            saved.y = scrollY;
            if (inbox) saved.inbox = inbox.scrollTop;
        }
        try { sessionStorage.setItem(prefix() + root, JSON.stringify(saved)); } catch {}
    }
    function restore(source) {
        waitingFor.delete(source);
        if (waitingFor.size || ready || !root) return;
        ready = true;
        if (location.hash || params.has('create') || document.body.classList.contains('mobile-chat-active')) return;
        requestAnimationFrame(() => {
            if (inbox && saved.inbox > 0) inbox.scrollTop = saved.inbox;
            if (saved.y > 0 && scrollY < 2) window.scrollTo({top:saved.y, behavior:'instant'});
        });
    }
    function clear() {
        try { for (const [key] of routes) sessionStorage.removeItem(prefix() + key); } catch {}
        userId = null;
        saved = {};
        showUnread(0);
    }
    window.addEventListener('pagehide', () => { drawer.close(); save(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
    function reselect(event) {
        const link = event.target.closest('a[aria-current]');
        if (!link || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        if (scrollY > 1 || inbox?.scrollTop > 1 || root === current) {
            event.preventDefault();
            window.scrollTo({top:0, behavior:'instant'});
            if (inbox) inbox.scrollTop = 0;
        }
    }
    nav.addEventListener('click', reselect);
    drawer.addEventListener('click', reselect);

    // A nested editor or overlay can stay open after the keyboard goes away.
    const focused = new Set();
    function focus(reason, enabled) {
        if (enabled) focused.add(reason);
        else focused.delete(reason);
        nav.hidden = !desktop.matches && focused.size > 0;
    }
    function keyboard() {
        focus('typing', document.activeElement?.matches('textarea, input:not([type=checkbox],[type=radio],[type=button],[type=submit]), [contenteditable=true]'));
    }
    document.addEventListener('focusin', keyboard);
    document.addEventListener('focusout', () => requestAnimationFrame(keyboard));
    function layout() {
        focus('thread',phone.matches && document.body.classList.contains('mobile-chat-active'));
        // Keep the same content height while the keyboard is opening.
        if (nav.hidden) return;
        const rect = nav.getBoundingClientRect();
        const clearance = desktop.matches || !rect.height || rect.height > rect.width
            ? 0 : Math.ceil(innerHeight - rect.top + 12);
        document.documentElement.style.setProperty('--dock-clearance', clearance + 'px');
    }
    window.addEventListener('resize',layout);
    if (window.ResizeObserver) new ResizeObserver(layout).observe(nav);
    layout();
    window.crmNavigation = {
        account, clear, save, restore, focus, showUnread,
        job(isLead) { select(isLead ? 'leads' : 'projects'); },
        icon: key => symbol(icons[key] || key),
        get accountId() { return userId; },
        get state() { return saved; }
    };
})();

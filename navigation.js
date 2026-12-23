(() => {
    const menu = document.querySelector('.home-floating-nav');
    const toggle = document.getElementById('desktop-menu-toggle');
    if (!menu || !toggle) return;
    const leads = menu.querySelector('a[href="leads.html"]');
    const projects = menu.querySelector('a[href="clients.html"]');
    if (leads && projects && leads.parentNode === projects.parentNode) {
        projects.parentNode.insertBefore(leads, projects);
    }
    const desktop = window.matchMedia('(min-width: 901px)');
    const drawer = document.getElementById('mobile-drawer');
    const openDrawer = document.getElementById('mobile-menu-btn');
    if (drawer && openDrawer) {
        // Use the desktop destinations, icons and current-page state, including Messages.
        const links = drawer.querySelector('nav');
        const compose = menu.querySelector('.home-compose');
        for (const source of [...menu.querySelectorAll('.home-nav-pill a'), compose]) {
            const link = document.createElement('a');
            link.href = source.getAttribute('href');
            link.append(source.querySelector('i').cloneNode(true),
                source === compose ? 'New message' : source.getAttribute('aria-label'));
            if (source === compose) link.className = 'drawer-compose';
            else if (source.hasAttribute('aria-current')) link.setAttribute('aria-current', 'page');
            links.append(link);
        }
        openDrawer.addEventListener('click', () => {
            drawer.showModal();
            drawer.scrollTop = 0;
            openDrawer.setAttribute('aria-expanded', 'true');
        });
        drawer.addEventListener('close', () => openDrawer.setAttribute('aria-expanded', 'false'));
        drawer.addEventListener('click', event => {
            if (event.target.closest('button, a') ||
                (event.target === drawer && event.clientX >= drawer.getBoundingClientRect().right)) {
                drawer.close();
            }
        });
        desktop.addEventListener('change', () => drawer.close());
        window.addEventListener('pagehide', () => drawer.close());
    }
    let collapsed = false;
    try { collapsed = localStorage.getItem('crm-sidebar-collapsed') === 'true'; } catch (_) {}
    function render() {
        document.body.classList.toggle('desktop-menu-collapsed', collapsed);
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.setAttribute('aria-label', collapsed ? 'Show side menu' : 'Hide side menu');
        toggle.title = collapsed ? 'Show side menu' : 'Hide side menu';
    }
    function rememberCollapsed(value) {
        try { localStorage.setItem('crm-sidebar-collapsed', String(value)); } catch (_) {}
    }
    toggle.addEventListener('click', () => {
        document.body.classList.add('menu-interacted');
        collapsed = !collapsed;
        rememberCollapsed(collapsed);
        render();
    });
    menu.addEventListener('click', event => {
        const link = event.target.closest('a[href]');
        if (!link || !menu.contains(link) || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target === '_blank' || link.hasAttribute('download')) return;
        // Save before navigation so the destination keeps the sidebar closed.
        if (desktop.matches) rememberCollapsed(true);
    }, true);
    render();
})();

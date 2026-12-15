(() => {
    const menu = document.querySelector('.home-floating-nav');
    const toggle = document.getElementById('desktop-menu-toggle');
    if (!menu || !toggle) return;
    const leads = menu.querySelector('a[href="leads.html"]');
    const projects = menu.querySelector('a[href="clients.html"]');
    if (leads && projects && leads.parentNode === projects.parentNode) {
        projects.parentNode.insertBefore(leads, projects);
    }
    let collapsed = false;
    try { collapsed = localStorage.getItem('crm-sidebar-collapsed') === 'true'; } catch (_) {}
    function render() {
        document.body.classList.toggle('desktop-menu-collapsed', collapsed);
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.setAttribute('aria-label', collapsed ? 'Show side menu' : 'Hide side menu');
        toggle.title = collapsed ? 'Show side menu' : 'Hide side menu';
    }
    function setCollapsed(value) {
        collapsed = value;
        try { localStorage.setItem('crm-sidebar-collapsed', String(collapsed)); } catch (_) {}
        render();
    }
    toggle.addEventListener('click', () => setCollapsed(!collapsed));
    menu.addEventListener('click', event => {
        const link = event.target.closest('a[href]');
        if (!link || !menu.contains(link) || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target === '_blank' || link.hasAttribute('download')) return;
        // Save before navigation so the destination keeps the sidebar closed.
        if (window.matchMedia('(min-width: 901px)').matches) setCollapsed(true);
    }, true);
    render();
})();

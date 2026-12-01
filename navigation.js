(() => {
    const menu = document.querySelector('.home-floating-nav');
    const toggle = document.getElementById('desktop-menu-toggle');
    if (!menu || !toggle) return;
    let collapsed = false;
    try { collapsed = localStorage.getItem('crm-sidebar-collapsed') === 'true'; } catch (_) {}
    function render() {
        document.body.classList.toggle('desktop-menu-collapsed', collapsed);
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.setAttribute('aria-label', collapsed ? 'Show side menu' : 'Hide side menu');
        toggle.title = collapsed ? 'Show side menu' : 'Hide side menu';
    }
    toggle.addEventListener('click', () => {
        collapsed = !collapsed;
        try { localStorage.setItem('crm-sidebar-collapsed', String(collapsed)); } catch (_) {}
        render();
    });
    render();
})();

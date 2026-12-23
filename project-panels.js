document.querySelectorAll('[data-expand-panel]').forEach(button => {
    const panel = button.closest('section');
    const sidebar = panel.closest('.project-side-panels');
    const label = button.textContent;
    let motion;
    button.addEventListener('click', () => {
        const start = panel.offsetHeight;
        motion?.cancel();
        const expanded = button.getAttribute('aria-expanded') !== 'true';
        button.setAttribute('aria-expanded', String(expanded));
        button.textContent = expanded ? 'Show less' : label;
        panel.classList.toggle('is-expanded', expanded);
        sidebar.classList.toggle('has-expanded-panel', !!sidebar.querySelector('.is-expanded'));

        const end = panel.offsetHeight;
        if (start !== end && panel.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            motion = panel.animate([{height: start + 'px'}, {height: end + 'px'}],
                {duration: 220, easing: 'cubic-bezier(.22,.72,.24,1)'});
        }
    });
});

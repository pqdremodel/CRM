document.querySelectorAll('[data-expand-panel]').forEach(button => {
    const panel = button.closest('section');
    const sidebar = panel.closest('.project-side-panels');
    const label = button.textContent;
    button.addEventListener('click', () => {
        const expanded = button.getAttribute('aria-expanded') !== 'true';
        button.setAttribute('aria-expanded', String(expanded));
        button.textContent = expanded ? 'Show less' : label;
        panel.classList.toggle('is-expanded', expanded);
        sidebar.classList.toggle('has-expanded-panel', !!sidebar.querySelector('.is-expanded'));
    });
});

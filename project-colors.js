// Use the same project directory on every screen, including closed jobs and leads.
// Assign the most distinct pairs first. A new project follows the existing ones.
globalThis.projectColors = (() => {
    const palette = [
        ['#1555b6', '#e0edff'], // blue
        ['#a23e05', '#ffe7d3'], // orange
        ['#006447', '#d6f6e7'], // jade
        ['#6732ab', '#efe4ff'], // violet
        ['#ae174b', '#ffe1ed'], // pink
        ['#805700', '#fff2bf'], // gold
        ['#00657a', '#d3f5fa'], // cyan
        ['#aa2923', '#ffdfd9'], // coral
        ['#4c650a', '#eaf5cf']  // lime
    ];
    const neutral = '#536575';
    const projects = new Map();
    let loading;

    function projectBadge(name, used) {
        const words = name.replace(/^demo\s*[—–-]\s*/i, '').toUpperCase().match(/[\p{L}\p{N}]+/gu) || ['P'];
        const base = words.length > 1
            ? Array.from(words[0])[0] + Array.from(words[1])[0]
            : Array.from(words[0]).slice(0, 2).join('');
        let badge = base;
        for (let n = 2; used.has(badge); n++) badge = base + n;
        used.add(badge);
        return badge;
    }

    function buildDirectory(rows) {
        const ordered = [...rows].sort((a, b) => {
            const time = (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0);
            return time || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0);
        });
        const badges = new Set();
        projects.clear();
        for (const row of ordered) {
            const id = String(row.id);
            if (projects.has(id)) continue;
            const slot = projects.size;
            const hue = (slot * 137.508 % 360).toFixed(2);
            const [color, fill] = palette[slot] || [`hsl(${hue} 72% 25%)`, `hsl(${hue} 82% 92%)`];
            const name = row.project_name || row.name || 'Untitled project';
            projects.set(id, {color, fill, name, badge:projectBadge(name, badges)});
        }
        // Reminders, messages, and the project list load independently.
        document.querySelectorAll('[data-color-project]').forEach(node => paint(node, node.dataset.colorProject));
        document.querySelectorAll('[data-project-label]').forEach(node => label(node, node.dataset.projectLabel));
    }

    function color(id) { return projects.get(String(id))?.color || neutral; }
    function badge(id) { return projects.get(String(id))?.badge || ''; }
    function paint(node, id) {
        if (id == null || id === '') delete node.dataset.colorProject;
        else node.dataset.colorProject = id;
        const project = projects.get(String(id));
        if (!project) {
            for (const prop of ['--project-color', '--project-fill', '--project-badge']) node.style.removeProperty(prop);
            return;
        }
        node.style.setProperty('--project-color', project.color);
        node.style.setProperty('--project-fill', project.fill);
        node.style.setProperty('--project-badge', JSON.stringify(project.badge));
    }
    function label(node, id) {
        node.dataset.projectLabel = id;
        node.textContent = projects.get(String(id))?.name || 'Project';
    }
    async function fetchProjects() {
        const rows = [];
        for (let start = 0; ; start += 500) {
            const query = supabaseClient.from('clients').select('id,project_name,name,created_at')
                .order('created_at', {ascending:true}).order('id', {ascending:true});
            // The offline workspace returns the full list without pagination.
            const {data, error} = await (query.range ? query.range(start, start + 499) : query);
            if (error) throw error;
            rows.push(...data);
            if (!query.range || data.length < 500) break;
        }
        buildDirectory(rows);
        return rows;
    }
    function load(refresh = false) {
        if (refresh || !loading) loading = fetchProjects().catch(error => {
            loading = null;
            console.warn('Project colors unavailable', error);
            return null;
        });
        return loading;
    }
    return {buildDirectory, color, badge, paint, label, load};
})();

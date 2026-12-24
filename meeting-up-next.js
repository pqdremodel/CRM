function meetingEndTime(event) {
    const start = Date.parse(event.start_time);
    const end = Date.parse(event.end_time);
    return new Date(Number.isFinite(end) && end > start ? end : start + 60 * 60 * 1000);
}
function meetingReadyToDismiss(event) {
    const workspace = event.meeting_workspace;
    return !!workspace?.completed_at && Array.isArray(workspace.checks) &&
        workspace.checks.length >= 3 && workspace.checks.slice(0, 3).every(checked => checked === true);
}
function meetingAddress(record) {
    let address = record?.address;
    if (typeof address === 'string') {
        try { address = JSON.parse(address); } catch (_) { return address.trim() || record?.location || ''; }
    }
    if (address && typeof address === 'object') {
        const full = [address.street, address.unit, address.city, [address.state, address.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
        if (full) return full;
    }
    return record?.location || '';
}
function meetingMapsUrl(address) { return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address); }
function meetingReminderKey(event) { return `${event.id}:${event.start_time}`; }
function dueMeetingReminders(events, acknowledged, now = Date.now()) {
    const today = new Date(now).toDateString();
    return events.filter(event => {
        if (meetingReadyToDismiss(event)) return false;
        const start = Date.parse(event.start_time);
        return Number.isFinite(start) && start - now <= 30 * 60 * 1000 &&
            (!acknowledged[meetingReminderKey(event)] || new Date(start).toDateString() === today);
    }).sort((a, b) => Number(!!acknowledged[meetingReminderKey(a)]) - Number(!!acknowledged[meetingReminderKey(b)]) || Date.parse(a.start_time) - Date.parse(b.start_time));
}
function startMeetingReminders(user) {
    const host = document.getElementById('up-next-meetings');
    const columns = document.querySelector('.up-next-columns');
    const storageKey = 'pqd-meeting-reminders:' + user.id;
    let state;
    try { state = JSON.parse(localStorage.getItem(storageKey)); } catch (_) {}
    // Start watching now, without resurfacing the calendar's historical meetings.
    if (!state || !Number.isFinite(state.since) || !state.acknowledged) state = { since: Date.now(), acknowledged: {} };
    const save = () => { try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch (_) {} };
    save();
    let events = [], loading = false;
    function render() {
        const due = dueMeetingReminders(events, state.acknowledged);
        const urgent = due.some(event => !state.acknowledged[meetingReminderKey(event)]);
        columns.hidden = false;
        columns.classList.toggle('is-compact', urgent);
        host.hidden = !due.length;
        host.replaceChildren();
        for (const event of due) {
            const acknowledged = !!state.acknowledged[meetingReminderKey(event)];
            const card = dashboardNode('article', undefined, 'meeting-reminder' + (acknowledged ? ' is-acknowledged' : ''));
            globalThis.projectColors?.paint(card, event.project_id);
            const link = dashboardNode('a', event.title || 'Meeting', 'meeting-reminder-title');
            link.href = event.project_id ? `project.html?id=${encodeURIComponent(event.project_id)}` : event.lead_id ? `lead-details.html?id=${encodeURIComponent(event.lead_id)}` : 'calendar.html';
            const start = new Date(event.start_time);
            const minutes = Math.ceil((start.getTime() - Date.now()) / 60000);
            const label = minutes > 0 ? `Starts in ${minutes} min` : Date.now() < meetingEndTime(event).getTime() ? 'Meeting in progress' : 'Scheduled meeting ended';
            card.append(dashboardNode('strong', acknowledged ? 'Acknowledged' : label, 'meeting-reminder-label'), link,
                dashboardNode('p', start.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' – ' + meetingEndTime(event).toLocaleTimeString(undefined, {hour:'numeric',minute:'2-digit'})));
            if (event.meeting_address) {
                const addressLink = dashboardNode('a', event.meeting_address + ' ↗', 'meeting-reminder-address');
                addressLink.href = meetingMapsUrl(event.meeting_address);
                addressLink.target = '_blank';
                addressLink.rel = 'noopener noreferrer';
                const details = dashboardNode('details', undefined, 'meeting-location');
                details.append(dashboardNode('summary','Location'),addressLink);
                card.append(details);
            } else card.append(dashboardNode('p', 'Address not added', 'meeting-address-missing'));
            if (!acknowledged) {
                const button = dashboardNode('button', 'Acknowledge');
                button.type = 'button';
                button.addEventListener('click', () => { state.acknowledged[meetingReminderKey(event)] = true; save(); render(); });
                card.append(button);
            }
            const startLink = dashboardNode('a', event.meeting_workspace?.completed_at ? 'View meeting notes' : 'Start meeting', 'meeting-start-button');
            startLink.href = 'meeting.html?id=' + encodeURIComponent(event.id);
            card.append(startLink);
            host.append(card);
        }
    }
    async function refresh() {
        if (loading) return;
        loading = true;
        try {
            const next = [];
            for (let offset = 0; ; offset += 500) {
                const { data, error } = await supabaseClient.from('events').select('*')
                    .gte('start_time', new Date(state.since).toISOString())
                    .lte('start_time', new Date(Date.now() + 30 * 60000).toISOString())
                    .order('start_time', { ascending: true }).order('id', { ascending: true }).range(offset, offset + 499);
                if (error) throw error;
                next.push(...data);
                if (data.length < 500) break;
            }
            const addresses = new Map();
            await Promise.all([['clients', 'project_id', 'id,address,location'], ['leads', 'lead_id', 'id,address']].map(async ([table, field, fields]) => {
                const ids = [...new Set(next.map(event => event[field]).filter(Boolean))];
                for (let offset = 0; offset < ids.length; offset += 100) {
                    const { data, error } = await supabaseClient.from(table).select(fields).in('id', ids.slice(offset, offset + 100));
                    if (error) throw error;
                    for (const record of data || []) addresses.set(field + ':' + record.id, meetingAddress(record));
                }
            }));
            events = next.map(event => ({ ...event, meeting_address: addresses.get('project_id:' + event.project_id) || addresses.get('lead_id:' + event.lead_id) || '' }));
            render();
        } catch (error) {
            render();
            host.hidden = false;
            host.append(dashboardNode('p', 'Meeting reminders couldn’t be refreshed. Use Refresh to try again.', 'up-next-empty'));
            console.error('Meeting reminders unavailable:', error);
        } finally { loading = false; }
    }
    const timer = setInterval(() => { if (!document.hidden) { render(); refresh(); } }, 15000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    window.addEventListener('pageshow', refresh);
    window.addEventListener('pagehide', event => { if (!event.persisted) clearInterval(timer); });
    window.addEventListener('storage', event => {
        if (event.key !== storageKey || !event.newValue) return;
        try { const updated = JSON.parse(event.newValue); if (updated.acknowledged) { state = updated; render(); } } catch (_) {}
    });
    return { refresh };
}

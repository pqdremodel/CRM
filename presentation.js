// Display only. Keep the original values for editing, saving and comparing records.
const crmDisplay = (() => {
    const dollars = new Intl.NumberFormat('en-US', {style:'currency',currency:'USD',maximumFractionDigits:0});
    const cents = new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'});
    function money(value, detail = false) {
        const raw = String(value ?? '').trim();
        if (!raw || (typeof value === 'number' && !Number.isFinite(value))) return 'Not set';
        const text = raw.replace(/^\((.+)\)$/, '-$1').replace(/^\$\s*-/, '-$');
        if (!/^[+-]?\$?\s*(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)$/.test(text)) return raw;
        const amount = Number(text.replace(/[$,\s]/g, ''));
        if (!Number.isFinite(amount) || Math.abs(amount) > Number.MAX_SAFE_INTEGER) return raw;
        if (amount === 0) return '$0';
        return (detail || !Number.isInteger(amount) ? cents : dollars).format(amount);
    }
    function phone(value) {
        const raw = String(value ?? '').trim();
        const match = raw.match(/^(?:(\+?1)[ .-]?)?(?:\(([2-9]\d{2})\)|([2-9]\d{2}))[ .-]?([2-9]\d{2})[ .-]?(\d{4})(\s*(?:ext\.?|extension|x|#)\s*\d+)?$/i);
        if (!match) return raw;
        const [,country,area,plain,exchange,line,extension] = match;
        return (country ? country + ' ' : '') + '(' + (area || plain) + ') ' + exchange + '-' + line +
            (extension ? ' ' + extension.trim() : '');
    }
    const clock = new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',hour12:true});
    const shortDate = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric'});
    const fullDate = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric'});
    const dayOnly = /^\d{4}-\d{2}-\d{2}$/;
    function parse(value) {
        if (value == null || value === '') return null;
        const d = new Date(dayOnly.test(value) ? value + 'T12:00:00' : value);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    // Compare local calendar days so the switch to daylight saving time is harmless.
    const day = d => Date.UTC(d.getFullYear(),d.getMonth(),d.getDate());
    function date(value, relative = false, now = new Date()) {
        const d = parse(value);
        if (!d) return 'Not set';
        if (!relative) return fullDate.format(d);
        const diff = (day(d) - day(now)) / 86400000;
        if (diff === 0) return 'Today';
        if (diff === -1) return 'Yesterday';
        if (diff === 1) return 'Tomorrow';
        return (now.getFullYear() === d.getFullYear() ? shortDate : fullDate).format(d);
    }
    function time(value) {
        const d = parse(value);
        return d && !dayOnly.test(value) ? clock.format(d) : 'Not set';
    }
    function timestamp(value, relative = true, now = new Date()) {
        const label = date(value,relative,now);
        return dayOnly.test(value) || label === 'Not set' ? label : label + ' · ' + time(value);
    }
    function range(start, end, relative = true) {
        const a = parse(start), b = parse(end);
        if (!a || !b) return timestamp(start,relative);
        return timestamp(start,relative) + ' – ' + (day(a) === day(b) ? time(end) : timestamp(end,relative));
    }
    function initials(name) {
        if (!name || name.includes('@') || name === 'Team member') return '';
        const words = name.match(/[\p{L}]+/gu) || [];
        return (words.length ? words[0][0] + (words.length > 1 ? words.at(-1)[0] : '') : '').toUpperCase();
    }
    function avatar(name) {
        const letters = initials(name);
        const content = letters
            ? '<text x="32" y="41" font-family="system-ui,sans-serif" font-weight="600" font-size="25" text-anchor="middle">' + letters + '</text>'
            : '<circle cx="32" cy="24" r="10"/><path d="M14 51a18 14 0 0 1 36 0Z"/>';
        return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="#203744"><rect width="64" height="64" fill="#e2edf3"/>' + content + '</svg>');
    }
    function setAvatar(img, name, url) {
        const fallback = avatar(name);
        img.onerror = url ? () => { img.onerror = null; img.src = fallback; } : null;
        img.src = url || fallback;
    }
    function contactLink(kind, value) {
        const text = String(value ?? '').trim();
        const isPhone = kind === 'phone';
        const el = document.createElement(text ? 'a' : 'span');
        if (text) {
            el.href = isPhone ? 'tel:' + text : 'mailto:' + encodeURIComponent(text).replace(/%40/g, '@');
            el.textContent = isPhone ? phone(text) : text;
        } else el.textContent = isPhone ? 'No phone provided' : 'No email provided';
        return el;
    }
    return {contactLink, money, phone, date, time, timestamp, range, initials, avatar, setAvatar};
})();

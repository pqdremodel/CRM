function parseProjectTime(value) {
    const match=value.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
    if(!match)return null;
    let hour=Number(match[1]),minute=Number(match[2] || 0);
    if(minute>59)return null;
    if(match[3]) {
        if(hour<1 || hour>12)return null;
        hour=hour%12+(match[3].toLowerCase()==='pm'?12:0);
    } else if(hour>23)return null;
    return String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0');
}

// Fill minutes first: typing 1, 3, 0 produces 0:01, 0:13, 1:30.
function formatProjectTimeInput(value) {
    const match = value.match(/^([0-9:]+)(\s*(?:a|p|am|pm)?)$/i);
    if (!match) return value;
    const digits = match[1].replace(/:/g, '').replace(/^0+/, '') || '0';
    if (digits.length > 4) return value;
    const padded = digits.padStart(3, '0');
    return padded.slice(0, -2) + ':' + padded.slice(-2) + match[2];
}

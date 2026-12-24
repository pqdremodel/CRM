const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function checkPNG(path, sizes) {
    const file = fs.readFileSync(path);
    assert.equal(file.toString('ascii', 1, 4), 'PNG');
    assert.equal(file.readUInt32BE(16) + 'x' + file.readUInt32BE(20), sizes, path);
}
test('all CRM pages have the PQD title, shared theme, manifest and local icons', () => {
    const manifest = JSON.parse(fs.readFileSync('manifest.json','utf8'));
    assert.equal(manifest.theme_color, '#203744');
    assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'));
    for (const icon of manifest.icons) checkPNG(icon.src, icon.sizes);
    for (const file of fs.readdirSync('.').filter(name => name.endsWith('.html'))) {
        const html = fs.readFileSync(file,'utf8');
        assert.match(html, /<title>[^<]+ · PQD Remodels<\/title>/, file);
        assert.ok(html.includes('name="theme-color" content="' + manifest.theme_color + '"'), file);
        assert.match(html, /rel="manifest" href="manifest.json"/, file);
        const icons = [...html.matchAll(/rel="(?:icon|apple-touch-icon)"[^>]*sizes="([^"]+)" href="([^"]+)"/g)];
        assert.deepEqual(icons.map(m => m[1]), ['16x16','32x32','48x48','180x180'], file);
        for (const [,sizes,path] of icons) checkPNG(path, sizes);
    }
});
test('notifications resolve their fallback icon relative to the installed application', () => {
    const handlers = {};
    let notification;
    const registration = {scope:'https://example.invalid/crm/', showNotification(title, options) { notification = options; }};
    vm.runInNewContext(fs.readFileSync('sw.js','utf8'), {
        URL, navigator:{}, self:{registration, addEventListener(key,fn) { handlers[key] = fn; }}
    });
    handlers.push({data:{json:()=>({url:'messages.html'})}, waitUntil() {}});
    assert.equal(notification.icon, registration.scope + 'assets/icon-192.png');
    assert.equal(notification.data, 'messages.html');
});

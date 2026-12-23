// Publish the browser application only. Local fixtures, test previews, database
// imports, migrations and developer tools don't belong in the hosted CRM.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist');
fs.mkdirSync(output, {recursive: true});
for (const entry of fs.readdirSync(root, {withFileTypes: true})) {
    if (!entry.isFile() || entry.name === 'local-data.js') continue;
    if (entry.name === 'manifest.json' || /\.(html|css|js)$/.test(entry.name)) {
        fs.copyFileSync(path.join(root, entry.name), path.join(output, entry.name));
    }
}
fs.mkdirSync(path.join(output,'assets'), {recursive:true});
fs.copyFileSync(path.join(root,'assets/pqd-logo.png'), path.join(output,'assets/pqd-logo.png'));

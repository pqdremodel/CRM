const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
function setup() {
    let finish;
    const profile = new Promise(resolve => finish = resolve);
    const remote = { auth: { getSession: async () => ({ data: { session: { user: { id: 'owner', email: 'owner@example.test' } } } }) },
        from: () => ({ select() { return this; }, eq() { return this; }, single: () => profile }) };
    const context = { window: { supabase: { createClient: () => remote } }, supabase: {}, console,
        setTimeout() {}, document: { getElementById: () => null } };
    vm.createContext(context); vm.runInContext(fs.readFileSync('supabase.js', 'utf8'), context);
    return { context, finish };
}
test('page auth resolves while the profile request is still pending', async () => {
    const { context, finish } = setup();
    const user = await Promise.race([vm.runInContext('requireAuth()', context), new Promise((_, reject) => setTimeout(() => reject(new Error('Profile blocked page loading')), 100))]);
    assert.equal(user.getDisplayName(), 'owner@example.test');
    finish({ data: { first_name: 'Sam' } });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(user.getDisplayName(), 'Sam');
});
test('settings explicitly waits for the saved profile before filling editable fields', async () => {
    const { context, finish } = setup();
    let resolved = false;
    const pending = vm.runInContext('requireAuth({waitForProfile:true})', context).then(user => { resolved = true; return user; });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(resolved, false);
    finish({ data: { first_name: 'Sam' } });
    assert.equal((await pending).getDisplayName(), 'Sam');
});

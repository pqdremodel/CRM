const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
process.env.TZ = 'America/Los_Angeles';
const display = vm.runInNewContext(fs.readFileSync('presentation.js','utf8') + '\ncrmDisplay');
test('estimates keep zero, cents, signs and nonstandard input distinct from missing values', () => {
    for (const [input, result] of [[0,'$0'],['$0.00','$0'],[null,'Not set'],['  ','Not set'],
        [42500,'$42,500'],['$42,500.00','$42,500'],['-$2,345.25','-$2,345.25'],
        ['($25.50)','-$25.50'],['$-9','-$9'],['$10–$25','$10–$25'],['1,2','1,2']]) {
        assert.equal(display.money(input),result);
    }
    assert.equal(display.money(42500,true),'$42,500.00');
    assert.equal(display.money(0,true),'$0');
});
test('US phone display keeps country codes and extensions and leaves other values alone', () => {
    assert.equal(display.phone('3605550123'),'(360) 555-0123');
    assert.equal(display.phone('+1.360.555.0123 ext. 7'),'+1 (360) 555-0123 ext. 7');
    for (const n of ['(360) 555-0123','+44 20 7946 0018','360-555','12345','1-800-FLOWERS']) assert.equal(display.phone(n),n);
});
test('date-only and calendar days survive DST, midnight and year changes', () => {
    assert.equal(display.date('2026-12-23'),'Dec 23, 2026');
    const now = new Date('2026-03-08T23:45:00-07:00');
    for (const [value,result] of [
        ['2026-03-09T06:37:00Z','Today · 11:37 PM'],
        ['2026-03-07T23:55:00-08:00','Yesterday · 11:55 PM'],
        ['2026-03-09T07:00:00Z','Tomorrow · 12:00 AM'],
        ['2026-12-23T15:37:00','Dec 23 · 3:37 PM'],
        ['2025-12-23T15:37:00','Dec 23, 2025 · 3:37 PM']
    ]) assert.equal(display.timestamp(value,true,now),result);
    assert.equal(display.date('2026-10-31',true,new Date('2026-11-01T23:50:00-08:00')),'Yesterday');
    assert.equal(display.range('2026-12-31T23:00','2027-01-01T01:00',false),'Dec 31, 2026 · 11:00 PM – Jan 1, 2027 · 1:00 AM');
    assert.equal(display.timestamp(null),'Not set');
});
test('profile images use names after failure and never derive initials from email', () => {
    assert.equal(display.initials('Alex R Sample'),'AS');
    assert.equal(display.initials('user@example.invalid'),'');
    const image = {};
    display.setAvatar(image,'Alex Sample','https://example.invalid/image');
    assert.equal(image.src,'https://example.invalid/image');
    image.onerror();
    assert.equal(image.src,display.avatar('Alex Sample'));
    assert.equal(image.onerror,null);
});

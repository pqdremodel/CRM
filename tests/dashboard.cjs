const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const context = { document: { addEventListener() {} } };
vm.createContext(context);
vm.runInContext(fs.readFileSync('project-progress.js', 'utf8'), context);
vm.runInContext(fs.readFileSync('dashboard.js', 'utf8'), context);
const overview = context.projectOverview;
test('dashboard uses saved completion and explicit step advancement', () => {
    const project = { status: 'Ongoing', project_steps: [
        { title: 'Review', tasks: [{ completed: true }, { completed: true }] },
        { title: 'Confirm', tasks: [{ completed: false }] }
    ] };
    const first = overview(project);
    assert.equal(first.done, 2); assert.equal(first.percent, 67);
    assert.equal(first.index, 0); assert.equal(first.nextTask, undefined);
    project.project_steps[0].advanced = true;
    assert.equal(overview(project).index, 1);
    assert.equal(overview(project).nextTask.completed, false);
});
test('missing procedures and completed projects do not invent tasks', () => {
    const blank = overview({});
    assert.equal(blank.tasks.length, 0); assert.equal(blank.percent, 0);
    assert.equal(blank.step, undefined);
    assert.equal(overview({ status: 'Complete' }).complete, true);
});

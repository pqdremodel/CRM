const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('completion procedure includes approved steps, details, and four templates',()=>{
 const steps=JSON.parse(fs.readFileSync('procedures/project-completion.json','utf8')),tasks=steps.flatMap(s=>s.tasks);
 assert.equal(steps.length,4);assert.equal(tasks.length,13);assert.equal(tasks.filter(t=>t.template).length,4);
 assert.ok(tasks.every(t=>t.description && !t.completed));
 assert.ok(tasks.find(t=>t.id==='completion-followup-email').description.includes('7 days'));
 assert.ok(tasks.find(t=>t.id==='completion-followup-text').description.includes('14 days'));
 assert.ok(tasks.filter(t=>t.template).every(t=>t.template.includes('https://g.page/r/CWO5bP6Jx4yaEBM/review')));
});

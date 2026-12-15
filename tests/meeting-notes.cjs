const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
class El {
 constructor(tag){this.tag=tag;this.children=[];this.listeners={};}
 append(...items){this.children.push(...items);}
 addEventListener(event,fn){this.listeners[event]=fn;}
 focus(){this.focused=true;}
 all(tag){return this.children.flatMap(el=>[...(el.tag===tag?[el]:[]),...el.all(tag)]);}
}
test('individual notes load, add, label and snapshot independently',()=>{
 const host=new El('div'),window={confirm:()=>true},saved=[{id:'old',label:'Existing',text:'Keep me'}];let changed=0;
 vm.runInNewContext(fs.readFileSync('meeting-notes.js','utf8'),{window,document:{createElement:tag=>new El(tag)},crypto:{randomUUID:()=> 'new'}});
 const editor=window.mountMeetingNotes(host,saved,()=>changed++);
 host.all('button').find(b=>b.textContent==='+ Add note').listeners.click();
 const title=host.all('input')[1],body=host.all('textarea')[1];
 assert.equal(title.focused,true);title.value='Materials';title.listeners.input();body.value='Oak cabinets';body.listeners.input();
 const snapshot=editor.snapshot();assert.equal(snapshot.length,2);assert.equal(snapshot[1].label,'Materials');assert.equal(snapshot[1].text,'Oak cabinets');
 snapshot[0].text='Changed copy';assert.equal(editor.snapshot()[0].text,'Keep me');assert.equal(saved.length,1);assert.equal(changed,3);
 const remove=host.all('button').find(b=>b.textContent==='Delete note');window.confirm=()=>false;remove.listeners.click();assert.equal(editor.snapshot().length,2);window.confirm=()=>true;remove.listeners.click();
 assert.equal(editor.snapshot().length,1);assert.equal(editor.snapshot()[0].label,'Materials');

});

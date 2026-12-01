const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
function setup({failMetadata=false,conflict=false}={}){
 let attachments=[],uploads=0,writes=0;
 const context={crypto:{randomUUID:()=> 'file-id'},supabaseClient:{storage:{from:()=>({upload:async()=>{uploads++;return {error:null};}})},from:table=>{
  assert.equal(table,'clients');let payload;
  const query={select(){return query},eq(){return query},single:async()=>({data:{attachments:structuredClone(attachments)}}),update(value){payload=value;return query},then(resolve){writes++;if(failMetadata){failMetadata=false;return Promise.resolve({error:new Error('Offline')}).then(resolve)}if(conflict){conflict=false;return Promise.resolve({data:[]}).then(resolve)}attachments=payload.attachments;return Promise.resolve({data:[{id:'project'}]}).then(resolve)}};return query;
 }}};
 vm.createContext(context);vm.runInContext(fs.readFileSync('project-uploads.js','utf8'),context);
 return {save:entry=>context.uploadProjectAttachment('project',entry,'user'),stats:()=>({attachments,uploads,writes})};
}
test('uploads attach to a project without sending messages',async()=>{
 const app=setup(),entry={file:{name:'plan.pdf',type:'application/pdf',size:123}};await app.save(entry);
 assert.equal(app.stats().uploads,1);assert.equal(app.stats().attachments[0].name,'plan.pdf');assert.match(entry.path,/user\/projects\/project\//);
});
test('retry after metadata failure reuses uploaded file',async()=>{
 const app=setup({failMetadata:true}),entry={file:{name:'photo.png',type:'image/png',size:456}};
 await assert.rejects(()=>app.save(entry),/Offline/);await app.save(entry);
 assert.equal(app.stats().uploads,1);assert.equal(app.stats().attachments.length,1);
});
test('concurrent attachment change retries metadata without uploading twice',async()=>{
 const app=setup({conflict:true}),entry={file:{name:'scope.txt',type:'text/plain',size:12}};await app.save(entry);await app.save(entry);
 assert.equal(app.stats().uploads,1);assert.equal(app.stats().attachments.length,1);
});

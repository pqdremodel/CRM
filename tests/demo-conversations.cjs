const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
test('demo reads are per user and newly added messages remain unread',()=>{
 const values=new Map();
 const context={localStorage:{getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)}};
 vm.createContext(context); vm.runInContext(fs.readFileSync('demo-conversations.js','utf8'),context);
 const conversation={messages:[{id:1},{id:2}]};
 assert.equal(context.unreadDemoMessages(conversation,'sam').length,2);
 context.markDemoRead(conversation,'sam');
 assert.equal(context.unreadDemoMessages(conversation,'sam').length,0);
 assert.equal(context.unreadDemoMessages(conversation,'alex').length,2);
 conversation.messages.push({id:3});
 assert.equal(context.unreadDemoMessages(conversation,'sam').length,1);
});

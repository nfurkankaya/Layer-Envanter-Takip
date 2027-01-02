const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('supabase/functions/layer-bambu-cloud/index.ts','utf8');
const poll=src.slice(src.indexOf('async function poll(row:'),src.indexOf('async function pollDevice('));
const js=require('esbuild').transformSync(poll,{loader:'ts'}).code;
test('one Bambu login routes two tasks by serial and isolates an absent device',async()=>{
 const calls=[],requests=[],outcomes=[];
 let concurrent=0;
 const context={W:{cloudDevices:x=>x},upstream:async path=>{
  requests.push(path);
  return path.endsWith('/bind')?[{serial:'a'},{serial:'b'}]:[{dev_id:'b',task_id:'job2'},{dev_id:'a',task_id:'job1'}];
 },rpc:async(name,args)=>outcomes.push(args.p_status),account:async()=>['a','c','b'].map(serial=>({serial,printerId:'printer-'+serial,generation:'gen-'+serial})),
 pollDevice:async(row,device,print)=>{
  assert.equal(concurrent++,0);
  await new Promise(r=>setImmediate(r));
  calls.push([row.printerId,row.generation,device?.serial,print?.task_id]);
  concurrent--;
 }};
 await vm.runInNewContext(js+';poll({userId:"account",generation:"g"})',context);
 assert.equal(requests.length,2);
 assert.deepEqual(calls,[['printer-a','gen-a','a','job1'],['printer-c','gen-c',undefined,undefined],['printer-b','gen-b','b','job2']]);
 assert.deepEqual(outcomes,['connected']);
});

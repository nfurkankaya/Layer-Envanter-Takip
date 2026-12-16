const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
async function fixture(){
  const nodes=new Map(),events={},timers=[],intervals=[],calls=[],storage=new Map();
  const node=()=>({hidden:false,dataset:{},classList:{add(){},remove(){}},setAttribute(){},textContent:''});
  nodes.set('cloud-gate',node());nodes.set('cloud-message',node());
  storage.set('layer-auto-backup-day',new Date().toISOString().slice(0,10));
  let remote={payload:{products:[],set:{}},revision:1},realtime,normalizations=0;
  const db={auth:{getSession:async()=>({data:{session:{user:{id:'test'}}}}),onAuthStateChange(){}},
    from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{display_name:'Test'}}),single:async()=>({data:remote})})})}),
    rpc:async(name,args)=>{calls.push(args);return {data:[{revision:++remote.revision}]}},
    channel:()=>({on(type,filter,callback){realtime=callback;return this},subscribe(callback){callback('SUBSCRIBED');return this}})};
  const context={console,JSON,Date,Math,Number,Array,Object,String,Promise,
    navigator:{onLine:true},S:remote.payload,toast(){},esc:s=>s,render(){},
    normalizeAppData(){normalizations++},
    localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    document:{hidden:false,getElementById:id=>nodes.get(id),createElement:node,
      body:{classList:{add(){},remove(){}},appendChild:n=>nodes.set(n.id,n)},addEventListener:(name,fn)=>events[name]=fn},
    addEventListener:(name,fn)=>events[name]=fn,
    setTimeout:fn=>{timers.push(fn);return timers.length},clearTimeout(){},setInterval:fn=>intervals.push(fn),
    supabase:{createClient:()=>db}};
  context.window=context;vm.createContext(context);
  vm.runInContext(fs.readFileSync('cloud.js','utf8'),context);
  events.DOMContentLoaded();await settle();
  return {context,db,calls,timers,intervals,events,nodes,storage,setRemote:r=>remote=r,emit:r=>realtime({new:r}),normalized:()=>normalizations};
}
async function settle(){for(let i=0;i<12;i++)await Promise.resolve()}
test('save errors remain visible and retry the newest pending snapshot',async()=>{
  const f=await fixture();let reject;
  f.db.rpc=()=>new Promise((_,r)=>reject=r);
  f.context.S={products:[{id:'first'}]};f.context.save();f.timers.shift()();
  f.context.S={products:[{id:'newest'}]};f.context.save();reject(new Error('offline'));await settle();
  assert.equal(f.nodes.get('layer-sync-status').dataset.error,'true');
  f.db.rpc=async(name,args)=>{f.calls.push(args);return {data:[{revision:2}]}};
  await f.timers.pop()();await settle();
  assert.equal(f.calls[0].p_payload.products[0].id,'newest');
  assert.equal(f.context.layerHasUnsyncedChanges(),false);
});
test('revision conflicts preserve local data and stop writes',async()=>{
  const f=await fixture();f.db.rpc=async()=>({error:{code:'40001'}});
  f.context.S={products:[{id:'local'}]};f.context.save();await f.timers.shift()();
  assert.equal(f.context.layerHasUnsyncedChanges(),true);
  assert.match(f.storage.get('atolye-v1-before-cloud'),/local/);
  assert.equal(f.nodes.get('layer-sync-status').dataset.error,'true');
});
test('remote changes normalize data and do not overwrite pending local edits',async()=>{
  const f=await fixture(),before=f.normalized();
  f.emit({revision:2,payload:{products:[{id:'remote'}]}});
  assert.equal(f.context.S.products[0].id,'remote');assert.equal(f.normalized(),before+1);
  f.context.S={products:[{id:'local'}]};f.context.save();
  f.emit({revision:3,payload:{products:[{id:'other'}]}});
  assert.equal(f.context.S.products[0].id,'local');assert.equal(f.context.layerHasUnsyncedChanges(),true);
});
test('periodic refresh recovers missed realtime updates',async()=>{
  const f=await fixture();f.setRemote({revision:4,payload:{products:[{id:'fallback'}]}});
  f.intervals[0]();await settle();assert.equal(f.context.S.products[0].id,'fallback');
});

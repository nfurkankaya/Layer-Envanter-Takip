const {test}=require('node:test'),assert=require('node:assert/strict');
const {createUpdater,validateManifest}=require('./live-update-core.cjs');
const target={schema:1,runtime:'native-a',version:'1.2.0+0123456789abcdef',checksum:'a'.repeat(64),url:'https://nfurkankaya.github.io/Layer-Envanter-Takip/updates/a.zip'};
function fixture(overrides={}){const calls=[];let idle=true;const bundle={id:'update',version:target.version,checksum:target.checksum,status:'pending'};
 const plugin={current:async()=>({bundle:{id:'builtin'}}),list:async()=>({bundles:[]}),download:async options=>{calls.push('download');return bundle;},set:async()=>calls.push('set'),...overrides};
 const controller=createUpdater({plugin,manifest:async()=>target,runtime:'native-a',builtinVersion:'1.2.0+0000000000000000',canApply:()=>idle});
 return {calls,controller,bundle,idle:value=>idle=value};}
test('downloads matching runtime and verifies checksum before activating',async()=>{const f=fixture();await f.controller.check();assert.deepEqual(f.calls,['download','set']);});
test('pending writes or open forms defer activation',async()=>{const f=fixture();f.idle(false);await f.controller.check();assert.deepEqual(f.calls,['download']);f.idle(true);await f.controller.apply();assert.deepEqual(f.calls,['download','set']);});
test('unchanged native bundle does not download itself',async()=>{const f=fixture({current:async()=>({bundle:{id:'active',version:target.version}})});await f.controller.check();assert.deepEqual(f.calls,[]);});
test('failed bundle is not installed again after rollback',async()=>{const f=fixture({list:async()=>({bundles:[{version:target.version,status:'error'}]})});await f.controller.check();assert.deepEqual(f.calls,[]);});
test('corrupted download never activates',async()=>{const f=fixture();f.bundle.checksum='bad';await f.controller.check();assert.deepEqual(f.calls,['download']);await f.controller.apply();assert.deepEqual(f.calls,['download']);});
test('interrupted network leaves installed app untouched',async()=>{const f=fixture({download:async()=>{throw Error('offline')}});await f.controller.check();assert.deepEqual(f.calls,[]);});
test('native mismatch requires a native app update',()=>{assert.equal(validateManifest({...target,runtime:'native-b'},'native-a'),null);});
test('other hosts, HTTP, query tricks and invalid checksums are rejected',()=>{for(const url of ['http://nfurkankaya.github.io/Layer-Envanter-Takip/updates/a.zip','https://evil.example/a.zip','https://nfurkankaya.github.io/else/a.zip','https://nfurkankaya.github.io/Layer-Envanter-Takip/updates/a.zip?redirect=evil'])assert.throws(()=>validateManifest({...target,url},'native-a'));assert.throws(()=>validateManifest({...target,checksum:'bad'},'native-a'));});
test('overlapping checks perform only one download',async()=>{let resolve;const f=fixture({download:()=>new Promise(r=>resolve=r)});const first=f.controller.check();await new Promise(r=>setImmediate(r));await f.controller.check();resolve(f.bundle);await first;assert.deepEqual(f.calls,['set']);});
test('manual apply skips idle delay but never bypasses unsaved-change guard',async()=>{
 const calls=[];let unsaved=true;const controller=createUpdater({plugin:{current:async()=>({bundle:{id:'builtin'}}),list:async()=>({bundles:[]}),download:async()=>({id:'new',version:target.version,checksum:target.checksum}),set:async()=>calls.push('apply')},manifest:async()=>target,runtime:'native-a',builtinVersion:'1.2.0+0000000000000000',canApply:manual=>manual&&!unsaved,status:state=>calls.push(state)});
 await controller.check();assert.equal(await controller.apply(true),false);assert(calls.includes('blocked'));unsaved=false;assert.equal(await controller.apply(true),true);assert(calls.includes('apply'));
});

test('resume automatically applies an already verified package without downloading twice',async()=>{
 const f=fixture();f.idle(false);await f.controller.check();await f.controller.check();
 assert.deepEqual(f.calls,['download']);f.idle(true);await f.controller.check();
 assert.deepEqual(f.calls,['download','set']);
});

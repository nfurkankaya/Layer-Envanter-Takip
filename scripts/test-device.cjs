const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('workshop-ui.js','utf8');
const adapter=src.slice(src.indexOf('const protocols='),src.indexOf(' function detach('));
function fixture(fetch){
 return vm.runInNewContext(adapter+';({deviceReading,deviceUrl,readDevice})',{URL,fetch,AbortController,setTimeout,clearTimeout,window:{addEventListener(){}}});
}
test('Three printer status formats preserve missing values and units',()=>{
 const {deviceReading:read}=fixture();
 const m=read('moon',{result:{status:{print_stats:{state:'printing'},virtual_sdcard:{progress:.42},extruder:{temperature:202}}}});
 assert.equal(m.percent,42);assert.equal(m.nozzle,202);assert.equal(m.remainingMinutes,null);
 const o=read('octo',{state:'Printing',progress:{completion:41,printTimeLeft:121}});
 assert.equal(o.percent,41);assert.equal(o.remainingMinutes,3);
 const p=read('prusa',{printer:{state:'IDLE',temp_bed:22}});
 assert.equal(p.state,'IDLE');assert.equal(p.bed,22);assert.equal(p.percent,null);
 assert.throws(()=>read('moon',{result:{}}));
});
test('Direct monitoring rejects credentials in URLs and unsafe schemes',()=>{
 const {deviceUrl:url}=fixture();
 for(const value of ['http://printer.test','https://key@printer.test','https://printer.test/?key=x','file:///printer'])assert.throws(()=>url(value,'octo'));
 assert.equal(url('https://printer.test/proxy','octo'),'https://printer.test/proxy/api/job');
});
test('Direct monitoring sends only GET requests without cookies or redirect forwarding',async()=>{
 let observed;
 const {readDevice}=fixture(async(url,options)=>{observed=options;return {ok:false,status:401}});
 await assert.rejects(readDevice({url:'https://printer.test/api/job',key:'example',kind:'octo'}),/Yetki/);
 assert.equal(observed.redirect,'error');assert.equal(observed.method,'GET');assert.equal(observed.credentials,'omit');assert.equal(observed.headers['X-Api-Key'],'example');
});

const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {respond}=require('./layer-mcp.cjs');
test('MCP exposes only a user-provided summary and no writes',t=>{
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'layer-test-'));
 const file=path.join(dir,'layer-ozet.json');
 t.after(()=>{fs.unlinkSync(file);fs.rmdirSync(dir)});
 const call=(method,name)=>respond({id:1,method,params:{name}},file);
 assert(call('initialize').result.capabilities.tools);
 assert.equal(call('tools/list').result.tools.length,1);
 assert.equal(call('tools/call','layer_summary').result.isError,true);
 fs.writeFileSync(file,JSON.stringify({generatedAt:new Date().toISOString(),customers:['secret'],criticalProducts:[],criticalFilaments:[],printers:[{name:'P2S',status:'Boşta',token:'secret'}]}));
 const text=call('tools/call','layer_summary').result.content[0].text;
 assert(text.includes('P2S'));assert(!text.includes('secret'));
 assert.equal(call('tools/call','delete').error.code,-32601);
});
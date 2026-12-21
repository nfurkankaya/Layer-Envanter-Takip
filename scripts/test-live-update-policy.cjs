const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const html=fs.readFileSync('index.html','utf8');
const guard=html.match(/<script>\s*(window\.layerCanApplyUpdate=function[\s\S]*?)<\/script>/)[1];

function fixture(){
  const nodes=new Map();
  const document={
    hidden:false,
    activeElement:{matches:()=>false},
    querySelectorAll:selector=>selector.split(',').map(key=>nodes.get(key)).filter(Boolean),
    getElementById:id=>nodes.get('#'+id)
  };
  const window={layerHasUnsyncedChanges:()=>false};
  function show(key,properties={}){
    nodes.set(key,{closest:()=>null,getClientRects:()=>[{}],...properties});
  }
  vm.runInNewContext(guard,{window,document});
  return {window,document,show,hide:key=>nodes.delete(key),safe:manual=>window.layerCanApplyUpdate(manual)};
}

test('an untouched login screen permits immediate automatic updates',()=>{
  const f=fixture();
  f.show('#cloud-gate');f.show('#cloud-login');f.show('#cloud-password',{value:''});
  assert.equal(f.safe(),true);
  f.show('#cloud-password',{value:'entered'});
  assert.equal(f.safe(),false);
  assert.equal(f.safe(true),false);
});

test('automatic update waits for forms, active inputs and unsynced data',()=>{
  const f=fixture();
  assert.equal(f.safe(),true);
  f.show('.sheet');assert.equal(f.safe(),false);f.hide('.sheet');
  f.show('#feature-modal');assert.equal(f.safe(),false);f.hide('#feature-modal');
  f.document.activeElement={matches:()=>true};assert.equal(f.safe(),false);f.document.activeElement={matches:()=>false};
  f.window.layerHasUnsyncedChanges=()=>true;assert.equal(f.safe(),false);assert.equal(f.safe(true),false);
  f.window.layerHasUnsyncedChanges=()=>false;assert.equal(f.safe(),true);
  f.document.hidden=true;assert.equal(f.safe(),false);
});

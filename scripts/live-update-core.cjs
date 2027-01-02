const ORIGIN='https://nfurkankaya.github.io';
const PREFIX='/Layer-Envanter-Takip/updates/';
function validateManifest(value,runtime){
 if(!value||value.schema!==1||value.runtime!==runtime)return null;
 if(!/^1\.2\.0\+[a-f0-9]{16}$/.test(value.version)||! /^[a-f0-9]{64}$/.test(value.checksum))throw Error('Geçersiz güncelleme bilgisi');
 const url=new URL(value.url);if(url.origin!==ORIGIN||!url.pathname.startsWith(PREFIX)||!url.pathname.endsWith('.zip')||url.username||url.password||url.search||url.hash)throw Error('Güncelleme adresine izin verilmiyor');
 return {version:value.version,url:url.href,checksum:value.checksum};
}
function createUpdater({plugin,manifest,runtime,builtinVersion,canApply,status=()=>{}}){
 let checking=false,applying=false,pending=null;
 async function apply(manual=false){if(!pending||applying||checking)return false;if(!canApply(manual)){if(manual)status('blocked');return false;}applying=true;status('applying');try{await plugin.set({id:pending.id});return true;}catch(error){pending=null;applying=false;status('error',error);return false;}}
 async function check(){
  if(checking||applying)return;checking=true;
  try{
   const target=validateManifest(await manifest(),runtime);if(!target){pending=null;status('incompatible');return;}
   const current=await plugin.current();const version=current.bundle.id==='builtin'?builtinVersion:current.bundle.version;if(version===target.version){pending=null;status('current');return;}
   if(pending?.version===target.version&&pending.checksum===target.checksum){status('ready');checking=false;return apply();}
   pending=null;
   const {bundles}=await plugin.list();const existing=bundles.find(b=>b.version===target.version);
   if(existing?.status==='error'){pending=null;status('rollback');return;}
   if(existing&&existing.checksum===target.checksum&&['success','pending'].includes(existing.status))pending=existing;
   else{status('downloading');pending=await plugin.download(target);}
   // Native code verifies SHA-256 before activation; require a matching acknowledgement too.
   if(pending.checksum!==target.checksum){pending=null;throw Error('Güncelleme dosyası doğrulanamadı');}
   status('ready');
  }catch(error){status('error',error);}finally{checking=false;}
  if(pending)await apply();
 }
 return {check,apply};
}
module.exports={createUpdater,validateManifest};

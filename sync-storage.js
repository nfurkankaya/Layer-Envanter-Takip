(function(){
 'use strict';
 let dbPromise;
 function database(){return dbPromise||(dbPromise=new Promise((resolve,reject)=>{const r=indexedDB.open('layer-sync-v2',1);r.onupgradeneeded=()=>r.result.createObjectStore('outbox');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);}));}
 window.LayerOutbox={async get(key){const db=await database();return new Promise((resolve,reject)=>{const r=db.transaction('outbox').objectStore('outbox').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});},async put(key,value){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('outbox','readwrite');tx.objectStore('outbox').put(value,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Cihaz kaydı durdu'));});}};
 window.createLayerMedia=function(db){
  const bucket=db.storage.from('layer-media'),models=db.storage.from('layer-models'),cache=new Map(),uploads=new Map();
  const readData=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});
  async function uploadModel(blob,extension){if(!['stl','3mf'].includes(extension)||!blob.size||blob.size>25*1024*1024)throw Error('STL/3MF dosyası 25 MB sınırında olmalı');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');const path='workspace/'+hash+'.'+extension;const result=await models.upload(path,blob,{upsert:false,contentType:'application/octet-stream'});if(result.error&&!/already exists|duplicate/i.test(result.error.message))throw result.error;return 'layer-models:'+path;}
  async function downloadModel(ref){if(!/^layer-models:workspace\/[a-f0-9]{64}\.(stl|3mf)$/.test(ref))throw Error('Model dosyası referansı geçersiz');const r=await models.download(ref.slice(13));if(r.error)throw r.error;return r.data;}
  window.layerUploadModel=uploadModel;
  window.layerDownloadModel=async(ref,name)=>{const blob=await downloadModel(ref);if(window.shareLayerBinary)return window.shareLayerBinary(name,blob);const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);};
  async function externalize(value){
   if(typeof value==='string'&&/^layer-model-data:(stl|3mf):/.test(value)){const match=value.match(/^layer-model-data:(stl|3mf):(data:application\/octet-stream;base64,.*)$/);if(!match)throw Error('Model yedeği okunamadı');return uploadModel(await (await fetch(match[2])).blob(),match[1]);}
   if(typeof value==='string'&&/^data:image\/(jpeg|png|webp);base64,/.test(value)){
    if(uploads.has(value))return uploads.get(value);
    const task=(async()=>{const blob=await (await fetch(value)).blob();const bytes=await blob.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');const path='workspace/'+hash+'.'+blob.type.split('/')[1];const response=await bucket.upload(path,blob,{upsert:false,contentType:blob.type});if(response.error&&!/already exists|duplicate/i.test(response.error.message))throw response.error;return 'layer-media:'+path;})();uploads.set(value,task);try{return await task;}catch(error){uploads.delete(value);throw error;}
   }
   if(Array.isArray(value)){const out=[];for(const x of value)out.push(await externalize(x));return out;}
   if(value&&typeof value==='object'){const out={};for(const k of Object.keys(value))out[k]=await externalize(value[k]);return out;}return value;
  }
  async function resolve(state){const paths=new Set();function visit(x){if(typeof x==='string'&&x.startsWith('layer-media:'))paths.add(x.slice(12));else if(x&&typeof x==='object')Object.values(x).forEach(visit);}visit(state);const missing=[...paths].filter(p=>!cache.has(p)||cache.get(p).expires<Date.now());if(missing.length){const result=await bucket.createSignedUrls(missing,3600);if(result.error)throw result.error;for(const item of result.data||[])if(item.signedUrl)cache.set(item.path,{url:item.signedUrl,expires:Date.now()+3300000});}}
  async function portable(value){if(typeof value==='string'&&value.startsWith('layer-models:')){const blob=await downloadModel(value);return 'layer-model-data:'+value.split('.').pop()+':'+await readData(new Blob([blob],{type:'application/octet-stream'}));}if(typeof value==='string'&&value.startsWith('layer-media:')){const r=await bucket.download(value.slice(12));if(r.error)throw r.error;return readData(r.data);}if(Array.isArray(value)){const out=[];for(const x of value)out.push(await portable(x));return out;}if(value&&typeof value==='object'){const out={};for(const k of Object.keys(value))out[k]=await portable(value[k]);return out;}return value;}
  window.layerPhotoUrl=value=>typeof value==='string'&&value.startsWith('layer-media:')?(cache.get(value.slice(12))?.url||'layer.svg'):value;
  return {externalize,resolve,portable};
 };
})();

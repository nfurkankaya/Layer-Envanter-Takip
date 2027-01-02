import {createClient} from '@supabase/supabase-js';
import {App} from '@capacitor/app';
import {Filesystem,Directory,Encoding} from '@capacitor/filesystem';
import {Share} from '@capacitor/share';
import './live-update.js';
window.supabase={createClient};
App.addListener('backButton',()=>history.back());
window.shareLayerBackup=async(name,blob)=>{
  const file=await Filesystem.writeFile({path:name,data:await blob.text(),directory:Directory.Cache,encoding:Encoding.UTF8});
  await Share.share({title:'Yazıcı Atölyem yedeği',files:[file.uri]});
};
window.shareLayerBinary=async(name,blob)=>{
 const safeName=String(name).replace(/[^a-zA-Z0-9._-]/g,'_');
 const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob);});
 const file=await Filesystem.writeFile({path:safeName,data,directory:Directory.Cache});
 await Share.share({title:'Yazıcı Atölyem model dosyası',files:[file.uri]});
};

import {createClient} from '@supabase/supabase-js';
import {App} from '@capacitor/app';
import {Filesystem,Directory,Encoding} from '@capacitor/filesystem';
import {Share} from '@capacitor/share';
import './live-update.js';
window.supabase={createClient};
App.addListener('backButton',()=>history.back());
window.shareLayerBackup=async(name,blob)=>{
  const file=await Filesystem.writeFile({path:name,data:await blob.text(),directory:Directory.Cache,encoding:Encoding.UTF8});
  await Share.share({title:'Layer yedeği',files:[file.uri]});
};

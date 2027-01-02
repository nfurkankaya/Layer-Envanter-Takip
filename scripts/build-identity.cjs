const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const files=['capacitor.config.json','android/app/build.gradle','android/app/src/main/AndroidManifest.xml','android/app/src/main/java/com/layer/envanter/MainActivity.java','ios/App/App/Info.plist','ios/App/App/AppDelegate.swift'];
function hash(items){const h=crypto.createHash('sha256');for(const [key,value] of items){h.update(key+'\0');h.update(value);h.update('\0');}return h.digest('hex');}
const text=file=>fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
// Display labels do not change the native bridge contract of existing installs.
function runtimeText(file){
 const value=text(file);
 if(file==='capacitor.config.json')return value.replace('"appName": "Yazıcı Atölyem"','"appName": "Layer"');
 if(file==='ios/App/App/Info.plist')return value.replace('<string>Yazıcı Atölyem</string>','<string>Layer</string>');
 return value;
}
function identity(){
 const pkg=JSON.parse(text('package.json'));
 const nativeDependencies=Object.entries(pkg.dependencies).filter(([name])=>name.startsWith('@capacitor/')||name.startsWith('@capgo/')).sort();
 const runtime=hash([...files.map(f=>[f,runtimeText(f)]),['native-dependencies',JSON.stringify(nativeDependencies)]]);
 const appFiles=['index.html','push-client.js','workshop-model.js','workshop-ui.js','scripts/workshop-qr.js','scripts/web-supabase.js','management-model.js','management-ui.js','crm.js','erp-domain.js','erp-planning.js','erp-operations.js','management.css','features.js','studio.css','cloud-v2.js','sync-model.js','sync-storage.js','supabase-config.js','layer.svg','manifest.webmanifest','sw.js','scripts/bridge.js','scripts/live-update.js','scripts/live-update-core.cjs','scripts/build.cjs','package-lock.json'];
 const icons=fs.readdirSync('icons').sort().map(f=>['icons/'+f,fs.readFileSync(path.join('icons',f))]);
 const version='1.2.0+'+hash([['runtime',runtime],...appFiles.map(f=>[f,text(f)]),...icons]).slice(0,16);
 return {runtime,version};
}
module.exports={identity};

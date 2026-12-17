const fs=require('node:fs');
const {buildSync}=require('esbuild');
fs.mkdirSync('www',{recursive:true});
for(const path of ['features.js','studio.css','cloud-v2.js','sync-model.js','sync-storage.js','supabase-config.js','layer.svg','icons','manifest.webmanifest','sw.js'])fs.cpSync(path,'www/'+path,{recursive:true});
buildSync({entryPoints:['scripts/bridge.js'],bundle:true,minify:true,outfile:'www/native.js',platform:'browser'});
fs.writeFileSync('www/index.html',fs.readFileSync('index.html','utf8').replace('<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>','<script src="native.js"></script>'));

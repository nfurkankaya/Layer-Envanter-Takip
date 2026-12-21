const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const {runtime,version}=JSON.parse(fs.readFileSync('www/layer-build.json','utf8'));
for(const asset of ['workshop-model.js','workshop-ui.js','workshop-qr.js','web-supabase.js'])fs.copyFileSync('www/'+asset,'public-site/'+asset);
const input='public-site/updates/bundle.zip',bytes=fs.readFileSync(input);
const name='layer-'+version.split('+')[1]+'.zip';fs.renameSync(input,path.join('public-site/updates',name));
fs.writeFileSync('public-site/updates/latest.json',JSON.stringify({schema:1,runtime,version,checksum:crypto.createHash('sha256').update(bytes).digest('hex'),url:'https://nfurkankaya.github.io/Layer-Envanter-Takip/updates/'+name},null,2));
console.log('Published update manifest: '+version);
// Every published source change also creates a fresh PWA shell cache.
const sw=fs.readFileSync('public-site/sw.js','utf8');
fs.writeFileSync('public-site/sw.js',sw.replace(/const cacheName=[^;]+;/,"const cacheName='layer-shell-"+version.split('+')[1]+"';"));

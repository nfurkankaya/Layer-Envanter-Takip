'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),tls=require('node:tls'),crypto=require('node:crypto');
const readline=require('node:readline/promises'),{Writable}=require('node:stream'),dgram=require('node:dgram');
const mqtt=require('mqtt'),{createClient}=require('@supabase/supabase-js');
const Sync=require('../sync-model'),Workshop=require('../workshop-model'),ERP=require('../erp-domain');
const configDir=path.join(os.homedir(),'.layerstudio'),configPath=path.join(configDir,'bambu.json');
const supabaseUrl='https://qkvegcliggsqoyhziclu.supabase.co',publishableKey='sb_publishable_riN42r4nm2EVTVFGOMfb7Q_1S21JVhW';
let muted=false;
const out=new Writable({write(chunk,_encoding,callback){if(!muted)process.stdout.write(chunk);callback()}});
let rl;
async function ask(label,secret=false){if(!rl)rl=readline.createInterface({input:process.stdin,output:out,terminal:!!process.stdin.isTTY});if(secret){process.stdout.write(label);muted=true;}try{return (await rl.question(secret?'':label)).trim()}finally{if(secret){muted=false;process.stdout.write('\n')}}}
function privateIP(ip){return /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/.test(ip)&&ip.split('.').every(x=>Number(x)<=255)}
function savedStudioDevices(){
 if(process.platform!=='win32')return [];
 try{
  const file=path.join(process.env.APPDATA||path.join(os.homedir(),'AppData','Roaming'),'BambuStudio','BambuStudio.conf');
  const raw=fs.readFileSync(file,'utf8'),settings=JSON.parse(raw.slice(0,raw.lastIndexOf('}')+1));
  const devices={...(settings.user_access_code||{}),...(settings.access_code||{})};
  return Object.entries(devices).filter(([serial,code])=>/^[a-z0-9]{6,40}$/i.test(serial)&&typeof code==='string'&&code.length>=4).map(([serial,accessCode])=>({serial,accessCode}));
 }catch{return []}
}
function discover(serial){
 return new Promise(resolve=>{
  const sockets=[],timeout=setTimeout(()=>finish(null),12000);let done=false;
  function finish(ip){if(done)return;done=true;clearTimeout(timeout);for(const s of sockets)try{s.close()}catch{}resolve(ip)}
  for(const port of [2021,2022]){
   const s=dgram.createSocket({type:'udp4',reuseAddr:true});sockets.push(s);s.on('error',()=>{});
   s.on('message',(bytes,remote)=>{const data=bytes.toString();if(/bambu/i.test(data)&&data.includes(serial)&&privateIP(remote.address))finish(remote.address)});
   s.bind(port,'0.0.0.0');
  }
 });
}
async function readCertificate(ip){
 return new Promise((resolve,reject)=>{
  const socket=tls.connect({host:ip,port:8883,rejectUnauthorized:false},()=>{
   const cert=socket.getPeerCertificate();socket.end();
   if(!cert.raw)return reject(Error('Yazıcı sertifikası alınamadı'));
   resolve({fingerprint:cert.fingerprint256,pem:'-----BEGIN CERTIFICATE-----\n'+cert.raw.toString('base64').match(/.{1,64}/g).join('\n')+'\n-----END CERTIFICATE-----\n'});
  });
  socket.setTimeout(10000,()=>socket.destroy(Error('Yazıcı sertifikası zaman aşımı')));
  socket.on('error',reject);
 });
}
async function rpc(db,name,args){const {data,error}=await db.rpc(name,args);if(error)throw Error(error.message||'Bulut bağlantısı hatası');return data;}
async function signIn(){
 const password=process.env.LAYER_PASSWORD||await ask('Layer hesap şifresi: ',true);
 const db=createClient(supabaseUrl,publishableKey,{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false}});
 const {error}=await db.auth.signInWithPassword({email:'layerstudiosivas@layerstudiosivas.invalid',password});
 if(error)throw Error('Layer oturumu açılamadı');return db;
}
async function setup(db){
 const remote=await rpc(db,'layer_get_state'),printers=remote.payload.set.printers.filter(p=>!p.removedAt);
 if(!printers.length)throw Error('Layer yazıcılar bölümüne önce yazıcı ekle');
 console.log('Layer yazıcıları:');printers.forEach((p,i)=>console.log((i+1)+'. '+p.name));
 const p=printers.length===1?printers[0]:printers[Number(await ask('Yazıcı numarası: '))-1];if(!p)throw Error('Yazıcı seçimi geçersiz');
 const saved=savedStudioDevices();let serial,accessCode,ip;
 if(saved.length===1&&(await ask('Bambu Studio kayıtlı yazıcısı kullanılsın mı? (EVET/HAYIR): ')).toUpperCase()==='EVET'){
  ({serial,accessCode}=saved[0]);console.log('Kayıtlı yazıcı yerel ağda aranıyor…');ip=await discover(serial);
 }
 if(!serial){serial=await ask('Yazıcı seri numarası: ');accessCode=await ask('Yazıcının LAN erişim kodu: ',true);ip=await discover(serial);}
 if(!ip)ip=await ask('Yerel yazıcı IP adresi (yazıcı ağ ayarları): ');
 if(!privateIP(ip)||! /^[a-z0-9]{6,40}$/i.test(serial)||!accessCode)throw Error('Yerel IP, seri numarası veya erişim kodu geçersiz');
 const cert=await readCertificate(ip);console.log('Yazıcının sertifika parmak izi: '+cert.fingerprint);
 if((await ask('Bu kendi yerel yazıcınız mı? Sertifikayı kaydetmek için EVET yazın: ')).toUpperCase()!=='EVET')throw Error('Sertifika kaydedilmedi');
 fs.mkdirSync(configDir,{recursive:true,mode:0o700});
 const config=fs.existsSync(configPath)?JSON.parse(fs.readFileSync(configPath,'utf8')):{printers:[]};
 config.printers=config.printers.filter(x=>x.id!==p.id&&x.serial!==serial);
 config.printers.push({id:p.id,ip,serial,accessCode,certificate:cert.pem,fingerprint:cert.fingerprint});
 fs.writeFileSync(configPath,JSON.stringify(config,null,2),{mode:0o600});console.log('Yazıcı bağlantısı yerel bilgisayara kaydedildi.');
}
async function commitReport(db,id,report,session){
 for(let attempt=0;attempt<3;attempt++){
  const remote=await rpc(db,'layer_get_state'),base=remote.payload,next=Sync.normalize(Sync.clone(base));
  const prior=next.set.printers.find(p=>p.id===id)?.bambuTelemetry;
  if(prior&&Date.parse(prior.reportedAt)>Date.parse(report.reportedAt))return;
  Workshop.processReport(next,id,report,session,ERP);
  const changes=Sync.diff(base,next);if(!changes.length)return;
  const requestId=crypto.randomUUID();
  try{await rpc(db,'layer_apply_changes',{p_id:requestId,p_changes:changes});return}
  catch(error){if(attempt===2)throw error;await new Promise(r=>setTimeout(r,750))}
 }
}
function monitor(db,config){
 if(!privateIP(config.ip)||! /^[a-z0-9]{6,40}$/i.test(config.serial)||!config.certificate||!config.fingerprint||!config.accessCode)throw Error('Yerel yazıcı yapılandırması geçersiz');
 const topic='device/'+config.serial+'/report';
 let status=null,session,lastSent=0,lastState='',pending=null,timer,delivering=false;
 const outboxPath=path.join(configDir,'bambu-outbox-'+crypto.createHash('sha256').update(config.id).digest('hex').slice(0,16)+'.json');
 const queue=fs.existsSync(outboxPath)?JSON.parse(fs.readFileSync(outboxPath,'utf8')):[];
 function persistQueue(){const temp=outboxPath+'.tmp';fs.writeFileSync(temp,JSON.stringify(queue),{mode:0o600});fs.renameSync(temp,outboxPath)}
 async function deliver(){if(delivering||!queue.length)return;delivering=true;try{while(queue.length){const entry=queue[0];await commitReport(db,config.id,entry.report,entry.session);queue.shift();persistQueue()}}catch(error){console.error('Aktarım kuyrukta, yeniden denenecek:',error.message)}finally{delivering=false}}
 const client=mqtt.connect({protocol:'mqtts',host:config.ip,port:8883,username:'bblp',password:config.accessCode,
  ca:config.certificate,rejectUnauthorized:true,allowPartialTrustChain:true,checkServerIdentity:(_host,cert)=>cert.fingerprint256===config.fingerprint?undefined:Error('Yazıcı sertifikası değişti'),
  reconnectPeriod:5000,connectTimeout:10000,keepalive:30,clientId:'layer-'+crypto.randomBytes(8).toString('hex')});
 function send(report,connection){
  lastSent=Date.now();lastState=report.state+'|'+report.task;pending=null;
  const previous=queue[queue.length-1];
  if(queue.length>1&&previous.session===connection&&previous.report.state===report.state&&previous.report.task===report.task&&['IDLE','RUNNING','PAUSE','PREPARE'].includes(report.state))queue[queue.length-1]={report,session:connection};else queue.push({report,session:connection});
  persistQueue();void deliver();
 }
 client.on('connect',()=>{session=crypto.randomUUID();status=null;client.subscribe(topic,{qos:0},error=>{if(error)console.error('Abonelik hatası:',error.message);else{console.log('Yazıcı izleniyor: '+config.serial);client.publish('device/'+config.serial+'/request',JSON.stringify({pushing:{sequence_id:'0',command:'pushall',version:1,push_target:1}}),{qos:0});}})});
 client.on('message',(received,bytes,packet)=>{
  if(received!==topic||packet.retain)return;
  try{const report=Workshop.normalizeReport(status,JSON.parse(bytes.toString()),new Date().toISOString());if(!report)return;status=report;
   const key=report.state+'|'+report.task;if(lastState!==key||Date.now()-lastSent>=30000)send(report,session);else pending={report,session};
  }catch(error){console.error('Durum paketi okunamadı:',error.message)}
 });
 client.on('offline',()=>{status=null;pending=null;lastState='';console.log('Yerel yazıcı bağlantısı bekleniyor.')});
 client.on('error',error=>console.error('Yazıcı bağlantısı:',error.message));
 timer=setInterval(()=>{if(pending&&Date.now()-lastSent>=30000)send(pending.report,pending.session);void deliver()},5000);void deliver();
 return ()=>{clearInterval(timer);client.end()};
}
async function main(){
 if(process.argv.includes('--help')){console.log('Layer Bambu: node layer-bambu-bridge.cjs --setup | node layer-bambu-bridge.cjs');rl?.close();return}
 const db=await signIn();
 if(process.argv.includes('--setup')){await setup(db);if((await ask('İzleme şimdi başlasın mı? (EVET/HAYIR): ')).toUpperCase()!=='EVET'){rl?.close();await db.auth.signOut();return}}
 if(!fs.existsSync(configPath))throw Error('Önce --setup ile yazıcıyı tanımla');
 const config=JSON.parse(fs.readFileSync(configPath,'utf8'));
 if(!Array.isArray(config.printers)||!config.printers.length)throw Error('Tanımlı yazıcı yok');
 rl?.close();const stops=config.printers.map(p=>monitor(db,p));
 process.on('SIGINT',()=>{stops.forEach(stop=>stop());process.exit(0)});
 console.log('Layer Bambu bağlantısı çalışıyor. Sonlandırmak için Ctrl+C.');
}
if(require.main===module)main().catch(error=>{console.error(error.message);rl?.close();process.exitCode=1});
module.exports={privateIP,commitReport};

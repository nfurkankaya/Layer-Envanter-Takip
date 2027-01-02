import {createClient} from "npm:@supabase/supabase-js@2.120.1";
import mqtt from "npm:mqtt@5.15.0";
import "../../../sync-model.js";
import "../../../erp-domain.js";
import "../../../workshop-model.js";
const W=(globalThis as any).LayerWorkshop, S=(globalThis as any).LayerSync, D=(globalThis as any).LayerERPDomain;
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
const origins=new Set(["https://nfurkankaya.github.io","https://localhost","http://localhost","capacitor://localhost"]);
class UpstreamError extends Error {constructor(public status:number, public limited:boolean){super(limited?"Bambu bulut erişimi geçici olarak kısıtlandı (HTTP "+status+").":status===401?"Bambu oturumu reddedildi (HTTP 401); hesabını yeniden bağla.":status===403?"Bambu bu bilgiye erişimi reddetti (HTTP 403).":"Bambu bulut isteği tamamlanamadı (HTTP "+status+").");}}
async function upstream(path:string, token="", body?:unknown){
 const r=await fetch("https://api.bambulab.com"+path,{method:body===undefined?"GET":"POST",redirect:"error",signal:AbortSignal.timeout(12000),headers:{"Content-Type":"application/json","Accept":"application/json","User-Agent":"LayerStudioManagement/1.0","X-BBL-Client-Name":"layerstudio-management","X-BBL-Client-Type":"homeautomation","X-BBL-Client-Version":"1.0.0",...(token?{Authorization:"Bearer "+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 if(!r.ok)throw new UpstreamError(r.status,r.status===429||r.status===403&&!(r.headers.get("content-type")||"").includes("json"));
 const raw=await r.text();
 if(path==="/v1/user-service/user/sendemail/code"&&!raw.trim())return {};
 let value;
 try{value=JSON.parse(raw);}catch{if(path==="/v1/user-service/user/sendemail/code"&&/^(ok|success)$/i.test(raw.trim()))return {};throw new UpstreamError(400,false);}
 if(path==="/v1/user-service/user/sendemail/code"&&value?.success===true)return value;
 if(value?.code!=null&&![0,"0",200,"200","success","ok"].includes(typeof value.code==="string"?value.code.toLowerCase():value.code))throw new UpstreamError(400,false);
 return value;
}
async function rpc(name:string,args:any){const {data,error}=await db.rpc(name,args);if(error){console.warn("RPC",name,error.code);throw Error("RPC "+name+" ("+error.code+")");}return data;}
const account=(user:string,action:string,data:any={})=>rpc("layer_bambu_fleet",{p_user:user,p_action:action,p_data:data});
async function detailSnapshot(row:any){
 try{
  const preference=await upstream("/v1/design-user-service/my/preference",row.token);
  const uid=String(preference?.uid??preference?.data?.uid??"");
  if(!/^\d{1,24}$/.test(uid))return {state:"unavailable",reason:"Bambu bulut kullanıcı kimliğini paylaşmadı."};
  return await new Promise<any>(resolve=>{
   let snapshot:any=null,finished=false,connected=false,subscribed=false;
   const client=mqtt.connect("mqtts://us.mqtt.bambulab.com:8883",{username:"u_"+uid,password:row.token,clientId:"LayerStudio-"+crypto.randomUUID(),clean:true,reconnectPeriod:0,connectTimeout:7000,keepalive:15,rejectUnauthorized:true,protocolVersion:4});
   const finish=(state:string,reason:string)=>{if(finished)return;finished=true;clearTimeout(timer);client.end(true);resolve({state,reason,snapshot});};
   const timer=setTimeout(()=>finish(snapshot?"received":"unavailable",snapshot?"":subscribed?"Bambu durum kanalına abone olundu; bu kontrolde ayrıntı mesajı gelmedi.":connected?"Bambu durum kanalına abonelik doğrulanamadı.":"Bambu MQTT bağlantısı zaman aşımına uğradı."),10000);
   const topic="device/"+row.serial+"/report";
   client.on("connect",()=>{connected=true;client.subscribe(topic,{qos:0},(error,granted)=>{
    if(error||!granted?.length||granted[0].qos===128){finish("unavailable","Bambu ayrıntı kanalına aboneliği reddetti.");return;}
    subscribed=true;
    // Read-only status snapshot. No print, configuration or movement controls.
    client.publish("device/"+row.serial+"/request",JSON.stringify({pushing:{sequence_id:"1",command:"pushall",version:1,push_target:1}}),{qos:0},error=>{if(error)finish("unavailable","Tam durum bilgisi isteği Bambu bulutuna iletilemedi.");});
   });});
   client.on("message",(name,buffer)=>{if(name!==topic||buffer.length>262144)return;try{const raw=JSON.parse(buffer.toString());if(raw.print&&typeof raw.print==="object"){snapshot={...(snapshot||{}),...raw.print};}}catch{/* Non-telemetry packets are ignored. */}});
   client.on("error",()=>finish(snapshot?"received":"unavailable",snapshot?"":"Bambu ayrıntı bağlantısı kurulamadı."));
   client.on("close",()=>{if(!finished)finish(snapshot?"received":"unavailable",snapshot?"":"Bambu ayrıntı bağlantısı kapandı.");});
  });
 }catch(e){return {state:"unavailable",reason:e instanceof UpstreamError?e.message:"Ayrıntı bağlantısı kurulamadı."};}
}
async function poll(row:any){
 const result=(status:string,error:string,interval:number)=>rpc("layer_bambu_result",{p_user:row.userId,p_generation:row.generation,p_status:status,p_error:error,p_interval:interval});
 try{
  const devices=W.cloudDevices(await upstream("/v1/iot-service/api/user/bind",row.token));
  const links=await account(row.userId,"sync",{generation:row.generation,devices});
  let prints:any[]=[];
  if(links.length&&devices.some((d:any)=>d.online!==false))try{
   const data=await upstream("/v1/iot-service/api/user/print",row.token);
   const list=Array.isArray(data)?data:data?.devices||data?.data||[];
   if(Array.isArray(list))prints=list;
  }catch(e){if(e instanceof UpstreamError&&(e.limited||e.status===401))throw e;}
  const start=Date.now();
  let count=0;
  // Serialize inventory commits. The next device re-reads the workspace after the previous one.
  for(const link of links){
   if(Date.now()-start>65000)break;
   const device=devices.find((d:any)=>d.serial===link.serial);
   const print=prints.find((p:any)=>String(p.dev_id)===link.serial);
   await pollDevice({...row,...link},device,print);
   count++;
  }
  await result("connected","",count<links.length?2:3);
 }catch(e){
  const err=e instanceof UpstreamError?e:null;
  await result(err?.limited?"limited":err?.status===401?"needs_login":"error",err?.message||"Hesap cihaz listesi veya bulut kontrolü alınamadı.",err?.limited?30:5);
 }
}
async function pollDevice(row:any,device:any,print:any){
 const result=(status:string,error:string,interval:number)=>account(row.userId,"outcome",{generation:row.generation,status,error,interval});
 let phase="Durum";
 try{
  if(!device){await result("missing","Bu yazıcı Bambu hesabında görünmüyor.",5);return;}
  phase="Atölye verileri";
  const report=W.cloudReport(device,print,new Date().toISOString());
  const workspace=await rpc("layer_bambu_workspace",{p_user:row.userId,p_generation:row.generation});
  const base=S.normalize(workspace.payload);
  const next=S.clone(base);
  const printer=next.set.printers.find((p:any)=>p.id===row.printerId&&!p.removedAt);
  if(!printer)throw Error("Layer yazıcısı bulunamadı.");
  const previous=printer.bambuCloudTelemetry||{};
  const now=Date.now();
  report.history=previous.history||[];
  report.historyAt=previous.historyAt||null;
  report.historyError=previous.historyError||null;
  report.autoStartedAt=previous.autoStartedAt||new Date().toISOString();
  report.filamentAutoStartedAt=previous.filamentAutoStartedAt||new Date().toISOString();
  report.filamentConsumption=previous.filamentConsumption||{};
  report.detailStatus=previous.detailStatus||null;
  report.detailReason=previous.detailReason||null;
  report.detailAttemptAt=previous.detailAttemptAt||null;
  report.detailMode=previous.detailMode||null;
  if(previous.detailAt&&now-Date.parse(previous.detailAt)<720000&&previous.taskId===report.taskId){
   for(const key of ["detailAt","detailTaskId","ams","activeTray","errors","errorCode","remainingMinutes","nozzle","bed","chamber","layer","totalLayers","speed","speedLevel","fan","auxFan","chamberFan","stage","nozzleTarget","bedTarget","wifi"])if(previous[key]!=null)report[key]=previous[key];
   if(report.percent==null)report.percent=previous.percent??null;
  }
  const detailDue=previous.detailMode!=="snapshot"||now-(Date.parse(previous.detailAttemptAt)||0)>((previous.detailStatus==="received")?300000:1800000);
  if(device.online===true&&detailDue){
   const detail=await detailSnapshot(row);
   report.detailStatus=detail.state;report.detailReason=detail.reason;report.detailAttemptAt=new Date().toISOString();report.detailMode="snapshot";
   if(detail.snapshot)W.cloudDetails(report,detail.snapshot,report.detailAttemptAt);
  }
  report.autoSpools=(report.ams||[]).flatMap((unit:any)=>(unit.trays||[]).map((tray:any)=>({amsId:unit.id,slotId:tray.id,color:tray.color,type:tray.type,brand:tray.brand,...W.smartSpool(next,tray)})));
  report.brandObservations=Array.isArray(previous.brandObservations)?previous.brandObservations.slice(0,5):[];
  if(report.taskId&&report.detailTaskId===report.taskId&&["RUNNING","PAUSE"].includes(report.state)&&report.detailAt){
   const observations=report.autoSpools.filter((x:any)=>x.brand&&x.color).map((x:any)=>({brand:x.brand,color:x.color,type:x.type}));
   if(observations.length)report.brandObservations=[{taskId:report.taskId,at:report.detailAt,materials:observations},...report.brandObservations.filter((x:any)=>x.taskId!==report.taskId)].slice(0,5);
  }
  let tasks=null;
  const historyDue=!previous.historyAt||previous.taskId!==report.taskId||previous.state!==report.state||now-Date.parse(previous.historyAt)>900000;
  if(historyDue){
   try{const history=await upstream("/v1/user-service/my/tasks?deviceId="+encodeURIComponent(row.serial)+"&limit=10",row.token);tasks=history.hits||history.tasks||null;if(!Array.isArray(tasks))throw Error("Baskı geçmişi okunamadı.");report.history=W.cloudTaskHistory(tasks,row.serial);report.historyAt=new Date().toISOString();report.historyError=null;}
   catch(e){if(e instanceof UpstreamError&&e.limited)throw e;report.historyError=e instanceof UpstreamError?e.message:"Baskı geçmişi okunamadı.";report.historyAt=new Date().toISOString();}
  }
  if(!report.task&&report.taskId)report.task=report.history.find((t:any)=>t.id===report.taskId)?.title||"";
  for(const task of report.history){
   const observation=report.brandObservations.find((x:any)=>x.taskId===task.id&&Date.parse(x.at)>=Date.parse(task.startTime)&&Date.parse(x.at)<=Date.parse(task.endTime));
   if(!observation)continue;
   for(const material of task.materials||[]){
    if(material.brand)continue;
    const brands=[...new Set(observation.materials.filter((x:any)=>x.color===material.color&&W.materialKey(x.type)===W.materialKey(material.type)).map((x:any)=>x.brand))];
    if(brands.length===1)material.brand=brands[0];
   }
  }
  phase="Baskı verisi";
  W.applyCloudTasks(next,row.printerId,row.serial,report,tasks,D);
  report.review=W.cloudAutomatic(next,printer,report.history,D,report.autoStartedAt);
  report.consumptionReview=W.cloudConsumeOnly(next,printer,report.history,report.filamentAutoStartedAt);
  phase="Yazıcı kaydı";
  const changes=S.diff(base,next);
  if(changes.length)await rpc("layer_bambu_commit_v2",{p_user:row.userId,p_generation:row.generation,p_id:crypto.randomUUID(),p_changes:changes,p_config:{rules:printer.bambuRules??null,spools:printer.bambuSpoolMap??null,mappedAt:printer.bambuSpoolMappedAt??null,...(changes.some((c:any)=>c.kind==="production"&&c.action==="create"||c.kind==="fil")?{inventory:workspace.inventorySnapshot??W.cloudInventoryIdentity(base)}:{})}});
  await result("connected","",3);
 }catch(e){
  if(e instanceof UpstreamError&&(e.limited||e.status===401))throw e;
  await result("error",phase+" alınamadı. "+(e instanceof Error&&e.message.startsWith("RPC ")?e.message:"Tekrar denenecek."),3);
 }
}
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")||"";
 const cors=origins.has(origin)?{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS","Vary":"Origin"}:{};
 const out=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store",...cors}});
 if(req.method==="OPTIONS")return new Response(null,{status:origins.has(origin)?204:403,headers:cors});
 if(req.method!=="POST"||origin&&!origins.has(origin))return out(403,{error:"Erişim reddedildi."});
 try{
  const data=await req.json(),action=data.action;
  if(action==="poll"||action==="probe"){
   const token=req.headers.get("x-layer-bambu-token")||"";
   if(!/^[A-Za-z0-9_-]{43}$/.test(token))return out(401,{error:"unauthorized"});
   const rows=await rpc("layer_bambu_claim",{p_token:token});
   if(action==="probe"){try{await upstream("/v1/iot-service/api/user/bind");return out(200,{upstream:200});}catch(e){return out(200,{upstream:e instanceof UpstreamError?e.status:0,limited:e instanceof UpstreamError?e.limited:false});}}
   await Promise.all(rows.map(poll));return out(200,{processed:rows.length});
  }
  const bearer=req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if(!bearer)return out(401,{error:"Layer oturumu gerekli."});
  const {data:{user},error}=await db.auth.getUser(bearer);
  if(error||!user)return out(401,{error:"Layer oturumu gerekli."});
  if(action==="request-code"){
   await account(user.id,"begin_code",{email:data.email});
   await upstream("/v1/user-service/user/sendemail/code","",{email:String(data.email).trim().toLowerCase(),type:"codeLogin"});
   return out(200,{accepted:true});
  }
  if(action==="verify"){
   if(!/^\d{4,8}$/.test(String(data.code)))return out(400,{error:"Doğrulama kodunu gir."});
   await account(user.id,"verify_code",{email:data.email});
   const login=await upstream("/v1/user-service/user/login","",{account:String(data.email).trim().toLowerCase(),code:String(data.code)});
   const token=login.accessToken;
   if(typeof token!=="string"||!token)return out(400,{error:"Bambu doğrulaması tamamlanamadı."});
   const devices=W.cloudDevices(await upstream("/v1/iot-service/api/user/bind",token));
   const lifetime=Number(login.expiresIn);
   const expiresAt=Number.isFinite(lifetime)&&lifetime>0?new Date(Date.now()+Math.min(lifetime,31536000)*1000).toISOString():null;
   return out(200,await account(user.id,"connect",{email:data.email,token,devices,expiresAt}));
  }
  if(["status","select","disconnect","refresh","unlink","wait","stop-wait"].includes(action))return out(200,await account(user.id,action,{serial:data.serial,printerId:data.printerId}));
  return out(400,{error:"Geçersiz işlem."});
 }catch(e){return out(400,{error:e instanceof UpstreamError?e.message:"Bulut işlemi tamamlanamadı. Lütfen tekrar dene."});}
});



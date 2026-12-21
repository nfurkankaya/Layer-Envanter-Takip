import {createClient} from "npm:@supabase/supabase-js@2.120.1";
import "../../../sync-model.js";
import "../../../erp-domain.js";
import "../../../workshop-model.js";
const W=(globalThis as any).LayerWorkshop, S=(globalThis as any).LayerSync, D=(globalThis as any).LayerERPDomain;
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
const origins=new Set(["https://nfurkankaya.github.io","https://localhost","http://localhost","capacitor://localhost"]);
class UpstreamError extends Error {constructor(public status:number, public limited:boolean){super(limited?"Bambu bulut erişimi geçici olarak kısıtlandı.":status===401?"Bambu hesabını yeniden bağla.":"Bambu bulut isteği tamamlanamadı.");}}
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
async function rpc(name:string,args:any){const {data,error}=await db.rpc(name,args);if(error)throw Error("Layer bulut işlemi tamamlanamadı.");return data;}
const account=(user:string,action:string,data:any={})=>rpc("layer_bambu_account",{p_user:user,p_action:action,p_data:data});
async function poll(row:any){
 const result=(status:string,error:string,interval:number)=>rpc("layer_bambu_result",{p_user:row.userId,p_generation:row.generation,p_status:status,p_error:error,p_interval:interval});
 try{
  const devices=W.cloudDevices(await upstream("/v1/iot-service/api/user/bind",row.token));
  const device=devices.find((d:any)=>d.serial===row.serial);
  if(!device){await result("needs_login","Eşleştirilen yazıcı hesapta bulunamadı.",5);return;}
  let print=null;
  if(device.online!==false)try{
   const data=await upstream("/v1/iot-service/api/user/print",row.token);
   const list=Array.isArray(data)?data:data?.devices||data?.data||[];
   if(Array.isArray(list))print=list.find((p:any)=>String(p.dev_id)===row.serial);
  }catch(e){if(!(e instanceof UpstreamError)||e.limited||![403,404].includes(e.status))throw e;}
  const report=W.cloudReport(device,print,new Date().toISOString());
  const base=S.normalize((await rpc("layer_bambu_workspace",{p_user:row.userId,p_generation:row.generation})).payload);
  const next=S.clone(base);
  let tasks=null;
  if(W.active(next).some((j:any)=>j.printerId===row.printerId&&j.bambuAutomation?.enabled)){
   try{const history=await upstream("/v1/user-service/my/tasks?deviceId="+encodeURIComponent(row.serial)+"&limit=5",row.token);tasks=history.hits||history.tasks||null;}
   catch(e){if(!(e instanceof UpstreamError)||e.limited||![403,404].includes(e.status))throw e;}
  }
  W.applyCloudTasks(next,row.printerId,row.serial,report,tasks,D);
  const changes=S.diff(base,next);
  if(changes.length)await rpc("layer_bambu_commit",{p_user:row.userId,p_generation:row.generation,p_id:crypto.randomUUID(),p_changes:changes});
  await result("connected","",device.online===false?5:3);
 }catch(e){const err=e instanceof UpstreamError?e:null;await result(err?.limited?"limited":err?.status===401?"needs_login":"error",err?.message||"Bulut kontrolü tamamlanamadı.",err?.limited?30:5);}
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
  if(["status","select","disconnect","refresh"].includes(action))return out(200,await account(user.id,action,{serial:data.serial,printerId:data.printerId}));
  return out(400,{error:"Geçersiz işlem."});
 }catch(e){return out(400,{error:e instanceof UpstreamError?e.message:"Bulut işlemi tamamlanamadı. Lütfen tekrar dene."});}
});



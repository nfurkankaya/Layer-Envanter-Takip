import { createClient } from "npm:@supabase/supabase-js@2.120.1";
import webpush from "npm:web-push@3.6.7";

const response=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const allowedEndpoint=(value:string)=>{
  try{
    const u=new URL(value);
    return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&(
      ["fcm.googleapis.com","android.googleapis.com","updates.push.services.mozilla.com"].includes(u.hostname)||
      /(^|\.)push\.(services\.mozilla\.com|apple\.com)$/.test(u.hostname)||
      /(^|\.)notify\.windows\.com$/.test(u.hostname));
  }catch{return false;}
};

Deno.serve(async(req:Request)=>{
  if(req.method!=="POST")return response(405,{error:"method"});
  const token=req.headers.get("x-layer-push-token")||"";
  if(!/^[A-Za-z0-9_-]{43}$/.test(token))return response(401,{error:"unauthorized"});
  const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!key)return response(503,{error:"configuration"});
  const db=createClient(url,key,{auth:{persistSession:false}});
  const {data,error}=await db.rpc("layer_push_claim",{p_token:token});
  if(error)return response(error.code==="42501"?401:503,{error:"dispatch unavailable"});
  if(!data?.items?.length)return response(200,{processed:0});
  if(!data.publicKey||!data.privateKey)return response(503,{error:"configuration"});
  webpush.setVapidDetails("https://nfurkankaya.github.io/Layer-Envanter-Takip/",data.publicKey,data.privateKey);
  let processed=0;
  const items=data.items as Array<{id:string,attempt:number,payload:Record<string,string>,subscription:{endpoint:string,keys:{p256dh:string,auth:string}}}>;
  for(let i=0;i<items.length;i+=5){
    await Promise.all(items.slice(i,i+5).map(async item=>{
      let result="retry";
      try{
        if(!allowedEndpoint(item.subscription.endpoint))result="failed";
        else{
          await webpush.sendNotification(item.subscription,JSON.stringify(item.payload),{TTL:3600,urgency:"normal",timeout:8000});
          result="sent";
        }
      }catch(e){
        const statusCode=(e as {statusCode?:number}).statusCode;
        if(statusCode===404||statusCode===410)result="expired";
        else if(statusCode&&statusCode>=400&&statusCode<500&&statusCode!==429&&statusCode!==408)result="failed";
      }
      const done=await db.rpc("layer_push_finish",{p_token:token,p_id:item.id,p_attempt:item.attempt,p_result:result});
      if(!done.error)processed++;
    }));
  }
  return response(200,{processed});
});

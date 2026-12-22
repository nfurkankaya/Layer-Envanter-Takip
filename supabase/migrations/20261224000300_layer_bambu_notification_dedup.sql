create table private.layer_bambu_events (
 printer_id text not null,
 event_key text not null,
 created_at timestamptz not null default now(),
 primary key(printer_id,event_key)
);
alter table private.layer_bambu_events enable row level security;
revoke all on private.layer_bambu_events from public,anon,authenticated;

create or replace function private.layer_bambu_notify() returns trigger language plpgsql security definer set search_path='' as $$
declare previous jsonb; current_data jsonb; task jsonb; title text; body text; event_key text; event_id uuid;
begin
 if new.kind<>'printers' or current_setting('layer.operation_source',true)='restore' then return new;end if;
 current_data:=new.data->'bambuCloudTelemetry';previous:=old.data->'bambuCloudTelemetry';
 if current_data is null or previous is null then return new;end if;
 if current_data->>'state'='FAILED' and (previous->>'state' is distinct from 'FAILED' or previous->>'taskId' is distinct from current_data->>'taskId') then
  title:='Bambu baskı hatası';body:='Baskı başarısız veya iptal edildi.';event_key:='failed:'||coalesce(nullif(current_data->>'taskId',''),'unknown');
 elsif coalesce(current_data->>'errorCode','0')<>'0' and current_data->>'errorCode' is distinct from previous->>'errorCode' then
  title:='Bambu yazıcı uyarısı';body:='Yazıcı hata kodu: '||(current_data->>'errorCode');event_key:='error:'||coalesce(nullif(current_data->>'taskId',''),'unknown')||':'||(current_data->>'errorCode');
 elsif jsonb_typeof(current_data->'errors')='array' and jsonb_array_length(current_data->'errors')>0 and current_data->'errors' is distinct from previous->'errors' then
  title:='Bambu yazıcı uyarısı';body:='HMS teşhis bilgisi alındı.';event_key:='hms:'||coalesce(nullif(current_data->>'taskId',''),'unknown')||':'||md5((current_data->'errors')::text);
 elsif current_data->>'state'='FINISH' and (previous->>'state' is distinct from 'FINISH' or previous->>'taskId' is distinct from current_data->>'taskId') then
  title:='Bambu baskısı tamamlandı';body:=coalesce(nullif(current_data->>'task',''),'Yazıcı baskısı bitti.');event_key:='finished:'||coalesce(nullif(current_data->>'taskId',''),'unknown');
 end if;
 if event_key is not null then
  insert into private.layer_bambu_events(printer_id,event_key) values(new.id,event_key) on conflict do nothing;
  if found then
   event_id:=gen_random_uuid();
   insert into private.layer_push_deliveries(event_id,subscription_id,payload)
   select event_id,id,jsonb_build_object('title',title,'body',left(coalesce(new.data->>'name','Yazıcı')||' · '||body,200),'page','prn','tag',event_id::text)
   from private.layer_push_subscriptions where enabled and exists(select 1 from public.workspace_members m where m.user_id=layer_push_subscriptions.user_id);
  end if;
 end if;
 -- Also catch failed or completed short prints between two polling intervals.
 if jsonb_typeof(previous->'history')='array' and jsonb_array_length(previous->'history')>0 then
  for task in select value from jsonb_array_elements(coalesce(current_data->'history','[]')) loop
   if task->>'status' not in ('2','3') or coalesce(task->>'id','')='' or exists(select 1 from jsonb_array_elements(previous->'history') h where h->>'id'=task->>'id' and h->>'status'=task->>'status') then continue;end if;
   if coalesce(task->>'endTime','')='' or (task->>'endTime')::timestamptz<(previous->>'historyAt')::timestamptz then continue;end if;
   event_key:=case when task->>'status'='3' then 'failed:' else 'finished:' end||(task->>'id');
   insert into private.layer_bambu_events(printer_id,event_key) values(new.id,event_key) on conflict do nothing;
   if not found then continue;end if;
   event_id:=gen_random_uuid();title:=case when task->>'status'='3' then 'Bambu baskısı başarısız veya iptal edildi' else 'Bambu baskısı tamamlandı' end;
   insert into private.layer_push_deliveries(event_id,subscription_id,payload)
   select event_id,id,jsonb_build_object('title',title,'body',left(coalesce(new.data->>'name','Yazıcı')||' · '||coalesce(task->>'title','Baskı'),200),'page','prn','tag',event_id::text)
   from private.layer_push_subscriptions where enabled and exists(select 1 from public.workspace_members m where m.user_id=layer_push_subscriptions.user_id);
  end loop;
 end if;
 return new;
exception when others then raise warning 'Bambu bildirim kuyruğu (%).',sqlstate;return new;
end $$;
revoke all on function private.layer_bambu_notify() from public,anon,authenticated;


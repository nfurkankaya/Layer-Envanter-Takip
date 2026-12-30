-- Keep pending jobs accessible even after they leave the ten-print cloud history.
create table private.layer_spool_reviews (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null,
 printer_id text not null,
 task_id text not null,
 task jsonb not null,
 created_at timestamptz not null default now(),
 resolved_at timestamptz,
 unique(printer_id,task_id)
);
alter table private.layer_spool_reviews enable row level security;
revoke all on private.layer_spool_reviews from public,anon,authenticated;
create index layer_spool_open on private.layer_spool_reviews(user_id,created_at) where resolved_at is null;

create function private.layer_spool_alert() returns trigger language plpgsql security definer set search_path='' as $$
declare report jsonb; request jsonb; job jsonb; owner_id uuid; review_id uuid; event_id uuid;
begin
 if new.kind<>'printers' or current_setting('layer.operation_source',true)='restore' then return new;end if;
 report:=new.data->'bambuCloudTelemetry';
 if report is null or report is not distinct from old.data->'bambuCloudTelemetry' then return new;end if;
 select user_id into owner_id from private.layer_bambu_cloud where printer_id=new.id and token_id is not null;
 if owner_id is null then return new;end if;
 update private.layer_spool_reviews a set resolved_at=now() where a.printer_id=new.id and a.resolved_at is null and
  (report->'filamentConsumption' ? a.task_id or exists(select 1 from public.layer_records r where r.kind='production' and r.data->>'printerId'=new.id and r.data->>'bambuCloudTaskId'=a.task_id));
 for request in select value from jsonb_array_elements(coalesce(report->'consumptionReview','[]')) loop
  if coalesce(request->>'id','') !~ '^[a-zA-Z0-9_-]{1,100}$' or report->'filamentConsumption' ? (request->>'id') then continue;end if;
  select h into job from jsonb_array_elements(report->'history') h where h->>'id'=request->>'id' and h->>'status'='2' limit 1;
  if job is null or coalesce(jsonb_array_length(job->'materials'),0)=0 or coalesce((job->>'skipped')::int,0)>0 or coalesce((job->>'repetitions')::int,0)>1 or
   exists(select 1 from jsonb_array_elements(job->'materials') m where coalesce((m->>'grams')::numeric,0)<=0 or m->>'amsId' is null or m->>'slotId' is null or m->>'color' is null or m->>'type' is null) then continue;end if;
  if exists(select 1 from public.layer_records r where kind='production' and r.data->>'printerId'=new.id and r.data->>'bambuCloudTaskId'=job->>'id') then continue;end if;
  insert into private.layer_spool_reviews(user_id,printer_id,task_id,task) values(owner_id,new.id,job->>'id',job||jsonb_build_object('reason',left(request->>'reason',200))) on conflict do nothing returning id into review_id;
  if review_id is null then continue;end if;
  event_id:=gen_random_uuid();
  insert into private.layer_push_deliveries(event_id,subscription_id,payload)
  select event_id,s.id,jsonb_build_object('title','Makara seçimi gerekiyor','body',left(coalesce(new.data->>'name','Bambu')||' · '||coalesce(job->>'title','Baskı')||' · '||coalesce(job->>'weight','?')||' g. Stoktan düşmek için dokun.',200),'page','prn','spoolReview',review_id::text,'tag','spool-'||review_id::text)
  from private.layer_push_subscriptions s where s.enabled and s.user_id=owner_id and exists(select 1 from public.workspace_members w where w.user_id=s.user_id);
 end loop;
 return new;
end $$;
revoke all on function private.layer_spool_alert() from public,anon,authenticated;
create trigger layer_spool_alert after update on public.layer_records for each row when (new.kind='printers') execute function private.layer_spool_alert();

create function private.layer_spool_on_subscribe() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not new.enabled or (tg_op='UPDATE' and old.enabled and old.user_id=new.user_id) then return new;end if;
 insert into private.layer_push_deliveries(event_id,subscription_id,payload)
 select gen_random_uuid(),new.id,jsonb_build_object('title','Bekleyen makara eşleştirmesi','body',left(coalesce(a.task->>'title','Baskı')||' · Makarayı seçmek için dokun.',200),'page','prn','spoolReview',a.id::text,'tag','spool-'||a.id::text)
 from private.layer_spool_reviews a where a.user_id=new.user_id and a.resolved_at is null order by a.created_at desc limit 3;
 return new;
end $$;
revoke all on function private.layer_spool_on_subscribe() from public,anon,authenticated;
create trigger layer_spool_subscription after insert or update of enabled,user_id on private.layer_push_subscriptions for each row execute function private.layer_spool_on_subscribe();

create function public.layer_spool_pending(p_review uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not private.is_workspace_member() then raise exception 'Oturum açman gerekiyor' using errcode='42501';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'printerId',a.printer_id,'name',r.data->>'name','task',a.task) order by a.created_at)
 from private.layer_spool_reviews a join public.layer_records r on r.kind='printers' and r.id=a.printer_id
 where a.user_id=auth.uid() and a.resolved_at is null and (p_review is null or p_review=a.id) and coalesce(r.data->>'removedAt','')=''
 and not coalesce(r.data#>'{bambuCloudTelemetry,filamentConsumption}','{}') ? a.task_id
 and not exists(select 1 from public.layer_records p where p.kind='production' and p.data->>'printerId'=a.printer_id and p.data->>'bambuCloudTaskId'=a.task_id)),'[]'::jsonb);
end $$;

create function public.layer_spool_confirm(p_review uuid,p_choices jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare a private.layer_spool_reviews; printer jsonb; report jsonb; mapping jsonb; mapped_at jsonb; usage jsonb:='{}'; colors jsonb:='{}'; selected jsonb:='{}'; spool jsonb; material jsonb; sid text; k text; family text; grams numeric; total numeric:=0; i int:=0; pair record; rows jsonb:='[]'; changes jsonb:='[]'; fields jsonb; stamp text:=to_char(clock_timestamp() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
 if auth.uid() is null or not private.is_workspace_member() then raise exception 'Oturum açman gerekiyor' using errcode='42501';end if;
 perform pg_advisory_xact_lock(174221,1);
 select * into strict a from private.layer_spool_reviews where id=p_review and user_id=auth.uid() for update;
 select data into strict printer from public.layer_records where kind='printers' and id=a.printer_id and coalesce(data->>'removedAt','')='' for update;
 report:=printer->'bambuCloudTelemetry';
 if a.resolved_at is not null or report->'filamentConsumption' ? a.task_id or exists(select 1 from public.layer_records where kind='production' and data->>'printerId'=a.printer_id and data->>'bambuCloudTaskId'=a.task_id) then return jsonb_build_object('already',true);end if;
 if report is null or not exists(select 1 from private.layer_bambu_cloud where printer_id=a.printer_id and user_id=auth.uid() and token_id is not null) then raise exception 'Yazıcı bağlantısını kontrol et';end if;
 if jsonb_typeof(p_choices) is distinct from 'array' or jsonb_array_length(p_choices)<>jsonb_array_length(a.task->'materials') or jsonb_array_length(p_choices) not between 1 and 16 then raise exception 'Her filament için bir makara seç';end if;
 mapping:=coalesce(printer->'bambuSpoolMap','{}');mapped_at:=coalesce(printer->'bambuSpoolMappedAt','{}');
 for material in select value from jsonb_array_elements(a.task->'materials') loop
  sid:=p_choices->>i;i:=i+1;
  select data into spool from public.layer_records where kind='fil' and id=sid and coalesce(data->>'archivedAt','')='' and coalesce(data->>'removedAt','')='' for update;
  if spool is null then raise exception 'Geçerli bir makara seç';end if;
  family:=upper(coalesce(spool->>'material',spool->>'type',''));
  if family !~ ('(^|[^A-Z0-9])'||upper(regexp_replace(material->>'type','[^a-zA-Z0-9]','','g'))||'([^A-Z0-9]|$)') then raise exception 'Makaranın malzeme türünü kontrol et';end if;
  grams:=round((material->>'grams')::numeric,2);
  if grams is null or grams<=0 or grams>100000 or material->>'color' !~ '^#[0-9A-F]{6}$' then raise exception 'Bambu renk veya gramajı doğrulanamadı';end if;
  k:=(material->>'amsId')||':'||(material->>'slotId')||':'||upper(material->>'type')||':'||(material->>'color');
  if selected ? k and selected->>k<>sid or colors ? sid and colors->>sid<>material->>'color' then raise exception 'Renk ve makara seçimi tutarsız';end if;
  if mapping ? k and mapping->>k<>sid and (mapped_at->>k)::timestamptz>a.created_at then raise exception 'Bu makara eşleşmesi daha sonra değişti. Yazıcı ayarını doğrula.';end if;
  selected:=selected||jsonb_build_object(k,sid);colors:=colors||jsonb_build_object(sid,material->>'color');
  if mapping->>k is distinct from sid or mapped_at->>k is null then mapped_at:=mapped_at||jsonb_build_object(k,stamp);end if;
  mapping:=mapping||jsonb_build_object(k,sid);
  usage:=usage||jsonb_build_object(sid,coalesce((usage->>sid)::numeric,0)+grams);total:=total+grams;
 end loop;
 if abs(total-(a.task->>'weight')::numeric)>greatest(1,(a.task->>'weight')::numeric*.03) then raise exception 'Baskı toplam gramajı doğrulanamadı';end if;
 for pair in select * from jsonb_each_text(usage) loop
  select data into strict spool from public.layer_records where kind='fil' and id=pair.key;
  grams:=pair.value::numeric;
  if coalesce((spool->>'left')::numeric,0)<grams then raise exception 'Seçilen makarada yeterli filament yok';end if;
  fields:=jsonb_build_array(jsonb_build_object('key','left','existed',true,'before',spool->'left','mode','delta','delta',-grams,'value',(spool->>'left')::numeric-grams));
  if spool->'opened' is distinct from 'true'::jsonb then fields:=fields||jsonb_build_array(jsonb_build_object('key','opened','existed',spool ? 'opened','before',spool->'opened','value',true));end if;
  changes:=changes||jsonb_build_array(jsonb_build_object('kind','fil','id',pair.key,'action','update','fields',fields));
  rows:=rows||jsonb_build_array(jsonb_build_object('spoolId',pair.key,'grams',grams));
 end loop;
 report:=jsonb_set(report,'{filamentConsumption}',coalesce(report->'filamentConsumption','{}')||jsonb_build_object(a.task_id,jsonb_build_object('materials',rows,'title',a.task->>'title','recordedAt',stamp,'finishedAt',a.task->>'endTime','confirmedByOwner',true)));
 report:=jsonb_set(report,'{consumptionReview}',coalesce((select jsonb_agg(j) from jsonb_array_elements(report->'consumptionReview') j where j->>'id'<>a.task_id),'[]'));
 select jsonb_agg(jsonb_build_object('key',x.key,'before',printer->x.key,'existed',printer ? x.key,'value',x.value)) into fields from jsonb_each(jsonb_build_object('bambuCloudTelemetry',report,'bambuSpoolMap',mapping,'bambuSpoolMappedAt',mapped_at)) x;
 changes:=changes||jsonb_build_array(jsonb_build_object('kind','printers','id',a.printer_id,'action','update','fields',fields));
 perform private.layer_apply(a.id,changes);
 update private.layer_spool_reviews set resolved_at=now() where id=a.id;
 return jsonb_build_object('already',false,'grams',total);
end $$;
revoke all on function public.layer_spool_pending(uuid),public.layer_spool_confirm(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.layer_spool_pending(uuid),public.layer_spool_confirm(uuid,jsonb) to authenticated;


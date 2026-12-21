-- Push delivery is additive; existing Layer records and policies remain intact.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create table private.layer_push_subscriptions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null,
 endpoint text not null unique,
 p256dh text not null,
 auth_key text not null,
 enabled boolean not null default true,
 updated_at timestamptz not null default now()
);
create table private.layer_push_deliveries (
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null,
 subscription_id uuid not null references private.layer_push_subscriptions(id) on delete cascade,
 payload jsonb not null,
 status text not null default 'queued' check(status in ('queued','sending','sent','failed','expired')),
 attempts int not null default 0,
 available_at timestamptz not null default now(),
 claimed_at timestamptz,
 created_at timestamptz not null default now()
);
create index layer_push_delivery_due on private.layer_push_deliveries(status,available_at);
alter table private.layer_push_subscriptions enable row level security;
alter table private.layer_push_deliveries enable row level security;
revoke all on private.layer_push_subscriptions,private.layer_push_deliveries from public,anon,authenticated;

create function private.layer_push_endpoint_ok(p_endpoint text) returns boolean language sql immutable set search_path='' as $$
 select length(p_endpoint) between 20 and 2048 and p_endpoint ~ '^https://(fcm[.]googleapis[.]com|android[.]googleapis[.]com|updates[.]push[.]services[.]mozilla[.]com|([a-z0-9-]+[.])*push[.]services[.]mozilla[.]com|([a-z0-9-]+[.])*push[.]apple[.]com|([a-z0-9-]+[.])*notify[.]windows[.]com)/[^[:space:]]+$'
$$;
create function private.layer_push_key() returns text language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not private.is_workspace_member() then raise exception 'not a workspace member' using errcode='42501'; end if;
 return (select decrypted_secret from vault.decrypted_secrets where name='layer_push_public' limit 1);
end $$;
create function private.layer_push_subscribe(p_subscription jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare ep text:=p_subscription->>'endpoint'; pk text:=p_subscription#>>'{keys,p256dh}'; ak text:=p_subscription#>>'{keys,auth}';
begin
 if auth.uid() is null or not private.is_workspace_member() then raise exception 'not a workspace member' using errcode='42501'; end if;
 if not coalesce(private.layer_push_endpoint_ok(ep),false) or pk is null or pk !~ '^[A-Za-z0-9_-]{87,88}={0,2}$' or ak is null or ak !~ '^[A-Za-z0-9_-]{22,24}={0,2}$' then raise exception 'Geçersiz bildirim aboneliği'; end if;
 insert into private.layer_push_subscriptions(user_id,endpoint,p256dh,auth_key) values(auth.uid(),ep,pk,ak)
 on conflict(endpoint) do update set user_id=excluded.user_id,p256dh=excluded.p256dh,auth_key=excluded.auth_key,enabled=true,updated_at=now();
 return true;
end $$;
create function private.layer_push_unsubscribe(p_endpoint text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not private.is_workspace_member() then raise exception 'not a workspace member' using errcode='42501';end if;
 update private.layer_push_subscriptions set enabled=false,updated_at=now() where endpoint=p_endpoint and user_id=auth.uid();
 return true;
end $$;
revoke all on function private.layer_push_key(),private.layer_push_subscribe(jsonb),private.layer_push_unsubscribe(text),private.layer_push_endpoint_ok(text) from public,anon;
grant execute on function private.layer_push_key(),private.layer_push_subscribe(jsonb),private.layer_push_unsubscribe(text) to authenticated;
create function public.layer_push_key() returns text language sql security invoker set search_path='' as $$select private.layer_push_key()$$;
create function public.layer_push_subscribe(p_subscription jsonb) returns boolean language sql security invoker set search_path='' as $$select private.layer_push_subscribe(p_subscription)$$;
create function public.layer_push_unsubscribe(p_endpoint text) returns boolean language sql security invoker set search_path='' as $$select private.layer_push_unsubscribe(p_endpoint)$$;
revoke all on function public.layer_push_key(),public.layer_push_subscribe(jsonb),public.layer_push_unsubscribe(text) from public,anon;
grant execute on function public.layer_push_key(),public.layer_push_subscribe(jsonb),public.layer_push_unsubscribe(text) to authenticated;

create function private.layer_push_number(p_value text) returns numeric language sql immutable set search_path='' as $$
 select case when p_value ~ '^[+-]?[0-9]+([.,][0-9]+)?$' then replace(p_value,',','.')::numeric else null end
$$;
create function private.layer_push_on_record() returns trigger language plpgsql security definer set search_path='' as $$
declare title text; body text; page text; current_qty numeric; previous_qty numeric; critical numeric; prior_critical numeric; status text; item_name text; event_id uuid:=gen_random_uuid();
begin
 if current_setting('layer.operation_source',true)='restore' or not exists(select 1 from private.layer_push_subscriptions where enabled) then return new;end if;
 if new.kind in ('products','fil') then
   current_qty:=private.layer_push_number(new.data->>case when new.kind='products' then 'stock' else 'left' end);
   critical:=coalesce(private.layer_push_number(new.data->>'criticalAt'),case when new.kind='products' then 2 else 150 end);
   if tg_op='UPDATE' then
    previous_qty:=private.layer_push_number(old.data->>case when new.kind='products' then 'stock' else 'left' end);
    prior_critical:=coalesce(private.layer_push_number(old.data->>'criticalAt'),case when new.kind='products' then 2 else 150 end);
   end if;
   if current_qty is null or current_qty>critical or (previous_qty is not null and previous_qty<=prior_critical) then return new;end if;
   if new.kind='products' and coalesce(new.data->>'archivedAt','')<>'' then return new;end if;
   title:=case when new.kind='products' then 'Kritik ürün stoğu' else 'Kritik filament stoğu' end;
   item_name:=case when new.kind='products' then coalesce(new.data->>'name','Ürün') else concat_ws(' · ',new.data->>'brand',new.data->>'color') end;
   body:=left(item_name,90)||' · kalan '||current_qty||case when new.kind='products' then ' adet' else ' g' end;
   page:=case when new.kind='products' then 'prod' else 'fil' end;
 elsif new.kind='orders' then
   if coalesce(new.data->>'deletedAt','')<>'' then return new;end if;
   status:=left(coalesce(new.data->>'status',''),60);
   if status='' or (tg_op='UPDATE' and status is not distinct from left(coalesce(old.data->>'status',''),60)) then return new;end if;
   title:=case when tg_op='INSERT' then 'Yeni sipariş' else 'Sipariş durumu güncellendi' end;
   body:='Durum: '||status;page:='orders';
 else return new;
 end if;
 insert into private.layer_push_deliveries(event_id,subscription_id,payload)
 select event_id,id,jsonb_build_object('title',title,'body',body,'page',page,'tag',event_id::text)
 from private.layer_push_subscriptions where enabled and exists(select 1 from public.workspace_members m where m.user_id=layer_push_subscriptions.user_id);
 return new;
exception when others then
 raise warning 'Layer bildirim kuyruğuna ekleme başarısız (%).',sqlstate;return new;
end $$;
revoke all on function private.layer_push_number(text),private.layer_push_on_record() from public,anon,authenticated;
create trigger layer_push_record_change after insert or update on public.layer_records for each row execute function private.layer_push_on_record();

create function public.layer_push_claim(p_token text) returns jsonb language plpgsql security definer set search_path='' as $$
declare secret_token text; items jsonb;
begin
 select decrypted_secret into secret_token from vault.decrypted_secrets where name='layer_push_dispatch' limit 1;
 if secret_token is null or p_token is distinct from secret_token then raise exception 'unauthorized' using errcode='42501';end if;
 with candidates as (
  select d.id from private.layer_push_deliveries d join private.layer_push_subscriptions s on s.id=d.subscription_id
  where s.enabled and d.created_at>now()-interval '1 day' and d.attempts<5
   and ((d.status='queued' and d.available_at<=now()) or (d.status='sending' and d.claimed_at<now()-interval '3 minutes'))
  order by d.created_at limit 20 for update of d skip locked
 ), claimed as (
  update private.layer_push_deliveries d set status='sending',attempts=d.attempts+1,claimed_at=now()
  from candidates c where d.id=c.id returning d.*
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'attempt',d.attempts,'payload',d.payload,'subscription',jsonb_build_object('endpoint',s.endpoint,'keys',jsonb_build_object('p256dh',s.p256dh,'auth',s.auth_key)))), '[]'::jsonb)
 into items from claimed d join private.layer_push_subscriptions s on s.id=d.subscription_id;
 return jsonb_build_object('items',items,'publicKey',(select decrypted_secret from vault.decrypted_secrets where name='layer_push_public' limit 1),'privateKey',(select decrypted_secret from vault.decrypted_secrets where name='layer_push_private' limit 1));
end $$;
create function public.layer_push_finish(p_token text,p_id uuid,p_attempt int,p_result text) returns boolean language plpgsql security definer set search_path='' as $$
declare secret_token text; sub_id uuid;
begin
 select decrypted_secret into secret_token from vault.decrypted_secrets where name='layer_push_dispatch' limit 1;
 if secret_token is null or p_token is distinct from secret_token then raise exception 'unauthorized' using errcode='42501';end if;
 if p_result not in ('sent','expired','retry','failed') then raise exception 'invalid delivery result';end if;
 update private.layer_push_deliveries set status=case when p_result='retry' and attempts<5 then 'queued' when p_result='retry' then 'failed' else p_result end,
 available_at=now()+make_interval(mins=>least(60,attempts*attempts)),claimed_at=null
 where id=p_id and status='sending' and attempts=p_attempt returning subscription_id into sub_id;
 if p_result='expired' and sub_id is not null then update private.layer_push_subscriptions set enabled=false where id=sub_id;end if;
 return sub_id is not null;
end $$;
revoke all on function public.layer_push_claim(text),public.layer_push_finish(text,uuid,int,text) from public,anon,authenticated;
grant execute on function public.layer_push_claim(text),public.layer_push_finish(text,uuid,int,text) to service_role;

create function private.layer_push_tick() returns void language plpgsql security definer set search_path='' as $$
declare token text;
begin
 -- Only dispatch when there is actual work; bounded retention prevents an unbounded queue.
 delete from private.layer_push_deliveries where created_at<now()-interval '7 days';
 if not exists(select 1 from private.layer_push_deliveries d join private.layer_push_subscriptions s on s.id=d.subscription_id where s.enabled and d.created_at>now()-interval '1 day' and d.attempts<5 and ((d.status='queued' and d.available_at<=now()) or (d.status='sending' and d.claimed_at<now()-interval '3 minutes'))) then return;end if;
 select decrypted_secret into token from vault.decrypted_secrets where name='layer_push_dispatch' limit 1;
 if token is null then return;end if;
 perform net.http_post(url:='https://qkvegcliggsqoyhziclu.supabase.co/functions/v1/layer-push-dispatch',headers:=jsonb_build_object('Content-Type','application/json','x-layer-push-token',token),body:='{}'::jsonb,timeout_milliseconds:=10000);
end $$;
revoke all on function private.layer_push_tick() from public,anon,authenticated;
select cron.schedule('layer-push-dispatch','* * * * *','select private.layer_push_tick()');

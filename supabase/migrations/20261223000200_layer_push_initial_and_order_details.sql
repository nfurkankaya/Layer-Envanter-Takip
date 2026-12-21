create or replace function private.layer_push_subscribe(p_subscription jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare ep text:=p_subscription->>'endpoint'; pk text:=p_subscription#>>'{keys,p256dh}'; ak text:=p_subscription#>>'{keys,auth}'; was_enabled boolean; sub_id uuid; products int; spools int; event_id uuid;
begin
 if auth.uid() is null or not private.is_workspace_member() then raise exception 'not a workspace member' using errcode='42501'; end if;
 if not coalesce(private.layer_push_endpoint_ok(ep),false) or pk is null or pk !~ '^[A-Za-z0-9_-]{87,88}={0,2}$' or ak is null or ak !~ '^[A-Za-z0-9_-]{22,24}={0,2}$' then raise exception 'Geçersiz bildirim aboneliği'; end if;
 select enabled and user_id=auth.uid() into was_enabled from private.layer_push_subscriptions where endpoint=ep;
 insert into private.layer_push_subscriptions(user_id,endpoint,p256dh,auth_key) values(auth.uid(),ep,pk,ak)
 on conflict(endpoint) do update set user_id=excluded.user_id,p256dh=excluded.p256dh,auth_key=excluded.auth_key,enabled=true,updated_at=now() returning id into sub_id;
 if not coalesce(was_enabled,false) then
  select count(*) into products from public.layer_records where kind='products' and coalesce(data->>'archivedAt','')='' and private.layer_push_number(data->>'stock')<=coalesce(private.layer_push_number(data->>'criticalAt'),2);
  select count(*) into spools from public.layer_records where kind='fil' and private.layer_push_number(data->>'left')<=coalesce(private.layer_push_number(data->>'criticalAt'),150);
  event_id:=gen_random_uuid();
  insert into private.layer_push_deliveries(event_id,subscription_id,payload) values(event_id,sub_id,jsonb_build_object('title','Layer bildirimleri etkin','body','Kritik stok: '||products||' ürün, '||spools||' makara.','page','prod','tag',event_id::text));
 end if;
 return true;
end $$;

create or replace function private.layer_push_on_record() returns trigger language plpgsql security definer set search_path='' as $$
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
   if tg_op='INSERT' then title:='Yeni sipariş';body:='Durum: '||coalesce(nullif(status,''),'Yeni');
   else
    title:='Sipariş güncellendi';
    body:=concat_ws(' · ',
      case when new.data->>'status' is distinct from old.data->>'status' then 'Durum: '||coalesce(nullif(status,''),'Belirtilmedi') end,
      case when new.data->>'payment' is distinct from old.data->>'payment' then 'Ödeme: '||left(coalesce(new.data->>'payment','Belirtilmedi'),60) end,
      case when new.data->>'shipping' is distinct from old.data->>'shipping' then 'Kargo: '||left(coalesce(new.data->>'shipping','Belirtilmedi'),60) end);
    if body='' then return new;end if;
   end if;
   page:='orders';
 else return new;
 end if;
 insert into private.layer_push_deliveries(event_id,subscription_id,payload)
 select event_id,id,jsonb_build_object('title',title,'body',body,'page',page,'tag',event_id::text)
 from private.layer_push_subscriptions where enabled and exists(select 1 from public.workspace_members m where m.user_id=layer_push_subscriptions.user_id);
 return new;
exception when others then
 raise warning 'Layer bildirim kuyruğuna ekleme başarısız (%).',sqlstate;return new;
end $$;

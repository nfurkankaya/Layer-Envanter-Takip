-- Additive architecture. The legacy document remains an immutable recovery source at cutover.
create table public.layer_records (
  kind text not null, id text not null, data jsonb not null,
  position bigint generated always as identity, version bigint not null default 1,
  primary key(kind,id), check(jsonb_typeof(data)='object')
);
create table public.layer_requests (
  id uuid primary key, author uuid not null, fingerprint text not null,
  revision bigint generated always as identity, created_at timestamptz not null default now()
);
create table public.layer_backups (
  id uuid primary key default gen_random_uuid(), label text not null,
  created_at timestamptz not null default now(), payload jsonb not null,
  day_key date unique
);
alter table public.layer_records enable row level security;
alter table public.layer_requests enable row level security;
alter table public.layer_backups enable row level security;
create policy member_read on public.layer_records for select to authenticated using ((select private.is_workspace_member()));
create policy member_read on public.layer_requests for select to authenticated using ((select private.is_workspace_member()));
-- Backup payloads are retrieved only on demand through the checked RPC.
grant select on public.layer_records,public.layer_requests to authenticated;
revoke all on public.layer_backups from anon,authenticated;
revoke insert,update,delete on public.layer_records,public.layer_requests from anon,authenticated;
alter publication supabase_realtime add table public.layer_requests;

create function private.layer_state() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb:='{}'; r record; settings jsonb;
begin
 if auth.uid() is null or not private.is_workspace_member() then raise exception 'not a workspace member' using errcode='42501'; end if;
 for r in select id,data from public.layer_records where kind='_root' loop result:=result||jsonb_build_object(r.id,r.data->'value'); end loop;
 for r in select kind,jsonb_agg(data order by position) as items from public.layer_records where kind not in ('_root','printers') group by kind loop result:=result||jsonb_build_object(r.kind,r.items); end loop;
 foreach settings in array array['"products"'::jsonb,'"fil"'::jsonb,'"orders"'::jsonb,'"invoices"'::jsonb,'"baskets"'::jsonb,'"cart"'::jsonb,'"expenses"'::jsonb,'"production"'::jsonb,'"customers"'::jsonb,'"maintenance"'::jsonb,'"filPurchases"'::jsonb] loop
   if not result ? (settings#>>'{}') then result:=result||jsonb_build_object(settings#>>'{}','[]'::jsonb); end if;
 end loop;
 settings:=coalesce(result->'set','{}')||jsonb_build_object('printers',coalesce((select jsonb_agg(data order by position) from public.layer_records where kind='printers'),'[]'));
 result:=result||jsonb_build_object('set',settings,'backups',coalesce((select jsonb_agg(jsonb_build_object('id',id,'date',to_char(created_at at time zone 'Europe/Istanbul','DD.MM.YYYY HH24:MI'),'label',label) order by created_at) from public.layer_backups),'[]'));
 return jsonb_build_object('payload',result,'revision',coalesce((select max(revision) from public.layer_requests),0));
end $$;
revoke all on function private.layer_state() from public;
grant execute on function private.layer_state() to authenticated;
create function public.layer_get_state() returns jsonb language sql stable security invoker set search_path='' as $$select private.layer_state()$$;
revoke all on function public.layer_get_state() from public;grant execute on function public.layer_get_state() to authenticated;

create function private.layer_apply(p_id uuid,p_changes jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare change jsonb; field jsonb; rowdata jsonb; updated jsonb; old jsonb; value jsonb; field_name text; k text; rid text; fingerprint text; receipt public.layer_requests; existsrow boolean;
begin
 if auth.uid() is null or not private.is_workspace_member() then raise exception 'not a workspace member' using errcode='42501'; end if;
 if jsonb_typeof(p_changes)<>'array' or jsonb_array_length(p_changes)>5000 then raise exception 'invalid batch' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(174221,1);
 fingerprint:=md5(p_changes::text);
 select * into receipt from public.layer_requests where id=p_id;
 if found then
   if receipt.author<>auth.uid() or receipt.fingerprint<>fingerprint then raise exception 'operation id reused' using errcode='22023'; end if;
   return private.layer_state();
 end if;
 for change in select x from jsonb_array_elements(p_changes) x order by x->>'kind',x->>'id' loop
   k:=change->>'kind';rid:=change->>'id';
   if k not in ('_root','products','fil','orders','invoices','baskets','cart','expenses','production','customers','maintenance','filPurchases','printers') or rid is null or length(rid)>250 then raise exception 'invalid record' using errcode='22023'; end if;
   select data into rowdata from public.layer_records where kind=k and id=rid for update; existsrow:=found;
   if change->>'action'='create' then
     if existsrow then raise exception 'Aynı kayıt başka cihazda oluşturulmuş: %/%',k,rid using errcode='40001'; end if;
     insert into public.layer_records(kind,id,data) values(k,rid,change->'data');
   elsif change->>'action'='delete' then
     if not existsrow or rowdata is distinct from change->'before' then raise exception 'Silinecek kayıt başka cihazda değişmiş: %/%',k,rid using errcode='40001'; end if;
     delete from public.layer_records where kind=k and id=rid;
   elsif change->>'action'='update' then
     if not existsrow then raise exception 'Kayıt başka cihazda silinmiş: %/%',k,rid using errcode='40001'; end if;
     updated:=rowdata;
     for field in select x from jsonb_array_elements(change->'fields') x loop
       field_name:=field->>'key';old:=rowdata->field_name;
       if field->>'mode'='delta' and ((k='products' and field_name='stock') or (k='fil' and field_name='left') or (k='printers' and field_name='hours')) then
         value:=to_jsonb(coalesce((old#>>'{}')::numeric,0)+(field->>'delta')::numeric);
         if (value#>>'{}')::numeric<0 then raise exception 'Yeterli stok kalmadı: %/%',k,rid using errcode='40001'; end if;
       else
         if (rowdata ? field_name) is distinct from (field->>'existed')::boolean or (rowdata ? field_name and old is distinct from field->'before') then
           raise exception 'Aynı alan başka cihazda değişmiş: %/%/%',k,rid,field_name using errcode='40001';
         end if;
         value:=field->'value';
       end if;
       if coalesce((field->>'remove')::boolean,false) then updated:=updated-field_name;else updated:=jsonb_set(updated,array[field_name],value,true);end if;
     end loop;
     update public.layer_records set data=updated,version=version+1 where kind=k and id=rid;
   else raise exception 'invalid action' using errcode='22023';end if;
 end loop;
 insert into public.layer_requests(id,author,fingerprint) values(p_id,auth.uid(),fingerprint);
 return private.layer_state();
end $$;
revoke all on function private.layer_apply(uuid,jsonb) from public;grant execute on function private.layer_apply(uuid,jsonb) to authenticated;
create function public.layer_apply_changes(p_id uuid,p_changes jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.layer_apply(p_id,p_changes)$$;
revoke all on function public.layer_apply_changes(uuid,jsonb) from public;grant execute on function public.layer_apply_changes(uuid,jsonb) to authenticated;

create function private.layer_backup(p_action text,p_id uuid default null,p_label text default 'Manuel yedek') returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not private.is_workspace_member() then raise exception 'not a workspace member' using errcode='42501';end if;
 perform pg_advisory_xact_lock(174221,1);
 if p_action='get' then select payload into result from public.layer_backups where id=p_id;return result;
 elsif p_action in ('create','daily') then
   insert into public.layer_backups(id,label,payload,day_key) values(coalesce(p_id,gen_random_uuid()),p_label,(private.layer_state()->'payload')-'backups',case when p_action='daily' then (now() at time zone 'Europe/Istanbul')::date else null end) on conflict do nothing;
   return private.layer_state();
 else raise exception 'invalid backup action';end if;
end $$;
revoke all on function private.layer_backup(text,uuid,text) from public;grant execute on function private.layer_backup(text,uuid,text) to authenticated;
create function public.layer_backup(p_action text,p_id uuid default null,p_label text default 'Manuel yedek') returns jsonb language sql security invoker set search_path='' as $$select private.layer_backup(p_action,p_id,p_label)$$;
revoke all on function public.layer_backup(text,uuid,text) from public;grant execute on function public.layer_backup(text,uuid,text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('layer-media','layer-media',false,10485760,array['image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
create policy layer_media_read on storage.objects for select to authenticated using(bucket_id='layer-media' and (storage.foldername(name))[1]='workspace' and (select private.is_workspace_member()));
create policy layer_media_insert on storage.objects for insert to authenticated with check(bucket_id='layer-media' and (storage.foldername(name))[1]='workspace' and (select private.is_workspace_member()));
-- Immutable content-addressed media: no client overwrite/delete permission.

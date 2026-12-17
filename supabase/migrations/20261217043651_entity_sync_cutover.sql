-- Uploaded objects are verified before replacing any embedded bytes with references.
revoke all on public.layer_records,public.layer_requests,public.layer_backups,public.app_state,public.workspace_members from public,anon,authenticated;
grant select on public.layer_records,public.layer_requests,public.app_state,public.workspace_members to authenticated;
alter table public.layer_records add constraint layer_nonnegative_quantity check (
  case kind when 'products' then coalesce((data->>'stock')::numeric,0)>=0
    when 'fil' then coalesce((data->>'left')::numeric,0)>=0
    when 'printers' then coalesce((data->>'hours')::numeric,0)>=0 else true end
);
create function private.layer_media_refs(value jsonb) returns jsonb language plpgsql stable set search_path='' as $$
declare result jsonb; item record; raw text; path text; mime text;
begin
 if jsonb_typeof(value)='string' then
  raw:=value#>>'{}';
  if raw ~ '^data:image/(jpeg|png|webp);base64,' then
   mime:=split_part(split_part(raw,';',1),'/',2);
   path:='workspace/'||encode(extensions.digest(decode(split_part(raw,',',2),'base64'),'sha256'),'hex')||'.'||mime;
   if exists(select 1 from storage.objects where bucket_id='layer-media' and name=path) then return to_jsonb('layer-media:'||path);end if;
  end if;
  return value;
 elsif jsonb_typeof(value)='array' then
  result:='[]';for item in select x from jsonb_array_elements(value) x loop result:=result||jsonb_build_array(private.layer_media_refs(item.x));end loop;return result;
 elsif jsonb_typeof(value)='object' then
  result:='{}';for item in select key,v from jsonb_each(value) as e(key,v) loop result:=result||jsonb_build_object(item.key,private.layer_media_refs(item.v));end loop;return result;
 end if;return value;
end $$;
revoke all on function private.layer_media_refs(jsonb) from public,anon,authenticated;

lock table public.app_state in exclusive mode;
do $$
declare source jsonb; item record; value jsonb; rid text; old_date text;
begin
 if exists(select 1 from public.layer_records) then raise exception 'Cutover requires empty destination; never overwrite existing records';end if;
 select payload into source from public.app_state where id=1 for update;
 if source is null then raise exception 'No source state';end if;
 for item in select e.key,e.value as data from jsonb_each(source) e loop
  if item.key='backups' then
   for value in select x from jsonb_array_elements(item.data) x loop
    old_date:=value->>'date';
    insert into public.layer_backups(label,created_at,payload) values(coalesce(value->>'label','Aktarılan yedek'),to_timestamp(old_date,'DD.MM.YYYY HH24:MI:SS')::timestamp at time zone 'Europe/Istanbul',private.layer_media_refs((value->'data')-'backups'));
   end loop;
  elsif jsonb_typeof(item.data)='array' then
   for value in select x from jsonb_array_elements(item.data) x loop
    rid:=coalesce(value->>'id',value->>'no',gen_random_uuid()::text);
    if not(value ? 'id' or value ? 'no') then value:=value||jsonb_build_object('id',rid);end if;
    insert into public.layer_records(kind,id,data) values(item.key,rid,private.layer_media_refs(value));
   end loop;
  elsif item.key='set' then
   for value in select x from jsonb_array_elements(coalesce(item.data->'printers','[]')) x loop
    rid:=coalesce(value->>'id',gen_random_uuid()::text);value:=value||jsonb_build_object('id',rid);
    insert into public.layer_records(kind,id,data) values('printers',rid,private.layer_media_refs(value));
   end loop;
   insert into public.layer_records(kind,id,data) values('_root','set',jsonb_build_object('value',item.data-'printers'));
  else insert into public.layer_records(kind,id,data) values('_root',item.key,jsonb_build_object('value',item.data));
  end if;
 end loop;
end $$;

-- Never accept a stale whole-document writer after cutover. Old clients must upgrade.
create or replace function public.save_app_state(p_payload jsonb,p_expected_revision bigint)
returns table(revision bigint,updated_at timestamptz) language plpgsql security invoker set search_path='' as $$
begin raise exception 'Yeni kayıt sistemi etkin. Web sayfasını güncelleyin veya yeni Layer APK sürümünü kurun. Yerel değişikliklerinizi önce yedekleyin.' using errcode='40001';end $$;
-- The original app_state document is retained unchanged as a recovery archive.
create policy backup_rpc_only on public.layer_backups for all to authenticated using(false) with check(false);
create or replace function private.layer_backup(p_action text,p_id uuid default null,p_label text default 'Manuel yedek') returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; added integer; backup_id uuid:=coalesce(p_id,gen_random_uuid());
begin
 if auth.uid() is null or not private.is_workspace_member() then raise exception 'not a workspace member' using errcode='42501';end if;
 perform pg_advisory_xact_lock(174221,1);
 if p_action='get' then select payload into result from public.layer_backups where id=p_id;return result;
 elsif p_action in ('create','daily') then
   insert into public.layer_backups(id,label,payload,day_key) values(backup_id,p_label,(private.layer_state()->'payload')-'backups',case when p_action='daily' then (now() at time zone 'Europe/Istanbul')::date else null end) on conflict do nothing;
   get diagnostics added=row_count;
   if added>0 then insert into public.layer_requests(id,author,fingerprint) values(backup_id,auth.uid(),'backup:'||p_action);end if;
   return private.layer_state();
 else raise exception 'invalid backup action';end if;
end $$;


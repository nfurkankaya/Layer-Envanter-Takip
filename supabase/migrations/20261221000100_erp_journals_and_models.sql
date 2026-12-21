-- Extend the existing atomically synchronized ERP records.
-- Existing records and tables are untouched. Legacy clients cannot write these collections as root values.
CREATE OR REPLACE FUNCTION private.layer_apply(p_id uuid, p_changes jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 perform set_config('layer.operation_id',p_id::text,true);
 for change in select x from jsonb_array_elements(p_changes) x order by x->>'kind',x->>'id' loop
   k:=change->>'kind';rid:=change->>'id';
   if k not in ('_root','products','fil','orders','invoices','baskets','cart','expenses','production','customers','maintenance','filPurchases','printers','quotes','productionJobs','suppliers','purchases','modelFiles') or rid is null or length(rid)>250 then raise exception 'invalid record' using errcode='22023'; end if;
   if k='_root' and rid in ('quotes','productionJobs','suppliers','purchases','modelFiles','stockMovements','financialEntries') then raise exception 'Yeni ERP kayıtları için uygulamayı güncelleyin' using errcode='40001';end if;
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
 -- Ensure new records carry their own stable identifiers and required display fields.
 if exists(select 1 from public.layer_records where kind in ('quotes','productionJobs','suppliers','purchases','modelFiles') and (data->>'id' is distinct from id or coalesce(trim(data->>'name'),'')='')) then
   raise exception 'ERP kayıt kimliği veya adı geçersiz' using errcode='22023';
 end if;
 if exists(select 1 from public.layer_records r where kind='purchases' and exists(select 1 from jsonb_array_elements(p_changes) c where c->>'kind'=r.kind and c->>'id'=r.id) and (coalesce(data->>'itemKind','') not in ('products','fil') or coalesce((data->>'qty')::numeric,0)<=0 or coalesce((data->>'unitCost')::numeric,-1)<0 or coalesce((data->>'paid')::numeric,0)<0 or coalesce((data->>'paid')::numeric,0)>round((data->>'qty')::numeric*(data->>'unitCost')::numeric,2))) then
   raise exception 'Satın alma miktarı veya bedeli geçersiz' using errcode='22023';
 end if;
 if exists(select 1 from public.layer_records r where kind='modelFiles' and exists(select 1 from jsonb_array_elements(p_changes) c where c->>'kind'=r.kind and c->>'id'=r.id) and (coalesce(r.data->>'ref','') !~ '^layer-models:workspace/[a-f0-9]{64}[.](stl|3mf)$' or not exists(select 1 from storage.objects o where o.bucket_id='layer-models' and o.name=substring(r.data->>'ref' from 14)))) then
   raise exception 'Model dosyası bulunamadı' using errcode='22023';
 end if;
 update public.layer_records set data=jsonb_set(data,'{sources}',coalesce((select jsonb_agg(jsonb_build_object('kind',x->>'kind','id',x->>'id')) from jsonb_array_elements(p_changes) x where x->>'kind' in ('orders','invoices','production','productionJobs','purchases','baskets','filPurchases')), '[]'::jsonb),true) where kind in ('stockMovements','financialEntries') and data->>'operationId'=p_id::text;
 insert into public.layer_requests(id,author,fingerprint) values(p_id,auth.uid(),fingerprint);
 return private.layer_state();
end $function$;
-- Journals are generated by the database in the same transaction as edits, including older clients.
create function private.layer_record_journal() returns trigger language plpgsql security definer set search_path='' as $$
declare k text; rid text; prior jsonb; nextdata jsonb; fieldname text; oldvalue numeric; newvalue numeric; movement_kind text; record_id text; details jsonb;
begin
 if TG_OP='INSERT' then k:=NEW.kind;rid:=NEW.id;prior:='{}';nextdata:=NEW.data;
 elsif TG_OP='DELETE' then k:=OLD.kind;rid:=OLD.id;prior:=OLD.data;nextdata:='{}';
 else k:=NEW.kind;rid:=NEW.id;prior:=OLD.data;nextdata:=NEW.data;end if;
 if k='products' then fieldname:='stock';movement_kind:='stockMovements';
 elsif k='fil' then fieldname:='left';movement_kind:='stockMovements';
 elsif k in ('orders','purchases') then fieldname:='paid';movement_kind:='financialEntries';
 else return null;end if;
 -- Deleting the record of a historical order must not invent a refund.
 if k in ('orders','purchases') and TG_OP='DELETE' then return null;end if;
 oldvalue:=coalesce(nullif(prior->>fieldname,'')::numeric,0);newvalue:=coalesce(nullif(nextdata->>fieldname,'')::numeric,0);
 if newvalue=oldvalue then return null;end if;
 if k='orders' and (newvalue<0 or newvalue>coalesce(nullif(nextdata->>'total','')::numeric,0)) then raise exception 'Tahsilat tutarı geçersiz' using errcode='22023';end if;
 if k='purchases' and (newvalue<0 or newvalue>round(coalesce((nextdata->>'qty')::numeric,0)*coalesce((nextdata->>'unitCost')::numeric,0),2)) then raise exception 'Satın alma ödemesi geçersiz' using errcode='22023';end if;
 record_id:=gen_random_uuid()::text;
 details:=jsonb_build_object('id',record_id,'name',coalesce(nextdata->>'name',prior->>'name',nextdata->>'customerName',prior->>'customerName',nextdata->>'brand',prior->>'brand',rid),'itemKind',k,'itemId',rid,'before',oldvalue,'after',newvalue,'delta',newvalue-oldvalue,'date',now(),'operationId',current_setting('layer.operation_id',true),'action',TG_OP,'paymentMethod',nextdata->>'paymentMethod','paymentNote',nextdata->>'paymentNote');
 insert into public.layer_records(kind,id,data) values(movement_kind,record_id,details);
 return null;
end $$;
revoke all on function private.layer_record_journal() from public,anon,authenticated;
create trigger layer_record_journal after insert or update or delete on public.layer_records for each row execute function private.layer_record_journal();

-- Dedicated private model files. Immutable objects keep previous versions and backup references valid.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('layer-models','layer-models',false,26214400,array['application/octet-stream']);
create policy layer_models_read on storage.objects for select to authenticated using(bucket_id='layer-models' and (storage.foldername(name))[1]='workspace' and (select private.is_workspace_member()));
create policy layer_models_insert on storage.objects for insert to authenticated with check(bucket_id='layer-models' and name ~ '^workspace/[a-f0-9]{64}[.](stl|3mf)$' and (select private.is_workspace_member()));


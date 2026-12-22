create or replace function public.layer_bambu_commit_v2(p_user uuid,p_generation uuid,p_id uuid,p_changes jsonb,p_config jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare printer text; change jsonb; field jsonb; cfg jsonb; inventory jsonb;
begin
 select printer_id into printer from private.layer_bambu_cloud where user_id=p_user and generation=p_generation and token_id is not null for update;
 if printer is null or not exists(select 1 from public.workspace_members where user_id=p_user) then raise exception 'cloud pairing changed' using errcode='42501';end if;
 perform pg_advisory_xact_lock(174221,1);
 select jsonb_build_object('rules',data->'bambuRules','spools',data->'bambuSpoolMap','mappedAt',data->'bambuSpoolMappedAt') into cfg from public.layer_records where kind='printers' and id=printer and coalesce(data->>'removedAt','')='';
 if cfg is null or cfg is distinct from (p_config - 'inventory') then raise exception 'printer rules changed' using errcode='40001';end if;
 if p_config ? 'inventory' then
  select coalesce(jsonb_agg(jsonb_build_object('kind',r.kind,'id',r.id,'data',(select jsonb_object_agg(k,r.data->k) from unnest(case r.kind when 'fil' then array['brand','type','material','color','colorHex','hex','opened','left','archivedAt','removedAt'] when 'products' then array['name','type','qty','fils','gram','extras','archivedAt'] else array['name','productId','archivedAt'] end) k)) order by r.kind collate "C",r.id collate "C"),'[]'::jsonb) into inventory from public.layer_records r where r.kind in ('fil','products','modelFiles');
  if inventory is distinct from p_config->'inventory' then raise exception 'inventory matching data changed' using errcode='40001';end if;
 end if;
 if jsonb_typeof(p_changes)<>'array' or jsonb_array_length(p_changes)>100 then raise exception 'invalid changes';end if;
 for change in select value from jsonb_array_elements(p_changes) loop
  if change->>'kind' not in ('printers','productionJobs','production','products','fil','orders') or change->>'action' not in ('update','create') then raise exception 'invalid cloud change';end if;
  if change->>'kind'='printers' and (change->>'id'<>printer or change->>'action'<>'update') then raise exception 'wrong printer';end if;
  if change->>'action'='create' and (change->>'kind' not in ('production','productionJobs') or change#>>'{data,printerId}' is distinct from printer or change#>>'{data,status}' is distinct from 'Tamamlandı') then raise exception 'invalid cloud creation';end if;
  if change->>'action'='update' then
   for field in select value from jsonb_array_elements(change->'fields') loop
    if not (
     (change->>'kind'='printers' and field->>'key' in ('bambuCloudTelemetry','hours')) or
     (change->>'kind'='productionJobs' and field->>'key' in ('status','completedAt','productionId','bambuAutomation','bambuReview')) or
     (change->>'kind'='products' and field->>'key'='stock' and field->>'mode'='delta') or
     (change->>'kind'='fil' and (field->>'key'='left' and field->>'mode'='delta' or field->>'key'='opened')) or
     (change->>'kind'='orders' and field->>'key'='status')
    ) then raise exception 'invalid cloud field';end if;
   end loop;
  end if;
 end loop;
 perform set_config('request.jwt.claim.sub',p_user::text,true);
 return private.layer_apply(p_id,p_changes);
end $$;

revoke all on function public.layer_bambu_commit_v2(uuid,uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.layer_bambu_commit_v2(uuid,uuid,uuid,jsonb,jsonb) to service_role;



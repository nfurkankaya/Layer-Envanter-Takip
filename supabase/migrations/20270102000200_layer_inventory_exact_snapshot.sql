-- Preserve the full numeric precision of the concurrency guard across JSON / JavaScript.
create function private.layer_inventory_snapshot() returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('kind',r.kind,'id',r.id,'data',(select jsonb_object_agg(k,r.data->k) from unnest(case r.kind when 'fil' then array['brand','type','material','color','colorHex','hex','opened','left','archivedAt','removedAt'] when 'products' then array['name','type','qty','fils','gram','extras','archivedAt'] else array['name','productId','archivedAt'] end) k)) order by r.kind collate "C",r.id collate "C"),'[]'::jsonb)
 from public.layer_records r where r.kind in ('fil','products','modelFiles');
$$;
revoke all on function private.layer_inventory_snapshot() from public,anon,authenticated;
create or replace function public.layer_bambu_workspace(p_user uuid,p_generation uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from private.layer_bambu_active where user_id=p_user and generation=p_generation and token_id is not null and printer_id is not null)
 or not exists(select 1 from public.workspace_members where user_id=p_user) then raise exception 'cloud pairing changed' using errcode='42501';end if;
 perform set_config('request.jwt.claim.sub',p_user::text,true);
 perform pg_advisory_xact_lock(174221,1);
 return private.layer_state()||jsonb_build_object('inventorySnapshot',private.layer_inventory_snapshot()::text);
end $$;
do $upgrade$
declare def text:=pg_get_functiondef('public.layer_bambu_commit_v2(uuid,uuid,uuid,jsonb,jsonb)'::regprocedure);
begin
 if position('if inventory is distinct from p_config->''inventory'' then' in def)=0 then raise exception 'inventory guard mismatch';end if;
 execute replace(def,'if inventory is distinct from p_config->''inventory'' then',
 'if inventory is distinct from (case when jsonb_typeof(p_config->''inventory'')=''string'' then (p_config->>''inventory'')::jsonb else p_config->''inventory'' end) then');
end $upgrade$;
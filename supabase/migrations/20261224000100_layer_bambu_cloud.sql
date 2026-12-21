-- Additive cloud account pairing and read-only monitoring.
create table private.layer_bambu_cloud (
 user_id uuid primary key,
 pending_email text,
 code_requested_at timestamptz,
 code_attempts int not null default 0,
 token_id uuid,
 account_email text,
 expires_at timestamptz,
 generation uuid not null default gen_random_uuid(),
 devices jsonb not null default '[]'::jsonb,
 serial text,
 printer_id text,
 status text not null default 'disconnected',
 last_success_at timestamptz,
 last_attempt_at timestamptz,
 next_poll_at timestamptz,
 last_error text
);
alter table private.layer_bambu_cloud enable row level security;
revoke all on private.layer_bambu_cloud from public,anon,authenticated;
create index layer_bambu_poll_due on private.layer_bambu_cloud(next_poll_at) where token_id is not null and printer_id is not null;

create function public.layer_bambu_account(p_user uuid,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare row_data private.layer_bambu_cloud%rowtype; email text; new_secret uuid; old_secret uuid; selected_serial text; selected_printer text; new_devices jsonb;
begin
 if not exists(select 1 from public.workspace_members where user_id=p_user) then raise exception 'not a workspace member' using errcode='42501';end if;
 insert into private.layer_bambu_cloud(user_id) values(p_user) on conflict(user_id) do nothing;
 select * into row_data from private.layer_bambu_cloud where user_id=p_user for update;
 if p_action='begin_code' then
  email:=lower(trim(p_data->>'email'));
  if email is null or length(email)>254 or email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then raise exception 'Geçerli e-posta gir';end if;
  if row_data.code_requested_at>now()-interval '90 seconds' then raise exception 'Yeni kod istemek için 90 saniye bekle';end if;
  update private.layer_bambu_cloud set pending_email=email,code_requested_at=now(),code_attempts=0 where user_id=p_user;
  return jsonb_build_object('accepted',true);
 elsif p_action='verify_code' then
  email:=lower(trim(p_data->>'email'));
  if email is distinct from row_data.pending_email or row_data.code_requested_at is null or row_data.code_requested_at<now()-interval '10 minutes' or row_data.code_attempts>=5 then raise exception 'Önce yeni doğrulama kodu iste';end if;
  update private.layer_bambu_cloud set code_attempts=code_attempts+1 where user_id=p_user;
  return jsonb_build_object('accepted',true);
 elsif p_action='connect' then
  email:=lower(trim(p_data->>'email'));
  if email is distinct from row_data.pending_email or row_data.code_attempts<1 or row_data.code_requested_at<now()-interval '10 minutes' then raise exception 'Doğrulama isteği bulunamadı';end if;
  if length(coalesce(p_data->>'token','')) not between 10 and 20000 then raise exception 'Geçersiz bağlantı bilgisi';end if;
  new_devices:=p_data->'devices';
  if jsonb_typeof(new_devices) is distinct from 'array' or jsonb_array_length(new_devices)>100 then raise exception 'Geçersiz cihaz listesi';end if;
  new_secret:=vault.create_secret(p_data->>'token','layer_bambu_token_'||gen_random_uuid()::text,'Layer Bambu account access token');
  old_secret:=row_data.token_id;
  selected_serial:=case when row_data.account_email=email and exists(select 1 from jsonb_array_elements(new_devices) d where d->>'serial'=row_data.serial) then row_data.serial else null end;
  selected_printer:=case when selected_serial is not null then row_data.printer_id else null end;
  update private.layer_bambu_cloud set token_id=new_secret,account_email=email,expires_at=(p_data->>'expiresAt')::timestamptz,
   devices=new_devices,serial=selected_serial,printer_id=selected_printer,generation=gen_random_uuid(),status='connected',
   next_poll_at=case when selected_serial is not null then now() else null end,last_success_at=null,last_error=null,pending_email=null,code_attempts=0 where user_id=p_user;
  if old_secret is not null then delete from vault.secrets where id=old_secret;end if;
 elsif p_action='select' then
  if row_data.token_id is null or row_data.status='needs_login' or row_data.expires_at<=now() then raise exception 'Önce Bambu hesabını bağla';end if;
  selected_serial:=p_data->>'serial';selected_printer:=p_data->>'printerId';
  if not exists(select 1 from jsonb_array_elements(row_data.devices) d where d->>'serial'=selected_serial) then raise exception 'Hesaptaki yazıcıyı seç';end if;
  if not exists(select 1 from public.layer_records r where r.kind='printers' and r.id=selected_printer and coalesce(r.data->>'removedAt','')='') then raise exception 'Layer yazıcı kaydını seç';end if;
  if exists(select 1 from private.layer_bambu_cloud where user_id<>p_user and printer_id=selected_printer and token_id is not null) then raise exception 'Bu yazıcı zaten eşleştirilmiş';end if;
  update private.layer_bambu_cloud set serial=selected_serial,printer_id=selected_printer,generation=gen_random_uuid(),next_poll_at=now(),last_success_at=null,last_error=null,status='connected' where user_id=p_user;
 elsif p_action='disconnect' then
  old_secret:=row_data.token_id;
  update private.layer_bambu_cloud set token_id=null,account_email=null,expires_at=null,devices='[]'::jsonb,serial=null,printer_id=null,generation=gen_random_uuid(),status='disconnected',next_poll_at=null,last_success_at=null,last_error=null,pending_email=null where user_id=p_user;
  if old_secret is not null then delete from vault.secrets where id=old_secret;end if;
 elsif p_action='refresh' then
  if row_data.token_id is null or row_data.printer_id is null or row_data.status='needs_login' then raise exception 'Önce bulut bağlantısı ve yazıcı eşleşmesi gerekli';end if;
  if row_data.last_attempt_at>now()-interval '2 minutes' or row_data.next_poll_at>now()+interval '5 minutes' then raise exception 'Güncelleme aralığı veya bağlantı bekleme süresi henüz dolmadı';end if;
  update private.layer_bambu_cloud set next_poll_at=least(coalesce(next_poll_at,now()),now()) where user_id=p_user;
 elsif p_action<>'status' then raise exception 'invalid action';
 end if;
 select * into row_data from private.layer_bambu_cloud where user_id=p_user;
 return jsonb_build_object('connected',row_data.token_id is not null,'status',row_data.status,'devices',row_data.devices,'serial',row_data.serial,'printerId',row_data.printer_id,'lastSuccessAt',row_data.last_success_at,'nextPollAt',row_data.next_poll_at,'error',row_data.last_error,'expiresAt',row_data.expires_at);
end $$;
revoke all on function public.layer_bambu_account(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.layer_bambu_account(uuid,text,jsonb) to service_role;

create function public.layer_bambu_claim(p_token text) returns jsonb language plpgsql security definer set search_path='' as $$
declare expected text; result jsonb;
begin
 select decrypted_secret into expected from vault.decrypted_secrets where name='layer_bambu_dispatch' limit 1;
 if expected is null or p_token is distinct from expected then raise exception 'unauthorized' using errcode='42501';end if;
 update private.layer_bambu_cloud set status='needs_login',last_error='Bambu oturumunun süresi doldu.',next_poll_at=null
 where token_id is not null and expires_at<=now() and status<>'needs_login';
 with due as (
  select c.user_id from private.layer_bambu_cloud c where c.token_id is not null and c.serial is not null and c.printer_id is not null and c.status<>'needs_login' and c.next_poll_at<=now()
  and exists(select 1 from public.workspace_members m where m.user_id=c.user_id)
  order by c.next_poll_at limit 2 for update of c skip locked
 ), claimed as (
  update private.layer_bambu_cloud c set next_poll_at=now()+interval '5 minutes',last_attempt_at=now() from due where c.user_id=due.user_id returning c.*
 )
 select coalesce(jsonb_agg(jsonb_build_object('userId',c.user_id,'generation',c.generation,'serial',c.serial,'printerId',c.printer_id,'token',v.decrypted_secret)),'[]'::jsonb) into result
 from claimed c join vault.decrypted_secrets v on v.id=c.token_id;
 return result;
end $$;
create function public.layer_bambu_result(p_user uuid,p_generation uuid,p_status text,p_error text,p_interval int) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('connected','needs_login','error','limited') or p_interval<2 or p_interval>60 then raise exception 'invalid status';end if;
 update private.layer_bambu_cloud set status=p_status,last_error=nullif(left(p_error,250),''),
 last_success_at=case when p_status='connected' then now() else last_success_at end,
 next_poll_at=case when p_status='needs_login' then null else now()+make_interval(mins=>p_interval) end
 where user_id=p_user and generation=p_generation and token_id is not null;
 return found;
end $$;
revoke all on function public.layer_bambu_claim(text),public.layer_bambu_result(uuid,uuid,text,text,int) from public,anon,authenticated;
grant execute on function public.layer_bambu_claim(text),public.layer_bambu_result(uuid,uuid,text,text,int) to service_role;

create function public.layer_bambu_workspace(p_user uuid,p_generation uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from private.layer_bambu_cloud where user_id=p_user and generation=p_generation and token_id is not null and printer_id is not null)
 or not exists(select 1 from public.workspace_members where user_id=p_user) then raise exception 'cloud pairing changed' using errcode='42501';end if;
 perform set_config('request.jwt.claim.sub',p_user::text,true);
 return private.layer_state();
end $$;
create function public.layer_bambu_commit(p_user uuid,p_generation uuid,p_id uuid,p_changes jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare printer text; change jsonb; field jsonb;
begin
 select printer_id into printer from private.layer_bambu_cloud where user_id=p_user and generation=p_generation and token_id is not null for update;
 if printer is null or not exists(select 1 from public.workspace_members where user_id=p_user) then raise exception 'cloud pairing changed' using errcode='42501';end if;
 if jsonb_typeof(p_changes)<>'array' or jsonb_array_length(p_changes)>100 then raise exception 'invalid changes';end if;
 for change in select value from jsonb_array_elements(p_changes) loop
  if change->>'kind' not in ('printers','productionJobs','production','products','fil','orders') or change->>'action' not in ('update','create') then raise exception 'invalid cloud change';end if;
  if change->>'kind'='printers' and (change->>'id'<>printer or change->>'action'<>'update') then raise exception 'wrong printer';end if;
  if change->>'action'='create' and change->>'kind'<>'production' then raise exception 'invalid cloud creation';end if;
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
revoke all on function public.layer_bambu_workspace(uuid,uuid),public.layer_bambu_commit(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.layer_bambu_workspace(uuid,uuid),public.layer_bambu_commit(uuid,uuid,uuid,jsonb) to service_role;

create function private.layer_bambu_tick() returns void language plpgsql security definer set search_path='' as $$
declare token text;
begin
 if not exists(select 1 from private.layer_bambu_cloud where token_id is not null and serial is not null and printer_id is not null and status<>'needs_login' and next_poll_at<=now()) then return;end if;
 select decrypted_secret into token from vault.decrypted_secrets where name='layer_bambu_dispatch' limit 1;
 if token is null then return;end if;
 perform net.http_post(url:='https://qkvegcliggsqoyhziclu.supabase.co/functions/v1/layer-bambu-cloud',headers:=jsonb_build_object('Content-Type','application/json','x-layer-bambu-token',token),body:='{"action":"poll"}'::jsonb,timeout_milliseconds:=15000);
end $$;
revoke all on function private.layer_bambu_tick() from public,anon,authenticated;
select cron.schedule('layer-bambu-cloud-poll','* * * * *','select private.layer_bambu_tick()');


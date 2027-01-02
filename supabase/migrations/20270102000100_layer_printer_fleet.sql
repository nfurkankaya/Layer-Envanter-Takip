-- A separate generation and polling state for every printer, with one account credential.
create table private.layer_bambu_links(
 user_id uuid not null references private.layer_bambu_cloud(user_id),
 printer_id text primary key, serial text not null unique,
 generation uuid not null unique default gen_random_uuid(),
 last_success_at timestamptz, last_attempt_at timestamptz, next_poll_at timestamptz not null default now(),
 status text not null default 'connected', last_error text, linked_at timestamptz not null default now()
);
alter table private.layer_bambu_links enable row level security;
revoke all on private.layer_bambu_links from public,anon,authenticated;
insert into private.layer_bambu_links(user_id,printer_id,serial,last_success_at,last_attempt_at,status,last_error)
 select user_id,printer_id,serial,last_success_at,last_attempt_at,status,last_error from private.layer_bambu_cloud
 where token_id is not null and printer_id is not null and serial is not null;

create view private.layer_bambu_active with (security_invoker=true) as
 select l.*,c.token_id from private.layer_bambu_links l join private.layer_bambu_cloud c using(user_id)
 where c.token_id is not null and c.status<>'needs_login' and (c.expires_at is null or c.expires_at>now());
revoke all on private.layer_bambu_active from public,anon,authenticated;

-- Retain the deployed validation, ledger and inventory checks verbatim.
do $upgrade$
declare f record; def text; n int:=0;
begin
 for f in select p.oid,p.proname from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
 where (ns.nspname='public' and p.proname in ('layer_bambu_workspace','layer_bambu_commit_v2','layer_spool_confirm'))
 or (ns.nspname='private' and p.proname='layer_spool_alert') loop
  def:=pg_get_functiondef(f.oid);
  if position('private.layer_bambu_cloud' in def)=0 then raise exception 'unexpected function %',f.proname;end if;
  if f.proname='layer_bambu_commit_v2' then
   def:=replace(def,'select printer_id into printer from private.layer_bambu_cloud where user_id=p_user and generation=p_generation and token_id is not null for update;',
    'perform 1 from private.layer_bambu_cloud where user_id=p_user for update;
     select printer_id into printer from private.layer_bambu_active where user_id=p_user and generation=p_generation;');
   if position('private.layer_bambu_active' in def)=0 then raise exception 'commit guard mismatch'; end if;
  else def:=replace(def,'private.layer_bambu_cloud','private.layer_bambu_active');end if;
  execute def;n:=n+1;
 end loop;
 if n<>4 then raise exception 'missing guard';end if;
end $upgrade$;

create function public.layer_bambu_fleet(p_user uuid,p_action text,p_data jsonb default '{}') returns jsonb
 language plpgsql security definer set search_path='' as $$
declare c private.layer_bambu_cloud%rowtype; pid text:=p_data->>'printerId'; sn text:=p_data->>'serial'; base jsonb; first_link private.layer_bambu_links%rowtype;
begin
 if not exists(select 1 from public.workspace_members where user_id=p_user) then raise exception 'unauthorized';end if;
 select * into c from private.layer_bambu_cloud where user_id=p_user for update;
 if p_action in ('begin_code','verify_attempt','verify_code') then return public.layer_bambu_account(p_user,p_action,p_data);end if;
 if p_action in ('connect','disconnect') then
  base:=public.layer_bambu_account(p_user,p_action,p_data);
  if p_action='disconnect' or c.account_email is distinct from lower(trim(p_data->>'email')) then
   delete from private.layer_bambu_links where user_id=p_user;
  else
   update private.layer_bambu_links set generation=gen_random_uuid(),next_poll_at=now(),status='connected',last_error=null where user_id=p_user;
  end if;
 elsif p_action='sync' then
  if c.generation is distinct from (p_data->>'generation')::uuid or c.token_id is null or jsonb_typeof(p_data->'devices') is distinct from 'array' then raise exception 'account changed';end if;
  update private.layer_bambu_cloud set devices=p_data->'devices' where user_id=p_user;
  return (select coalesce(jsonb_agg(jsonb_build_object('printerId',l.printer_id,'serial',l.serial,'generation',l.generation,'lastAttemptAt',l.last_attempt_at) order by l.next_poll_at,l.printer_id),'[]'::jsonb)
    from private.layer_bambu_active l join public.layer_records r on r.kind='printers' and r.id=l.printer_id
    where l.user_id=p_user and coalesce(r.data->>'removedAt','')='' and l.next_poll_at<=now());
 elsif p_action='outcome' then
  update private.layer_bambu_links set last_attempt_at=now(),status=p_data->>'status',last_error=nullif(left(p_data->>'error',220),''),
   last_success_at=case when p_data->>'status'='connected' then now() else last_success_at end,
   next_poll_at=now()+make_interval(mins=>greatest(2,least(60,(p_data->>'interval')::int)))
   where user_id=p_user and generation=(p_data->>'generation')::uuid;
  return to_jsonb(found);
 elsif p_action in ('select','unlink','refresh') then
  if c.token_id is null or c.status='needs_login' or c.expires_at<=now() then raise exception 'login required';end if;
  if p_action='select' then
   if not exists(select 1 from jsonb_array_elements(c.devices) d where d->>'serial'=sn) or not exists(select 1 from public.layer_records where kind='printers' and id=pid and coalesce(data->>'removedAt','')='') then raise exception 'unknown device';end if;
   if exists(select 1 from private.layer_bambu_links where (serial=sn or printer_id=pid) and (user_id<>p_user or serial<>sn or printer_id<>pid)) then raise exception 'device already paired';end if;
   insert into private.layer_bambu_links(user_id,printer_id,serial) values(p_user,pid,sn) on conflict(printer_id) do nothing;
  elsif p_action='unlink' then
   delete from private.layer_bambu_links where user_id=p_user and printer_id=pid and serial=sn;
   if not found then raise exception 'mapping changed';end if;
  else
   if c.last_attempt_at>now()-interval '2 minutes' or c.next_poll_at>now()+interval '5 minutes' then raise exception 'refresh cooldown';end if;
   update private.layer_bambu_links set next_poll_at=now() where user_id=p_user and (pid is null or printer_id=pid) and status<>'limited';
  end if;
 elsif p_action<>'status' then raise exception 'invalid action';end if;
 if p_action in ('connect','select','unlink','refresh') then
  select * into first_link from private.layer_bambu_links where user_id=p_user order by linked_at,printer_id limit 1;
  update private.layer_bambu_cloud set serial=first_link.serial,printer_id=first_link.printer_id,
    next_poll_at=case when first_link.serial is null then null when status='limited' then next_poll_at else now() end,
    generation=case when p_action='refresh' then generation else gen_random_uuid() end where user_id=p_user;
 end if;
 base:=public.layer_bambu_account(p_user,'status','{}');
 return base||jsonb_build_object('links',coalesce((select jsonb_agg(jsonb_build_object('printerId',printer_id,'serial',serial,'status',status,'lastSuccessAt',last_success_at,'nextPollAt',next_poll_at,'error',last_error) order by linked_at,printer_id) from private.layer_bambu_links where user_id=p_user),'[]'::jsonb));
end $$;
revoke all on function public.layer_bambu_fleet(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.layer_bambu_fleet(uuid,text,jsonb) to service_role;

do $timeout$
begin
 execute replace(pg_get_functiondef('private.layer_bambu_tick()'::regprocedure),'timeout_milliseconds:=15000','timeout_milliseconds:=105000');
end $timeout$;

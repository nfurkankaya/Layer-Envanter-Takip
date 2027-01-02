-- Opt-in matching for a single unambiguous model, scoped to this Bambu account.
create table private.layer_bambu_waiting(
 user_id uuid not null references private.layer_bambu_cloud(user_id), printer_id text primary key,
 model text not null, unique(user_id,model)
);
alter table private.layer_bambu_waiting enable row level security;
revoke all on private.layer_bambu_waiting from public,anon,authenticated;

create function private.layer_model_key(label text) returns text language sql immutable set search_path='' as $$
 select regexp_replace(regexp_replace(upper(trim(label)),'^BAMBU[ ]*(LAB)?[ ]*',''),'[ _-]','','g')
$$;
revoke all on function private.layer_model_key(text) from public,anon,authenticated;
create function private.layer_match_waiting() returns trigger language plpgsql security definer set search_path='' as $$
declare pending record; candidate text; amount int;
begin
 if new.token_id is null or new.account_email is distinct from old.account_email then
  delete from private.layer_bambu_waiting where user_id=new.user_id;return new;
 end if;
 for pending in select * from private.layer_bambu_waiting where user_id=new.user_id loop
  if exists(select 1 from private.layer_bambu_links where printer_id=pending.printer_id) then
   delete from private.layer_bambu_waiting where printer_id=pending.printer_id;continue;
  end if;
  select min(d->>'serial'),count(*) into candidate,amount from jsonb_array_elements(new.devices) d
    where private.layer_model_key(d->>'model')=pending.model;
  if amount=1 and candidate is not null and
    (select count(*) from public.layer_records where kind='printers' and coalesce(data->>'removedAt','')='' and private.layer_model_key(data->>'model')=pending.model)=1 and
    exists(select 1 from public.layer_records where kind='printers' and id=pending.printer_id and coalesce(data->>'removedAt','')='' and private.layer_model_key(data->>'model')=pending.model) then
   insert into private.layer_bambu_links(user_id,printer_id,serial) values(new.user_id,pending.printer_id,candidate) on conflict do nothing;
   if found then delete from private.layer_bambu_waiting where printer_id=pending.printer_id;end if;
  end if;
 end loop;
 return new;
end $$;
revoke all on function private.layer_match_waiting() from public,anon,authenticated;
create trigger layer_bambu_waiting after update of devices,account_email on private.layer_bambu_cloud for each row execute function private.layer_match_waiting();

-- Preserve the already deployed account validation; only the service role can manage subscriptions.
do $upgrade$
declare def text:=pg_get_functiondef('public.layer_bambu_fleet(uuid,text,jsonb)'::regprocedure);
begin
 if position('elsif p_action=''sync'' then' in def)=0 then raise exception 'missing fleet';end if;
 def:=replace(def,'elsif p_action=''sync'' then',$fragment$
 elsif p_action in ('wait','stop-wait') then
  if c.token_id is null or c.status='needs_login' then raise exception 'login required';end if;
  if p_action='stop-wait' then
   delete from private.layer_bambu_waiting where user_id=p_user and printer_id=pid;
  else
   insert into private.layer_bambu_waiting(user_id,printer_id,model)
    select p_user,r.id,private.layer_model_key(r.data->>'model') from public.layer_records r
    where r.kind='printers' and r.id=pid and coalesce(r.data->>'removedAt','')=''
    and length(private.layer_model_key(r.data->>'model')) between 2 and 60
    and not exists(select 1 from private.layer_bambu_links where printer_id=pid)
    on conflict do nothing;
   if not found then raise exception 'ambiguous model';end if;
   update private.layer_bambu_cloud set next_poll_at=case when status='limited' then next_poll_at else coalesce(next_poll_at,now()) end where user_id=p_user;
  end if;
 elsif p_action='sync' then$fragment$);
 def:=replace(def,'return base||jsonb_build_object(''links'',','return base||jsonb_build_object(''waiting'',coalesce((select jsonb_agg(printer_id) from private.layer_bambu_waiting where user_id=p_user),''[]''::jsonb),''links'',');
 def:=replace(def,'insert into private.layer_bambu_links(user_id,printer_id,serial) values(p_user,pid,sn)','delete from private.layer_bambu_waiting where user_id=p_user and printer_id=pid;insert into private.layer_bambu_links(user_id,printer_id,serial) values(p_user,pid,sn)');
 def:=replace(def,'first_link.serial is null then null','first_link.serial is null and not exists(select 1 from private.layer_bambu_waiting where user_id=p_user) then null');
 execute def;
 def:=pg_get_functiondef('public.layer_bambu_claim(text)'::regprocedure);
 execute replace(def,'c.serial is not null and c.printer_id is not null','(exists(select 1 from private.layer_bambu_links l where l.user_id=c.user_id) or exists(select 1 from private.layer_bambu_waiting w where w.user_id=c.user_id))');
 def:=pg_get_functiondef('private.layer_bambu_tick()'::regprocedure);
 execute replace(def,'from private.layer_bambu_cloud where token_id is not null and serial is not null and printer_id is not null','from private.layer_bambu_cloud c where token_id is not null and (exists(select 1 from private.layer_bambu_links l where l.user_id=c.user_id) or exists(select 1 from private.layer_bambu_waiting w where w.user_id=c.user_id))');
end $upgrade$;
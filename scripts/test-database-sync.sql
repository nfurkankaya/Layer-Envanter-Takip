-- Executes inside a rolled-back transaction; no test records survive.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.workspace_members limit 1),true);
do $$
declare batch uuid:=gen_random_uuid();a jsonb; b jsonb; count_before bigint;
begin
 insert into public.layer_records(kind,id,data) values('products','__test_a','{"id":"__test_a","name":"A","stock":10,"price":20}'),('products','__test_b','{"id":"__test_b","name":"B","stock":10,"price":20}');
 a:='[{"kind":"products","id":"__test_a","action":"update","fields":[{"key":"stock","mode":"delta","delta":-2}]}]';
 perform public.layer_apply_changes(batch,a);perform public.layer_apply_changes(batch,a);
 if (select data->>'stock' from public.layer_records where id='__test_a')<>'8' then raise exception 'retry applied twice';end if;
 perform public.layer_apply_changes(gen_random_uuid(),'[{"kind":"products","id":"__test_a","action":"update","fields":[{"key":"stock","mode":"delta","delta":-3}]}]');
 if (select data->>'stock' from public.layer_records where id='__test_a')<>'5' then raise exception 'stock delta merge failed';end if;
 perform public.layer_apply_changes(gen_random_uuid(),'[{"kind":"products","id":"__test_a","action":"update","fields":[{"key":"name","existed":true,"before":"A","value":"Updated"}]}]');
 perform public.layer_apply_changes(gen_random_uuid(),'[{"kind":"products","id":"__test_a","action":"update","fields":[{"key":"price","existed":true,"before":20,"value":25}]}]');
 if (select data->>'name' from public.layer_records where id='__test_a')<>'Updated' then raise exception 'field merge lost data';end if;
 begin
  perform public.layer_apply_changes(gen_random_uuid(),'[{"kind":"products","id":"__test_a","action":"update","fields":[{"key":"name","existed":true,"before":"A","value":"Collision"}]},{"kind":"products","id":"__test_b","action":"update","fields":[{"key":"stock","mode":"delta","delta":-2}]}]');
  raise exception 'expected stale field rejection';
 exception when serialization_failure then null;end;
 if (select data->>'stock' from public.layer_records where id='__test_b')<>'10' then raise exception 'partial transaction committed';end if;
 begin
  perform public.layer_apply_changes(gen_random_uuid(),'[{"kind":"products","id":"__test_a","action":"update","fields":[{"key":"stock","mode":"delta","delta":-8}]}]');raise exception 'expected stock rejection';
 exception when serialization_failure then null;end;
 if (select data->>'stock' from public.layer_records where id='__test_a')<>'5' then raise exception 'negative stock';end if;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 begin perform public.layer_get_state();raise exception 'non-member read succeeded';exception when insufficient_privilege then null;end;
 begin perform public.layer_apply_changes(gen_random_uuid(),'[]');raise exception 'non-member write succeeded';exception when insufficient_privilege then null;end;
end $$;
set local role authenticated;
do $$begin
 begin insert into public.layer_records(kind,id,data) values('products','__bypass','{}');raise exception 'direct write succeeded';exception when insufficient_privilege then null;end;
end $$;
reset role;
select 'PASS: deduplication, stock merge, field merge, atomic rollback, insufficient stock, non-member read/write, direct-write denial' as result;
rollback;

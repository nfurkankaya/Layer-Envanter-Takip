create table public.workspace_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  role text not null default 'member' check (role in ('owner', 'member')),
  created_at timestamptz not null default now()
);

create table public.app_state (
  id smallint primary key default 1 check (id = 1),
  payload jsonb not null default '{"products":[],"invoices":[],"baskets":[],"fil":[],"cart":[],"seq":1,"set":{"kwh":3.25,"printers":[{"id":"pr0","name":"Genel FDM yazıcı","watt":120,"price":0,"life":3000}]}}'::jsonb,
  revision bigint not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

insert into public.app_state (id) values (1) on conflict (id) do nothing;

alter table public.workspace_members enable row level security;
alter table public.app_state enable row level security;

create or replace function public.is_workspace_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m where m.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_workspace_member() from public;
grant execute on function public.is_workspace_member() to authenticated;

create policy "Members can view their own membership"
  on public.workspace_members for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Workspace members can read shared state"
  on public.app_state for select to authenticated
  using ((select public.is_workspace_member()));

create or replace function public.save_app_state(p_payload jsonb, p_expected_revision bigint)
returns table (revision bigint, updated_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_revision bigint;
begin
  if (select auth.uid()) is null or not public.is_workspace_member() then
    raise exception 'not a workspace member' using errcode = '42501';
  end if;
  if jsonb_typeof(p_payload) <> 'object' then
    raise exception 'payload must be a JSON object' using errcode = '22023';
  end if;

  select s.revision into current_revision
  from public.app_state s where s.id = 1 for update;

  if current_revision is distinct from p_expected_revision then
    raise exception 'stale app state: expected %, current %', p_expected_revision, current_revision
      using errcode = '40001';
  end if;

  return query
    update public.app_state s
       set payload = p_payload,
           revision = s.revision + 1,
           updated_at = now(),
           updated_by = (select auth.uid())
     where s.id = 1
     returning s.revision, s.updated_at;
end;
$$;

revoke all on function public.save_app_state(jsonb, bigint) from public;
grant execute on function public.save_app_state(jsonb, bigint) to authenticated;

grant select on public.workspace_members, public.app_state to authenticated;
revoke insert, update, delete on public.workspace_members, public.app_state from anon, authenticated;

alter publication supabase_realtime add table public.app_state;

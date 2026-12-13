create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create or replace function private.is_workspace_member()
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

revoke all on function private.is_workspace_member() from public;
grant execute on function private.is_workspace_member() to authenticated;

drop policy if exists "Workspace members can read shared state" on public.app_state;
create policy "Workspace members can read shared state"
  on public.app_state for select to authenticated
  using ((select private.is_workspace_member()));

create or replace function public.save_app_state(p_payload jsonb, p_expected_revision bigint)
returns table (revision bigint, updated_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare current_revision bigint;
begin
  if (select auth.uid()) is null or not private.is_workspace_member() then
    raise exception 'not a workspace member' using errcode = '42501';
  end if;
  if jsonb_typeof(p_payload) <> 'object' then
    raise exception 'payload must be a JSON object' using errcode = '22023';
  end if;
  select s.revision into current_revision from public.app_state s where s.id = 1 for update;
  if current_revision is distinct from p_expected_revision then
    raise exception 'stale app state: expected %, current %', p_expected_revision, current_revision
      using errcode = '40001';
  end if;
  return query
    update public.app_state s
       set payload = p_payload, revision = s.revision + 1, updated_at = now(), updated_by = (select auth.uid())
     where s.id = 1
     returning s.revision, s.updated_at;
end;
$$;

drop function if exists public.is_workspace_member();

-- Run after creating the app's owner account in Supabase Auth.
insert into public.workspace_members (user_id, display_name, role)
select u.id, 'Layer Studio Sivas', 'owner'
from auth.users u
where u.email = 'layerstudiosivas@layerstudiosivas.invalid'
on conflict (user_id) do nothing;

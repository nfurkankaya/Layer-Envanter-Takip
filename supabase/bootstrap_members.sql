-- Run after creating the three email/password accounts in Supabase Auth.
-- Replace the three email addresses and display names before running.
insert into public.workspace_members (user_id, display_name, role)
select u.id,
       case u.email
         when 'OWNER_EMAIL@example.com' then 'Atölye yöneticisi'
         when 'MEMBER_TWO@example.com' then 'Kullanıcı 2'
         when 'MEMBER_THREE@example.com' then 'Kullanıcı 3'
       end,
       case when u.email = 'OWNER_EMAIL@example.com' then 'owner' else 'member' end
from auth.users u
where u.email in (
  'OWNER_EMAIL@example.com',
  'MEMBER_TWO@example.com',
  'MEMBER_THREE@example.com'
)
on conflict (user_id) do nothing;

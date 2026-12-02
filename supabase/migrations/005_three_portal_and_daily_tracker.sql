-- =====================================================================
-- IELTS CDI LMS — Migration 005: Three-Portal RBAC + Native Daily Tracker
-- =====================================================================

-- 1. Extend profiles role constraint to ('student', 'teacher', 'admin') + assigned_teacher_id
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check check (role in ('student', 'teacher', 'admin'));

alter table public.profiles
  add column if not exists assigned_teacher_id uuid references public.profiles(id) on delete set null;

-- 2. Role helpers: is_admin() and is_teacher() (admins inherit teacher studio access)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.is_teacher()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role in ('teacher', 'admin')
  );
$$;

-- 3. Mirror profiles.role into auth.users.raw_app_meta_data for JWT RBAC claims
create or replace function public.sync_role_to_auth_metadata()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', new.role)
   where id = new.id;
  return new;
end;
$$;

drop trigger if exists trg_sync_role_to_auth_metadata on public.profiles;
create trigger trg_sync_role_to_auth_metadata
  after insert or update of role on public.profiles
  for each row execute function public.sync_role_to_auth_metadata();

-- Promote primary owner account to 'admin' and sync all existing profiles to auth metadata
update public.profiles
   set role = 'admin'
 where id = (select id from auth.users where email = 'gulomovakramjon308@gmail.com');

update auth.users u
   set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', p.role)
  from public.profiles p
 where p.id = u.id;

-- Restrict platform_settings updates strictly to admin
drop policy if exists "platform_settings: teacher update" on public.platform_settings;
create policy "platform_settings: admin update" on public.platform_settings
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 4. Upgrade public.daily_tracker_logs with structured routine & lexical mining columns
alter table public.daily_tracker_logs
  add column if not exists listening_podcast_status text not null default 'not_completed',
  add column if not exists listening_podcast_source text,
  add column if not exists listening_section_analysis_status text not null default 'not_completed',
  add column if not exists listening_native_immersion_status text not null default 'not_completed',
  add column if not exists reading_sequential_passage_status text not null default 'not_completed',
  add column if not exists reading_passage_ref text,
  add column if not exists reading_assigned_article_status text not null default 'not_completed',
  add column if not exists mined_vocabulary jsonb not null default '[]'::jsonb,
  add column if not exists mined_grammar jsonb not null default '[]'::jsonb,
  add column if not exists writing_speaking_application text,
  add column if not exists submitted_to_teacher boolean not null default false;

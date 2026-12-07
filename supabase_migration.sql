-- ============================================================================
-- BandPilot (IELTS CDI Platform) — Master Upgrade Migration (Phases 1–4)
-- Idempotent & safe to re-run in the Supabase SQL Editor.
-- ============================================================================

-- 1. Profile Avatars
alter table public.profiles
  add column if not exists avatar_url text;

-- 2. Read Timestamps for Notifications & Messages
alter table public.notifications
  add column if not exists read_at timestamptz;

alter table public.messages
  add column if not exists read_at timestamptz;

-- 3. Content Kind for Skill Sub-Tabs (Listening: test | podcast, Reading: test | article)
alter table public.course_materials
  add column if not exists content_kind text not null default 'test';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'course_materials_content_kind_check'
  ) then
    alter table public.course_materials
      add constraint course_materials_content_kind_check
      check (content_kind in ('test', 'podcast', 'article'));
  end if;
end $$;

update public.course_materials
set content_kind = 'podcast'
where content_type = 'youtube' and content_kind = 'test';

-- 4. Keep Message Alerts Separate from System Notifications
-- (Header Messages button tracks public.messages directly via Realtime + unread query)
create or replace function public.notify_on_new_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  return new;
end;
$$;

-- 5. Public Storage Bucket for User Avatars (max 512 KB, owner-scoped folder RLS)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  524288,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatars_public_read'
  ) then
    create policy avatars_public_read on storage.objects
      for select using (bucket_id = 'avatars');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatars_owner_insert'
  ) then
    create policy avatars_owner_insert on storage.objects
      for insert to authenticated
      with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatars_owner_update'
  ) then
    create policy avatars_owner_update on storage.objects
      for update to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
      with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatars_owner_delete'
  ) then
    create policy avatars_owner_delete on storage.objects
      for delete to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
end $$;

-- 6. Student Ranking & Class Leaderboard RPC (SECURITY DEFINER)
-- Points formula:
--   +15 per completed Daily Task
--   +25 per completed Course Material / Practice Set
--   +50 per graded CDI Mock Test (+ band_score * 10 bonus)
create or replace function public.get_leaderboard()
returns table (
  rank bigint,
  id uuid,
  full_name text,
  avatar_url text,
  points bigint,
  avg_band numeric
)
language sql
security definer
set search_path = public
as $$
  with todo_pts as (
    select student_id as uid, count(*) * 15::bigint as pts
    from public.daily_todo_completions
    where completed = true
    group by student_id
  ),
  mat_pts as (
    select student_id as uid, count(*) * 25::bigint as pts
    from public.material_submissions
    where status = 'completed'
    group by student_id
  ),
  att_pts as (
    select
      user_id as uid,
      sum(50 + coalesce(round(band_score * 10), 0))::bigint as pts,
      round(avg(band_score)::numeric, 1) as avg_band
    from public.attempts
    where band_score is not null
    group by user_id
  ),
  scored as (
    select
      p.id,
      coalesce(nullif(trim(p.full_name), ''), 'Candidate') as full_name,
      p.avatar_url,
      (coalesce(t.pts, 0) + coalesce(m.pts, 0) + coalesce(a.pts, 0))::bigint as points,
      a.avg_band
    from public.profiles p
    left join todo_pts t on t.uid = p.id
    left join mat_pts m on m.uid = p.id
    left join att_pts a on a.uid = p.id
    where p.role = 'student' and coalesce(p.is_suspended, false) = false
  )
  select
    dense_rank() over (order by points desc, coalesce(avg_band, 0) desc, full_name asc) as rank,
    id,
    full_name,
    avatar_url,
    points,
    avg_band
  from scored
  order by rank asc, full_name asc;
$$;

grant execute on function public.get_leaderboard() to authenticated;

-- 7. Grant / Revoke Teacher Access RPC (SECURITY DEFINER)
create or replace function public.admin_set_user_role(target_user_id uuid, new_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_role text;
begin
  select role into caller_role from public.profiles where id = auth.uid();
  if caller_role not in ('teacher', 'admin') then
    raise exception 'Only teachers or admins can change user roles';
  end if;
  if new_role not in ('student', 'teacher', 'admin') then
    raise exception 'Invalid role: %', new_role;
  end if;
  if target_user_id = auth.uid() then
    raise exception 'You cannot change your own role';
  end if;

  update public.profiles
  set role = new_role
  where id = target_user_id;
end;
$$;

grant execute on function public.admin_set_user_role(uuid, text) to authenticated;

-- 8. Separate Admin vs. Teacher Roles + Granular Teacher Activity Permissions
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('student', 'teacher', 'admin'));

alter table public.profiles
  add column if not exists teacher_permissions jsonb not null
  default '{"manage_tasks":true,"grade_submissions":true,"view_students":true,"manage_assignments":true,"message_students":true}'::jsonb;

create or replace function public.admin_set_user_access(
  target_user_id uuid,
  new_role text,
  new_permissions jsonb default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_role text;
begin
  select role into caller_role from public.profiles where id = auth.uid();
  if caller_role <> 'admin' then
    raise exception 'Only Admins can manage user roles and teacher permissions';
  end if;
  if new_role not in ('student', 'teacher', 'admin') then
    raise exception 'Invalid role: %', new_role;
  end if;
  if target_user_id = auth.uid() then
    raise exception 'You cannot change your own role';
  end if;

  update public.profiles
  set
    role = new_role,
    teacher_permissions = coalesce(new_permissions, teacher_permissions)
  where id = target_user_id;
end;
$$;

grant execute on function public.admin_set_user_access(uuid, text, jsonb) to authenticated;

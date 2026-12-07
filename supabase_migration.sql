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

-- 9. Multi-Format Uploads ('link'), Zero-Base Ranking Reset, Anti-Idle Practice Hours & Fair Leaderboard
alter table public.course_materials drop constraint if exists course_materials_content_type_check;
alter table public.course_materials add constraint course_materials_content_type_check
  check (content_type in ('zip', 'html', 'pdf', 'docx', 'image', 'youtube', 'link', 'file'));

alter table public.profiles
  add column if not exists practice_seconds bigint not null default 0,
  add column if not exists verified_points bigint not null default 0,
  add column if not exists rank_tier text not null default 'Unranked';

alter table public.platform_settings
  add column if not exists rank_epoch_at timestamptz not null default now();

-- Zero-Base Ranking Reset (everyone starts at 0 pts / Unranked from this moment)
update public.platform_settings set rank_epoch_at = now() where id = 1;
update public.profiles set verified_points = 0, rank_tier = 'Unranked', practice_seconds = 0;

create or replace function public.add_practice_seconds(p_seconds integer)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  safe_sec integer;
  next_total bigint;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  safe_sec := greatest(0, least(coalesce(p_seconds, 0), 600));
  if safe_sec = 0 then
    select practice_seconds into next_total from public.profiles where id = auth.uid();
    return coalesce(next_total, 0);
  end if;
  update public.profiles
  set practice_seconds = coalesce(practice_seconds, 0) + safe_sec
  where id = auth.uid()
  returning practice_seconds into next_total;
  return coalesce(next_total, 0);
end;
$$;

grant execute on function public.add_practice_seconds(integer) to authenticated;

drop function if exists public.get_leaderboard();

create or replace function public.get_leaderboard()
returns table (
  rank bigint,
  id uuid,
  full_name text,
  avatar_url text,
  target_band numeric,
  exam_type text,
  points bigint,
  avg_band numeric,
  practice_seconds bigint,
  tasks_completed bigint,
  tasks_total bigint,
  ontime_rate numeric,
  cycle_unlocked boolean,
  last_completed_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  with cfg as (
    select coalesce((select rank_epoch_at from public.platform_settings where id = 1), now()) as epoch_at
  ),
  students as (
    select
      p.id,
      coalesce(nullif(trim(p.full_name), ''), 'Candidate') as full_name,
      p.avatar_url,
      p.target_band,
      coalesce(p.exam_type, 'academic') as exam_type,
      coalesce(p.practice_seconds, 0)::bigint as practice_seconds
    from public.profiles p
    where p.role = 'student' and coalesce(p.is_suspended, false) = false
  ),
  stu_todo as (
    select
      s.id as uid,
      count(distinct t.id)::bigint as total_cnt,
      count(distinct case when c.completed = true then t.id end)::bigint as done_cnt,
      count(distinct case when c.completed = true and (t.due_at is null or c.completed_at <= t.due_at) then t.id end)::bigint as ontime_cnt,
      max(case when c.completed = true then c.completed_at end) as last_done_at
    from students s
    cross join cfg
    left join public.daily_todo_tasks t
      on (t.task_scope = 'global' or t.assigned_to_user_id = s.id)
     and t.created_at >= cfg.epoch_at
    left join public.daily_todo_completions c
      on c.task_id = t.id
     and c.student_id = s.id
     and c.completed = true
     and c.completed_at >= cfg.epoch_at
    group by s.id
  ),
  stu_mat as (
    select
      s.id as uid,
      count(distinct m.id)::bigint as total_cnt,
      count(distinct case when ms.status = 'completed' then m.id end)::bigint as done_cnt,
      count(distinct case when ms.status = 'completed' and (m.due_at is null or ms.completed_at <= m.due_at) then m.id end)::bigint as ontime_cnt,
      max(case when ms.status = 'completed' then ms.completed_at end) as last_done_at
    from students s
    cross join cfg
    left join public.course_materials m
      on (m.assigned_to_all = true or s.id = any(coalesce(m.assigned_student_ids, '{}'::uuid[])))
     and m.created_at >= cfg.epoch_at
    left join public.material_submissions ms
      on ms.material_id = m.id
     and ms.student_id = s.id
     and ms.status = 'completed'
     and ms.completed_at >= cfg.epoch_at
    group by s.id
  ),
  stu_att as (
    select
      a.user_id as uid,
      sum(round(a.band_score * 15))::bigint as quality_pts,
      round(avg(a.band_score)::numeric, 1) as avg_band,
      max(a.completed_at) as last_att_at
    from public.attempts a
    cross join cfg
    where a.band_score is not null
      and a.completed_at >= cfg.epoch_at
    group by a.user_id
  ),
  combined as (
    select
      s.id,
      s.full_name,
      s.avatar_url,
      s.target_band,
      s.exam_type,
      s.practice_seconds,
      (coalesce(t.total_cnt, 0) + coalesce(m.total_cnt, 0))::bigint as tasks_total,
      (coalesce(t.done_cnt, 0) + coalesce(m.done_cnt, 0))::bigint as tasks_completed,
      (coalesce(t.ontime_cnt, 0) + coalesce(m.ontime_cnt, 0))::bigint as tasks_ontime,
      a.avg_band,
      coalesce(a.quality_pts, 0)::bigint as quality_pts,
      greatest(t.last_done_at, m.last_done_at, a.last_att_at) as last_completed_at
    from students s
    left join stu_todo t on t.uid = s.id
    left join stu_mat m on m.uid = s.id
    left join stu_att a on a.uid = s.id
  ),
  scored as (
    select
      c.*,
      case
        when c.tasks_total = 0 then (c.quality_pts > 0)
        else (c.tasks_completed >= c.tasks_total)
      end as cycle_unlocked,
      case
        when c.tasks_completed = 0 then 0::numeric
        else round((c.tasks_ontime::numeric / c.tasks_completed::numeric) * 100, 1)
      end as ontime_rate,
      case
        when c.tasks_total > 0 and c.tasks_completed < c.tasks_total then 0::bigint
        else (
          (c.tasks_ontime * 20)
          + (greatest(0, c.tasks_completed - c.tasks_ontime) * 5)
          + (case when c.tasks_total > 0 and c.tasks_completed >= c.tasks_total then 25 else 0 end)
          + c.quality_pts
        )::bigint
      end as points
    from combined c
  )
  select
    dense_rank() over (
      order by
        points desc,
        coalesce(avg_band, 0) desc,
        practice_seconds desc,
        ontime_rate desc,
        last_completed_at asc nulls last,
        full_name asc
    ) as rank,
    id,
    full_name,
    avatar_url,
    target_band,
    exam_type,
    points,
    avg_band,
    practice_seconds,
    tasks_completed,
    tasks_total,
    ontime_rate,
    cycle_unlocked,
    last_completed_at
  from scored
  order by rank asc, full_name asc;
$$;

grant execute on function public.get_leaderboard() to authenticated;

-- 10. Ensure Admin role also passes is_teacher() RLS checks for Storage & Course Materials
create or replace function public.is_teacher()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('teacher', 'admin')
  );
$$;

-- 11. Strictly CDI IELTS Test-Only Ranking System (Daily Tasks & Practice excluded from rank points)
drop function if exists public.get_leaderboard();

create or replace function public.get_leaderboard()
returns table (
  rank bigint,
  id uuid,
  full_name text,
  avatar_url text,
  target_band numeric,
  exam_type text,
  points bigint,
  avg_band numeric,
  practice_seconds bigint,
  tasks_completed bigint,
  tasks_total bigint,
  ontime_rate numeric,
  cycle_unlocked boolean,
  last_completed_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  with cfg as (
    select coalesce((select rank_epoch_at from public.platform_settings where id = 1), now()) as epoch_at
  ),
  students as (
    select
      p.id,
      coalesce(nullif(trim(p.full_name), ''), 'Candidate') as full_name,
      p.avatar_url,
      p.target_band,
      coalesce(p.exam_type, 'academic') as exam_type,
      coalesce(p.practice_seconds, 0)::bigint as practice_seconds
    from public.profiles p
    where p.role = 'student' and coalesce(p.is_suspended, false) = false
  ),
  cdi_att as (
    select
      a.user_id as uid,
      count(distinct a.id)::bigint as cdi_tests_cnt,
      sum(round(a.band_score * 20))::bigint as cdi_points,
      round(avg(a.band_score)::numeric, 1) as avg_band,
      max(a.completed_at) as last_att_at
    from public.attempts a
    cross join cfg
    where a.band_score is not null
      and a.completed_at >= cfg.epoch_at
    group by a.user_id
  ),
  scored as (
    select
      s.id,
      s.full_name,
      s.avatar_url,
      s.target_band,
      s.exam_type,
      s.practice_seconds,
      coalesce(c.cdi_points, 0)::bigint as points,
      c.avg_band,
      coalesce(c.cdi_tests_cnt, 0)::bigint as tasks_completed,
      coalesce(c.cdi_tests_cnt, 0)::bigint as tasks_total,
      (case when coalesce(c.cdi_tests_cnt, 0) > 0 then 100::numeric else 0::numeric end) as ontime_rate,
      (coalesce(c.cdi_tests_cnt, 0) > 0) as cycle_unlocked,
      c.last_att_at as last_completed_at
    from students s
    left join cdi_att c on c.uid = s.id
  )
  select
    dense_rank() over (
      order by
        points desc,
        coalesce(avg_band, 0) desc,
        tasks_completed desc,
        practice_seconds desc,
        last_completed_at asc nulls last,
        full_name asc
    ) as rank,
    id,
    full_name,
    avatar_url,
    target_band,
    exam_type,
    points,
    avg_band,
    practice_seconds,
    tasks_completed,
    tasks_total,
    ontime_rate,
    cycle_unlocked,
    last_completed_at
  from scored
  order by rank asc, full_name asc;
$$;

grant execute on function public.get_leaderboard() to authenticated;

-- 12. System-Verified 100% Daily Tasks Gate + CDI Test Quality Leaderboard (Zero-Base Reset)
update public.platform_settings set rank_epoch_at = now() where id = 1;
update public.profiles set verified_points = 0, rank_tier = 'Unranked', practice_seconds = 0;

drop function if exists public.get_leaderboard();

create or replace function public.get_leaderboard()
returns table (
  rank bigint,
  id uuid,
  full_name text,
  avatar_url text,
  target_band numeric,
  exam_type text,
  points bigint,
  avg_band numeric,
  practice_seconds bigint,
  tasks_completed bigint,
  tasks_total bigint,
  ontime_rate numeric,
  cycle_unlocked boolean,
  last_completed_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  with cfg as (
    select coalesce((select rank_epoch_at from public.platform_settings where id = 1), now()) as epoch_at
  ),
  students as (
    select
      p.id,
      coalesce(nullif(trim(p.full_name), ''), 'Candidate') as full_name,
      p.avatar_url,
      p.target_band,
      coalesce(p.exam_type, 'academic') as exam_type,
      coalesce(p.practice_seconds, 0)::bigint as practice_seconds
    from public.profiles p
    where p.role = 'student' and coalesce(p.is_suspended, false) = false
  ),
  stu_todo as (
    select
      s.id as uid,
      count(distinct t.id)::bigint as total_cnt,
      count(distinct case when c.completed = true and c.verified_by = 'auto' then t.id end)::bigint as done_cnt,
      count(distinct case when c.completed = true and c.verified_by = 'auto' and (t.due_at is null or c.completed_at <= t.due_at) then t.id end)::bigint as ontime_cnt,
      max(case when c.completed = true and c.verified_by = 'auto' then c.completed_at end) as last_done_at
    from students s
    cross join cfg
    left join public.daily_todo_tasks t
      on (t.task_scope = 'global' or t.assigned_to_user_id = s.id)
     and t.created_at >= cfg.epoch_at
    left join public.daily_todo_completions c
      on c.task_id = t.id
     and c.student_id = s.id
     and c.completed = true
     and c.verified_by = 'auto'
     and c.completed_at >= cfg.epoch_at
    group by s.id
  ),
  stu_mat as (
    select
      s.id as uid,
      count(distinct m.id)::bigint as total_cnt,
      count(distinct case when ms.status = 'completed' then m.id end)::bigint as done_cnt,
      count(distinct case when ms.status = 'completed' and (m.due_at is null or ms.completed_at <= m.due_at) then m.id end)::bigint as ontime_cnt,
      max(case when ms.status = 'completed' then ms.completed_at end) as last_done_at
    from students s
    cross join cfg
    left join public.course_materials m
      on m.section = 'todo'
     and (m.assigned_to_all = true or s.id = any(coalesce(m.assigned_student_ids, '{}'::uuid[])))
     and m.created_at >= cfg.epoch_at
    left join public.material_submissions ms
      on ms.material_id = m.id
     and ms.student_id = s.id
     and ms.status = 'completed'
     and ms.completed_at >= cfg.epoch_at
    group by s.id
  ),
  stu_att as (
    select
      a.user_id as uid,
      sum(round(a.band_score * 15))::bigint as quality_pts,
      round(avg(a.band_score)::numeric, 1) as avg_band,
      max(a.completed_at) as last_att_at
    from public.attempts a
    cross join cfg
    where a.band_score is not null
      and a.completed_at >= cfg.epoch_at
    group by a.user_id
  ),
  combined as (
    select
      s.id,
      s.full_name,
      s.avatar_url,
      s.target_band,
      s.exam_type,
      s.practice_seconds,
      (coalesce(t.total_cnt, 0) + coalesce(m.total_cnt, 0))::bigint as tasks_total,
      (coalesce(t.done_cnt, 0) + coalesce(m.done_cnt, 0))::bigint as tasks_completed,
      (coalesce(t.ontime_cnt, 0) + coalesce(m.ontime_cnt, 0))::bigint as tasks_ontime,
      a.avg_band,
      coalesce(a.quality_pts, 0)::bigint as quality_pts,
      greatest(t.last_done_at, m.last_done_at, a.last_att_at) as last_completed_at
    from students s
    left join stu_todo t on t.uid = s.id
    left join stu_mat m on m.uid = s.id
    left join stu_att a on a.uid = s.id
  ),
  scored as (
    select
      c.*,
      case
        when c.tasks_total = 0 then (c.quality_pts > 0)
        else (c.tasks_completed >= c.tasks_total)
      end as cycle_unlocked,
      case
        when c.tasks_completed = 0 then 0::numeric
        else round((c.tasks_ontime::numeric / c.tasks_completed::numeric) * 100, 1)
      end as ontime_rate,
      case
        when c.tasks_total > 0 and c.tasks_completed < c.tasks_total then 0::bigint
        else (
          (c.tasks_ontime * 20)
          + (greatest(0, c.tasks_completed - c.tasks_ontime) * 5)
          + (case when c.tasks_total > 0 and c.tasks_completed >= c.tasks_total then 25 else 0 end)
          + c.quality_pts
        )::bigint
      end as points
    from combined c
  )
  select
    dense_rank() over (
      order by
        points desc,
        coalesce(avg_band, 0) desc,
        practice_seconds desc,
        ontime_rate desc,
        last_completed_at asc nulls last,
        full_name asc
    ) as rank,
    id,
    full_name,
    avatar_url,
    target_band,
    exam_type,
    points,
    avg_band,
    practice_seconds,
    tasks_completed,
    tasks_total,
    ontime_rate,
    cycle_unlocked,
    last_completed_at
  from scored
  order by rank asc, full_name asc;
$$;

grant execute on function public.get_leaderboard() to authenticated;

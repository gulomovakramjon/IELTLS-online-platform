-- =====================================================================
-- IELTS CDI LMS — Migration 004: Admin Control Center
-- Adds presence metadata, platform settings, activity feed,
-- Daily Tracker logs, and embedded CDI test score submission RPC.
-- =====================================================================

-- 1. Extend public.profiles with presence, suspension, and admin notes
alter table public.profiles
  add column if not exists last_seen_at timestamptz,
  add column if not exists is_suspended boolean not null default false,
  add column if not exists admin_notes text;

-- Prevent students from clearing their own suspension flag or editing admin_notes
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and not public.is_teacher()
     and current_user in ('authenticated', 'anon') then
    if new.role is distinct from old.role then
      raise exception 'role cannot be changed' using errcode = '42501';
    end if;
    if new.is_suspended is distinct from old.is_suspended then
      raise exception 'suspension status cannot be changed' using errcode = '42501';
    end if;
    if new.admin_notes is distinct from old.admin_notes then
      raise exception 'admin notes cannot be changed' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- 2. Platform settings (singleton row id = 1)
create table if not exists public.platform_settings (
  id                  int primary key default 1 check (id = 1),
  allow_public_signup boolean not null default true,
  announcement        text,
  github_repo         text not null default 'gulomovakramjon/IELTLS-online-platform',
  updated_at          timestamptz not null default now()
);

insert into public.platform_settings (id, allow_public_signup, github_repo)
values (1, true, 'gulomovakramjon/IELTLS-online-platform')
on conflict (id) do nothing;

-- 3. Activity logs (live feed of logins, tests, tracker submissions, admin actions)
create table if not exists public.activity_logs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  action     text not null,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists activity_logs_created_idx on public.activity_logs (created_at desc);
create index if not exists activity_logs_user_idx    on public.activity_logs (user_id, created_at desc);

-- 4. Daily Tracker logs (synced silently from daily-tracker.html)
create table if not exists public.daily_tracker_logs (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles(id) on delete cascade,
  report_date         date not null,
  completed_count     int not null default 0,
  in_progress_count   int not null default 0,
  not_completed_count int not null default 0,
  tasks_json          jsonb not null default '{}'::jsonb,
  updated_at          timestamptz not null default now(),
  unique (user_id, report_date)
);

create index if not exists daily_tracker_logs_date_idx on public.daily_tracker_logs (report_date desc, updated_at desc);

-- 5. RPC: submit_embedded_attempt (records score from embedded HTML CDI tests)
create or replace function public.submit_embedded_attempt(
  p_test_id       uuid,
  p_assignment_id uuid default null,
  p_correct       int default 0,
  p_total         int default 10,
  p_answers       jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_test    public.tests%rowtype;
  v_exam    text;
  v_raw     int;
  v_band    numeric;
  v_attempt uuid;
  v_safe_total int;
  v_safe_correct int;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select * into v_test from public.tests where id = p_test_id;
  if not found then
    raise exception 'invalid test';
  end if;

  if p_assignment_id is not null and not exists (
    select 1 from public.assignments where id = p_assignment_id and student_id = v_uid
  ) then
    raise exception 'invalid assignment' using errcode = '42501';
  end if;

  v_safe_total   := greatest(1, least(40, coalesce(p_total, 10)));
  v_safe_correct := greatest(0, least(v_safe_total, coalesce(p_correct, 0)));
  v_raw          := round(v_safe_correct::numeric / v_safe_total * 40)::int;

  select coalesce(v_test.exam_type, p.exam_type, 'academic') into v_exam
  from public.profiles p where p.id = v_uid;

  v_band := public.band_from_raw(v_test.skill, v_exam, v_raw);

  insert into public.attempts (assignment_id, user_id, test_id, answers_json, raw_score, band_score, status)
  values (
    p_assignment_id, v_uid, p_test_id,
    jsonb_build_object('embedded', true, 'correct', v_safe_correct, 'total', v_safe_total, 'answers', coalesce(p_answers, '{}'::jsonb)),
    v_raw, v_band, 'auto_graded'
  )
  returning id into v_attempt;

  if p_assignment_id is not null then
    update public.assignments set status = 'reviewed' where id = p_assignment_id;
  end if;

  insert into public.activity_logs (user_id, action, details)
  values (
    v_uid, 'test_completed',
    jsonb_build_object('test_id', p_test_id, 'title', v_test.title, 'skill', v_test.skill, 'correct', v_safe_correct, 'total', v_safe_total, 'band_score', v_band)
  );

  return jsonb_build_object('attempt_id', v_attempt, 'raw_score', v_raw, 'band_score', v_band, 'correct', v_safe_correct, 'total', v_safe_total);
end;
$$;

revoke all on function public.submit_embedded_attempt(uuid, uuid, int, int, jsonb) from public, anon;
grant execute on function public.submit_embedded_attempt(uuid, uuid, int, int, jsonb) to authenticated;

-- 6. Row Level Security
alter table public.platform_settings  enable row level security;
alter table public.activity_logs      enable row level security;
alter table public.daily_tracker_logs enable row level security;

-- platform_settings: everyone reads (login page checks allow_public_signup), only teacher updates
create policy "platform_settings: public read" on public.platform_settings
  for select to anon, authenticated
  using (true);

create policy "platform_settings: teacher update" on public.platform_settings
  for update to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

-- activity_logs: own read/insert, teacher read/delete all
create policy "activity_logs: read own or teacher" on public.activity_logs
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_teacher());

create policy "activity_logs: insert own" on public.activity_logs
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "activity_logs: teacher delete" on public.activity_logs
  for delete to authenticated
  using (public.is_teacher());

-- daily_tracker_logs: own read/insert/update, teacher read all
create policy "daily_tracker_logs: read own or teacher" on public.daily_tracker_logs
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_teacher());

create policy "daily_tracker_logs: insert own" on public.daily_tracker_logs
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "daily_tracker_logs: update own" on public.daily_tracker_logs
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- 7. Explicit table grants (matching 003_table_grants.sql)
grant select                         on public.platform_settings  to anon, authenticated;
grant update                         on public.platform_settings  to authenticated;
grant select, insert, delete         on public.activity_logs      to authenticated;
grant select, insert, update         on public.daily_tracker_logs to authenticated;
grant all                            on public.platform_settings, public.activity_logs, public.daily_tracker_logs to service_role;

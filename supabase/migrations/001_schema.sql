-- =====================================================================
-- IELTS CDI LMS — Phase 1 schema
-- Run once in Supabase Dashboard > SQL Editor (or as a migration).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------

create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '',
  role        text not null default 'student' check (role in ('student', 'teacher')),
  target_band numeric(2,1) check (target_band between 0 and 9),
  exam_type   text not null default 'academic' check (exam_type in ('academic', 'general')),
  created_at  timestamptz not null default now()
);

create table public.tests (
  id               uuid primary key default gen_random_uuid(),
  title            text not null,
  skill            text not null check (skill in ('listening', 'reading', 'writing', 'speaking')),
  exam_type        text check (exam_type in ('academic', 'general')), -- NULL = applies to both
  duration_minutes int  not null check (duration_minutes > 0),
  -- passages, questions, prompts, cue cards, storage paths for audio/charts.
  -- Do NOT put answer keys here: students can read this column (see test_answer_keys).
  content_json     jsonb not null default '{}'::jsonb,
  created_by       uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now()
);

-- Answer keys live apart from `tests` so students can never download them.
-- Grading for Listening/Reading happens server-side (RPC, Phase 3).
create table public.test_answer_keys (
  test_id    uuid primary key references public.tests(id) on delete cascade,
  keys_json  jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.assignments (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references public.profiles(id) on delete cascade,
  test_id      uuid references public.tests(id) on delete set null, -- NULL = custom task (e.g. podcast analysis)
  title        text not null,
  instructions text,
  due_date     date,
  status       text not null default 'pending'
               check (status in ('pending', 'in_progress', 'submitted', 'reviewed')),
  created_at   timestamptz not null default now()
);

create table public.attempts (
  id                 uuid primary key default gen_random_uuid(),
  assignment_id      uuid references public.assignments(id) on delete set null,
  user_id            uuid not null references public.profiles(id) on delete cascade,
  test_id            uuid not null references public.tests(id) on delete cascade,
  answers_json       jsonb not null default '{}'::jsonb, -- answers, essays, or speaking audio storage paths
  raw_score          int  check (raw_score between 0 and 40),
  band_score         numeric(2,1) check (band_score between 0 and 9),
  criteria_scores    jsonb, -- Writing {TA_TR,CC,LR,GRA} | Speaking {FC,LR,GRA,P}
  teacher_feedback   text,
  teacher_audio_path text,
  status             text not null default 'pending_review'
                     check (status in ('auto_graded', 'pending_review', 'graded')),
  time_spent_seconds int check (time_spent_seconds >= 0),
  completed_at       timestamptz not null default now()
);

create table public.mistake_logs (
  id             uuid primary key default gen_random_uuid(),
  attempt_id     uuid not null references public.attempts(id) on delete cascade,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  skill          text not null check (skill in ('listening', 'reading')),
  question_type  text not null, -- 'TFNG', 'matching_headings', 'map_labeling', 'gap_fill', 'mcq', ...
  error_category text not null, -- 'spelling', 'distractor', 'word_limit', 'comprehension', ...
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. INDEXES (FKs + the queries the dashboards will run)
-- ---------------------------------------------------------------------

create index tests_skill_idx             on public.tests (skill);
create index tests_created_by_idx        on public.tests (created_by);
create index assignments_student_idx     on public.assignments (student_id, status, due_date);
create index assignments_test_idx        on public.assignments (test_id);
create index attempts_user_idx           on public.attempts (user_id, completed_at desc);
create index attempts_status_idx         on public.attempts (status) where status = 'pending_review';
create index attempts_assignment_idx     on public.attempts (assignment_id);
create index attempts_test_idx           on public.attempts (test_id);
create index mistake_logs_user_type_idx  on public.mistake_logs (user_id, skill, question_type);
create index mistake_logs_attempt_idx    on public.mistake_logs (attempt_id);

-- ---------------------------------------------------------------------
-- 3. HELPER FUNCTIONS
-- ---------------------------------------------------------------------

-- Role check used by every policy. SECURITY DEFINER avoids RLS recursion on profiles.
create function public.is_teacher()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'teacher'
  );
$$;

revoke all on function public.is_teacher() from public, anon;
grant execute on function public.is_teacher() to authenticated;

-- Auto-create a profile on sign-up. Role is ALWAYS 'student' — never trust client metadata for it.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Students may not promote themselves to teacher.
-- (auth.uid() is null in the SQL editor / service role, so you can promote the first teacher there.)
create function public.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and not public.is_teacher()
     and new.role is distinct from old.role then
    raise exception 'role cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger guard_profile_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- Students may only move their own assignment between in_progress / submitted.
create function public.guard_assignment_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or public.is_teacher() then
    return new;
  end if;

  if new.student_id   is distinct from old.student_id
     or new.test_id      is distinct from old.test_id
     or new.title        is distinct from old.title
     or new.instructions is distinct from old.instructions
     or new.due_date     is distinct from old.due_date
     or new.created_at   is distinct from old.created_at then
    raise exception 'students can only change assignment status' using errcode = '42501';
  end if;

  if new.status not in ('in_progress', 'submitted') then
    raise exception 'invalid status change' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger guard_assignment_update
  before update on public.assignments
  for each row execute function public.guard_assignment_update();

-- Atomic "Publish Grade": attempt -> graded, assignment -> reviewed. Teacher only.
create function public.publish_grade(
  p_attempt_id uuid,
  p_band       numeric,
  p_criteria   jsonb,
  p_feedback   text,
  p_audio_path text default null
)
returns public.attempts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempt public.attempts;
begin
  if not public.is_teacher() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  update public.attempts
     set band_score         = p_band,
         criteria_scores    = p_criteria,
         teacher_feedback   = p_feedback,
         teacher_audio_path = coalesce(p_audio_path, teacher_audio_path),
         status             = 'graded'
   where id = p_attempt_id
   returning * into v_attempt;

  if not found then
    raise exception 'attempt not found';
  end if;

  update public.assignments set status = 'reviewed' where id = v_attempt.assignment_id;
  return v_attempt;
end;
$$;

revoke all on function public.publish_grade(uuid, numeric, jsonb, text, text) from public, anon;
grant execute on function public.publish_grade(uuid, numeric, jsonb, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY (tables)
-- ---------------------------------------------------------------------

alter table public.profiles         enable row level security;
alter table public.tests            enable row level security;
alter table public.test_answer_keys enable row level security;
alter table public.assignments      enable row level security;
alter table public.attempts         enable row level security;
alter table public.mistake_logs     enable row level security;

-- profiles (rows are created by the trigger; no INSERT policy on purpose)
create policy "profiles: read own or teacher" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.is_teacher());

create policy "profiles: update own or teacher" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or public.is_teacher())
  with check (id = (select auth.uid()) or public.is_teacher());

-- tests
create policy "tests: authenticated read" on public.tests
  for select to authenticated
  using (true);

create policy "tests: teacher insert" on public.tests
  for insert to authenticated
  with check (public.is_teacher());

create policy "tests: teacher update" on public.tests
  for update to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

create policy "tests: teacher delete" on public.tests
  for delete to authenticated
  using (public.is_teacher());

-- test_answer_keys: teacher only (students never read keys; grading is server-side)
create policy "answer keys: teacher all" on public.test_answer_keys
  for all to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

-- assignments
create policy "assignments: read own or teacher" on public.assignments
  for select to authenticated
  using (student_id = (select auth.uid()) or public.is_teacher());

create policy "assignments: teacher insert" on public.assignments
  for insert to authenticated
  with check (public.is_teacher());

create policy "assignments: update own or teacher" on public.assignments
  for update to authenticated
  using (student_id = (select auth.uid()) or public.is_teacher())
  with check (student_id = (select auth.uid()) or public.is_teacher());

create policy "assignments: teacher delete" on public.assignments
  for delete to authenticated
  using (public.is_teacher());

-- attempts
create policy "attempts: read own or teacher" on public.attempts
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_teacher());

-- Students can only submit UNSCORED attempts for teacher review (Writing / Speaking).
-- Listening / Reading attempts are scored server-side by an RPC (Phase 3) so scores can't be forged.
create policy "attempts: student submits for review" on public.attempts
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending_review'
    and raw_score is null
    and band_score is null
    and criteria_scores is null
    and teacher_feedback is null
    and teacher_audio_path is null
    and (
      assignment_id is null
      or exists (
        select 1 from public.assignments a
        where a.id = assignment_id and a.student_id = (select auth.uid())
      )
    )
  );

create policy "attempts: teacher update" on public.attempts
  for update to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

create policy "attempts: teacher delete" on public.attempts
  for delete to authenticated
  using (public.is_teacher());

-- mistake_logs (written by the Phase 3 grading RPC; students and teachers read)
create policy "mistake_logs: read own or teacher" on public.mistake_logs
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_teacher());

create policy "mistake_logs: teacher write" on public.mistake_logs
  for all to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

-- ---------------------------------------------------------------------
-- 5. STORAGE BUCKETS (private) + POLICIES
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('listening-audio',    'listening-audio',    false, 104857600, array['audio/mpeg', 'audio/mp3']),
  ('speaking-recordings','speaking-recordings',false,  31457280, array['audio/webm', 'audio/ogg', 'audio/mp4']),
  ('writing-charts',     'writing-charts',     false,   5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- listening-audio: teacher manages, authenticated read (served via signed URLs)
create policy "listening-audio: authenticated read" on storage.objects
  for select to authenticated
  using (bucket_id = 'listening-audio');

create policy "listening-audio: teacher insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'listening-audio' and public.is_teacher());

create policy "listening-audio: teacher update" on storage.objects
  for update to authenticated
  using (bucket_id = 'listening-audio' and public.is_teacher())
  with check (bucket_id = 'listening-audio' and public.is_teacher());

create policy "listening-audio: teacher delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'listening-audio' and public.is_teacher());

-- writing-charts: same pattern
create policy "writing-charts: authenticated read" on storage.objects
  for select to authenticated
  using (bucket_id = 'writing-charts');

create policy "writing-charts: teacher insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'writing-charts' and public.is_teacher());

create policy "writing-charts: teacher update" on storage.objects
  for update to authenticated
  using (bucket_id = 'writing-charts' and public.is_teacher())
  with check (bucket_id = 'writing-charts' and public.is_teacher());

create policy "writing-charts: teacher delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'writing-charts' and public.is_teacher());

-- speaking-recordings
--   student audio : {user_id}/{attempt_id}/part_{n}.webm
--   teacher audio : teacher-feedback/{attempt_id}/feedback.webm
create policy "speaking: student read own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'speaking-recordings'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "speaking: student insert own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'speaking-recordings'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "speaking: student update own" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'speaking-recordings'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'speaking-recordings'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "speaking: student delete own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'speaking-recordings'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "speaking: teacher read all" on storage.objects
  for select to authenticated
  using (bucket_id = 'speaking-recordings' and public.is_teacher());

create policy "speaking: teacher upload feedback audio" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'speaking-recordings'
    and public.is_teacher()
    and (storage.foldername(name))[1] = 'teacher-feedback'
  );

create policy "speaking: teacher manage feedback audio" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'speaking-recordings'
    and public.is_teacher()
    and (storage.foldername(name))[1] = 'teacher-feedback'
  )
  with check (
    bucket_id = 'speaking-recordings'
    and public.is_teacher()
    and (storage.foldername(name))[1] = 'teacher-feedback'
  );

create policy "speaking: teacher delete feedback audio" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'speaking-recordings'
    and public.is_teacher()
    and (storage.foldername(name))[1] = 'teacher-feedback'
  );

-- Students can play the teacher's voice note once their attempt is graded.
create policy "speaking: student read own graded feedback audio" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'speaking-recordings'
    and (storage.foldername(name))[1] = 'teacher-feedback'
    and exists (
      select 1 from public.attempts a
      where a.id::text = (storage.foldername(name))[2]
        and a.user_id = (select auth.uid())
        and a.status = 'graded'
    )
  );

-- ---------------------------------------------------------------------
-- 6. PROMOTE YOUR TEACHER ACCOUNT (run after you sign up once)
-- ---------------------------------------------------------------------
-- update public.profiles set role = 'teacher'
-- where id = (select id from auth.users where email = 'you@example.com');

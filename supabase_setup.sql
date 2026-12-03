-- BandPilot Safe Additive Database & Storage Setup
-- Idempotent script: safe to run multiple times without altering existing tables.

-- 1. Teacher-published Course Materials (ZIP, HTML, PDF, DOCX, Images, YouTube Podcasts)
create table if not exists public.course_materials (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  section text not null default 'skills' check (section in ('skills', 'analytics', 'todo')),
  module text not null default 'general' check (module in ('listening', 'reading', 'writing', 'speaking', 'general')),
  content_type text not null default 'file' check (content_type in ('zip', 'html', 'pdf', 'docx', 'image', 'youtube', 'file')),
  storage_path text,
  entry_url text,
  youtube_video_id text,
  notes text,
  assigned_to_all boolean not null default true,
  assigned_student_ids uuid[] not null default '{}',
  due_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists course_materials_section_idx
  on public.course_materials (section, created_at desc);

create index if not exists course_materials_due_idx
  on public.course_materials (due_at) where due_at is not null;

alter table public.course_materials enable row level security;
grant select, insert, update, delete on public.course_materials to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'course_materials' and policyname = 'course_materials: read assigned or teacher') then
    create policy "course_materials: read assigned or teacher"
      on public.course_materials for select
      to authenticated
      using (
        public.is_teacher()
        or assigned_to_all = true
        or (select auth.uid()) = any(assigned_student_ids)
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'course_materials' and policyname = 'course_materials: teacher insert') then
    create policy "course_materials: teacher insert"
      on public.course_materials for insert
      to authenticated
      with check (public.is_teacher());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'course_materials' and policyname = 'course_materials: teacher update') then
    create policy "course_materials: teacher update"
      on public.course_materials for update
      to authenticated
      using (public.is_teacher())
      with check (public.is_teacher());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'course_materials' and policyname = 'course_materials: teacher delete') then
    create policy "course_materials: teacher delete"
      on public.course_materials for delete
      to authenticated
      using (public.is_teacher());
  end if;
end $$;

-- 2. Student Completion / Status Tracking for Course Materials
create table if not exists public.material_submissions (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.course_materials(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed')),
  score numeric,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (material_id, student_id)
);

create index if not exists material_submissions_student_idx
  on public.material_submissions (student_id, status);

alter table public.material_submissions enable row level security;
grant select, insert, update, delete on public.material_submissions to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'material_submissions' and policyname = 'material_submissions: read own or teacher') then
    create policy "material_submissions: read own or teacher"
      on public.material_submissions for select
      to authenticated
      using ((select auth.uid()) = student_id or public.is_teacher());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'material_submissions' and policyname = 'material_submissions: upsert own') then
    create policy "material_submissions: upsert own"
      on public.material_submissions for insert
      to authenticated
      with check ((select auth.uid()) = student_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'material_submissions' and policyname = 'material_submissions: update own or teacher') then
    create policy "material_submissions: update own or teacher"
      on public.material_submissions for update
      to authenticated
      using ((select auth.uid()) = student_id or public.is_teacher())
      with check ((select auth.uid()) = student_id or public.is_teacher());
  end if;
end $$;

-- 3. Notifications Table (additive, preserves existing columns)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'assignment' check (kind in ('assignment', 'message', 'news', 'system')),
  title text not null,
  body text,
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_unread_idx
  on public.notifications (user_id, is_read, created_at desc);

alter table public.notifications enable row level security;
grant select, insert, update, delete on public.notifications to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'notifications' and policyname = 'notifications: read own') then
    create policy "notifications: read own"
      on public.notifications for select
      to authenticated
      using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'notifications' and policyname = 'notifications: update own') then
    create policy "notifications: update own"
      on public.notifications for update
      to authenticated
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'notifications' and policyname = 'notifications: teacher broadcast insert') then
    create policy "notifications: teacher broadcast insert"
      on public.notifications for insert
      to authenticated
      with check (public.is_teacher());
  end if;
end $$;

-- 4. Public Storage Bucket for Course Assets (Audio, Video, HTML, PDF, DOCX, Images)
insert into storage.buckets (id, name, public, file_size_limit)
values ('course-assets', 'course-assets', true, 52428800)
on conflict (id) do update set public = true, file_size_limit = 52428800;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'course-assets: public read') then
    create policy "course-assets: public read"
      on storage.objects for select
      to public
      using (bucket_id = 'course-assets');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'course-assets: teacher upload') then
    create policy "course-assets: teacher upload"
      on storage.objects for insert
      to authenticated
      with check (bucket_id = 'course-assets' and public.is_teacher());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'course-assets: teacher update') then
    create policy "course-assets: teacher update"
      on storage.objects for update
      to authenticated
      using (bucket_id = 'course-assets' and public.is_teacher())
      with check (bucket_id = 'course-assets' and public.is_teacher());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'course-assets: teacher delete') then
    create policy "course-assets: teacher delete"
      on storage.objects for delete
      to authenticated
      using (bucket_id = 'course-assets' and public.is_teacher());
  end if;
end $$;

-- Server-side grading for Listening / Reading.
-- Students never see answer keys: this function reads them as the table owner.

create extension if not exists fuzzystrmatch with schema extensions;

-- Raw score (out of 40) -> IELTS band.
create function public.band_from_raw(p_skill text, p_exam_type text, p_raw int)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_skill = 'listening' then case
      when p_raw >= 39 then 9.0 when p_raw >= 37 then 8.5 when p_raw >= 35 then 8.0 when p_raw >= 32 then 7.5
      when p_raw >= 30 then 7.0 when p_raw >= 26 then 6.5 when p_raw >= 23 then 6.0 when p_raw >= 18 then 5.5
      when p_raw >= 16 then 5.0 when p_raw >= 13 then 4.5 when p_raw >= 10 then 4.0 when p_raw >= 8 then 3.5
      when p_raw >= 6 then 3.0 when p_raw >= 4 then 2.5 when p_raw >= 2 then 2.0 when p_raw >= 1 then 1.0 else 0 end
    when p_exam_type = 'general' then case
      when p_raw >= 40 then 9.0 when p_raw >= 39 then 8.5 when p_raw >= 37 then 8.0 when p_raw >= 36 then 7.5
      when p_raw >= 34 then 7.0 when p_raw >= 32 then 6.5 when p_raw >= 30 then 6.0 when p_raw >= 27 then 5.5
      when p_raw >= 23 then 5.0 when p_raw >= 19 then 4.5 when p_raw >= 15 then 4.0 when p_raw >= 12 then 3.5
      when p_raw >= 9 then 3.0 when p_raw >= 6 then 2.5 when p_raw >= 3 then 2.0 when p_raw >= 1 then 1.0 else 0 end
    else case
      when p_raw >= 39 then 9.0 when p_raw >= 37 then 8.5 when p_raw >= 35 then 8.0 when p_raw >= 33 then 7.5
      when p_raw >= 30 then 7.0 when p_raw >= 27 then 6.5 when p_raw >= 23 then 6.0 when p_raw >= 19 then 5.5
      when p_raw >= 15 then 5.0 when p_raw >= 13 then 4.5 when p_raw >= 10 then 4.0 when p_raw >= 8 then 3.5
      when p_raw >= 6 then 3.0 when p_raw >= 4 then 2.5 when p_raw >= 2 then 2.0 when p_raw >= 1 then 1.0 else 0 end
  end;
$$;

-- Trigger guards must not block the grading function (it runs as the owner, but auth.uid() is still the student).
create or replace function public.guard_assignment_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null
     or public.is_teacher()
     or current_user not in ('authenticated', 'anon') then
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

-- Grades a Reading/Listening attempt, stores it, logs mistakes, returns the review payload.
create function public.submit_objective_attempt(
  p_test_id       uuid,
  p_assignment_id uuid,
  p_answers       jsonb,
  p_time_spent    int default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_test    public.tests%rowtype;
  v_keys    jsonb;
  v_exam    text;
  q         jsonb;
  k         jsonb;
  n         text;
  t         text;
  given     text;
  norm      text;
  cand      text;
  ok        boolean;
  cat       text;
  limit_n   int;
  wc        int;
  matched   boolean;
  contains  boolean;
  near      boolean;
  v_total   int := 0;
  v_correct int := 0;
  v_results jsonb := '[]'::jsonb;
  v_raw     int;
  v_band    numeric;
  v_attempt uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select * into v_test from public.tests where id = p_test_id;
  if not found or v_test.skill not in ('reading', 'listening') then
    raise exception 'invalid test';
  end if;

  if p_assignment_id is not null and not exists (
    select 1 from public.assignments where id = p_assignment_id and student_id = v_uid
  ) then
    raise exception 'invalid assignment' using errcode = '42501';
  end if;

  select keys_json into v_keys from public.test_answer_keys where test_id = p_test_id;
  if v_keys is null then
    raise exception 'answer key missing for this test';
  end if;

  select coalesce(v_test.exam_type, p.exam_type) into v_exam from public.profiles p where p.id = v_uid;

  for q in select value from jsonb_array_elements(coalesce(v_test.content_json -> 'questions', '[]'::jsonb)) loop
    n := q ->> 'n';
    t := q ->> 'type';
    k := v_keys -> n;
    given := nullif(btrim(coalesce(p_answers ->> n, '')), '');
    ok := false;
    cat := null;
    v_total := v_total + 1;

    if k is null then
      cat := 'comprehension';
    elsif given is null then
      cat := 'unanswered';
    elsif t = 'gap_fill' then
      norm := lower(regexp_replace(given, '\s+', ' ', 'g'));
      wc := coalesce(array_length(regexp_split_to_array(norm, ' '), 1), 0);
      limit_n := nullif(q ->> 'word_limit', '')::int;
      matched := false;
      contains := false;
      near := false;
      for cand in
        select lower(regexp_replace(btrim(x), '\s+', ' ', 'g'))
        from (
          select k ->> 'answer' as x
          union all
          select jsonb_array_elements_text(coalesce(k -> 'alt', '[]'::jsonb))
        ) s
        where x is not null and btrim(x) <> ''
      loop
        if norm = cand then matched := true; end if;
        if position(cand in norm) > 0 then contains := true; end if;
        if length(cand) >= 4
           and extensions.levenshtein(left(norm, 100), left(cand, 100)) <= 2 then
          near := true;
        end if;
      end loop;

      if limit_n is not null and wc > limit_n and (matched or contains) then
        cat := 'word_limit';
      elsif matched then
        ok := true;
      elsif near then
        cat := 'spelling';
      else
        cat := 'comprehension';
      end if;
    else
      if upper(given) = upper(btrim(coalesce(k ->> 'answer', ''))) then
        ok := true;
      elsif t in ('MCQ', 'matching_headings', 'map_labeling') then
        cat := 'distractor';
      else
        cat := 'comprehension';
      end if;
    end if;

    if ok then v_correct := v_correct + 1; end if;

    v_results := v_results || jsonb_build_object(
      'n', (q ->> 'n')::int,
      'type', t,
      'given', given,
      'correct', ok,
      'answer', k ->> 'answer',
      'evidence', k ->> 'evidence',
      'category', cat
    );
  end loop;

  if v_total = 0 then
    raise exception 'this test has no questions';
  end if;

  v_raw  := round(v_correct::numeric / v_total * 40)::int;
  v_band := public.band_from_raw(v_test.skill, v_exam, v_raw);

  insert into public.attempts (assignment_id, user_id, test_id, answers_json, raw_score, band_score, status, time_spent_seconds)
  values (
    p_assignment_id, v_uid, p_test_id,
    jsonb_build_object('answers', p_answers, 'results', v_results, 'correct', v_correct, 'total', v_total),
    v_raw, v_band, 'auto_graded', p_time_spent
  )
  returning id into v_attempt;

  insert into public.mistake_logs (attempt_id, user_id, skill, question_type, error_category)
  select v_attempt, v_uid, v_test.skill, j ->> 'type', coalesce(j ->> 'category', 'comprehension')
  from jsonb_array_elements(v_results) as r(j)
  where (j ->> 'correct')::boolean is not true;

  if p_assignment_id is not null then
    update public.assignments set status = 'reviewed' where id = p_assignment_id;
  end if;

  return jsonb_build_object(
    'attempt_id', v_attempt,
    'raw_score', v_raw,
    'band_score', v_band,
    'correct', v_correct,
    'total', v_total,
    'results', v_results
  );
end;
$$;

revoke all on function public.submit_objective_attempt(uuid, uuid, jsonb, int) from public, anon;
grant execute on function public.submit_objective_attempt(uuid, uuid, jsonb, int) to authenticated;

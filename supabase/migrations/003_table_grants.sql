-- This project does not auto-grant table privileges to the API roles, so grant exactly what the app needs.
-- RLS policies still decide which rows each user can touch.
revoke all on public.profiles, public.tests, public.test_answer_keys, public.assignments, public.attempts, public.mistake_logs from anon, authenticated;

grant select, update                 on public.profiles         to authenticated;
grant select, insert, update, delete on public.tests            to authenticated;
grant select, insert, update, delete on public.test_answer_keys to authenticated;
grant select, insert, update, delete on public.assignments      to authenticated;
grant select, insert, update, delete on public.attempts         to authenticated;
grant select, insert, update, delete on public.mistake_logs     to authenticated;

grant all on public.profiles, public.tests, public.test_answer_keys, public.assignments, public.attempts, public.mistake_logs to service_role;

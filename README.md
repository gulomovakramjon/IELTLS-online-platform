# IELTS Practice Hub (CDI LMS)

Computer-delivered IELTS practice for one teacher and their students. Vite + vanilla JS + Tailwind, Supabase backend.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
```

`.env` is already filled with this project's Supabase URL and publishable key (safe for the browser).
Never put the `service_role` key in the frontend.

## First-time setup (database already set up)

`supabase/migrations/` holds the three migrations already applied to your Supabase project:
schema + RLS + storage, server-side grading, table grants.

1. Open the app, **Create student account** with your own email, sign in once.
2. Make yourself the teacher (Supabase > SQL Editor):
   ```sql
   update public.profiles set role = 'teacher'
   where id = (select id from auth.users where email = 'YOU@example.com');
   ```
3. Sign out and in. You land on the Teacher panel. Students sign up themselves and appear under Student progress.

If sign-up says "check your email", email confirmation is on (Supabase > Authentication > Providers > Email).

## Test JSON formats (Test library > "Load template")

- Option strings are `"X. text"`; the part before the first dot is the stored answer (A, B, ii...).
- Question types: `TFNG`, `YNNG`, `MCQ`, `gap_fill` (with `word_limit`), `matching_headings`, `map_labeling`.
- Answer keys: `{"1":{"answer":"TRUE","alt":["..."],"evidence":"exact sentence"}}`. `evidence` powers Review Mode.
- Listening: upload the MP3 with the button; add `transcript: [{"t":seconds,"text":"..."}]` for the interactive transcript.

See `DESIGN.md` for the design tokens.

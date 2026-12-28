alter table public.users enable row level security;
alter table public.subjects enable row level security;
alter table public.exams enable row level security;
alter table public.topics enable row level security;
alter table public.questions enable row level security;
alter table public.exam_attempts enable row level security;
alter table public.attempt_answers enable row level security;
alter table public.bookmarks enable row level security;

grant usage on schema public to anon, authenticated;

-- Supabase projects may grant broad defaults on new public tables. Start from
-- no client privileges so the later grants (especially question columns) are
-- the complete client API surface.
revoke all on table
  public.users,
  public.subjects,
  public.exams,
  public.topics,
  public.questions,
  public.exam_attempts,
  public.attempt_answers,
  public.bookmarks
from anon, authenticated;

-- Public catalog content is readable. Only trusted server-side credentials may
-- mutate content; ordinary client roles receive no insert/update/delete grants.
grant select on public.subjects, public.exams, public.topics to anon, authenticated;
grant select (
  id, subject_id, exam_id, topic_id, question_text,
  option_a, option_b, option_c, option_d, image_url,
  difficulty, source, question_number, created_at, updated_at
) on public.questions to anon, authenticated;

create policy subjects_public_read on public.subjects
  for select to anon, authenticated using (true);
create policy exams_public_read on public.exams
  for select to anon, authenticated using (true);
create policy topics_public_read on public.topics
  for select to anon, authenticated using (true);
create policy questions_public_read on public.questions
  for select to anon, authenticated using (true);

-- Answer keys and explanations are deliberately absent from client column grants.
-- Trusted server routes can read them with the server-only service-role key.

grant select on public.users to authenticated;
grant update (display_name, username, locale) on public.users to authenticated;
create policy users_read_self on public.users
  for select to authenticated using (id = (select auth.uid()));
create policy users_update_self on public.users
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

grant select on public.exam_attempts to authenticated;
grant insert (user_id, exam_id, attempt_type, total_questions)
  on public.exam_attempts to authenticated;
grant update (status, completed_at) on public.exam_attempts to authenticated;
grant delete on public.exam_attempts to authenticated;

create policy attempts_read_self on public.exam_attempts
  for select to authenticated using (user_id = (select auth.uid()));
create policy attempts_insert_self on public.exam_attempts
  for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy attempts_update_self on public.exam_attempts
  for update to authenticated
  using (user_id = (select auth.uid()) and status = 'in_progress')
  with check (user_id = (select auth.uid()));
create policy attempts_delete_self on public.exam_attempts
  for delete to authenticated using (user_id = (select auth.uid()));

-- Column grants hide is_correct from clients. The trigger above owns that value.
grant select (id, attempt_id, question_id, selected_answer, answered_at, created_at, updated_at)
  on public.attempt_answers to authenticated;
grant insert (attempt_id, user_id, question_id, selected_answer)
  on public.attempt_answers to authenticated;
grant update (selected_answer) on public.attempt_answers to authenticated;

create policy answers_read_self on public.attempt_answers
  for select to authenticated using (user_id = (select auth.uid()));
create policy answers_insert_self on public.attempt_answers
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.exam_attempts a
       where a.id = attempt_id
         and a.user_id = (select auth.uid())
         and a.status = 'in_progress'
    )
  );
create policy answers_update_self on public.attempt_answers
  for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.exam_attempts a
       where a.id = attempt_id
         and a.user_id = (select auth.uid())
         and a.status = 'in_progress'
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.exam_attempts a
       where a.id = attempt_id
         and a.user_id = (select auth.uid())
         and a.status = 'in_progress'
    )
  );

grant select, insert, delete on public.bookmarks to authenticated;
create policy bookmarks_read_self on public.bookmarks
  for select to authenticated using (user_id = (select auth.uid()));
create policy bookmarks_insert_self on public.bookmarks
  for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy bookmarks_delete_self on public.bookmarks
  for delete to authenticated using (user_id = (select auth.uid()));

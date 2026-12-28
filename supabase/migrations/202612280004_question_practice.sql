alter table public.exam_attempts
  add column subject_id uuid references public.subjects (id) on delete restrict;

alter table public.exam_attempts
  add constraint exam_attempts_practice_subject_check
  check (attempt_type <> 'practice' or subject_id is not null);

create index exam_attempts_user_subject_started_idx
  on public.exam_attempts (user_id, subject_id, started_at desc)
  where attempt_type = 'practice';

grant insert (subject_id) on public.exam_attempts to authenticated;

alter table public.attempt_answers
  add column question_order integer;

alter table public.attempt_answers
  add constraint attempt_answers_question_order_check
  check (question_order is null or question_order > 0);

create unique index attempt_answers_attempt_order_key
  on public.attempt_answers (attempt_id, question_order)
  where question_order is not null;

grant select (question_order) on public.attempt_answers to authenticated;
grant insert (question_order) on public.attempt_answers to authenticated;

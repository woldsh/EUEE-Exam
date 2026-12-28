-- Core EUEE Prep schema. User IDs intentionally match Supabase Auth user IDs
-- so Row Level Security can bind every private row to auth.uid().

create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  telegram_id text not null unique check (length(btrim(telegram_id)) > 0),
  display_name text,
  username text,
  locale text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  year smallint not null check (year between 1900 and 2200),
  month smallint check (month between 1 and 12),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index exams_name_year_month_key
  on public.exams (lower(name), year, coalesce(month, 0));
create index exams_year_month_idx on public.exams (year desc, month);

create table public.topics (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete restrict,
  name text not null check (length(btrim(name)) > 0),
  slug text not null check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint topics_subject_slug_key unique (subject_id, slug),
  constraint topics_subject_id_id_key unique (subject_id, id)
);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete restrict,
  exam_id uuid references public.exams (id) on delete restrict,
  topic_id uuid,
  question_text text not null check (length(btrim(question_text)) > 0),
  option_a text not null check (length(btrim(option_a)) > 0),
  option_b text not null check (length(btrim(option_b)) > 0),
  option_c text not null check (length(btrim(option_c)) > 0),
  option_d text not null check (length(btrim(option_d)) > 0),
  correct_answer char(1) not null check (correct_answer in ('A', 'B', 'C', 'D')),
  explanation text,
  image_url text,
  difficulty text not null default 'medium'
    check (difficulty in ('easy', 'medium', 'hard')),
  source text,
  question_number integer check (question_number > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint questions_subject_topic_fkey
    foreign key (subject_id, topic_id)
    references public.topics (subject_id, id)
    on delete restrict
);

create unique index questions_exam_number_key
  on public.questions (exam_id, question_number)
  where exam_id is not null and question_number is not null;

create index questions_subject_difficulty_idx
  on public.questions (subject_id, difficulty, created_at desc);
create index questions_topic_idx on public.questions (topic_id) where topic_id is not null;
create index questions_exam_idx on public.questions (exam_id) where exam_id is not null;

create table public.exam_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  exam_id uuid references public.exams (id) on delete restrict,
  attempt_type text not null check (attempt_type in ('practice', 'mock')),
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed', 'abandoned')),
  total_questions integer not null check (total_questions > 0),
  score numeric(5, 2) check (score between 0 and 100),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint exam_attempts_mock_exam_check check (attempt_type <> 'mock' or exam_id is not null),
  constraint exam_attempts_completion_check check (
    (status = 'completed' and completed_at is not null)
    or (status <> 'completed' and completed_at is null)
  ),
  constraint exam_attempts_time_check check (completed_at is null or completed_at >= started_at),
  constraint exam_attempts_id_user_key unique (id, user_id)
);

create index exam_attempts_user_started_idx
  on public.exam_attempts (user_id, started_at desc);
create index exam_attempts_exam_idx
  on public.exam_attempts (exam_id) where exam_id is not null;

create table public.attempt_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null,
  user_id uuid not null,
  question_id uuid not null references public.questions (id) on delete restrict,
  selected_answer char(1) check (selected_answer in ('A', 'B', 'C', 'D')),
  is_correct boolean,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint attempt_answers_attempt_user_fkey
    foreign key (attempt_id, user_id)
    references public.exam_attempts (id, user_id)
    on delete cascade,
  constraint attempt_answers_attempt_question_key unique (attempt_id, question_id),
  constraint attempt_answers_answered_check check (
    (selected_answer is null and is_correct is null and answered_at is null)
    or (selected_answer is not null and is_correct is not null and answered_at is not null)
  )
);

create index attempt_answers_user_idx on public.attempt_answers (user_id);
create index attempt_answers_question_idx on public.attempt_answers (question_id);

create table public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint bookmarks_user_question_key unique (user_id, question_id)
);

create index bookmarks_question_idx on public.bookmarks (question_id);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger users_set_updated_at before update on public.users
  for each row execute function public.set_updated_at();
create trigger subjects_set_updated_at before update on public.subjects
  for each row execute function public.set_updated_at();
create trigger exams_set_updated_at before update on public.exams
  for each row execute function public.set_updated_at();
create trigger topics_set_updated_at before update on public.topics
  for each row execute function public.set_updated_at();
create trigger questions_set_updated_at before update on public.questions
  for each row execute function public.set_updated_at();
create trigger exam_attempts_set_updated_at before update on public.exam_attempts
  for each row execute function public.set_updated_at();
create trigger attempt_answers_set_updated_at before update on public.attempt_answers
  for each row execute function public.set_updated_at();

-- Correctness is computed in the database; clients cannot submit a forged value.
create function public.set_attempt_answer_correctness()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  expected_answer char(1);
  attempt_exam_id uuid;
  question_exam_id uuid;
begin
  select q.correct_answer, a.exam_id
    into expected_answer, attempt_exam_id
    from public.questions q
    join public.exam_attempts a on a.id = new.attempt_id
   where q.id = new.question_id;

  if not found then
    raise exception 'Attempt or question does not exist';
  end if;

  select q.exam_id into question_exam_id
    from public.questions q
   where q.id = new.question_id;

  if attempt_exam_id is not null and question_exam_id is distinct from attempt_exam_id then
    raise exception 'Question does not belong to the attempt exam';
  end if;

  if new.selected_answer is null then
    new.is_correct := null;
    new.answered_at := null;
  else
    new.is_correct := (new.selected_answer = expected_answer);
    new.answered_at := now();
  end if;

  return new;
end;
$$;

create trigger attempt_answers_set_correctness
  before insert or update of attempt_id, question_id, selected_answer
  on public.attempt_answers
  for each row execute function public.set_attempt_answer_correctness();

revoke all on function public.set_updated_at() from public;
revoke all on function public.set_attempt_answer_correctness() from public;

-- DEMO ONLY: all questions in this file are fabricated development examples.
-- They are not sourced from, and must not be represented as, EUEE exam content.

insert into public.subjects (name, slug, description, stream)
values
  ('Mathematics', 'mathematics', 'Algebra, calculus, geometry & problem solving.', 'natural-science'),
  ('Physics', 'physics', 'Mechanics, electricity, waves & modern physics.', 'natural-science'),
  ('Chemistry', 'chemistry', 'Atomic structure, bonding & chemical reactions.', 'natural-science'),
  ('Biology', 'biology', 'Cells, genetics, ecology & human physiology.', 'natural-science'),
  ('English', 'english', 'Grammar, comprehension & vocabulary.', 'both'),
  ('History', 'history', 'Ethiopian and world historical events.', 'social-science'),
  ('Geography', 'geography', 'Physical, human & economic geography.', 'social-science'),
  ('Economics', 'economics', 'Microeconomics, macroeconomics & development.', 'social-science')
on conflict (slug) do update
set name = excluded.name,
    description = excluded.description,
    stream = excluded.stream;

with demo_topics (subject_slug, name, slug) as (
  values
    ('mathematics', 'Number sense', 'number-sense'),
    ('physics', 'Measurement', 'measurement'),
    ('chemistry', 'Elements', 'elements'),
    ('biology', 'Cells', 'cells'),
    ('english', 'Vocabulary', 'vocabulary')
)
insert into public.topics (subject_id, name, slug)
select s.id, d.name, d.slug
  from demo_topics d
  join public.subjects s on s.slug = d.subject_slug
on conflict (subject_id, slug) do update
set name = excluded.name;

with demo_questions (
  subject_slug, topic_slug, question_text, option_a, option_b, option_c, option_d,
  correct_answer, explanation, difficulty
) as (
  values
    (
      'mathematics', 'number-sense',
      '[DEMO ONLY] What is 7 + 5?',
      '10', '11', '12', '13', 'C',
      'Adding seven and five gives twelve. This fabricated item is for development only.', 'easy'
    ),
    (
      'physics', 'measurement',
      '[DEMO ONLY] Which unit is commonly used to measure length in the SI system?',
      'Second', 'Metre', 'Kilogram', 'Ampere', 'B',
      'The metre is the SI base unit for length. This fabricated item is for development only.', 'easy'
    ),
    (
      'chemistry', 'elements',
      '[DEMO ONLY] What is the chemical symbol for oxygen?',
      'Ox', 'O', 'Og', 'On', 'B',
      'O is the chemical symbol for oxygen. This fabricated item is for development only.', 'easy'
    ),
    (
      'biology', 'cells',
      '[DEMO ONLY] Which structure contains most of a eukaryotic cell’s genetic material?',
      'Nucleus', 'Cell wall', 'Ribosome', 'Vacuole', 'A',
      'Most genetic material in a eukaryotic cell is stored in its nucleus. This fabricated item is for development only.', 'easy'
    ),
    (
      'english', 'vocabulary',
      '[DEMO ONLY] Which word is closest in meaning to “brief”?',
      'Lengthy', 'Concise', 'Distant', 'Unclear', 'B',
      'Concise means using few words, which is close to brief. This fabricated item is for development only.', 'easy'
    )
)
insert into public.questions (
  subject_id, topic_id, question_text, option_a, option_b, option_c, option_d,
  correct_answer, explanation, difficulty, source
)
select s.id, t.id, d.question_text, d.option_a, d.option_b, d.option_c, d.option_d,
       d.correct_answer, d.explanation, d.difficulty,
       'DEMO ONLY — fabricated development seed; not an EUEE question.'
  from demo_questions d
  join public.subjects s on s.slug = d.subject_slug
  join public.topics t on t.subject_id = s.id and t.slug = d.topic_slug
 where not exists (
   select 1 from public.questions q
    where q.subject_id = s.id and q.question_text = d.question_text
  );

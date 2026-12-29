-- Add academic stream support (Natural Science, Social Science, or Both)
-- to public.subjects so students can browse by stream before selecting a course.

alter table public.subjects
  add column if not exists stream text not null default 'natural-science'
  check (stream in ('natural-science', 'social-science', 'both'));

create index if not exists subjects_stream_idx on public.subjects (stream, name);

-- Classify well-known common/social subjects if they already exist.
update public.subjects
   set stream = 'both'
 where slug in ('english', 'sat', 'scholastic-aptitude-test', 'civics', 'civics-and-ethical-education')
   and stream = 'natural-science';

update public.subjects
   set stream = 'social-science'
 where slug in ('history', 'geography', 'economics', 'mathematics-social', 'social-mathematics')
   and stream = 'natural-science';

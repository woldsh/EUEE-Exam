-- Add optional custom online cover image URL for each course.
alter table public.subjects
  add column if not exists image_url text;

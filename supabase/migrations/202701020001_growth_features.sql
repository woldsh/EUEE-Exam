-- Growth & Monetization: Promo Codes, Group Bundles, Live Scheduled Mock Exams, Daily Channel Quiz

-- 1. Promo / Coupon Codes
create table if not exists public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(code) and char_length(code) between 3 and 32),
  kind text not null check (kind in ('discount_percent', 'discount_fixed', 'free_trial')),
  discount_value integer not null default 0 check (discount_value >= 0),
  trial_days integer not null default 0 check (trial_days >= 0 and trial_days <= 365),
  stream text not null default 'both' check (stream in ('natural-science', 'social-science', 'both')),
  max_uses integer check (max_uses is null or max_uses >= 1),
  used_count integer not null default 0 check (used_count >= 0),
  expires_at timestamptz,
  is_active boolean not null default true,
  note text,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.promo_redemptions (
  id uuid primary key default gen_random_uuid(),
  promo_code_id uuid not null references public.promo_codes (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  subscription_request_id uuid references public.subscription_requests (id) on delete set null,
  discount_etb integer not null default 0,
  trial_days_granted integer not null default 0,
  created_at timestamptz not null default now(),
  unique (promo_code_id, user_id)
);

-- 2. Group / Class Bundle Pricing (3-5 friends)
create table if not exists public.group_bundles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(code)),
  creator_user_id uuid not null references public.users (id) on delete cascade,
  stream text not null check (stream in ('natural-science', 'social-science')),
  plan_code text not null check (plan_code in ('monthly', 'quarterly', 'yearly')),
  target_size integer not null check (target_size between 3 and 5),
  discount_percent integer not null check (discount_percent between 5 and 60),
  status text not null default 'open' check (status in ('open', 'full', 'expired')),
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now()
);

create table if not exists public.group_bundle_members (
  id uuid primary key default gen_random_uuid(),
  bundle_id uuid not null references public.group_bundles (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  subscription_request_id uuid references public.subscription_requests (id) on delete set null,
  joined_at timestamptz not null default now(),
  unique (bundle_id, user_id)
);

-- 3. Live Scheduled Mock Exams (Bot-Wide Events)
create table if not exists public.mock_exam_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 140),
  description text,
  stream text not null default 'both' check (stream in ('natural-science', 'social-science', 'both')),
  subject_id uuid not null references public.subjects (id) on delete cascade,
  exam_id uuid not null references public.exams (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  duration_minutes integer not null default 120 check (duration_minutes between 10 and 360),
  is_published boolean not null default true,
  notified_at timestamptz,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table if not exists public.mock_exam_submissions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.mock_exam_events (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  answers_json jsonb not null default '{}'::jsonb,
  score integer not null default 0,
  total_questions integer not null default 0,
  accuracy_pct numeric(5,2) not null default 0,
  duration_seconds integer not null default 0,
  submitted_at timestamptz not null default now(),
  unique (event_id, user_id)
);

-- 4. Daily Channel Quiz history
create table if not exists public.daily_quiz_posts (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  channel_username text not null,
  telegram_message_id bigint,
  poll_id text,
  posted_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_promo_codes_active on public.promo_codes (is_active, code);
create index if not exists idx_promo_redemptions_user on public.promo_redemptions (user_id);
create index if not exists idx_group_bundles_creator on public.group_bundles (creator_user_id);
create index if not exists idx_group_bundles_code on public.group_bundles (code);
create index if not exists idx_group_bundle_members_user on public.group_bundle_members (user_id);
create index if not exists idx_mock_exam_events_window on public.mock_exam_events (is_published, starts_at desc, ends_at desc);
create index if not exists idx_mock_exam_submissions_rank on public.mock_exam_submissions (event_id, score desc, duration_seconds asc);
create index if not exists idx_daily_quiz_posts_question on public.daily_quiz_posts (question_id, posted_at desc);

-- Optional tracking columns on subscription_requests
alter table public.subscription_requests
  add column if not exists promo_code text,
  add column if not exists discount_etb integer not null default 0,
  add column if not exists group_bundle_code text;

-- Enable RLS (API routes use service-role admin client with server-side auth checks)
alter table public.promo_codes enable row level security;
alter table public.promo_redemptions enable row level security;
alter table public.group_bundles enable row level security;
alter table public.group_bundle_members enable row level security;
alter table public.mock_exam_events enable row level security;
alter table public.mock_exam_submissions enable row level security;
alter table public.daily_quiz_posts enable row level security;

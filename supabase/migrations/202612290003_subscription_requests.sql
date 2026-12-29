-- Subscription plans & manual Telebirr/CBE payment verification schema.
-- First 35 questions of the primary exam paper are free; full access unlocks after admin approval.

create table if not exists public.subscription_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  plan_code text not null check (plan_code in ('monthly', 'quarterly', 'yearly')),
  plan_name text not null check (length(btrim(plan_name)) > 0),
  amount_etb integer not null check (amount_etb > 0),
  duration_days integer not null check (duration_days > 0),
  payment_method text not null check (payment_method in ('telebirr', 'cbe')),
  transaction_reference text not null check (length(btrim(transaction_reference)) >= 3),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text,
  reviewed_by uuid references public.users (id) on delete set null,
  reviewed_at timestamptz,
  starts_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists subscription_requests_user_status_idx
  on public.subscription_requests (user_id, status, expires_at desc);

create index if not exists subscription_requests_status_created_idx
  on public.subscription_requests (status, created_at desc);

create unique index if not exists subscription_requests_method_ref_key
  on public.subscription_requests (payment_method, lower(btrim(transaction_reference)));

drop trigger if exists subscription_requests_set_updated_at on public.subscription_requests;
create trigger subscription_requests_set_updated_at
  before update on public.subscription_requests
  for each row execute function public.set_updated_at();

alter table public.subscription_requests enable row level security;

revoke all on table public.subscription_requests from anon, authenticated;

grant select (
  id, user_id, subject_id, plan_code, plan_name, amount_etb, duration_days,
  payment_method, transaction_reference, status, admin_note,
  starts_at, expires_at, created_at, updated_at
) on public.subscription_requests to authenticated;

grant insert (
  user_id, subject_id, plan_code, plan_name, amount_etb, duration_days,
  payment_method, transaction_reference
) on public.subscription_requests to authenticated;

drop policy if exists subscription_requests_read_self on public.subscription_requests;
create policy subscription_requests_read_self
  on public.subscription_requests
  for select to authenticated
  using (user_id = (select auth.uid()) and public.is_current_user_active());

drop policy if exists subscription_requests_insert_self on public.subscription_requests;
create policy subscription_requests_insert_self
  on public.subscription_requests
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_current_user_active());

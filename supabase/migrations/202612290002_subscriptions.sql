-- Subscription & manual payment verification system (Telebirr & CBE).
-- Students submit a payment reference (pending); admins approve to unlock full access.

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  plan_id text not null check (plan_id in ('monthly', 'quarterly', 'yearly')),
  amount_etb integer not null check (amount_etb > 0),
  duration_days integer not null check (duration_days > 0),
  payment_method text not null check (payment_method in ('telebirr', 'cbe')),
  transaction_reference text not null check (length(btrim(transaction_reference)) > 0),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  admin_note text,
  approved_by uuid references public.users (id) on delete set null,
  approved_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists subscriptions_user_idx
  on public.subscriptions (user_id, created_at desc);

create index if not exists subscriptions_status_idx
  on public.subscriptions (status, created_at desc);

-- Prevent reusing the exact same transaction reference across non-rejected requests.
create unique index if not exists subscriptions_unique_reference_key
  on public.subscriptions (lower(btrim(transaction_reference)))
  where status <> 'rejected';

create trigger subscriptions_set_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

alter table public.subscriptions enable row level security;

revoke all on table public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;

drop policy if exists subscriptions_read_self on public.subscriptions;
create policy subscriptions_read_self on public.subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));

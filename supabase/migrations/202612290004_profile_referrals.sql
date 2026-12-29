-- Referral wallet (15% commission on approved payments) & withdrawal requests for EUEE Ace Profile.

alter table public.users
  add column if not exists referred_by uuid references public.users (id) on delete set null;

create index if not exists users_referred_by_idx on public.users (referred_by) where referred_by is not null;

create table if not exists public.referral_earnings (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.users (id) on delete cascade,
  referred_user_id uuid not null references public.users (id) on delete cascade,
  subscription_request_id uuid not null unique references public.subscription_requests (id) on delete cascade,
  amount_etb numeric(10, 2) not null check (amount_etb > 0),
  created_at timestamptz not null default now()
);

create index if not exists referral_earnings_referrer_idx
  on public.referral_earnings (referrer_id, created_at desc);

create table if not exists public.withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  wallet text not null default 'referral',
  amount_etb numeric(10, 2) not null check (amount_etb >= 50),
  payout_method text not null check (payout_method in ('telebirr', 'cbe')),
  account_details text not null check (length(btrim(account_details)) >= 6),
  status text not null default 'pending' check (status in ('pending', 'paid', 'rejected')),
  admin_note text,
  reviewed_by uuid references public.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists withdrawal_requests_user_idx
  on public.withdrawal_requests (user_id, created_at desc);

drop trigger if exists withdrawal_requests_set_updated_at on public.withdrawal_requests;
create trigger withdrawal_requests_set_updated_at
  before update on public.withdrawal_requests
  for each row execute function public.set_updated_at();

alter table public.referral_earnings enable row level security;
alter table public.withdrawal_requests enable row level security;

revoke all on table public.referral_earnings, public.withdrawal_requests from anon, authenticated;

grant select on public.referral_earnings to authenticated;
grant select (
  id, user_id, wallet, amount_etb, payout_method, account_details,
  status, admin_note, created_at, updated_at
) on public.withdrawal_requests to authenticated;
grant insert (user_id, wallet, amount_etb, payout_method, account_details)
  on public.withdrawal_requests to authenticated;

drop policy if exists referral_earnings_read_self on public.referral_earnings;
create policy referral_earnings_read_self
  on public.referral_earnings
  for select to authenticated
  using (referrer_id = (select auth.uid()) and public.is_current_user_active());

drop policy if exists withdrawal_requests_read_self on public.withdrawal_requests;
create policy withdrawal_requests_read_self
  on public.withdrawal_requests
  for select to authenticated
  using (user_id = (select auth.uid()) and public.is_current_user_active());

drop policy if exists withdrawal_requests_insert_self on public.withdrawal_requests;
create policy withdrawal_requests_insert_self
  on public.withdrawal_requests
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_current_user_active());

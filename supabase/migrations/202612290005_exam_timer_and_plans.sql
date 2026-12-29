-- Editable exam timer (duration_minutes per exam paper) and editable subscription plan prices.

alter table public.exams
  add column if not exists duration_minutes integer not null default 180
  check (duration_minutes between 1 and 600);

create table if not exists public.subscription_plans (
  code text primary key check (code in ('monthly', 'quarterly', 'yearly')),
  name text not null check (length(btrim(name)) > 0),
  duration_label text not null check (length(btrim(duration_label)) > 0),
  duration_days integer not null check (duration_days between 1 and 1825),
  amount_etb integer not null check (amount_etb between 1 and 100000),
  billing_label text not null default 'one-time payment',
  badge text,
  sort_order smallint not null default 0,
  updated_at timestamptz not null default now()
);

drop trigger if exists subscription_plans_set_updated_at on public.subscription_plans;
create trigger subscription_plans_set_updated_at
  before update on public.subscription_plans
  for each row execute function public.set_updated_at();

alter table public.subscription_plans enable row level security;

revoke all on table public.subscription_plans from anon, authenticated;
grant select on public.subscription_plans to anon, authenticated;

drop policy if exists subscription_plans_public_read on public.subscription_plans;
create policy subscription_plans_public_read
  on public.subscription_plans
  for select to anon, authenticated
  using (true);

insert into public.subscription_plans (code, name, duration_label, duration_days, amount_etb, billing_label, badge, sort_order)
values
  ('monthly', 'Monthly', '1 month access', 30, 100, 'one-time payment', null, 1),
  ('quarterly', 'Quarterly', '3 months access', 90, 250, 'one-time payment', 'Popular', 2),
  ('yearly', 'Yearly', '365 days access', 365, 450, 'one-time payment', 'Best Value', 3)
on conflict (code) do nothing;

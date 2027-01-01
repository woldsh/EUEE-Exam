create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  type text not null check (
    type in (
      'payment_approved',
      'payment_rejected',
      'subscription_expiring',
      'new_course',
      'new_exam'
    )
  ),
  title text not null check (length(btrim(title)) > 0),
  message text not null check (length(btrim(message)) > 0),
  href text not null default '/profile',
  dedupe_key text not null unique,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
revoke all on table public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy notifications_read_self
  on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()) and public.is_current_user_active());

create policy notifications_update_self
  on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()) and public.is_current_user_active())
  with check (user_id = (select auth.uid()) and public.is_current_user_active());

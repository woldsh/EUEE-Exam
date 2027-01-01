do $$
declare
  duplicate_references text;
begin
  select string_agg(format('%s (%s requests)', reference, request_count), ', ')
  into duplicate_references
  from (
    select lower(btrim(transaction_reference)) as reference, count(*) as request_count
    from public.subscription_requests
    where status <> 'rejected'
    group by lower(btrim(transaction_reference))
    having count(*) > 1
    order by count(*) desc
    limit 20
  ) duplicates;

  if duplicate_references is not null then
    raise exception 'Cannot enable cross-method duplicate detection; resolve existing active payment references first: %', duplicate_references
      using hint = 'No historical requests were changed. Review the listed references, then retry the migration.';
  end if;
end;
$$;

drop index if exists public.subscription_requests_method_ref_key;

create unique index subscription_requests_unique_reference_key
  on public.subscription_requests (lower(btrim(transaction_reference)))
  where status <> 'rejected';

alter table public.subscription_requests
  add column resubmission_of uuid references public.subscription_requests (id) on delete set null;

create sequence public.payment_receipt_number_seq;

create table public.payment_receipts (
  id uuid primary key default gen_random_uuid(),
  subscription_request_id uuid not null unique references public.subscription_requests (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  receipt_number text not null unique,
  plan_name text not null,
  stream text not null check (stream in ('natural-science', 'social-science', 'both')),
  amount_etb integer not null check (amount_etb > 0),
  payment_method text not null check (payment_method in ('telebirr', 'cbe')),
  transaction_reference text not null,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index payment_receipts_user_issued_idx
  on public.payment_receipts (user_id, issued_at desc);

alter table public.payment_receipts enable row level security;
revoke all on table public.payment_receipts from anon, authenticated;
grant select on public.payment_receipts to authenticated;

create policy payment_receipts_read_self
  on public.payment_receipts
  for select to authenticated
  using (user_id = (select auth.uid()) and public.is_current_user_active());

create table public.subscription_request_audit (
  id bigint generated always as identity primary key,
  subscription_request_id uuid not null references public.subscription_requests (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  actor_user_id uuid references public.users (id) on delete set null,
  event_type text not null check (
    event_type in (
      'submitted',
      'resubmitted',
      'payment_approved',
      'payment_rejected',
      'access_granted',
      'access_revoked',
      'access_updated'
    )
  ),
  old_values jsonb,
  new_values jsonb not null,
  created_at timestamptz not null default now()
);

create index subscription_request_audit_request_idx
  on public.subscription_request_audit (subscription_request_id, created_at desc);

alter table public.subscription_request_audit enable row level security;
revoke all on table public.subscription_request_audit from anon, authenticated;

create function public.audit_subscription_request_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  resolved_event text;
  old_snapshot jsonb;
begin
  if tg_op = 'INSERT' then
    resolved_event := case
      when new.resubmission_of is not null then 'resubmitted'
      when new.status = 'approved' then 'access_granted'
      else 'submitted'
    end;
  else
    old_snapshot := jsonb_build_object(
      'status', old.status,
      'plan_code', old.plan_code,
      'plan_name', old.plan_name,
      'stream', old.stream,
      'amount_etb', old.amount_etb,
      'payment_method', old.payment_method,
      'transaction_reference', old.transaction_reference,
      'expires_at', old.expires_at,
      'admin_note', old.admin_note
    );
    if old.status is distinct from new.status then
      resolved_event := case
        when new.status = 'approved' and new.transaction_reference like 'ADMIN-%' then 'access_granted'
        when new.status = 'approved' then 'payment_approved'
        when new.status = 'rejected' and old.status = 'approved' then 'access_revoked'
        when new.status = 'rejected' then 'payment_rejected'
        else 'access_updated'
      end;
    elsif row(
      old.plan_code, old.plan_name, old.stream, old.amount_etb,
      old.payment_method, old.transaction_reference, old.expires_at, old.admin_note
    ) is distinct from row(
      new.plan_code, new.plan_name, new.stream, new.amount_etb,
      new.payment_method, new.transaction_reference, new.expires_at, new.admin_note
    ) then
      resolved_event := 'access_updated';
    else
      return new;
    end if;
  end if;

  insert into public.subscription_request_audit (
    subscription_request_id, user_id, actor_user_id, event_type, old_values, new_values
  ) values (
    new.id,
    new.user_id,
    coalesce(new.reviewed_by, auth.uid(), new.user_id),
    resolved_event,
    old_snapshot,
    jsonb_build_object(
      'status', new.status,
      'plan_code', new.plan_code,
      'plan_name', new.plan_name,
      'stream', new.stream,
      'amount_etb', new.amount_etb,
      'payment_method', new.payment_method,
      'transaction_reference', new.transaction_reference,
      'expires_at', new.expires_at,
      'admin_note', new.admin_note,
      'resubmission_of', new.resubmission_of
    )
  );
  return new;
end;
$$;

create trigger subscription_requests_audit_changes
  after insert or update on public.subscription_requests
  for each row execute function public.audit_subscription_request_change();

create function public.issue_payment_receipt()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  sequence_number bigint;
begin
  if new.status <> 'approved'
    or new.transaction_reference like 'ADMIN-%'
    or (tg_op = 'UPDATE' and old.status = 'approved') then
    return new;
  end if;

  sequence_number := nextval('public.payment_receipt_number_seq');
  insert into public.payment_receipts (
    subscription_request_id,
    user_id,
    receipt_number,
    plan_name,
    stream,
    amount_etb,
    payment_method,
    transaction_reference,
    issued_at,
    expires_at
  ) values (
    new.id,
    new.user_id,
    'EUEE-' || to_char(clock_timestamp() at time zone 'UTC', 'YYYY') || '-' || lpad(sequence_number::text, 6, '0'),
    new.plan_name,
    new.stream,
    new.amount_etb,
    new.payment_method,
    new.transaction_reference,
    coalesce(new.reviewed_at, now()),
    new.expires_at
  )
  on conflict (subscription_request_id) do nothing;
  return new;
end;
$$;

create trigger subscription_requests_issue_receipt
  after insert or update of status on public.subscription_requests
  for each row execute function public.issue_payment_receipt();

revoke all on function public.audit_subscription_request_change() from public;
revoke all on function public.issue_payment_receipt() from public;

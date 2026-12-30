-- Stream-scoped subscriptions: allows students to subscribe to Natural Science,
-- Social Science, or Both Streams independently.

alter table public.subscription_requests
  add column if not exists stream text not null default 'both'
  check (stream in ('natural-science', 'social-science', 'both'));

create index if not exists subscription_requests_user_stream_idx
  on public.subscription_requests (user_id, stream, status, expires_at desc);

grant select (stream) on public.subscription_requests to authenticated;
grant insert (stream) on public.subscription_requests to authenticated;

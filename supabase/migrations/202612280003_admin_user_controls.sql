alter table public.users
  add column is_suspended boolean not null default false;

create function public.is_current_user_active()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
      from public.users u
     where u.id = (select auth.uid())
       and u.is_suspended = false
  );
$$;

revoke all on function public.is_current_user_active() from public;
grant execute on function public.is_current_user_active() to authenticated;

drop policy users_read_self on public.users;
create policy users_read_self on public.users
  for select to authenticated
  using (id = (select auth.uid()) and public.is_current_user_active());

drop policy users_update_self on public.users;
create policy users_update_self on public.users
  for update to authenticated
  using (id = (select auth.uid()) and public.is_current_user_active())
  with check (id = (select auth.uid()) and public.is_current_user_active());

drop policy attempts_read_self on public.exam_attempts;
create policy attempts_read_self on public.exam_attempts
  for select to authenticated
  using (user_id = (select auth.uid()) and public.is_current_user_active());

drop policy attempts_insert_self on public.exam_attempts;
create policy attempts_insert_self on public.exam_attempts
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_current_user_active());

drop policy attempts_update_self on public.exam_attempts;
create policy attempts_update_self on public.exam_attempts
  for update to authenticated
  using (user_id = (select auth.uid()) and status = 'in_progress' and public.is_current_user_active())
  with check (user_id = (select auth.uid()) and public.is_current_user_active());

drop policy attempts_delete_self on public.exam_attempts;
create policy attempts_delete_self on public.exam_attempts
  for delete to authenticated
  using (user_id = (select auth.uid()) and public.is_current_user_active());

drop policy answers_read_self on public.attempt_answers;
create policy answers_read_self on public.attempt_answers
  for select to authenticated
  using (user_id = (select auth.uid()) and public.is_current_user_active());

drop policy answers_insert_self on public.attempt_answers;
create policy answers_insert_self on public.attempt_answers
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.is_current_user_active()
    and exists (
      select 1 from public.exam_attempts a
       where a.id = attempt_id
         and a.user_id = (select auth.uid())
         and a.status = 'in_progress'
    )
  );

drop policy answers_update_self on public.attempt_answers;
create policy answers_update_self on public.attempt_answers
  for update to authenticated
  using (
    user_id = (select auth.uid())
    and public.is_current_user_active()
    and exists (
      select 1 from public.exam_attempts a
       where a.id = attempt_id
         and a.user_id = (select auth.uid())
         and a.status = 'in_progress'
    )
  )
  with check (
    user_id = (select auth.uid())
    and public.is_current_user_active()
    and exists (
      select 1 from public.exam_attempts a
       where a.id = attempt_id
         and a.user_id = (select auth.uid())
         and a.status = 'in_progress'
    )
  );

drop policy bookmarks_read_self on public.bookmarks;
create policy bookmarks_read_self on public.bookmarks
  for select to authenticated
  using (user_id = (select auth.uid()) and public.is_current_user_active());

drop policy bookmarks_insert_self on public.bookmarks;
create policy bookmarks_insert_self on public.bookmarks
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_current_user_active());

drop policy bookmarks_delete_self on public.bookmarks;
create policy bookmarks_delete_self on public.bookmarks
  for delete to authenticated
  using (user_id = (select auth.uid()) and public.is_current_user_active());

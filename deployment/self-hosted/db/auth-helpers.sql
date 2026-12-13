-- Standalone GoTrue owns auth.users and auth.sessions. PostgREST supplies these claims.
create or replace function auth.jwt() returns jsonb language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create or replace function auth.uid() returns uuid language sql stable set search_path = '' as $$
  select (auth.jwt()->>'sub')::uuid
$$;
revoke all on function auth.jwt(), auth.uid() from public;
grant usage on schema auth to authenticated;
grant execute on function auth.jwt(), auth.uid() to authenticated;

-- Request helpers normally supplied by the Supabase database platform.
create or replace function auth.jwt() returns jsonb language sql stable set search_path='' as $$
  select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
$$;
create or replace function auth.uid() returns uuid language sql stable set search_path='' as $$
  select (auth.jwt()->>'sub')::uuid
$$;

-- Move RLS helper functions out of the PostgREST-exposed public schema so they
-- can't be called as /rest/v1/rpc/*. Policies still use them.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

create or replace function private.is_allowlisted()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.allowed_emails
    where email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

create or replace function private.my_profile_ids()
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select p.id from public.profiles p
  where p.auth_user_id = auth.uid()
    and p.mode = 'personal'
    and private.is_allowlisted();
$$;

revoke execute on function private.is_allowlisted() from public, anon;
revoke execute on function private.my_profile_ids() from public, anon;
grant execute on function private.is_allowlisted() to authenticated, service_role;
grant execute on function private.my_profile_ids() to authenticated, service_role;

-- Repoint policies.
drop policy profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id in (select private.my_profile_ids()));

do $$
declare
  t text;
begin
  foreach t in array array[
    'resumes', 'stories', 'facts', 'jobs', 'research_briefs', 'questions',
    'fit_gaps', 'sessions', 'turns', 'grades', 'competency_scores'
  ]
  loop
    execute format('drop policy %1$s_owner_all on public.%1$I', t);
    execute format(
      'create policy %1$s_owner_all on public.%1$I for all to authenticated
         using (profile_id in (select private.my_profile_ids()))
         with check (profile_id in (select private.my_profile_ids()))',
      t
    );
  end loop;
end;
$$;

drop function public.my_profile_ids();
drop function public.is_allowlisted();

-- The trigger function needs no API exposure. consume_demo_quota,
-- add_demo_spend and cleanup_demo_data stay in public so the server can call
-- them via rpc(); they are executable by service_role only.
alter function public.handle_new_auth_user() set schema private;

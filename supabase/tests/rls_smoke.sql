-- RLS smoke test. Runs in a transaction and rolls back, so it leaves no data.
-- Run against a dev/branch database (Supabase SQL editor, psql, or the MCP execute_sql tool).
-- Expected results:
--   A sees resumes        | A resume
--   A sees profiles       | 1
--   stranger sees resumes | 0
--   stranger has profile  | 0
--   anon resumes          | permission denied
--   A writes demo row     | blocked: 42501
--   A reads llm_traces    | permission denied
-- Phase 1 turns this into an automated integration test.

begin;
insert into public.allowed_emails(email) values ('owner-a@test.local'),('owner-b@test.local');
insert into auth.users(id, email, aud, role, instance_id) values
 ('00000000-0000-0000-0000-00000000000a','owner-a@test.local','authenticated','authenticated','00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-0000-0000-00000000000b','owner-b@test.local','authenticated','authenticated','00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-0000-0000-00000000000c','stranger@test.local','authenticated','authenticated','00000000-0000-0000-0000-000000000000');
insert into public.profiles(id, mode) values ('11111111-1111-1111-1111-111111111111','demo');
insert into public.resumes(profile_id, raw_text) select id, 'A resume' from public.profiles where auth_user_id='00000000-0000-0000-0000-00000000000a';
insert into public.resumes(profile_id, raw_text) select id, 'B resume' from public.profiles where auth_user_id='00000000-0000-0000-0000-00000000000b';
insert into public.resumes(profile_id, raw_text) values ('11111111-1111-1111-1111-111111111111','demo resume');
create temp table results(check_name text, value text);
grant all on results to authenticated, anon;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000000000a","email":"owner-a@test.local","role":"authenticated"}', true);
insert into results select 'A sees resumes', string_agg(raw_text, ',') from public.resumes;
insert into results select 'A sees profiles', count(*)::text from public.profiles;

select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000000000c","email":"stranger@test.local","role":"authenticated"}', true);
insert into results select 'stranger sees resumes', count(*)::text from public.resumes;
insert into results select 'stranger has profile', count(*)::text from public.profiles;

reset role;
set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}', true);
do $$ begin
  perform count(*) from public.resumes;
  insert into results values ('anon resumes', 'READABLE');
exception when insufficient_privilege then
  insert into results values ('anon resumes', 'permission denied');
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000000000a","email":"owner-a@test.local","role":"authenticated"}', true);
do $$ begin
  insert into public.resumes(profile_id, raw_text, is_current) values ('11111111-1111-1111-1111-111111111111','hijack', false);
  insert into results values ('A writes demo row', 'ALLOWED');
exception when others then
  insert into results values ('A writes demo row', 'blocked: ' || sqlstate);
end $$;
do $$ begin
  perform * from public.llm_traces;
  insert into results values ('A reads llm_traces', 'READABLE');
exception when insufficient_privilege then
  insert into results values ('A reads llm_traces', 'permission denied');
end $$;
reset role;
select * from results;
rollback;

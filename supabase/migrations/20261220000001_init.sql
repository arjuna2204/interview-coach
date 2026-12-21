-- Interview Coach: initial schema.
--
-- Ownership model (see DECISIONS.md, D-004):
--   * Every data row carries profile_id -> profiles(id).
--   * Personal profiles are tied to an allowlisted auth user. RLS lets that user
--     read and write only rows whose profile_id is theirs.
--   * Demo profiles have no auth user. RLS never exposes them; the server reaches
--     them with the service-role key, scoped by a signed demo-session cookie.
--   * Deleting a profile cascades to all its rows (used by the 24h demo cleanup).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Allowlist and profiles
-- ---------------------------------------------------------------------------

create table public.allowed_emails (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  mode text not null check (mode in ('personal', 'demo')),
  auth_user_id uuid unique references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint profiles_mode_owner check (
    (mode = 'personal' and auth_user_id is not null)
    or (mode = 'demo' and auth_user_id is null)
  )
);

-- True when the signed-in user's email is on the allowlist.
create or replace function public.is_allowlisted()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.allowed_emails
    where email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- Profile ids the current request may touch. Empty for anon and for
-- signed-in users who are not allowlisted.
create or replace function public.my_profile_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.profiles p
  where p.auth_user_id = auth.uid()
    and p.mode = 'personal'
    and public.is_allowlisted();
$$;

-- New auth users get a personal profile only if allowlisted.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.allowed_emails where email = lower(new.email)) then
    insert into public.profiles (mode, auth_user_id) values ('personal', new.id)
    on conflict (auth_user_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- Core data
-- ---------------------------------------------------------------------------

create table public.resumes (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  raw_text text not null,
  parsed_json jsonb,
  version int not null default 1,
  is_current boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index resumes_one_current on public.resumes (profile_id) where is_current;

create table public.stories (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  situation text,
  task text,
  action text,
  result text,
  metrics text[] not null default '{}',
  competencies text[] not null default '{}',
  source text not null check (source in ('resume', 'user')),
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.facts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  statement text not null,
  source_ref text,
  resume_id uuid references public.resumes (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  company text,
  title text,
  jd_raw text not null,
  jd_parsed_json jsonb,
  interview_type text,
  interview_date date,
  created_at timestamptz not null default now()
);

create table public.research_briefs (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  company text not null,
  brief_json jsonb not null,
  sources_json jsonb not null default '[]',
  fetched_at timestamptz not null default now()
);

-- Shared per-company research cache (7-day TTL enforced in code). Server only.
create table public.company_research_cache (
  company_key text primary key,
  brief_json jsonb not null,
  sources_json jsonb not null default '[]',
  fetched_at timestamptz not null default now()
);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  job_id uuid references public.jobs (id) on delete cascade,
  category text not null check (category in ('behavioral', 'technical', 'case', 'why_us')),
  competency text,
  difficulty int not null check (difficulty between 1 and 3),
  text text not null,
  rationale text,
  source text not null default 'generated',
  created_at timestamptz not null default now()
);

create table public.fit_gaps (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  requirement text not null,
  label text not null check (label in ('meets', 'partial', 'gap')),
  evidence text,
  evidence_fact_ids uuid[] not null default '{}',
  best_story_id uuid references public.stories (id) on delete set null,
  risk_note text,
  created_at timestamptz not null default now()
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  job_id uuid references public.jobs (id) on delete set null,
  mode text not null check (mode in ('personal', 'demo')),
  interview_type text,
  persona text,
  state jsonb not null default '{}',
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  usd_cost numeric(10, 6) not null default 0
);

create table public.turns (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  idx int not null,
  role text not null check (role in ('interviewer', 'candidate')),
  text text not null,
  question_id uuid references public.questions (id) on delete set null,
  is_followup boolean not null default false,
  duration_ms int,
  created_at timestamptz not null default now(),
  unique (session_id, idx)
);

create table public.grades (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  turn_id uuid not null references public.turns (id) on delete cascade,
  rubric_version text not null,
  prompt_version text not null,
  scores_json jsonb not null,
  overall int not null check (overall between 1 and 5),
  main_fix text not null,
  rewrite text,
  rewrite_placeholders jsonb not null default '[]',
  grader_model text not null,
  created_at timestamptz not null default now()
);

create table public.competency_scores (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  competency text not null,
  rolling_score numeric(4, 2) not null,
  n_observations int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (profile_id, competency)
);

-- ---------------------------------------------------------------------------
-- Operations: traces, demo quota, spend cap. Server (service role) only.
-- ---------------------------------------------------------------------------

create table public.llm_traces (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles (id) on delete set null,
  session_id uuid references public.sessions (id) on delete set null,
  mode text not null check (mode in ('personal', 'demo', 'eval', 'system')),
  call_type text not null,
  prompt_version text not null,
  model text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cache_read_tokens int not null default 0,
  cache_write_tokens int not null default 0,
  latency_ms int not null,
  usd_cost numeric(10, 6) not null default 0,
  success boolean not null,
  error text,
  created_at timestamptz not null default now()
);
create index llm_traces_created_at on public.llm_traces (created_at desc);

create table public.demo_quota (
  ip_hash text not null,
  day date not null,
  sessions_used int not null default 0,
  primary key (ip_hash, day)
);

create table public.demo_daily_spend (
  day date primary key,
  usd_spent numeric(10, 6) not null default 0
);

create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.app_settings (key, value) values
  ('demo_daily_cap_usd', '2'::jsonb),
  ('demo_sessions_per_ip_per_day', '3'::jsonb),
  ('demo_max_questions_per_session', '3'::jsonb);

-- Atomically take one demo session from an IP's daily allowance.
create or replace function public.consume_demo_quota(p_ip_hash text, p_limit int)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  used int;
begin
  insert into public.demo_quota (ip_hash, day, sessions_used)
  values (p_ip_hash, (now() at time zone 'utc')::date, 1)
  on conflict (ip_hash, day)
    do update set sessions_used = public.demo_quota.sessions_used + 1
    where public.demo_quota.sessions_used < p_limit
  returning sessions_used into used;
  return used is not null;
end;
$$;

-- Add demo spend for today; returns the new total.
create or replace function public.add_demo_spend(p_usd numeric)
returns numeric
language sql
security definer
set search_path = ''
as $$
  insert into public.demo_daily_spend (day, usd_spent)
  values ((now() at time zone 'utc')::date, p_usd)
  on conflict (day) do update
    set usd_spent = public.demo_daily_spend.usd_spent + excluded.usd_spent
  returning usd_spent;
$$;

-- Delete demo profiles (and, by cascade, all their rows) older than the cutoff.
create or replace function public.cleanup_demo_data(p_older_than interval default interval '24 hours')
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int;
begin
  delete from public.profiles
  where mode = 'demo' and created_at < now() - p_older_than;
  get diagnostics n = row_count;
  delete from public.demo_quota where day < (now() at time zone 'utc')::date - 7;
  return n;
end;
$$;

revoke execute on function public.consume_demo_quota(text, int) from public, anon, authenticated;
revoke execute on function public.add_demo_spend(numeric) from public, anon, authenticated;
revoke execute on function public.cleanup_demo_data(interval) from public, anon, authenticated;
revoke execute on function public.handle_new_auth_user() from public, anon, authenticated;
grant execute on function public.consume_demo_quota(text, int) to service_role;
grant execute on function public.add_demo_spend(numeric) to service_role;
grant execute on function public.cleanup_demo_data(interval) to service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.allowed_emails enable row level security;
alter table public.profiles enable row level security;
alter table public.resumes enable row level security;
alter table public.stories enable row level security;
alter table public.facts enable row level security;
alter table public.jobs enable row level security;
alter table public.research_briefs enable row level security;
alter table public.company_research_cache enable row level security;
alter table public.questions enable row level security;
alter table public.fit_gaps enable row level security;
alter table public.sessions enable row level security;
alter table public.turns enable row level security;
alter table public.grades enable row level security;
alter table public.competency_scores enable row level security;
alter table public.llm_traces enable row level security;
alter table public.demo_quota enable row level security;
alter table public.demo_daily_spend enable row level security;
alter table public.app_settings enable row level security;

-- Server-only tables (allowed_emails, company_research_cache, llm_traces,
-- demo_quota, demo_daily_spend, app_settings): RLS on, no policies, so only
-- the service role can reach them. Revoke table grants as a second layer.
revoke all on public.allowed_emails, public.company_research_cache, public.llm_traces,
  public.demo_quota, public.demo_daily_spend, public.app_settings
  from anon, authenticated;

-- Profiles: owner may read own profile. Creation happens via trigger only.
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id in (select public.my_profile_ids()));

-- Owner-scoped tables: full CRUD on own rows, nothing else.
do $$
declare
  t text;
begin
  foreach t in array array[
    'resumes', 'stories', 'facts', 'jobs', 'research_briefs', 'questions',
    'fit_gaps', 'sessions', 'turns', 'grades', 'competency_scores'
  ]
  loop
    execute format(
      'create policy %1$s_owner_all on public.%1$I for all to authenticated
         using (profile_id in (select public.my_profile_ids()))
         with check (profile_id in (select public.my_profile_ids()))',
      t
    );
    execute format('revoke all on public.%I from anon', t);
  end loop;
end;
$$;

-- Helpful indexes for RLS filters.
create index resumes_profile on public.resumes (profile_id);
create index stories_profile on public.stories (profile_id);
create index facts_profile on public.facts (profile_id);
create index jobs_profile on public.jobs (profile_id);
create index research_briefs_job on public.research_briefs (job_id);
create index questions_job on public.questions (job_id);
create index fit_gaps_job on public.fit_gaps (job_id);
create index sessions_profile on public.sessions (profile_id);
create index turns_session on public.turns (session_id);
create index grades_turn on public.grades (turn_id);
create index llm_traces_session on public.llm_traces (session_id);

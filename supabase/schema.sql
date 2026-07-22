-- ============================================================================
-- FitDoc: Adaptive Gym Tracker & Planner
-- Supabase / PostgreSQL Schema (DDL) + Row Level Security
-- Run this in: Supabase Dashboard > SQL Editor > New query
-- ============================================================================

create extension if not exists "pgcrypto"; -- for gen_random_uuid()

-- ----------------------------------------------------------------------------
-- ENUM TYPES
-- ----------------------------------------------------------------------------
create type target_physique_enum as enum ('bulking', 'cutting', 'recomp');
create type muscle_group_enum   as enum ('Push', 'Pull', 'Legs', 'Core');
create type equipment_enum      as enum ('Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight');
create type split_type_enum     as enum (
  'Upper Push', 'Upper Pull', 'Legs', 'FullBody',
  'Quick Light', 'Push Accent', 'Pull Accent', 'Upper Focus'
);

-- ----------------------------------------------------------------------------
-- 1. users_profile
-- One row per authenticated user. user_id links 1:1 to auth.users.
-- ----------------------------------------------------------------------------
create table public.users_profile (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null unique references auth.users(id) on delete cascade,
  name              text not null,
  target_physique   target_physique_enum not null default 'recomp',
  target_weight     numeric(5,2),
  current_weight    numeric(5,2),
  created_at        timestamptz not null default now()
);

comment on table public.users_profile is 'Profile & body-composition goals for the logged-in doctor/user.';

-- ----------------------------------------------------------------------------
-- 2. exercises
-- Global exercise library. Read-only for regular users, seeded/managed by admin.
-- ----------------------------------------------------------------------------
create table public.exercises (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,
  muscle_group       muscle_group_enum not null,
  default_equipment  equipment_enum not null,
  created_at         timestamptz not null default now()
);

comment on table public.exercises is 'Global exercise catalog shared by all users.';

-- ----------------------------------------------------------------------------
-- 3. weekly_plans
-- One record per week the user plans out. Captures capacity & fatigue input.
-- ----------------------------------------------------------------------------
create table public.weekly_plans (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null references auth.users(id) on delete cascade,
  start_date               date not null,
  available_days_count     smallint not null check (available_days_count between 3 and 5),
  fatigue_level            smallint not null check (fatigue_level between 1 and 5), -- 1 = fresh, 5 = exhausted (on-call week)
  ai_recommendation_notes  text,
  created_at               timestamptz not null default now()
);

comment on table public.weekly_plans is 'Weekly capacity/fatigue input used by the Adaptive Engine to build the split.';

-- ----------------------------------------------------------------------------
-- 4. workout_sessions
-- A single planned/logged training day, generated from a weekly_plan.
-- ----------------------------------------------------------------------------
create table public.workout_sessions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  weekly_plan_id   uuid references public.weekly_plans(id) on delete set null,
  date             date not null,
  split_type       split_type_enum not null,
  completed        boolean not null default false,
  created_at       timestamptz not null default now()
);

comment on table public.workout_sessions is 'One row per training day. split_type may be rewritten by Quick Swap (-> Quick Light) or shifted in date by Adaptive Shift.';

-- ----------------------------------------------------------------------------
-- 5. workout_logs
-- Set-by-set record. No user_id column directly - ownership derives from
-- workout_sessions via session_id (see RLS policies below).
-- ----------------------------------------------------------------------------
create table public.workout_logs (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid not null references public.workout_sessions(id) on delete cascade,
  exercise_id    uuid not null references public.exercises(id) on delete restrict,
  set_number     smallint not null check (set_number > 0),
  weight_kg      numeric(6,2) not null check (weight_kg >= 0),
  reps           smallint not null check (reps >= 0),
  rpe            numeric(3,1) check (rpe between 1 and 10),
  created_at     timestamptz not null default now()
);

comment on table public.workout_logs is 'Individual set log: weight, reps, RPE. Powers progressive-overload / Last Performance display.';

-- ----------------------------------------------------------------------------
-- INDEXES
-- ----------------------------------------------------------------------------
create index idx_weekly_plans_user_id       on public.weekly_plans(user_id);
create index idx_workout_sessions_user_id   on public.workout_sessions(user_id);
create index idx_workout_sessions_plan_id   on public.workout_sessions(weekly_plan_id);
create index idx_workout_sessions_date      on public.workout_sessions(date);
create index idx_workout_logs_session_id    on public.workout_logs(session_id);
create index idx_workout_logs_exercise_id   on public.workout_logs(exercise_id);

-- Speeds up "last performance for this exercise" lookups (progressive overload)
create index idx_workout_logs_exercise_created
  on public.workout_logs(exercise_id, created_at desc);

-- ----------------------------------------------------------------------------
-- ROW LEVEL SECURITY
-- ----------------------------------------------------------------------------
alter table public.users_profile      enable row level security;
alter table public.exercises          enable row level security;
alter table public.weekly_plans       enable row level security;
alter table public.workout_sessions   enable row level security;
alter table public.workout_logs       enable row level security;

-- users_profile: strictly own row only
create policy "users_profile_select_own" on public.users_profile
  for select using (auth.uid() = user_id);
create policy "users_profile_insert_own" on public.users_profile
  for insert with check (auth.uid() = user_id);
create policy "users_profile_update_own" on public.users_profile
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "users_profile_delete_own" on public.users_profile
  for delete using (auth.uid() = user_id);

-- exercises: shared read-only catalog for any authenticated user
create policy "exercises_select_authenticated" on public.exercises
  for select using (auth.role() = 'authenticated');
-- No insert/update/delete policy -> only accessible via service_role (admin/seed scripts)

-- weekly_plans: strictly own rows
create policy "weekly_plans_select_own" on public.weekly_plans
  for select using (auth.uid() = user_id);
create policy "weekly_plans_insert_own" on public.weekly_plans
  for insert with check (auth.uid() = user_id);
create policy "weekly_plans_update_own" on public.weekly_plans
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "weekly_plans_delete_own" on public.weekly_plans
  for delete using (auth.uid() = user_id);

-- workout_sessions: strictly own rows
create policy "workout_sessions_select_own" on public.workout_sessions
  for select using (auth.uid() = user_id);
create policy "workout_sessions_insert_own" on public.workout_sessions
  for insert with check (auth.uid() = user_id);
create policy "workout_sessions_update_own" on public.workout_sessions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "workout_sessions_delete_own" on public.workout_sessions
  for delete using (auth.uid() = user_id);

-- workout_logs: ownership derived through the parent session
create policy "workout_logs_select_own" on public.workout_logs
  for select using (
    exists (
      select 1 from public.workout_sessions s
      where s.id = workout_logs.session_id and s.user_id = auth.uid()
    )
  );
create policy "workout_logs_insert_own" on public.workout_logs
  for insert with check (
    exists (
      select 1 from public.workout_sessions s
      where s.id = workout_logs.session_id and s.user_id = auth.uid()
    )
  );
create policy "workout_logs_update_own" on public.workout_logs
  for update using (
    exists (
      select 1 from public.workout_sessions s
      where s.id = workout_logs.session_id and s.user_id = auth.uid()
    )
  );
create policy "workout_logs_delete_own" on public.workout_logs
  for delete using (
    exists (
      select 1 from public.workout_sessions s
      where s.id = workout_logs.session_id and s.user_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- SEED DATA (starter exercise catalog)
-- ----------------------------------------------------------------------------
insert into public.exercises (name, muscle_group, default_equipment) values
  ('Barbell Bench Press',        'Push', 'Barbell'),
  ('Overhead Press',             'Push', 'Barbell'),
  ('Incline Dumbbell Press',     'Push', 'Dumbbell'),
  ('Cable Tricep Pushdown',      'Push', 'Cable'),
  ('Dumbbell Lateral Raise',     'Push', 'Dumbbell'),
  ('Barbell Row',                'Pull', 'Barbell'),
  ('Lat Pulldown',               'Pull', 'Cable'),
  ('Pull Up',                    'Pull', 'Bodyweight'),
  ('Seated Cable Row',           'Pull', 'Cable'),
  ('Dumbbell Bicep Curl',        'Pull', 'Dumbbell'),
  ('Barbell Back Squat',         'Legs', 'Barbell'),
  ('Romanian Deadlift',          'Legs', 'Barbell'),
  ('Leg Press',                  'Legs', 'Machine'),
  ('Walking Lunge',              'Legs', 'Dumbbell'),
  ('Seated Calf Raise',          'Legs', 'Machine'),
  ('Hanging Leg Raise',          'Core', 'Bodyweight'),
  ('Cable Crunch',               'Core', 'Cable'),
  ('Plank',                      'Core', 'Bodyweight');

-- ----------------------------------------------------------------------------
-- OPTIONAL: auto-create a users_profile row when a new auth user signs up
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.users_profile (user_id, name)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Extensions
create extension if not exists "uuid-ossp";

-- ─── updated_at function ──────────────────────────────────────────────────────

create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ─── Users ────────────────────────────────────────────────────────────────────

create table users (
  id                    uuid        primary key default uuid_generate_v4(),
  strava_athlete_id     text        unique not null,
  strava_access_token   text        not null,
  strava_refresh_token  text        not null,
  token_expires_at      timestamptz not null,
  first_name            varchar(255) not null,
  last_name             varchar(255) not null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create trigger users_updated_at
  before update on users
  for each row execute function set_updated_at();

-- ─── Races ────────────────────────────────────────────────────────────────────

create type race_distance as enum (
  '800m', '1600m', '5k', '8k', '10k',
  'half_marathon', 'marathon', 'ultra', 'custom'
);

create type race_goal_type as enum (
  'finish', 'time_goal', 'personal_best'
);

create table races (
  id                  uuid          primary key default uuid_generate_v4(),
  user_id             uuid          not null references users(id) on delete cascade,
  race_name           text          not null,
  distance_type       race_distance not null,
  distance_meters     numeric(10,2),                   -- populated for 'custom'
  race_date           date          not null,
  goal_type           race_goal_type not null,
  goal_time_seconds   int,                             -- null for 'finish'
  actual_time_seconds int,                             -- filled in post-race
  is_completed        boolean       not null default false,
  is_goal_achieved    boolean       not null default false,
  is_primary_target   boolean       not null default false,
  is_deleted          boolean       not null default false,  -- soft delete
  created_at          timestamptz   not null default now(),
  updated_at          timestamptz   not null default now()
);

-- Only one active primary target race per user at a time
create unique index races_one_primary_per_user
  on races (user_id)
  where is_primary_target = true
    and is_completed = false
    and is_deleted = false;

create index races_user_date on races (user_id, race_date)
  where is_deleted = false;

create trigger races_updated_at
  before update on races
  for each row execute function set_updated_at();

-- ─── Training plans ───────────────────────────────────────────────────────────

create type plan_type as enum (
  'race_specific',     -- anchored to a target race date
  'base_building',     -- no race, building aerobic base
  'speed_development'  -- no race, improving pace / VO2max
);

create type plan_status as enum (
  'active', 'completed', 'abandoned', 'draft'
);

create table training_plans (
  id                        uuid        primary key default uuid_generate_v4(),
  user_id                   uuid        not null references users(id) on delete cascade,
  target_race_id            uuid        references races(id) on delete set null,
  plan_name                 text        not null,
  plan_type                 plan_type   not null,
  -- 1–100 score derived from recent training volume and pace
  fitness_level_at_creation int         not null check (fitness_level_at_creation between 1 and 100),
  start_date                date        not null,
  end_date                  date        not null,
  total_weeks               int         not null,
  status                    plan_status not null default 'active',
  -- Structured form inputs: days/week, current mileage, injury history, etc.
  user_form_data            jsonb       not null default '{}',
  -- Open-ended text box passed verbatim to the LLM
  user_text_input           text,
  -- LLM chain-of-thought, stored separately for debugging and tweaking
  llm_reasoning             text,
  -- Increments on every regeneration; old versions are retained
  plan_version              int         not null default 1,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

-- Only one active plan per user at a time
create unique index one_active_plan_per_user
  on training_plans (user_id)
  where status = 'active';

create index plans_user_status on training_plans (user_id, status);

create trigger training_plans_updated_at
  before update on training_plans
  for each row execute function set_updated_at();

-- ─── Planned workouts (calendar rows) ────────────────────────────────────────

create type workout_type as enum (
  'easy_run', 'long_run', 'tempo_run', 'intervals',
  'recovery_run', 'cross_training', 'rest_day'
);

create type effort_level as enum (
  'very_easy', 'easy', 'moderate', 'hard', 'very_hard', 'max'
);

create type completion_status as enum (
  'pending', 'completed', 'skipped', 'modified'
);

create type time_of_run as enum (
  'morning', 'evening'
);

-- ─── Strava activities ────────────────────────────────────────────────────────

create table strava_activities (
  id                      uuid        primary key default uuid_generate_v4(),
  user_id                 uuid        not null references users(id) on delete cascade,
  strava_activity_id      text        unique not null,
  activity_type           text        not null,
  distance_meters         numeric(10,2),
  duration_seconds        int,
  elevation_gain          numeric(8,2),
  avg_heart_rate          numeric(5,2),
  max_heart_rate          numeric(5,2),
  avg_pace_seconds_per_km numeric(8,2),
  avg_cadence             numeric(5,2),
  avg_watts               numeric(7,2),
  lap_data                jsonb,
  segment_efforts         jsonb,
  started_at              timestamptz not null,
  synced_at               timestamptz not null default now()
);

create table planned_workouts (
  id                       uuid              primary key default uuid_generate_v4(),
  training_plan_id         uuid              not null references training_plans(id) on delete cascade,
  user_id                  uuid              not null references users(id) on delete cascade,
  scheduled_date           date              not null,
  workout_type             workout_type      not null,
  effort_level             effort_level      not null,
  title                    text              not null,
  target_distance_meters   numeric(10,2),
  target_duration_seconds  int,
  -- Preferred time of day; nullable since not every workout has a preference
  time_of_run              time_of_run,
  -- Human-readable description of the workout
  description              text,
  -- Structured intervals e.g. [{reps:6, distance_m:400, rest_seconds:90, effort:"hard"}]
  structured_intervals     jsonb,
  -- Key sessions (long run, race-pace workout) shown prominently on the calendar
  is_key_session           boolean           not null default false,
  completion_status        completion_status not null default 'pending',
  -- Set when a Strava activity is matched to this planned workout
  strava_activity_id       uuid              references strava_activities(id) on delete set null,
  completion_notes         text,
  created_at               timestamptz       not null default now(),
  updated_at               timestamptz       not null default now()
);

create index workouts_plan_date on planned_workouts (training_plan_id, scheduled_date);
create index workouts_user_date on planned_workouts (user_id, scheduled_date);
create index workouts_unmatched on planned_workouts (user_id, scheduled_date)
  where completion_status = 'pending';

create trigger planned_workouts_updated_at
  before update on planned_workouts
  for each row execute function set_updated_at();


create index activities_user_started on strava_activities (user_id, started_at desc);
create index activities_user_type    on strava_activities (user_id, activity_type, started_at desc);

-- ─── Training weeks (precomputed aggregates) ──────────────────────────────────

create table training_weeks (
  id                      uuid        primary key default uuid_generate_v4(),
  user_id                 uuid        not null references users(id) on delete cascade,
  training_plan_id        uuid        references training_plans(id) on delete set null,
  week_start              date        not null,  -- always a Monday
  -- Planned (from training_plans) vs actual (from strava_activities)
  planned_distance_meters numeric(10,2),
  actual_distance_meters  numeric(10,2) not null default 0,
  total_duration_seconds  int           not null default 0,
  run_count               int           not null default 0,
  avg_pace_seconds_per_km numeric(8,2),
  weekly_load_score       numeric(8,2),
  monotony                numeric(6,4),          -- Andrew Coggan's monotony metric
  strain                  numeric(8,2),
  adherence_pct           numeric(5,2),          -- actual / planned × 100
  intensity_distribution  jsonb,                 -- {easy_pct, moderate_pct, hard_pct}
  computed_at             timestamptz   not null default now(),
  unique (user_id, week_start)
);

create index training_weeks_user_week on training_weeks (user_id, week_start desc);

-- ─── Athlete snapshots ────────────────────────────────────────────────────────

create table athlete_snapshots (
  id              uuid        primary key default uuid_generate_v4(),
  user_id         uuid        not null references users(id) on delete cascade,
  weight_kg       numeric(5,2),
  ftp_watts       numeric(7,2),
  vo2max_estimate numeric(5,2),
  fitness_scores  jsonb,
  -- 1–100 score derived from recent training
  fitness_level   int         check (fitness_level between 1 and 100),
  snapshot_at     timestamptz not null default now()
);

create index snapshots_user_time on athlete_snapshots (user_id, snapshot_at desc);

-- ─── LLM cache ────────────────────────────────────────────────────────────────

create type advice_type as enum (
  'training_plan',
  'plan_adjustment',
  'weekly_summary',
  'workout_recommendation',
  'race_readiness',
  'injury_risk'
);

create table llm_cache (
  id              uuid        primary key default uuid_generate_v4(),
  user_id         uuid        not null references users(id) on delete cascade,
  advice_type     advice_type not null,
  cache_key_hash  text        unique not null,
  input_snapshot  jsonb       not null,
  advice_text     text        not null,
  structured_data jsonb,                       -- parsed structured output if applicable
  generated_at    timestamptz not null default now(),
  expires_at      timestamptz not null,
  is_stale        boolean     not null default false
);

create index cache_user_type on llm_cache (user_id, advice_type);
create index cache_expiry    on llm_cache (expires_at) where is_stale = false;
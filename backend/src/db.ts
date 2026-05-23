import 'dotenv/config'
import { Kysely, PostgresDialect, ColumnType } from 'kysely'
import { Pool } from 'pg'

// ─── Reusable column type aliases ─────────────────────────────────────────────
//
// ColumnType<SelectType, InsertType, UpdateType>
//
// Generated<T>  = DB supplies the value on insert; you never write it manually.
// Timestamp     = Comes back as a Date from pg, but you can insert a string or Date.
// DateOnly      = Postgres `date` column — comes back as a string ("2025-01-20").
// Numeric       = Postgres `numeric` comes back as a string from pg driver; cast in app.

type Generated<T> = ColumnType<T, T | undefined, T>
type Timestamp    = ColumnType<Date, Date | string, Date | string>
type DateOnly     = ColumnType<string, string, string>
type Numeric      = ColumnType<string, number | string, number | string>

// ─── Enum types ───────────────────────────────────────────────────────────────

export type RaceDistance     = '800m' | '1600m' | '5k' | '8k' | '10k' | 'half_marathon' | 'marathon' | 'ultra' | 'custom'
export type RaceGoalType     = 'finish' | 'time_goal' | 'personal_best'
export type PlanType         = 'race_specific' | 'base_building' | 'speed_development'
export type PlanStatus       = 'active' | 'completed' | 'abandoned' | 'draft'
export type WorkoutType      = 'easy_run' | 'long_run' | 'tempo_run' | 'intervals' | 'recovery_run' | 'cross_training' | 'rest_day'
export type EffortLevel      = 'very_easy' | 'easy' | 'moderate' | 'hard' | 'very_hard' | 'max'
export type CompletionStatus = 'pending' | 'completed' | 'skipped' | 'modified'
export type TimeOfRun        = 'morning' | 'evening'
export type AdviceType       = 'training_plan' | 'plan_adjustment' | 'weekly_summary' | 'workout_recommendation' | 'race_readiness' | 'injury_risk'

// ─── JSON column shapes ───────────────────────────────────────────────────────
// These match what you store in jsonb columns. Typing them here means
// Kysely surfaces them as real types rather than `unknown` on query results.

export interface UserFormData {
  days_per_week:           number
  current_weekly_meters:   number
  longest_recent_run_m:    number
  years_running:           number
  has_heart_rate_monitor:  boolean
  cross_trains:            boolean
  injury_history?:         string[]
  recent_race?: {
    distance: string
    time_seconds: number
  }
}

export interface StructuredInterval {
  reps:          number
  distance_m?:   number
  duration_s?:   number
  rest_seconds:  number
  effort:        EffortLevel
}

export interface IntensityDistribution {
  easy_pct:     number
  moderate_pct: number
  hard_pct:     number
}

export interface FitnessScores {
  aerobic_base: number   // 0–100
  speed:        number
  endurance:    number
  consistency:  number
}

export interface LapData {
  lap_index:          number
  distance_m:         number
  duration_s:         number
  avg_pace_s_per_km:  number
  avg_hr?:            number
}

// ─── Table interfaces ─────────────────────────────────────────────────────────
// One interface per table. Column names match the SQL exactly.
// `Generated<T>` = has a DB default, optional on insert.

interface UsersTable {
  id:                   Generated<string>
  strava_athlete_id:    string
  strava_access_token:  string
  strava_refresh_token: string
  token_expires_at:     Timestamp
  first_name:           string
  last_name:            string
  created_at:           Generated<Timestamp>
  updated_at:           Generated<Timestamp>
}

interface RacesTable {
  id:                  Generated<string>
  user_id:             string
  race_name:           string
  distance_type:       RaceDistance
  distance_meters:     Numeric | null        // null unless distance_type = 'custom'
  race_date:           DateOnly
  goal_type:           RaceGoalType
  goal_time_seconds:   number | null         // null for 'finish'
  actual_time_seconds: number | null         // null until race is completed
  is_completed:        Generated<boolean>
  is_goal_achieved:    Generated<boolean>
  is_primary_target:   Generated<boolean>
  is_deleted:          Generated<boolean>
  created_at:          Generated<Timestamp>
  updated_at:          Generated<Timestamp>
}

interface TrainingPlansTable {
  id:                        Generated<string>
  user_id:                   string
  target_race_id:            string | null
  plan_name:                 string
  plan_type:                 PlanType
  fitness_level_at_creation: number           // 1–100, checked in DB
  start_date:                DateOnly
  end_date:                  DateOnly
  total_weeks:               number
  status:                    Generated<PlanStatus>
  user_form_data:            Generated<UserFormData>
  user_text_input:           string | null
  llm_reasoning:             string | null
  plan_version:              Generated<number>
  created_at:                Generated<Timestamp>
  updated_at:                Generated<Timestamp>
}

interface PlannedWorkoutsTable {
  id:                      Generated<string>
  training_plan_id:        string
  user_id:                 string
  scheduled_date:          DateOnly
  workout_type:            WorkoutType
  effort_level:            EffortLevel
  title:                   string
  target_distance_meters:  Numeric | null
  target_duration_seconds: number | null
  time_of_run:             TimeOfRun | null   // nullable — not every workout has a preference
  description:             string | null
  structured_intervals:    StructuredInterval[] | null
  is_key_session:          Generated<boolean>
  completion_status:       Generated<CompletionStatus>
  strava_activity_id:      string | null      // FK set when Strava activity is matched
  completion_notes:        string | null
  created_at:              Generated<Timestamp>
  updated_at:              Generated<Timestamp>
}

interface StravaActivitiesTable {
  id:                      Generated<string>
  user_id:                 string
  strava_activity_id:      string             // Strava's own ID, unique
  activity_type:           string
  distance_meters:         Numeric | null
  duration_seconds:        number | null
  elevation_gain:          Numeric | null
  avg_heart_rate:          Numeric | null
  max_heart_rate:          Numeric | null
  avg_pace_seconds_per_km: Numeric | null
  avg_cadence:             Numeric | null
  avg_watts:               Numeric | null
  lap_data:                LapData[] | null
  segment_efforts:         unknown | null     // raw Strava JSON, shape varies
  started_at:              Timestamp
  synced_at:               Generated<Timestamp>
}

interface TrainingWeeksTable {
  id:                      Generated<string>
  user_id:                 string
  training_plan_id:        string | null
  week_start:              DateOnly           // always a Monday
  planned_distance_meters: Numeric | null
  actual_distance_meters:  Generated<Numeric>
  total_duration_seconds:  Generated<number>
  run_count:               Generated<number>
  avg_pace_seconds_per_km: Numeric | null
  weekly_load_score:       Numeric | null
  monotony:                Numeric | null     // Andrew Coggan's monotony metric
  strain:                  Numeric | null
  adherence_pct:           Numeric | null     // actual / planned × 100
  intensity_distribution:  IntensityDistribution | null
  computed_at:             Generated<Timestamp>
}

interface AthleteSnapshotsTable {
  id:              Generated<string>
  user_id:         string
  weight_kg:       Numeric | null
  ftp_watts:       Numeric | null
  vo2max_estimate: Numeric | null
  fitness_scores:  FitnessScores | null
  fitness_level:   number | null             // 1–100, checked in DB
  snapshot_at:     Generated<Timestamp>
}

interface LlmCacheTable {
  id:              Generated<string>
  user_id:         string
  advice_type:     AdviceType
  cache_key_hash:  string
  input_snapshot:  Record<string, unknown>
  advice_text:     string
  structured_data: Record<string, unknown> | null
  generated_at:    Generated<Timestamp>
  expires_at:      Timestamp
  is_stale:        Generated<boolean>
}

// ─── Database interface ───────────────────────────────────────────────────────
// Maps table name strings to their table interfaces.
// This is what Kysely uses to type every query.

export interface Database {
  users:             UsersTable
  races:             RacesTable
  training_plans:    TrainingPlansTable
  planned_workouts:  PlannedWorkoutsTable
  strava_activities: StravaActivitiesTable
  training_weeks:    TrainingWeeksTable
  athlete_snapshots: AthleteSnapshotsTable
  llm_cache:         LlmCacheTable
}

// ─── Client singleton ─────────────────────────────────────────────────────────

export const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({
      connectionString: (() => {
        const value = process.env.DATABASE_URL
        if (!value || typeof value !== 'string') {
          throw new Error('DATABASE_URL must be set to a valid Postgres connection string')
        }
        return value
      })(),
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    }),
  }),
})
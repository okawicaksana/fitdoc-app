// ============================================================================
// FitDoc — Database Types
// Hand-authored to mirror supabase/schema.sql 1:1.
// (You can later replace this with `supabase gen types typescript` output —
// the shape below is compatible with that generator's conventions.)
// ============================================================================

export type TargetPhysique = 'bulking' | 'cutting' | 'recomp';
export type MuscleGroup = 'Push' | 'Pull' | 'Legs' | 'Core';
export type Equipment = 'Barbell' | 'Dumbbell' | 'Machine' | 'Cable' | 'Bodyweight';
export type SplitType =
  | 'Upper Push'
  | 'Upper Pull'
  | 'Legs'
  | 'FullBody'
  | 'Quick Light'
  | 'Push Accent'
  | 'Pull Accent'
  | 'Upper Focus';

// NOTE: these are `type` aliases, not `interface` declarations, on purpose.
// supabase-js's internal `GenericTable` constraint checks each Row/Insert/
// Update field against `Record<string, unknown>`. TypeScript's structural
// checker only synthesizes the implicit index signature that satisfies that
// check for plain object type literals — `interface` declarations don't
// get it, even with identical fields. Using `interface` here silently makes
// every `.from(...)` call resolve to `never`. (This is also why the official
// `supabase gen types typescript` output always emits `type`, never `interface`.)

export type UsersProfile = {
  id: string;
  user_id: string;
  name: string;
  target_physique: TargetPhysique;
  target_weight: number | null;
  current_weight: number | null;
  created_at: string;
};

export type Exercise = {
  id: string;
  name: string;
  muscle_group: MuscleGroup;
  default_equipment: Equipment;
  created_at: string;
};

export type WeeklyPlan = {
  id: string;
  user_id: string;
  start_date: string; // ISO date (YYYY-MM-DD)
  available_days_count: 3 | 4 | 5;
  fatigue_level: 1 | 2 | 3 | 4 | 5;
  ai_recommendation_notes: string | null;
  created_at: string;
};

export type WorkoutSession = {
  id: string;
  user_id: string;
  weekly_plan_id: string | null;
  date: string; // ISO date
  split_type: SplitType;
  completed: boolean;
  created_at: string;
};

export type WorkoutLog = {
  id: string;
  session_id: string;
  exercise_id: string;
  set_number: number;
  weight_kg: number;
  reps: number;
  rpe: number | null;
  created_at: string;
};

// ----------------------------------------------------------------------------
// Convenience "joined" shapes used by the UI layer
// ----------------------------------------------------------------------------

export type WorkoutLogWithExercise = WorkoutLog & {
  exercise: Exercise;
};

export type WorkoutSessionWithLogs = WorkoutSession & {
  logs: WorkoutLogWithExercise[];
};

// ----------------------------------------------------------------------------
// Supabase-style `Database` generic — allows `createClient<Database>()`
// so every `.from('table')` call is fully typed (Row / Insert / Update).
// ----------------------------------------------------------------------------

export interface Database {
  public: {
    Tables: {
      users_profile: {
        Row: UsersProfile;
        Insert: Omit<UsersProfile, 'id' | 'created_at'> & { id?: string; created_at?: string };
        Update: Partial<Omit<UsersProfile, 'id' | 'user_id'>>;
        Relationships: [
          {
            foreignKeyName: 'users_profile_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      exercises: {
        Row: Exercise;
        Insert: Omit<Exercise, 'id' | 'created_at'> & { id?: string; created_at?: string };
        Update: Partial<Omit<Exercise, 'id'>>;
        Relationships: [];
      };
      weekly_plans: {
        Row: WeeklyPlan;
        Insert: Omit<WeeklyPlan, 'id' | 'created_at'> & { id?: string; created_at?: string };
        Update: Partial<Omit<WeeklyPlan, 'id' | 'user_id'>>;
        Relationships: [
          {
            foreignKeyName: 'weekly_plans_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      workout_sessions: {
        Row: WorkoutSession;
        Insert: Omit<WorkoutSession, 'id' | 'created_at'> & { id?: string; created_at?: string };
        Update: Partial<Omit<WorkoutSession, 'id' | 'user_id'>>;
        Relationships: [
          {
            foreignKeyName: 'workout_sessions_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'workout_sessions_weekly_plan_id_fkey';
            columns: ['weekly_plan_id'];
            isOneToOne: false;
            referencedRelation: 'weekly_plans';
            referencedColumns: ['id'];
          },
        ];
      };
      workout_logs: {
        Row: WorkoutLog;
        Insert: Omit<WorkoutLog, 'id' | 'created_at'> & { id?: string; created_at?: string };
        Update: Partial<Omit<WorkoutLog, 'id' | 'session_id'>>;
        Relationships: [
          {
            foreignKeyName: 'workout_logs_session_id_fkey';
            columns: ['session_id'];
            isOneToOne: false;
            referencedRelation: 'workout_sessions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'workout_logs_exercise_id_fkey';
            columns: ['exercise_id'];
            isOneToOne: false;
            referencedRelation: 'exercises';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: {
      target_physique_enum: TargetPhysique;
      muscle_group_enum: MuscleGroup;
      equipment_enum: Equipment;
      split_type_enum: SplitType;
    };
  };
}

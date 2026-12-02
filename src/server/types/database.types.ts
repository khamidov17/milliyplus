// NOTE: the tables and functions added by the B2C readiness / rate-limit /
// support / mock-attempt / scale-50k migrations were copied by hand from
// `supabase gen types` against the live project (2026-09-26). Args that the
// SQL accepts as NULL are widened to `| null` where the server passes null.
// NOTE: `imported_questions` and `promote_imported_question` were also added
// here by hand, from
// supabase/migrations/20260922151000_add_imported_questions_staging.sql.
// NOTE: `units`, and the `unit_id` / `sort_order` / `explanation` /
// `explanation_updated_at` columns on `topics`, were added here by hand to
// match supabase/migrations/20260920130000_add_curriculum_units_and_lessons.sql.
// That migration is NOT yet applied to the remote project, so `supabase gen
// types` would delete them. Regenerate this file only after it has been applied.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      achievement_definitions: {
        Row: {
          category: Database["public"]["Enums"]["achievement_category"]
          created_at: string
          description: string
          difficulty: Database["public"]["Enums"]["difficulty_level"] | null
          icon: string
          id: string
          mock_type: Database["public"]["Enums"]["mock_exam_type"] | null
          subject_group: string | null
          subject_id: Database["public"]["Enums"]["subject_id"] | null
          target_value: number
          threshold_percent: number | null
          title: string
        }
        Insert: {
          category: Database["public"]["Enums"]["achievement_category"]
          created_at?: string
          description: string
          difficulty?: Database["public"]["Enums"]["difficulty_level"] | null
          icon: string
          id: string
          mock_type?: Database["public"]["Enums"]["mock_exam_type"] | null
          subject_group?: string | null
          subject_id?: Database["public"]["Enums"]["subject_id"] | null
          target_value: number
          threshold_percent?: number | null
          title: string
        }
        Update: {
          category?: Database["public"]["Enums"]["achievement_category"]
          created_at?: string
          description?: string
          difficulty?: Database["public"]["Enums"]["difficulty_level"] | null
          icon?: string
          id?: string
          mock_type?: Database["public"]["Enums"]["mock_exam_type"] | null
          subject_group?: string | null
          subject_id?: Database["public"]["Enums"]["subject_id"] | null
          target_value?: number
          threshold_percent?: number | null
          title?: string
        }
        Relationships: []
      }
      api_rate_limits: {
        Row: {
          count: number
          expires_at: string
          key_hash: string
        }
        Insert: {
          count: number
          expires_at: string
          key_hash: string
        }
        Update: {
          count?: number
          expires_at?: string
          key_hash?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: Database["public"]["Enums"]["audit_action"]
          actor_id: string
          actor_role: string
          center_id: string | null
          changes: Json | null
          created_at: string
          error_message: string | null
          http_method: string | null
          http_path: string | null
          http_status_code: number | null
          id: string
          metadata: Json | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string | null
          success: boolean
        }
        Insert: {
          action: Database["public"]["Enums"]["audit_action"]
          actor_id: string
          actor_role: string
          center_id?: string | null
          changes?: Json | null
          created_at?: string
          error_message?: string | null
          http_method?: string | null
          http_path?: string | null
          http_status_code?: number | null
          id?: string
          metadata?: Json | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string | null
          success?: boolean
        }
        Update: {
          action?: Database["public"]["Enums"]["audit_action"]
          actor_id?: string
          actor_role?: string
          center_id?: string | null
          changes?: Json | null
          created_at?: string
          error_message?: string | null
          http_method?: string | null
          http_path?: string | null
          http_status_code?: number | null
          id?: string
          metadata?: Json | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string | null
          success?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_logs_center_id_fkey"
            columns: ["center_id"]
            isOneToOne: false
            referencedRelation: "centers"
            referencedColumns: ["id"]
          },
        ]
      }
      bookmarks: {
        Row: {
          created_at: string
          id: string
          question_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          question_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          question_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bookmarks_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookmarks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      center_subscription_tiers: {
        Row: {
          api_rps_limit: number
          burst_allowance_rps: number
          can_api_access: boolean
          can_bulk_upload: boolean
          can_schedule_reports: boolean
          center_id: string
          concurrent_request_limit: number
          created_at: string
          current_active_students: number | null
          daily_api_call_limit: number | null
          expensive_endpoint_limit: number
          id: string
          max_api_tokens: number | null
          max_students_allowed: number
          max_students_overage: number
          max_teachers_allowed: number
          max_teachers_overage: number
          storage_limit_gb: number
          storage_used_gb: number
          students_overage_used: number
          teachers_overage_used: number
          tier: Database["public"]["Enums"]["center_tier"]
          tier_expires_at: string | null
          tier_started_at: string
          updated_at: string
        }
        Insert: {
          api_rps_limit?: number
          burst_allowance_rps?: number
          can_api_access?: boolean
          can_bulk_upload?: boolean
          can_schedule_reports?: boolean
          center_id: string
          concurrent_request_limit?: number
          created_at?: string
          current_active_students?: number | null
          daily_api_call_limit?: number | null
          expensive_endpoint_limit?: number
          id?: string
          max_api_tokens?: number | null
          max_students_allowed?: number
          max_students_overage?: number
          max_teachers_allowed?: number
          max_teachers_overage?: number
          storage_limit_gb?: number
          storage_used_gb?: number
          students_overage_used?: number
          teachers_overage_used?: number
          tier?: Database["public"]["Enums"]["center_tier"]
          tier_expires_at?: string | null
          tier_started_at?: string
          updated_at?: string
        }
        Update: {
          api_rps_limit?: number
          burst_allowance_rps?: number
          can_api_access?: boolean
          can_bulk_upload?: boolean
          can_schedule_reports?: boolean
          center_id?: string
          concurrent_request_limit?: number
          created_at?: string
          current_active_students?: number | null
          daily_api_call_limit?: number | null
          expensive_endpoint_limit?: number
          id?: string
          max_api_tokens?: number | null
          max_students_allowed?: number
          max_students_overage?: number
          max_teachers_allowed?: number
          max_teachers_overage?: number
          storage_limit_gb?: number
          storage_used_gb?: number
          students_overage_used?: number
          teachers_overage_used?: number
          tier?: Database["public"]["Enums"]["center_tier"]
          tier_expires_at?: string | null
          tier_started_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "center_subscription_tiers_center_id_fkey"
            columns: ["center_id"]
            isOneToOne: true
            referencedRelation: "centers"
            referencedColumns: ["id"]
          },
        ]
      }
      centers: {
        Row: {
          city: string
          contact_phone: string | null
          created_at: string
          id: string
          name: string
          status: Database["public"]["Enums"]["center_status"]
          telegram_admin: string | null
          updated_at: string
        }
        Insert: {
          city: string
          contact_phone?: string | null
          created_at?: string
          id?: string
          name: string
          status?: Database["public"]["Enums"]["center_status"]
          telegram_admin?: string | null
          updated_at?: string
        }
        Update: {
          city?: string
          contact_phone?: string | null
          created_at?: string
          id?: string
          name?: string
          status?: Database["public"]["Enums"]["center_status"]
          telegram_admin?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      daily_public_questions: {
        Row: {
          created_at: string
          created_by: string | null
          publish_at: string
          question_id: string
          scheduled_for: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          publish_at: string
          question_id: string
          scheduled_for: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          publish_at?: string
          question_id?: string
          scheduled_for?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_public_questions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_public_questions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      english_mock_attempt_responses: {
        Row: {
          attempt_id: string
          created_at: string
          finalized_at: string | null
          id: string
          question_id: string
          response_text: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          attempt_id: string
          created_at?: string
          finalized_at?: string | null
          id?: string
          question_id: string
          response_text?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempt_id?: string
          created_at?: string
          finalized_at?: string | null
          id?: string
          question_id?: string
          response_text?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "english_mock_attempt_responses_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "mock_exam_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "english_mock_attempt_responses_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "english_mock_attempt_responses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      group_announcements: {
        Row: {
          author_id: string
          body: string
          created_at: string
          group_id: string
          id: string
        }
        Insert: {
          author_id: string
          body: string
          created_at?: string
          group_id: string
          id?: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          group_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_announcements_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_announcements_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      group_class_attendance: {
        Row: {
          attended: boolean
          id: string
          marked_at: string
          marked_by: string
          session_id: string
          student_id: string
        }
        Insert: {
          attended?: boolean
          id?: string
          marked_at?: string
          marked_by: string
          session_id: string
          student_id: string
        }
        Update: {
          attended?: boolean
          id?: string
          marked_at?: string
          marked_by?: string
          session_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_class_attendance_marked_by_fkey"
            columns: ["marked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_class_attendance_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "group_class_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_class_attendance_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      group_class_sessions: {
        Row: {
          cancelled_at: string | null
          created_at: string
          group_id: string
          held_at: string | null
          id: string
          scheduled_at: string
          teacher_id: string
          updated_at: string
        }
        Insert: {
          cancelled_at?: string | null
          created_at?: string
          group_id: string
          held_at?: string | null
          id?: string
          scheduled_at: string
          teacher_id: string
          updated_at?: string
        }
        Update: {
          cancelled_at?: string | null
          created_at?: string
          group_id?: string
          held_at?: string | null
          id?: string
          scheduled_at?: string
          teacher_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_class_sessions_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_class_sessions_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      group_materials: {
        Row: {
          created_at: string
          file_type: string | null
          file_url: string
          group_id: string
          id: string
          title: string
          uploaded_by: string
        }
        Insert: {
          created_at?: string
          file_type?: string | null
          file_url: string
          group_id: string
          id?: string
          title: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          file_type?: string | null
          file_url?: string
          group_id?: string
          id?: string
          title?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_materials_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_materials_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      group_students: {
        Row: {
          group_id: string
          id: string
          joined_at: string
          mock_score: number | null
          student_id: string
        }
        Insert: {
          group_id: string
          id?: string
          joined_at?: string
          mock_score?: number | null
          student_id: string
        }
        Update: {
          group_id?: string
          id?: string
          joined_at?: string
          mock_score?: number | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_students_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_students_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      groups: {
        Row: {
          center_id: string
          cover_image_url: string | null
          created_at: string
          id: string
          name: string
          subject_id: Database["public"]["Enums"]["subject_id"]
          teacher_id: string
          updated_at: string
        }
        Insert: {
          center_id: string
          cover_image_url?: string | null
          created_at?: string
          id?: string
          name: string
          subject_id: Database["public"]["Enums"]["subject_id"]
          teacher_id: string
          updated_at?: string
        }
        Update: {
          center_id?: string
          cover_image_url?: string | null
          created_at?: string
          id?: string
          name?: string
          subject_id?: Database["public"]["Enums"]["subject_id"]
          teacher_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "groups_center_id_fkey"
            columns: ["center_id"]
            isOneToOne: false
            referencedRelation: "centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "groups_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_assignment_groups: {
        Row: {
          assignment_id: string
          duration_minutes_override: number | null
          group_id: string
          id: string
        }
        Insert: {
          assignment_id: string
          duration_minutes_override?: number | null
          group_id: string
          id?: string
        }
        Update: {
          assignment_id?: string
          duration_minutes_override?: number | null
          group_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_assignment_groups_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "homework_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_assignment_groups_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_assignments: {
        Row: {
          center_id: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          kind: string
          mock_exam_id: string | null
          question_ids: string[] | null
          source_file_url: string | null
          subject_id: Database["public"]["Enums"]["subject_id"]
          title: string
          visible_from: string
          visible_until: string | null
        }
        Insert: {
          center_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id: string
          kind: string
          mock_exam_id?: string | null
          question_ids?: string[] | null
          source_file_url?: string | null
          subject_id: Database["public"]["Enums"]["subject_id"]
          title: string
          visible_from: string
          visible_until?: string | null
        }
        Update: {
          center_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          kind?: string
          mock_exam_id?: string | null
          question_ids?: string[] | null
          source_file_url?: string | null
          subject_id?: Database["public"]["Enums"]["subject_id"]
          title?: string
          visible_from?: string
          visible_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "homework_assignments_center_id_fkey"
            columns: ["center_id"]
            isOneToOne: false
            referencedRelation: "centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_assignments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_assignments_mock_exam_id_fkey"
            columns: ["mock_exam_id"]
            isOneToOne: false
            referencedRelation: "mock_exam_definitions"
            referencedColumns: ["id"]
          },
        ]
      }
      imported_questions: {
        Row: {
          accepted_answers: string[]
          answer_status: string
          correct_option_id: Database["public"]["Enums"]["option_id"] | null
          created_at: string
          difficulty: Database["public"]["Enums"]["difficulty_level"]
          explanation: string
          formula_hint: string | null
          id: string
          image_assets: string[]
          image_url: string | null
          is_open_question: boolean
          mock_number: number
          open_answer_type: string | null
          options: Json
          points: number | null
          promoted_at: string | null
          promoted_question_id: string | null
          question_number: number
          question_text: string
          review_note: string | null
          source_file: string
          source_page: number | null
          sub_parts: Json | null
          subject_id: Database["public"]["Enums"]["subject_id"]
          subtopic: string | null
          topic_id: string | null
          updated_at: string
        }
        Insert: {
          accepted_answers?: string[]
          answer_status?: string
          correct_option_id?: Database["public"]["Enums"]["option_id"] | null
          created_at?: string
          difficulty?: Database["public"]["Enums"]["difficulty_level"]
          explanation?: string
          formula_hint?: string | null
          id?: string
          image_assets?: string[]
          image_url?: string | null
          is_open_question?: boolean
          mock_number: number
          open_answer_type?: string | null
          options?: Json
          points?: number | null
          promoted_at?: string | null
          promoted_question_id?: string | null
          question_number: number
          question_text: string
          review_note?: string | null
          source_file: string
          source_page?: number | null
          sub_parts?: Json | null
          subject_id?: Database["public"]["Enums"]["subject_id"]
          subtopic?: string | null
          topic_id?: string | null
          updated_at?: string
        }
        Update: {
          accepted_answers?: string[]
          answer_status?: string
          correct_option_id?: Database["public"]["Enums"]["option_id"] | null
          created_at?: string
          difficulty?: Database["public"]["Enums"]["difficulty_level"]
          explanation?: string
          formula_hint?: string | null
          id?: string
          image_assets?: string[]
          image_url?: string | null
          is_open_question?: boolean
          mock_number?: number
          open_answer_type?: string | null
          options?: Json
          points?: number | null
          promoted_at?: string | null
          promoted_question_id?: string | null
          question_number?: number
          question_text?: string
          review_note?: string | null
          source_file?: string
          source_page?: number | null
          sub_parts?: Json | null
          subject_id?: Database["public"]["Enums"]["subject_id"]
          subtopic?: string | null
          topic_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "imported_questions_promoted_question_id_fkey"
            columns: ["promoted_question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "imported_questions_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      mock_exam_attempts: {
        Row: {
          completed_at: string | null
          expires_at: string
          homework_assignment_id: string | null
          id: string
          mock_id: string
          question_ids: string[]
          result_id: string | null
          started_at: string
          user_id: string
        }
        Insert: {
          completed_at?: string | null
          expires_at: string
          homework_assignment_id?: string | null
          id?: string
          mock_id: string
          question_ids: string[]
          result_id?: string | null
          started_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          expires_at?: string
          homework_assignment_id?: string | null
          id?: string
          mock_id?: string
          question_ids?: string[]
          result_id?: string | null
          started_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mock_exam_attempts_homework_assignment_id_fkey"
            columns: ["homework_assignment_id"]
            isOneToOne: false
            referencedRelation: "homework_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mock_exam_attempts_mock_id_fkey"
            columns: ["mock_id"]
            isOneToOne: false
            referencedRelation: "mock_exam_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mock_exam_attempts_result_id_fkey"
            columns: ["result_id"]
            isOneToOne: true
            referencedRelation: "mock_exam_results"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mock_exam_attempts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mock_exam_definitions: {
        Row: {
          assigned_group_id: string | null
          center_id: string | null
          created_at: string
          created_by: string | null
          description: string
          duration_minutes: number
          fixed_question_ids: string[]
          id: string
          is_public: boolean
          max_points: number | null
          passing_score: number
          question_count: number
          subject_id: Database["public"]["Enums"]["subject_id"] | null
          title: string
          type: Database["public"]["Enums"]["mock_exam_type"]
        }
        Insert: {
          assigned_group_id?: string | null
          center_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          duration_minutes: number
          fixed_question_ids?: string[]
          id: string
          is_public?: boolean
          max_points?: number | null
          passing_score: number
          question_count: number
          subject_id?: Database["public"]["Enums"]["subject_id"] | null
          title: string
          type: Database["public"]["Enums"]["mock_exam_type"]
        }
        Update: {
          assigned_group_id?: string | null
          center_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          duration_minutes?: number
          fixed_question_ids?: string[]
          id?: string
          is_public?: boolean
          max_points?: number | null
          passing_score?: number
          question_count?: number
          subject_id?: Database["public"]["Enums"]["subject_id"] | null
          title?: string
          type?: Database["public"]["Enums"]["mock_exam_type"]
        }
        Relationships: [
          {
            foreignKeyName: "mock_exam_definitions_assigned_group_id_fkey"
            columns: ["assigned_group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mock_exam_definitions_center_id_fkey"
            columns: ["center_id"]
            isOneToOne: false
            referencedRelation: "centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mock_exam_definitions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mock_exam_results: {
        Row: {
          attempt_id: string | null
          completed_at: string
          correct_answers: number
          grade: Database["public"]["Enums"]["mock_grade"]
          homework_assignment_id: string | null
          id: string
          max_score: number
          mock_id: string
          mock_title: string
          percentage: number
          points_earned: number | null
          points_max: number | null
          question_ids: string[]
          score: number
          subject_id: Database["public"]["Enums"]["subject_id"] | null
          time_spent_seconds: number
          topic_breakdown: Json
          type: Database["public"]["Enums"]["mock_exam_type"]
          unanswered: number
          user_answers: Json
          user_id: string
          wrong_answers: number
        }
        Insert: {
          attempt_id?: string | null
          completed_at?: string
          correct_answers: number
          grade: Database["public"]["Enums"]["mock_grade"]
          homework_assignment_id?: string | null
          id?: string
          max_score: number
          mock_id: string
          mock_title: string
          percentage: number
          points_earned: number | null
          points_max: number | null
          question_ids: string[]
          score: number
          subject_id?: Database["public"]["Enums"]["subject_id"] | null
          time_spent_seconds: number
          topic_breakdown?: Json
          type: Database["public"]["Enums"]["mock_exam_type"]
          unanswered: number
          user_answers?: Json
          user_id: string
          wrong_answers: number
        }
        Update: {
          attempt_id?: string | null
          completed_at?: string
          correct_answers?: number
          grade?: Database["public"]["Enums"]["mock_grade"]
          homework_assignment_id?: string | null
          id?: string
          max_score?: number
          mock_id?: string
          mock_title?: string
          percentage?: number
          points_earned?: number | null
          points_max?: number | null
          question_ids?: string[]
          score?: number
          subject_id?: Database["public"]["Enums"]["subject_id"] | null
          time_spent_seconds?: number
          topic_breakdown?: Json
          type?: Database["public"]["Enums"]["mock_exam_type"]
          unanswered?: number
          user_answers?: Json
          user_id?: string
          wrong_answers?: number
        }
        Relationships: [
          {
            foreignKeyName: "mock_exam_results_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "mock_exam_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mock_exam_results_homework_assignment_id_fkey"
            columns: ["homework_assignment_id"]
            isOneToOne: false
            referencedRelation: "homework_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mock_exam_results_mock_id_fkey"
            columns: ["mock_id"]
            isOneToOne: false
            referencedRelation: "mock_exam_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mock_exam_results_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          is_read: boolean
          link_to: Database["public"]["Enums"]["notification_link"] | null
          message: string
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_read?: boolean
          link_to?: Database["public"]["Enums"]["notification_link"] | null
          message: string
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_read?: boolean
          link_to?: Database["public"]["Enums"]["notification_link"] | null
          message?: string
          title?: string
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_results: {
        Row: {
          accuracy: number
          completed_at: string
          correct_answers: number
          homework_assignment_id: string | null
          id: string
          recommended_topic_id: string | null
          session_id: string
          subject_id: Database["public"]["Enums"]["subject_id"]
          time_spent_seconds: number
          topic_name: string
          total_questions: number
          user_id: string
          wrong_answers: number
          xp_earned: number
        }
        Insert: {
          accuracy: number
          completed_at?: string
          correct_answers: number
          homework_assignment_id?: string | null
          id?: string
          recommended_topic_id?: string | null
          session_id: string
          subject_id: Database["public"]["Enums"]["subject_id"]
          time_spent_seconds: number
          topic_name: string
          total_questions: number
          user_id: string
          wrong_answers: number
          xp_earned: number
        }
        Update: {
          accuracy?: number
          completed_at?: string
          correct_answers?: number
          homework_assignment_id?: string | null
          id?: string
          recommended_topic_id?: string | null
          session_id?: string
          subject_id?: Database["public"]["Enums"]["subject_id"]
          time_spent_seconds?: number
          topic_name?: string
          total_questions?: number
          user_id?: string
          wrong_answers?: number
          xp_earned?: number
        }
        Relationships: [
          {
            foreignKeyName: "practice_results_homework_assignment_id_fkey"
            columns: ["homework_assignment_id"]
            isOneToOne: false
            referencedRelation: "homework_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_results_recommended_topic_id_fkey"
            columns: ["recommended_topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_results_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "practice_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_results_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_session_answers: {
        Row: {
          answer_text: string | null
          answered_at: string
          dont_know: boolean
          id: string
          is_correct: boolean
          question_id: string
          selected_option_id: Database["public"]["Enums"]["option_id"] | null
          session_id: string
          time_spent_seconds: number
        }
        Insert: {
          answer_text?: string | null
          answered_at?: string
          dont_know?: boolean
          id?: string
          is_correct: boolean
          question_id: string
          selected_option_id?: Database["public"]["Enums"]["option_id"] | null
          session_id: string
          time_spent_seconds?: number
        }
        Update: {
          answer_text?: string | null
          answered_at?: string
          dont_know?: boolean
          id?: string
          is_correct?: boolean
          question_id?: string
          selected_option_id?: Database["public"]["Enums"]["option_id"] | null
          session_id?: string
          time_spent_seconds?: number
        }
        Relationships: [
          {
            foreignKeyName: "practice_session_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_session_answers_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "practice_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_sessions: {
        Row: {
          completed_at: string | null
          created_at: string
          current_index: number
          difficulty: Database["public"]["Enums"]["difficulty_filter"]
          homework_assignment_id: string | null
          id: string
          is_completed: boolean
          mode: Database["public"]["Enums"]["practice_mode"]
          question_ids: string[]
          started_at: string
          subject_id: Database["public"]["Enums"]["subject_id"]
          time_spent_seconds: number
          topic_id: string
          total_questions: number
          updated_at: string
          user_id: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          current_index?: number
          difficulty: Database["public"]["Enums"]["difficulty_filter"]
          homework_assignment_id?: string | null
          id?: string
          is_completed?: boolean
          mode?: Database["public"]["Enums"]["practice_mode"]
          question_ids: string[]
          started_at?: string
          subject_id: Database["public"]["Enums"]["subject_id"]
          time_spent_seconds?: number
          topic_id: string
          total_questions: number
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          current_index?: number
          difficulty?: Database["public"]["Enums"]["difficulty_filter"]
          homework_assignment_id?: string | null
          id?: string
          is_completed?: boolean
          mode?: Database["public"]["Enums"]["practice_mode"]
          question_ids?: string[]
          started_at?: string
          subject_id?: Database["public"]["Enums"]["subject_id"]
          time_spent_seconds?: number
          topic_id?: string
          total_questions?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "practice_sessions_homework_assignment_id_fkey"
            columns: ["homework_assignment_id"]
            isOneToOne: false
            referencedRelation: "homework_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar: string | null
          avatar_emoji: string | null
          avatar_setup_completed_at: string | null
          center_id: string | null
          created_at: string
          daily_goal: number
          enrolled_subjects: Database["public"]["Enums"]["subject_id"][]
          gender: string | null
          id: string
          last_active_date: string
          name: string
          overall_accuracy: number
          phone_number: string | null
          role: Database["public"]["Enums"]["user_role"]
          streak_days: number
          study_plan: Json | null
          study_plan_generated_at: string | null
          suspended_at: string | null
          target_exam_date: string | null
          target_grade: string
          target_subject: Database["public"]["Enums"]["subject_id"]
          teaching_subject: Database["public"]["Enums"]["subject_id"] | null
          telegram_id: number
          telegram_username: string | null
          today_questions_solved: number
          total_mocks_completed: number
          total_questions_solved: number
          total_time_spent_seconds: number
          updated_at: string
          xp: number
        }
        Insert: {
          avatar?: string | null
          avatar_emoji?: string | null
          avatar_setup_completed_at?: string | null
          center_id?: string | null
          created_at?: string
          daily_goal?: number
          enrolled_subjects?: Database["public"]["Enums"]["subject_id"][]
          gender?: string | null
          id?: string
          last_active_date?: string
          name: string
          overall_accuracy?: number
          phone_number?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          streak_days?: number
          study_plan?: Json | null
          study_plan_generated_at?: string | null
          suspended_at?: string | null
          target_exam_date?: string | null
          target_grade?: string
          target_subject?: Database["public"]["Enums"]["subject_id"]
          teaching_subject?: Database["public"]["Enums"]["subject_id"] | null
          telegram_id: number
          telegram_username?: string | null
          today_questions_solved?: number
          total_mocks_completed?: number
          total_questions_solved?: number
          total_time_spent_seconds?: number
          updated_at?: string
          xp?: number
        }
        Update: {
          avatar?: string | null
          avatar_emoji?: string | null
          avatar_setup_completed_at?: string | null
          center_id?: string | null
          created_at?: string
          daily_goal?: number
          enrolled_subjects?: Database["public"]["Enums"]["subject_id"][]
          gender?: string | null
          id?: string
          last_active_date?: string
          name?: string
          overall_accuracy?: number
          phone_number?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          streak_days?: number
          study_plan?: Json | null
          study_plan_generated_at?: string | null
          suspended_at?: string | null
          target_exam_date?: string | null
          target_grade?: string
          target_subject?: Database["public"]["Enums"]["subject_id"]
          teaching_subject?: Database["public"]["Enums"]["subject_id"] | null
          telegram_id?: number
          telegram_username?: string | null
          today_questions_solved?: number
          total_mocks_completed?: number
          total_questions_solved?: number
          total_time_spent_seconds?: number
          updated_at?: string
          xp?: number
        }
        Relationships: [
          {
            foreignKeyName: "profiles_center_id_fkey"
            columns: ["center_id"]
            isOneToOne: false
            referencedRelation: "centers"
            referencedColumns: ["id"]
          },
        ]
      }
      question_reports: {
        Row: {
          comment: string
          created_at: string
          id: string
          question_id: string
          resolved_at: string | null
          status: string
          user_id: string
        }
        Insert: {
          comment: string
          created_at?: string
          id?: string
          question_id: string
          resolved_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          comment?: string
          created_at?: string
          id?: string
          question_id?: string
          resolved_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_reports_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_reports_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      question_view_events: {
        Row: {
          id: string
          question_id: string
          user_id: string
          viewed_at: string
        }
        Insert: {
          id?: string
          question_id: string
          user_id: string
          viewed_at?: string
        }
        Update: {
          id?: string
          question_id?: string
          user_id?: string
          viewed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_view_events_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_view_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      questions: {
        Row: {
          authoring_context: Json
          center_id: string | null
          correct_option_id: Database["public"]["Enums"]["option_id"] | null
          created_at: string
          created_by: string | null
          difficulty: Database["public"]["Enums"]["difficulty_level"] | null
          explanation: string
          formula_hint: string | null
          id: string
          image_url: string | null
          is_retired: boolean
          is_b2b_custom: boolean
          is_open_question: boolean
          open_answer_type: string | null
          options: Json
          points: number | null
          question_text: string
          question_uz_text: string | null
          sub_parts: Json | null
          subject_id: Database["public"]["Enums"]["subject_id"]
          subtopic: string | null
          svg_diagram_type: string | null
          topic_id: string
          updated_at: string
          visibility: string
        }
        Insert: {
          authoring_context?: Json
          center_id?: string | null
          correct_option_id?: Database["public"]["Enums"]["option_id"] | null
          created_at?: string
          created_by?: string | null
          difficulty?: Database["public"]["Enums"]["difficulty_level"] | null
          explanation?: string
          formula_hint?: string | null
          id: string
          image_url?: string | null
          is_retired?: boolean
          is_b2b_custom?: boolean
          is_open_question?: boolean
          open_answer_type?: string | null
          options?: Json
          points?: number | null
          question_text: string
          question_uz_text?: string | null
          sub_parts?: Json | null
          subject_id: Database["public"]["Enums"]["subject_id"]
          subtopic?: string | null
          svg_diagram_type?: string | null
          topic_id: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          authoring_context?: Json
          center_id?: string | null
          correct_option_id?: Database["public"]["Enums"]["option_id"] | null
          created_at?: string
          created_by?: string | null
          difficulty?: Database["public"]["Enums"]["difficulty_level"] | null
          explanation?: string
          formula_hint?: string | null
          id?: string
          image_url?: string | null
          is_retired?: boolean
          is_b2b_custom?: boolean
          is_open_question?: boolean
          open_answer_type?: string | null
          options?: Json
          points?: number | null
          question_text?: string
          question_uz_text?: string | null
          sub_parts?: Json | null
          subject_id?: Database["public"]["Enums"]["subject_id"]
          subtopic?: string | null
          svg_diagram_type?: string | null
          topic_id?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "questions_center_id_fkey"
            columns: ["center_id"]
            isOneToOne: false
            referencedRelation: "centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "questions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "questions_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limit_events: {
        Row: {
          center_id: string
          created_at: string
          current_rps: number | null
          endpoint: string | null
          event_type: string
          id: string
          limit_rps: number | null
          rejected_requests_count: number
        }
        Insert: {
          center_id: string
          created_at?: string
          current_rps?: number | null
          endpoint?: string | null
          event_type: string
          id?: string
          limit_rps?: number | null
          rejected_requests_count?: number
        }
        Update: {
          center_id?: string
          created_at?: string
          current_rps?: number | null
          endpoint?: string | null
          event_type?: string
          id?: string
          limit_rps?: number | null
          rejected_requests_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "rate_limit_events_center_id_fkey"
            columns: ["center_id"]
            isOneToOne: false
            referencedRelation: "centers"
            referencedColumns: ["id"]
          },
        ]
      }
      refresh_tokens: {
        Row: {
          created_at: string
          expires_at: string
          family_id: string
          id: string
          replaced_by: string | null
          revoked_at: string | null
          rotated_at: string | null
          superseded_at: string | null
          token_hash: string
          user_id: string
        }
        Insert: {
          created_at?: string
          expires_at: string
          family_id: string
          id?: string
          replaced_by?: string | null
          revoked_at?: string | null
          rotated_at?: string | null
          superseded_at?: string | null
          token_hash: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          family_id?: string
          id?: string
          replaced_by?: string | null
          revoked_at?: string | null
          rotated_at?: string | null
          superseded_at?: string | null
          token_hash?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "refresh_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      subject_onboarding_responses: {
        Row: {
          completed_at: string
          subjects: Database["public"]["Enums"]["subject_id"][]
          user_id: string
        }
        Insert: {
          completed_at?: string
          subjects: Database["public"]["Enums"]["subject_id"][]
          user_id: string
        }
        Update: {
          completed_at?: string
          subjects?: Database["public"]["Enums"]["subject_id"][]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subject_onboarding_responses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      subject_readiness_config: {
        Row: {
          full_confidence_questions: number
          insufficient_evidence_questions: number
          mock_weight: number
          practice_weight: number
          singleton: boolean
          strong_confidence_questions: number
          updated_at: string
        }
        Insert: {
          full_confidence_questions?: number
          insufficient_evidence_questions?: number
          mock_weight?: number
          practice_weight?: number
          singleton?: boolean
          strong_confidence_questions?: number
          updated_at?: string
        }
        Update: {
          full_confidence_questions?: number
          insufficient_evidence_questions?: number
          mock_weight?: number
          practice_weight?: number
          singleton?: boolean
          strong_confidence_questions?: number
          updated_at?: string
        }
        Relationships: []
      }
      subject_readiness_history: {
        Row: {
          calculated_at: string
          confidence: string
          effective_questions: number
          evidence_questions: number
          id: string
          raw_accuracy: number
          readiness_score: number
          source_id: string
          source_type: string
          subject_id: Database["public"]["Enums"]["subject_id"]
          user_id: string
        }
        Insert: {
          calculated_at?: string
          confidence: string
          effective_questions: number
          evidence_questions: number
          id?: string
          raw_accuracy: number
          readiness_score: number
          source_id: string
          source_type: string
          subject_id: Database["public"]["Enums"]["subject_id"]
          user_id: string
        }
        Update: {
          calculated_at?: string
          confidence?: string
          effective_questions?: number
          evidence_questions?: number
          id?: string
          raw_accuracy?: number
          readiness_score?: number
          source_id?: string
          source_type?: string
          subject_id?: Database["public"]["Enums"]["subject_id"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subject_readiness_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      subject_readiness_snapshots: {
        Row: {
          calculated_at: string
          confidence: string
          effective_questions: number
          evidence_questions: number
          id: string
          mock_questions: number
          practice_questions: number
          raw_accuracy: number
          readiness_score: number
          subject_id: Database["public"]["Enums"]["subject_id"]
          user_id: string
        }
        Insert: {
          calculated_at?: string
          confidence: string
          effective_questions: number
          evidence_questions: number
          id?: string
          mock_questions: number
          practice_questions: number
          raw_accuracy: number
          readiness_score: number
          subject_id: Database["public"]["Enums"]["subject_id"]
          user_id: string
        }
        Update: {
          calculated_at?: string
          confidence?: string
          effective_questions?: number
          evidence_questions?: number
          id?: string
          mock_questions?: number
          practice_questions?: number
          raw_accuracy?: number
          readiness_score?: number
          subject_id?: Database["public"]["Enums"]["subject_id"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subject_readiness_snapshots_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          amount_paid: number | null
          created_at: string
          expires_at: string | null
          group_id: string
          id: string
          notes: string | null
          paid_at: string | null
          renewal_type: string
          status: Database["public"]["Enums"]["subscription_status"]
          student_id: string
          updated_at: string
        }
        Insert: {
          amount_paid?: number | null
          created_at?: string
          expires_at?: string | null
          group_id: string
          id?: string
          notes?: string | null
          paid_at?: string | null
          renewal_type?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          student_id: string
          updated_at?: string
        }
        Update: {
          amount_paid?: number | null
          created_at?: string
          expires_at?: string | null
          group_id?: string
          id?: string
          notes?: string | null
          paid_at?: string | null
          renewal_type?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      support_requests: {
        Row: {
          created_at: string
          id: string
          kind: string
          message: string
          status: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind: string
          message: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          message?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      telegram_login_codes: {
        Row: {
          chat_id: number
          code: string
          created_at: string
          expires_at: string
          id: string
          nonce_hash: string | null
          phone_number: string | null
          redeemed_at: string | null
          telegram_first_name: string | null
          telegram_id: number
          telegram_username: string | null
        }
        Insert: {
          chat_id: number
          code: string
          created_at?: string
          expires_at: string
          id?: string
          nonce_hash?: string | null
          phone_number?: string | null
          redeemed_at?: string | null
          telegram_first_name?: string | null
          telegram_id: number
          telegram_username?: string | null
        }
        Update: {
          chat_id?: number
          code?: string
          created_at?: string
          expires_at?: string
          id?: string
          nonce_hash?: string | null
          phone_number?: string | null
          redeemed_at?: string | null
          telegram_first_name?: string | null
          telegram_id?: number
          telegram_username?: string | null
        }
        Relationships: []
      }
      tier_overage_events: {
        Row: {
          center_id: string
          count_added: number
          created_at: string
          event_type: string
          id: string
          max_allowed: number
          message: string | null
          total_used: number
        }
        Insert: {
          center_id: string
          count_added: number
          created_at?: string
          event_type: string
          id?: string
          max_allowed: number
          message?: string | null
          total_used: number
        }
        Update: {
          center_id?: string
          count_added?: number
          created_at?: string
          event_type?: string
          id?: string
          max_allowed?: number
          message?: string | null
          total_used?: number
        }
        Relationships: [
          {
            foreignKeyName: "tier_overage_events_center_id_fkey"
            columns: ["center_id"]
            isOneToOne: false
            referencedRelation: "centers"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_engagement_rollup: {
        Row: {
          attempts: number
          correct: number
          refreshed_at: string
          topic_id: string
        }
        Insert: {
          attempts: number
          correct: number
          refreshed_at?: string
          topic_id: string
        }
        Update: {
          attempts?: number
          correct?: number
          refreshed_at?: string
          topic_id?: string
        }
        Relationships: []
      }
      topics: {
        Row: {
          created_at: string
          description: string
          explanation: string
          explanation_updated_at: string | null
          icon_name: string | null
          id: string
          name: string
          sort_order: number
          subject_id: Database["public"]["Enums"]["subject_id"]
          subtopics: string[]
          unit_id: string | null
        }
        Insert: {
          created_at?: string
          description?: string
          explanation?: string
          explanation_updated_at?: string | null
          icon_name?: string | null
          id: string
          name: string
          sort_order?: number
          subject_id: Database["public"]["Enums"]["subject_id"]
          subtopics?: string[]
          unit_id?: string | null
        }
        Update: {
          created_at?: string
          description?: string
          explanation?: string
          explanation_updated_at?: string | null
          icon_name?: string | null
          id?: string
          name?: string
          sort_order?: number
          subject_id?: Database["public"]["Enums"]["subject_id"]
          subtopics?: string[]
          unit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "topics_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      units: {
        Row: {
          created_at: string
          description: string
          id: string
          name: string
          sort_order: number
          subject_id: Database["public"]["Enums"]["subject_id"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string
          id?: string
          name: string
          sort_order?: number
          subject_id: Database["public"]["Enums"]["subject_id"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          name?: string
          sort_order?: number
          subject_id?: Database["public"]["Enums"]["subject_id"]
          updated_at?: string
        }
        Relationships: []
      }
      user_achievements: {
        Row: {
          achievement_id: string
          current_value: number
          id: string
          is_unlocked: boolean
          unlocked_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          achievement_id: string
          current_value?: number
          id?: string
          is_unlocked?: boolean
          unlocked_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          achievement_id?: string
          current_value?: number
          id?: string
          is_unlocked?: boolean
          unlocked_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_achievements_achievement_id_fkey"
            columns: ["achievement_id"]
            isOneToOne: false
            referencedRelation: "achievement_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_achievements_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      wrong_questions: {
        Row: {
          created_at: string
          id: string
          question_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          question_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          question_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wrong_questions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wrong_questions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      xp_events: {
        Row: {
          amount: number
          created_at: string
          id: string
          source: string
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          source: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          source?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "xp_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      xp_rank_baseline: {
        Row: {
          center_id: string | null
          rank_then_center: number | null
          rank_then_global: number
          user_id: string
        }
        Insert: {
          center_id?: string | null
          rank_then_center?: number | null
          rank_then_global: number
          user_id: string
        }
        Update: {
          center_id?: string | null
          rank_then_center?: number | null
          rank_then_global?: number
          user_id?: string
        }
        Relationships: []
      }
      xp_rank_baseline_meta: {
        Row: {
          computed_at: string
          since: string
          singleton: boolean
        }
        Insert: {
          computed_at: string
          since: string
          singleton?: boolean
        }
        Update: {
          computed_at?: string
          since?: string
          singleton?: boolean
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      auth_center_id: { Args: never; Returns: string }
      auth_user_role: { Args: never; Returns: string }
      b2b_add_student_to_group_atomic: {
        Args: {
          p_group_id: string
          p_name: string
          p_phone_number: string
          p_placeholder_telegram_id: number
          p_require_bulk_upload?: boolean
          p_telegram_username: string | null
        }
        Returns: {
          first_overage: boolean
          group_student_id: string | null
          overage_used: number
          profile_id: string | null
          status: string
        }[]
      }
      b2b_invite_teacher_atomic: {
        Args: {
          p_center_id: string
          p_name: string
          p_phone_number: string
          p_placeholder_telegram_id: number
          p_role: string
          p_teaching_subject: string | null
          p_teaching_subject_provided: boolean
          p_telegram_username: string | null
        }
        Returns: {
          first_overage: boolean
          overage_used: number
          profile_id: string | null
          status: string
        }[]
      }
      complete_mock_result: {
        Args: { p_result: Json; p_user_id: string }
        Returns: Json
      }
      consume_api_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window: number }
        Returns: number
      }
      finish_practice_session: {
        Args: { p_session_id: string; p_user_id: string }
        Returns: Json
      }
      get_group_question_time_stats: {
        Args: { p_group_id: string }
        Returns: {
          attempt_count: number
          average_time_seconds: number
          max_time_seconds: number
          min_time_seconds: number
          question_id: string
        }[]
      }
      log_audit_action: {
        Args: {
          p_action: Database["public"]["Enums"]["audit_action"]
          p_actor_id: string
          p_actor_role: string
          p_center_id: string
          p_changes?: Json
          p_error_message?: string
          p_http_method?: string
          p_http_path?: string
          p_http_status_code?: number
          p_metadata?: Json
          p_resource_id: string
          p_resource_name?: string
          p_resource_type: string
          p_success?: boolean
        }
        Returns: string
      }
      practice_random_questions: {
        Args: {
          p_center_id: string | null
          p_difficulty: string | null
          p_exclude_topic_ids: string[] | null
          p_limit: number
          p_subject_id: Database["public"]["Enums"]["subject_id"]
          p_topic_id: string | null
        }
        Returns: {
          authoring_context: Json
          center_id: string | null
          correct_option_id: Database["public"]["Enums"]["option_id"] | null
          created_at: string
          created_by: string | null
          difficulty: Database["public"]["Enums"]["difficulty_level"] | null
          explanation: string
          formula_hint: string | null
          id: string
          image_url: string | null
          is_b2b_custom: boolean
          is_open_question: boolean
          is_retired: boolean
          open_answer_type: string | null
          options: Json
          points: number | null
          question_text: string
          question_uz_text: string | null
          sub_parts: Json | null
          subject_id: Database["public"]["Enums"]["subject_id"]
          subtopic: string | null
          svg_diagram_type: string | null
          topic_id: string
          updated_at: string
          visibility: string
        }[]
        SetofOptions: {
          from: "*"
          to: "questions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      promote_imported_question: {
        Args: { p_imported_id: string }
        Returns: string
      }
      prune_expired_auth_rows: { Args: never; Returns: undefined }
      public_live_aggregate: {
        Args: never
        Returns: {
          active_learners_5m: number
          answers_today: number
          updated_at: string
        }[]
      }
      question_counts_by_topic: {
        Args: never
        Returns: {
          cnt: number
          topic_id: string
        }[]
      }
      question_view_counts: {
        Args: { p_question_ids: string[] }
        Returns: {
          question_id: string
          view_count: number
        }[]
      }
      questions_light_by_subject: {
        Args: {
          p_center_id?: string
          p_subject_id: Database["public"]["Enums"]["subject_id"]
        }
        Returns: {
          id: string
          topic_id: string
        }[]
      }
      random_questions_by_subject: {
        Args: {
          p_count?: number
          p_subject_id?: Database["public"]["Enums"]["subject_id"]
        }
        Returns: {
          authoring_context: Json
          center_id: string | null
          correct_option_id: Database["public"]["Enums"]["option_id"] | null
          created_at: string
          created_by: string | null
          difficulty: Database["public"]["Enums"]["difficulty_level"] | null
          explanation: string
          formula_hint: string | null
          id: string
          image_url: string | null
          is_b2b_custom: boolean
          is_open_question: boolean
          open_answer_type: string | null
          options: Json
          question_text: string
          question_uz_text: string | null
          sub_parts: Json | null
          subject_id: Database["public"]["Enums"]["subject_id"]
          subtopic: string | null
          svg_diagram_type: string | null
          topic_id: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "questions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      refresh_subject_readiness: {
        Args: {
          p_source_id: string
          p_source_type: string
          p_subject_id: Database["public"]["Enums"]["subject_id"]
          p_user_id: string
        }
        Returns: undefined
      }
      refresh_topic_engagement_rollup: { Args: never; Returns: undefined }
      refresh_xp_rank_baseline: { Args: never; Returns: undefined }
      rotate_refresh_token: {
        Args: {
          p_grace_seconds: number
          p_new_expires_at: string
          p_new_token_hash: string
          p_recovery_seconds: number
          p_token_hash: string
        }
        Returns: Json
      }
      save_practice_answer: {
        Args: {
          p_answer_text: string | null
          p_dont_know?: boolean
          p_is_correct: boolean
          p_option: string | null
          p_question_id: string
          p_seconds: number
          p_session_id: string
          p_ungraded: boolean
          p_user_id: string
        }
        Returns: Json
      }
      student_answer_difficulty_stats: {
        Args: { p_user_id: string }
        Returns: {
          correct: number
          difficulty: string
          total: number
        }[]
      }
      student_topic_mastery: {
        Args: {
          p_subject_id?: Database["public"]["Enums"]["subject_id"] | null
          p_user_id: string
        }
        Returns: {
          attempted: number
          correct: number
          time_spent_seconds: number
          topic_id: string
        }[]
      }
      student_xp_rank_standing: {
        Args: { p_center_id?: string | null; p_since?: string; p_user_ids: string[] }
        Returns: {
          rank: number
          rank_change: number
          user_id: string
        }[]
      }
      superadmin_analytics_snapshot: { Args: never; Returns: Json }
      topic_engagement_stats: {
        Args: never
        Returns: {
          attempts: number
          avg_accuracy: number
          topic_id: string
        }[]
      }
      topic_view_counts: {
        Args: { p_topic_ids?: string[] }
        Returns: {
          topic_id: string
          view_count: number
        }[]
      }
      xp_period_leaderboard: {
        Args: {
          p_center_id: string | null
          p_limit: number
          p_offset: number
          p_search: string | null
          p_since: string
          p_user_id: string
        }
        Returns: {
          avatar: string
          avatar_emoji: string
          in_page: boolean
          name: string
          period_xp: number
          rank: number
          streak_days: number
          target_subject: string
          user_id: string
        }[]
      }
    }
    Enums: {
      achievement_category:
        | "practice"
        | "streak"
        | "xp"
        | "mock"
        | "accuracy"
        | "correct_total"
        | "mock_threshold"
        | "subject_correct"
        | "difficulty_mastery"
        | "difficulty_pyramid"
        | "time_spent"
        | "sessions_completed"
        | "subjects_practiced"
        | "bookmarks"
        | "days_registered"
        | "today_volume"
      audit_action:
        | "user_login"
        | "user_logout"
        | "user_create"
        | "user_delete"
        | "user_role_change"
        | "user_suspend"
        | "password_reset"
        | "group_create"
        | "group_delete"
        | "group_member_add"
        | "group_member_remove"
        | "homework_create"
        | "homework_delete"
        | "homework_update"
        | "homework_assign"
        | "attendance_mark"
        | "subscription_create"
        | "subscription_update"
        | "mock_exam_create"
        | "mock_exam_delete"
        | "center_create"
        | "center_delete"
        | "center_suspension"
        | "admin_action"
        | "data_export"
        | "document_upload"
      center_status: "active" | "pending" | "suspended"
      center_tier: "starter" | "professional" | "enterprise"
      difficulty_filter: "easy" | "medium" | "hard" | "mixed"
      difficulty_level: "easy" | "medium" | "hard"
      mock_exam_type: "mini" | "full" | "b2b_custom"
      mock_grade: "A+" | "A" | "B+" | "B" | "C" | "F"
      notification_link:
        | "dashboard"
        | "practice"
        | "mock_exams"
        | "leaderboard"
        | "profile"
      notification_type:
        | "exam"
        | "goal"
        | "streak"
        | "mock"
        | "achievement"
        | "b2b"
        | "report"
      option_id: "A" | "B" | "C" | "D"
      practice_mode: "practice" | "wrong_questions" | "bookmarks"
      subject_id:
        | "mathematics"
        | "english"
        | "physics"
        | "chemistry"
        | "biology"
        | "uzbek"
        | "history"
        | "geography"
        | "computer_science"
        | "russian"
        | "uzbekistan_history"
      subscription_status: "active" | "expired" | "cancelled"
      user_role: "student" | "teacher" | "superadmin" | "center_admin"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      achievement_category: [
        "practice",
        "streak",
        "xp",
        "mock",
        "accuracy",
        "correct_total",
        "mock_threshold",
        "subject_correct",
        "difficulty_mastery",
        "difficulty_pyramid",
        "time_spent",
        "sessions_completed",
        "subjects_practiced",
        "bookmarks",
        "days_registered",
        "today_volume",
      ],
      audit_action: [
        "user_login",
        "user_logout",
        "user_create",
        "user_delete",
        "user_role_change",
        "user_suspend",
        "password_reset",
        "group_create",
        "group_delete",
        "group_member_add",
        "group_member_remove",
        "homework_create",
        "homework_delete",
        "homework_update",
        "homework_assign",
        "attendance_mark",
        "subscription_create",
        "subscription_update",
        "mock_exam_create",
        "mock_exam_delete",
        "center_create",
        "center_delete",
        "center_suspension",
        "admin_action",
        "data_export",
        "document_upload",
      ],
      center_status: ["active", "pending", "suspended"],
      center_tier: ["starter", "professional", "enterprise"],
      difficulty_filter: ["easy", "medium", "hard", "mixed"],
      difficulty_level: ["easy", "medium", "hard"],
      mock_exam_type: ["mini", "full", "b2b_custom"],
      mock_grade: ["A+", "A", "B+", "B", "C", "F"],
      notification_link: [
        "dashboard",
        "practice",
        "mock_exams",
        "leaderboard",
        "profile",
      ],
      notification_type: [
        "exam",
        "goal",
        "streak",
        "mock",
        "achievement",
        "b2b",
        "report",
      ],
      option_id: ["A", "B", "C", "D"],
      practice_mode: ["practice", "wrong_questions", "bookmarks"],
      subject_id: [
        "mathematics",
        "english",
        "physics",
        "chemistry",
        "biology",
        "uzbek",
        "history",
        "geography",
        "computer_science",
        "russian",
        "uzbekistan_history",
      ],
      subscription_status: ["active", "expired", "cancelled"],
      user_role: ["student", "teacher", "superadmin", "center_admin"],
    },
  },
} as const

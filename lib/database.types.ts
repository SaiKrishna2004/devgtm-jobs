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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      account_audit: {
        Row: {
          created_at: string
          detail: NonNullable<Json>
          event: string
          id: number
          subject_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail?: NonNullable<Json>
          event: string
          id?: number
          subject_id: string
        }
        Update: {
          created_at?: string
          detail?: NonNullable<Json>
          event?: string
          id?: number
          subject_id?: string
        }
        Relationships: []
      }
      admin_actions: {
        Row: {
          action: string
          admin_id: string
          created_at: string
          id: number
          note: string | null
          target_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_id: string
          created_at?: string
          id?: number
          note?: string | null
          target_id: string
        }
        Update: {
          action?: string
          admin_id?: string
          created_at?: string
          id?: number
          note?: string | null
          target_id?: string
        }
        Relationships: []
      }
      alert_sends: {
        Row: {
          job_id: string
          sent_at: string
          subscriber_id: string
        }
        ComputedFields: never
        Insert: {
          job_id: string
          sent_at?: string
          subscriber_id: string
        }
        Update: {
          job_id?: string
          sent_at?: string
          subscriber_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alert_sends_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alert_sends_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "live_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alert_sends_subscriber_id_fkey"
            columns: ["subscriber_id"]
            isOneToOne: false
            referencedRelation: "subscribers"
            referencedColumns: ["id"]
          },
        ]
      }
      applications: {
        Row: {
          applicant_user_id: string | null
          created_at: string
          email: string
          id: string
          job_id: string
          linkedin_url: string | null
          name: string
          note: string | null
          resume_path: string | null
          status: string
          status_updated_at: string
        }
        ComputedFields: never
        Insert: {
          applicant_user_id?: string | null
          created_at?: string
          email: string
          id?: string
          job_id: string
          linkedin_url?: string | null
          name: string
          note?: string | null
          resume_path?: string | null
          status?: string
          status_updated_at?: string
        }
        Update: {
          applicant_user_id?: string | null
          created_at?: string
          email?: string
          id?: string
          job_id?: string
          linkedin_url?: string | null
          name?: string
          note?: string | null
          resume_path?: string | null
          status?: string
          status_updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "applications_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "live_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      apply_clicks: {
        Row: {
          created_at: string
          id: number
          job_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          job_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: number
          job_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "apply_clicks_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "apply_clicks_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "live_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      board_state: {
        Row: {
          company_id: string
          consecutive_failures: number
          content_hash: string | null
          kept_count: number
          last_changed_at: string | null
          last_checked_at: string | null
          last_duration_ms: number | null
          last_error: string | null
          last_ok_at: string | null
          listing_count: number
          rejected_title: number
          rejected_url: number
        }
        ComputedFields: never
        Insert: {
          company_id: string
          consecutive_failures?: number
          content_hash?: string | null
          kept_count?: number
          last_changed_at?: string | null
          last_checked_at?: string | null
          last_duration_ms?: number | null
          last_error?: string | null
          last_ok_at?: string | null
          listing_count?: number
          rejected_title?: number
          rejected_url?: number
        }
        Update: {
          company_id?: string
          consecutive_failures?: number
          content_hash?: string | null
          kept_count?: number
          last_changed_at?: string | null
          last_checked_at?: string | null
          last_duration_ms?: number | null
          last_error?: string | null
          last_ok_at?: string | null
          listing_count?: number
          rejected_title?: number
          rejected_url?: number
        }
        Relationships: [
          {
            foreignKeyName: "board_state_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "board_state_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "company_hiring_signals"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          ats: string
          ats_slug: string | null
          category: string | null
          created_at: string
          created_by: string | null
          devtool_verified: boolean
          docs_url: string | null
          domain: string
          github_org: string | null
          github_stars: number | null
          id: string
          logo_checked_at: string | null
          logo_url: string | null
          name: string
          one_liner: string | null
          opted_out: boolean
          opted_out_at: string | null
          slug: string
          verification_notes: string | null
          website: string | null
        }
        ComputedFields: never
        Insert: {
          ats?: string
          ats_slug?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          devtool_verified?: boolean
          docs_url?: string | null
          domain: string
          github_org?: string | null
          github_stars?: number | null
          id?: string
          logo_checked_at?: string | null
          logo_url?: string | null
          name: string
          one_liner?: string | null
          opted_out?: boolean
          opted_out_at?: string | null
          slug: string
          verification_notes?: string | null
          website?: string | null
        }
        Update: {
          ats?: string
          ats_slug?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          devtool_verified?: boolean
          docs_url?: string | null
          domain?: string
          github_org?: string | null
          github_stars?: number | null
          id?: string
          logo_checked_at?: string | null
          logo_url?: string | null
          name?: string
          one_liner?: string | null
          opted_out?: boolean
          opted_out_at?: string | null
          slug?: string
          verification_notes?: string | null
          website?: string | null
        }
        Relationships: []
      }
      email_suppression: {
        Row: {
          created_at: string
          email: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          reason?: string
        }
        Relationships: []
      }
      fx_rates: {
        Row: {
          currency: string
          fetched_at: string
          rate_date: string
          usd_per: number
        }
        ComputedFields: never
        Insert: {
          currency: string
          fetched_at?: string
          rate_date: string
          usd_per: number
        }
        Update: {
          currency?: string
          fetched_at?: string
          rate_date?: string
          usd_per?: number
        }
        Relationships: []
      }
      ingest_runs: {
        Row: {
          companies_checked: number | null
          errors: Json | null
          finished_at: string | null
          id: number
          jobs_closed: number | null
          jobs_listed: number | null
          jobs_new: number | null
          jobs_seen: number | null
          started_at: string
        }
        ComputedFields: never
        Insert: {
          companies_checked?: number | null
          errors?: Json | null
          finished_at?: string | null
          id?: number
          jobs_closed?: number | null
          jobs_listed?: number | null
          jobs_new?: number | null
          jobs_seen?: number | null
          started_at?: string
        }
        Update: {
          companies_checked?: number | null
          errors?: Json | null
          finished_at?: string | null
          id?: number
          jobs_closed?: number | null
          jobs_listed?: number | null
          jobs_new?: number | null
          jobs_seen?: number | null
          started_at?: string
        }
        Relationships: []
      }
      job_reports: {
        Row: {
          created_at: string
          id: number
          job_id: string
          note: string | null
          reason: string
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          job_id: string
          note?: string | null
          reason: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Update: {
          created_at?: string
          id?: number
          job_id?: string
          note?: string | null
          reason?: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "job_reports_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_reports_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "live_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      jobs: {
        Row: {
          apply_url: string | null
          card_key: string | null
          closed_at: string | null
          company_id: string
          content_hash: string | null
          countries: string[]
          created_at: string
          dedupe_key: string | null
          description_html: string | null
          external_id: string
          first_live_at: string | null
          first_seen_at: string
          id: string
          is_founding: boolean
          last_seen_at: string
          last_verified_at: string
          level: string | null
          location: string | null
          pay_checked_at: string | null
          pay_usd: number | null
          posted_at: string | null
          posted_by: string | null
          region: string | null
          rejection_reason: string | null
          role_family: string
          salary_basis: string | null
          salary_currency: string | null
          salary_max: number | null
          salary_min: number | null
          salary_period: string | null
          seniority: string | null
          source: string
          status: string
          title: string
          visa_sponsorship: boolean | null
          workplace: string
          years_bucket: string | null
          years_min: number | null
        }
        ComputedFields: never
        Insert: {
          apply_url?: string | null
          card_key?: string | null
          closed_at?: string | null
          company_id: string
          content_hash?: string | null
          countries?: string[]
          created_at?: string
          dedupe_key?: never
          description_html?: string | null
          external_id: string
          first_live_at?: string | null
          first_seen_at?: string
          id?: string
          is_founding?: boolean
          last_seen_at?: string
          last_verified_at?: string
          level?: never
          location?: string | null
          pay_checked_at?: string | null
          pay_usd?: number | null
          posted_at?: string | null
          posted_by?: string | null
          region?: string | null
          rejection_reason?: string | null
          role_family: string
          salary_basis?: string | null
          salary_currency?: string | null
          salary_max?: number | null
          salary_min?: number | null
          salary_period?: string | null
          seniority?: string | null
          source: string
          status?: string
          title: string
          visa_sponsorship?: boolean | null
          workplace?: string
          years_bucket?: never
          years_min?: number | null
        }
        Update: {
          apply_url?: string | null
          card_key?: string | null
          closed_at?: string | null
          company_id?: string
          content_hash?: string | null
          countries?: string[]
          created_at?: string
          dedupe_key?: never
          description_html?: string | null
          external_id?: string
          first_live_at?: string | null
          first_seen_at?: string
          id?: string
          is_founding?: boolean
          last_seen_at?: string
          last_verified_at?: string
          level?: never
          location?: string | null
          pay_checked_at?: string | null
          pay_usd?: number | null
          posted_at?: string | null
          posted_by?: string | null
          region?: string | null
          rejection_reason?: string | null
          role_family?: string
          salary_basis?: string | null
          salary_currency?: string | null
          salary_max?: number | null
          salary_min?: number | null
          salary_period?: string | null
          seniority?: string | null
          source?: string
          status?: string
          title?: string
          visa_sponsorship?: boolean | null
          workplace?: string
          years_bucket?: never
          years_min?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "company_hiring_signals"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          country: string | null
          created_at: string
          default_resume_path: string | null
          full_name: string | null
          headline: string | null
          id: string
          intent: string | null
          linkedin_url: string | null
          onboarded_at: string | null
          role: string
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          created_at?: string
          default_resume_path?: string | null
          full_name?: string | null
          headline?: string | null
          id: string
          intent?: string | null
          linkedin_url?: string | null
          onboarded_at?: string | null
          role?: string
        }
        Update: {
          country?: string | null
          created_at?: string
          default_resume_path?: string | null
          full_name?: string | null
          headline?: string | null
          id?: string
          intent?: string | null
          linkedin_url?: string | null
          onboarded_at?: string | null
          role?: string
        }
        Relationships: []
      }
      rate_limit_events: {
        Row: {
          at: string
          key: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          key: string
        }
        Update: {
          at?: string
          key?: string
        }
        Relationships: []
      }
      saved_jobs: {
        Row: {
          job_id: string
          notes: string | null
          stage: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          job_id: string
          notes?: string | null
          stage?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          job_id?: string
          notes?: string | null
          stage?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_jobs_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_jobs_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "live_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_searches: {
        Row: {
          created_at: string
          id: string
          last_viewed_at: string
          name: string
          params: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_viewed_at?: string
          name: string
          params: NonNullable<Json>
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_viewed_at?: string
          name?: string
          params?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      subscribers: {
        Row: {
          confirm_token: string
          confirmed: boolean
          created_at: string
          email: string
          filters: NonNullable<Json>
          id: string
          unsubscribed: boolean
        }
        ComputedFields: never
        Insert: {
          confirm_token?: string
          confirmed?: boolean
          created_at?: string
          email: string
          filters?: NonNullable<Json>
          id?: string
          unsubscribed?: boolean
        }
        Update: {
          confirm_token?: string
          confirmed?: boolean
          created_at?: string
          email?: string
          filters?: NonNullable<Json>
          id?: string
          unsubscribed?: boolean
        }
        Relationships: []
      }
    }
    Views: {
      company_hiring_signals: {
        Row: {
          category: string | null
          domain: string | null
          families_hiring: string[] | null
          gtm_roles_opened_30d: number | null
          id: string | null
          last_new_role_at: string | null
          name: string | null
          open_gtm_roles: number | null
          slug: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      live_jobs: {
        Row: {
          card_key: string | null
          company_category: string | null
          company_id: string | null
          company_name: string | null
          company_slug: string | null
          countries: string[] | null
          dedupe_key: string | null
          first_seen_at: string | null
          id: string | null
          is_founding: boolean | null
          last_verified_at: string | null
          level: string | null
          location: string | null
          pay_usd: number | null
          posted_at: string | null
          region: string | null
          role_family: string | null
          salary_basis: string | null
          salary_currency: string | null
          salary_max: number | null
          salary_min: number | null
          salary_period: string | null
          seniority: string | null
          shown_at: string | null
          title: string | null
          visa_sponsorship: boolean | null
          workplace: string | null
          years_bucket: string | null
          years_min: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "company_hiring_signals"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      admin_approve_job: { Args: { p_job: string }; Returns: undefined }
      admin_audit_log: {
        Args: { p_limit?: number }
        Returns: {
          action: string
          admin_email: string
          created_at: string
          id: number
          note: string
          target_id: string
          target_label: string
        }[]
      }
      admin_pending_count: { Args: Record<PropertyKey, never>; Returns: number }
      admin_reject_job: {
        Args: { p_job: string; p_reason: string }
        Returns: undefined
      }
      admin_resolve_report: {
        Args: { p_close_job: boolean; p_report: number }
        Returns: undefined
      }
      admin_review_queue: {
        Args: Record<PropertyKey, never>
        Returns: {
          company_domain: string
          company_id: string
          company_name: string
          created_at: string
          description_html: string
          domain_match: boolean
          duplicate_live: boolean
          free_mail: boolean
          id: string
          location: string
          poster_email: string
          role_family: string
          salary_currency: string
          salary_max: number
          salary_min: number
          salary_period: string
          title: string
          workplace: string
        }[]
      }
      admin_set_company_opt_out: {
        Args: { p_company: string; p_out: boolean }
        Returns: undefined
      }
      application_status_rank: { Args: { p: string }; Returns: number }
      check_rate_limit: {
        Args: { p_key: string; p_max: number; p_window: string }
        Returns: boolean
      }
      closed_job_stub: {
        Args: { p_id: string }
        Returns: {
          company_id: string
          company_name: string
          company_slug: string
          id: string
          role_family: string
          title: string
        }[]
      }
      company_listed: { Args: { p_company: string }; Returns: boolean }
      confirm_subscription: { Args: { p_token: string }; Returns: boolean }
      feed: { Args: { p: Json }; Returns: Json }
      feed_card:
        | { Args: { locs: string[]; rep: string }; Returns: Json }
        | { Args: { locs: string[]; rep: string; sig: Json }; Returns: Json }
      feed_cond: { Args: { name: string; p: Json }; Returns: string }
      feed_count: {
        Args: { kind: string; p: Json; skip: string }
        Returns: number
      }
      feed_facet_counts: { Args: { facet: string; p: Json }; Returns: Json }
      feed_facets: { Args: { p: Json }; Returns: Json }
      feed_new_since: { Args: { p: Json }; Returns: number }
      feed_ordered: {
        Args: { p: Json }
        Returns: {
          card_key: string
          company_id: string
          locs: string[]
          pos: number
          rep_id: string
        }[]
      }
      feed_signals: { Args: { company_ids: string[] }; Returns: Json }
      feed_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      feed_top: { Args: { lim: number; p: Json }; Returns: Json }
      feed_where: { Args: { p: Json; skip?: string }; Returns: string }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_free_email_domain: { Args: { p_domain: string }; Returns: boolean }
      job_dedupe_key: {
        Args: { p_company: string; p_title: string; p_workplace: string }
        Returns: string
      }
      job_level: { Args: { s: string }; Returns: string }
      job_pay_usd: {
        Args: { cur: string; period: string; pmax: number; pmin: number }
        Returns: number
      }
      last_ingest_at: { Args: Record<PropertyKey, never>; Returns: string }
      my_applications: {
        Args: Record<PropertyKey, never>
        Returns: {
          company_name: string
          company_slug: string
          created_at: string
          id: string
          job_id: string
          job_open: boolean
          job_title: string
          status: string
          status_updated_at: string
        }[]
      }
      my_saved_jobs: {
        Args: Record<PropertyKey, never>
        Returns: {
          company_name: string
          company_slug: string
          job_id: string
          job_open: boolean
          job_title: string
          stage: string
          updated_at: string
        }[]
      }
      poster_owns_domain: { Args: { p_company: string }; Returns: boolean }
      purge_old_data: { Args: Record<PropertyKey, never>; Returns: Json }
      refresh_pay_usd: { Args: Record<PropertyKey, never>; Returns: number }
      set_application_status: {
        Args: { p_app: string; p_status: string }
        Returns: string
      }
      unsubscribe: { Args: { p_token: string }; Returns: boolean }
      usd_per: { Args: { cur: string }; Returns: number }
      years_bucket: { Args: { y: number }; Returns: string }
    }
    Enums: {
      [_ in never]: never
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

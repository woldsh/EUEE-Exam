export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type AcademicStream = "natural-science" | "social-science" | "both";

type Table<Row, Insert, Update = Partial<Row>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      users: Table<
        { id: string; telegram_id: string; display_name: string | null; username: string | null; locale: string | null; is_suspended: boolean; referred_by?: string | null; created_at: string; updated_at: string },
        { id: string; telegram_id: string; display_name?: string | null; username?: string | null; locale?: string | null; is_suspended?: boolean; referred_by?: string | null; created_at?: string; updated_at?: string }
      >;
      subjects: Table<
        { id: string; name: string; slug: string; description: string | null; stream: AcademicStream; image_url?: string | null; created_at: string; updated_at: string },
        { id?: string; name: string; slug: string; description?: string | null; stream?: AcademicStream; image_url?: string | null; created_at?: string; updated_at?: string }
      >;
      exams: Table<
        { id: string; name: string; year: number; month: number | null; description: string | null; duration_minutes?: number; created_at: string; updated_at: string },
        { id?: string; name: string; year: number; month?: number | null; description?: string | null; duration_minutes?: number; created_at?: string; updated_at?: string }
      >;
      topics: Table<
        { id: string; subject_id: string; name: string; slug: string; description: string | null; created_at: string; updated_at: string },
        { id?: string; subject_id: string; name: string; slug: string; description?: string | null; created_at?: string; updated_at?: string }
      >;
      questions: Table<
        { id: string; subject_id: string; exam_id: string | null; topic_id: string | null; question_text: string; option_a: string; option_b: string; option_c: string; option_d: string; correct_answer: "A" | "B" | "C" | "D"; explanation: string | null; image_url: string | null; difficulty: "easy" | "medium" | "hard"; source: string | null; question_number: number | null; created_at: string; updated_at: string },
        { id?: string; subject_id: string; exam_id?: string | null; topic_id?: string | null; question_text: string; option_a: string; option_b: string; option_c: string; option_d: string; correct_answer: "A" | "B" | "C" | "D"; explanation?: string | null; image_url?: string | null; difficulty?: "easy" | "medium" | "hard"; source?: string | null; question_number?: number | null; created_at?: string; updated_at?: string }
      >;
      exam_attempts: Table<
        { id: string; user_id: string; subject_id: string | null; exam_id: string | null; attempt_type: "practice" | "mock"; status: "in_progress" | "completed" | "abandoned"; total_questions: number; score: number | null; started_at: string; completed_at: string | null; created_at: string; updated_at: string },
        { id?: string; user_id: string; subject_id?: string | null; exam_id?: string | null; attempt_type: "practice" | "mock"; status?: "in_progress" | "completed" | "abandoned"; total_questions: number; score?: number | null; started_at?: string; completed_at?: string | null; created_at?: string; updated_at?: string }
      >;
      attempt_answers: Table<
        { id: string; attempt_id: string; user_id: string; question_id: string; question_order: number | null; selected_answer: "A" | "B" | "C" | "D" | null; is_correct: boolean | null; answered_at: string | null; created_at: string; updated_at: string },
        { id?: string; attempt_id: string; user_id: string; question_id: string; question_order?: number | null; selected_answer?: "A" | "B" | "C" | "D" | null; is_correct?: boolean | null; answered_at?: string | null; created_at?: string; updated_at?: string }
      >;
      bookmarks: Table<
        { id: string; user_id: string; question_id: string; created_at: string },
        { id?: string; user_id: string; question_id: string; created_at?: string }
      >;
      subscription_requests: Table<
        {
          id: string;
          user_id: string;
          subject_id: string | null;
          stream: AcademicStream;
          plan_code: "monthly" | "quarterly" | "yearly";
          plan_name: string;
          amount_etb: number;
          duration_days: number;
          payment_method: "telebirr" | "cbe";
          transaction_reference: string;
          status: "pending" | "approved" | "rejected";
          admin_note: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          starts_at: string | null;
          expires_at: string | null;
          resubmission_of?: string | null;
          promo_code?: string | null;
          discount_etb?: number;
          group_bundle_code?: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          user_id: string;
          subject_id?: string | null;
          stream?: AcademicStream;
          plan_code: "monthly" | "quarterly" | "yearly";
          plan_name: string;
          amount_etb: number;
          duration_days: number;
          payment_method: "telebirr" | "cbe";
          transaction_reference: string;
          status?: "pending" | "approved" | "rejected";
          admin_note?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          starts_at?: string | null;
          expires_at?: string | null;
          resubmission_of?: string | null;
          promo_code?: string | null;
          discount_etb?: number;
          group_bundle_code?: string | null;
          created_at?: string;
          updated_at?: string;
        }
      >;
      promo_codes: Table<
        {
          id: string;
          code: string;
          kind: "discount_percent" | "discount_fixed" | "free_trial";
          discount_value: number;
          trial_days: number;
          stream: AcademicStream;
          max_uses: number | null;
          used_count: number;
          expires_at: string | null;
          is_active: boolean;
          note: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          code: string;
          kind: "discount_percent" | "discount_fixed" | "free_trial";
          discount_value?: number;
          trial_days?: number;
          stream?: AcademicStream;
          max_uses?: number | null;
          used_count?: number;
          expires_at?: string | null;
          is_active?: boolean;
          note?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        }
      >;
      promo_redemptions: Table<
        {
          id: string;
          promo_code_id: string;
          user_id: string;
          subscription_request_id: string | null;
          discount_etb: number;
          trial_days_granted: number;
          created_at: string;
        },
        {
          id?: string;
          promo_code_id: string;
          user_id: string;
          subscription_request_id?: string | null;
          discount_etb?: number;
          trial_days_granted?: number;
          created_at?: string;
        }
      >;
      group_bundles: Table<
        {
          id: string;
          code: string;
          creator_user_id: string;
          stream: "natural-science" | "social-science";
          plan_code: "monthly" | "quarterly" | "yearly";
          target_size: number;
          discount_percent: number;
          status: "open" | "full" | "expired";
          expires_at: string;
          created_at: string;
        },
        {
          id?: string;
          code: string;
          creator_user_id: string;
          stream: "natural-science" | "social-science";
          plan_code: "monthly" | "quarterly" | "yearly";
          target_size: number;
          discount_percent: number;
          status?: "open" | "full" | "expired";
          expires_at?: string;
          created_at?: string;
        }
      >;
      group_bundle_members: Table<
        {
          id: string;
          bundle_id: string;
          user_id: string;
          subscription_request_id: string | null;
          joined_at: string;
        },
        {
          id?: string;
          bundle_id: string;
          user_id: string;
          subscription_request_id?: string | null;
          joined_at?: string;
        }
      >;
      mock_exam_events: Table<
        {
          id: string;
          title: string;
          description: string | null;
          stream: AcademicStream;
          subject_id: string;
          exam_id: string;
          starts_at: string;
          ends_at: string;
          duration_minutes: number;
          is_published: boolean;
          notified_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          title: string;
          description?: string | null;
          stream?: AcademicStream;
          subject_id: string;
          exam_id: string;
          starts_at: string;
          ends_at: string;
          duration_minutes?: number;
          is_published?: boolean;
          notified_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        }
      >;
      mock_exam_submissions: Table<
        {
          id: string;
          event_id: string;
          user_id: string;
          answers_json: Json;
          score: number;
          total_questions: number;
          accuracy_pct: number;
          duration_seconds: number;
          submitted_at: string;
        },
        {
          id?: string;
          event_id: string;
          user_id: string;
          answers_json?: Json;
          score?: number;
          total_questions?: number;
          accuracy_pct?: number;
          duration_seconds?: number;
          submitted_at?: string;
        }
      >;
      daily_quiz_posts: Table<
        {
          id: string;
          question_id: string;
          channel_username: string;
          telegram_message_id: number | null;
          poll_id: string | null;
          posted_at: string;
        },
        {
          id?: string;
          question_id: string;
          channel_username: string;
          telegram_message_id?: number | null;
          poll_id?: string | null;
          posted_at?: string;
        }
      >;
      referral_earnings: Table<
        {
          id: string;
          referrer_id: string;
          referred_user_id: string;
          subscription_request_id: string;
          amount_etb: number;
          created_at: string;
        },
        {
          id?: string;
          referrer_id: string;
          referred_user_id: string;
          subscription_request_id: string;
          amount_etb: number;
          created_at?: string;
        }
      >;
      withdrawal_requests: Table<
        {
          id: string;
          user_id: string;
          wallet: string;
          amount_etb: number;
          payout_method: "telebirr" | "cbe";
          account_details: string;
          status: "pending" | "paid" | "rejected";
          admin_note: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          user_id: string;
          wallet?: string;
          amount_etb: number;
          payout_method: "telebirr" | "cbe";
          account_details: string;
          status?: "pending" | "paid" | "rejected";
          admin_note?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        }
      >;
      subscription_plans: Table<
        {
          code: "monthly" | "quarterly" | "yearly";
          name: string;
          duration_label: string;
          duration_days: number;
          amount_etb: number;
          billing_label: string;
          badge: string | null;
          sort_order: number;
          updated_at: string;
        },
        {
          code: "monthly" | "quarterly" | "yearly";
          name: string;
          duration_label: string;
          duration_days: number;
          amount_etb: number;
          billing_label?: string;
          badge?: string | null;
          sort_order?: number;
          updated_at?: string;
        }
      >;
      notifications: Table<
        {
          id: string;
          user_id: string;
          type: "payment_approved" | "payment_rejected" | "subscription_expiring" | "new_course" | "new_exam";
          title: string;
          message: string;
          href: string;
          dedupe_key: string;
          read_at: string | null;
          created_at: string;
        },
        {
          id?: string;
          user_id: string;
          type: "payment_approved" | "payment_rejected" | "subscription_expiring" | "new_course" | "new_exam";
          title: string;
          message: string;
          href?: string;
          dedupe_key: string;
          read_at?: string | null;
          created_at?: string;
        }
      >;
      payment_receipts: Table<
        {
          id: string;
          subscription_request_id: string;
          user_id: string;
          receipt_number: string;
          plan_name: string;
          stream: AcademicStream;
          amount_etb: number;
          payment_method: "telebirr" | "cbe";
          transaction_reference: string;
          issued_at: string;
          expires_at: string;
        },
        {
          id?: string;
          subscription_request_id: string;
          user_id: string;
          receipt_number: string;
          plan_name: string;
          stream: AcademicStream;
          amount_etb: number;
          payment_method: "telebirr" | "cbe";
          transaction_reference: string;
          issued_at?: string;
          expires_at: string;
        }
      >;
      subscription_request_audit: Table<
        {
          id: number;
          subscription_request_id: string;
          user_id: string;
          actor_user_id: string | null;
          event_type: "submitted" | "resubmitted" | "payment_approved" | "payment_rejected" | "access_granted" | "access_revoked" | "access_updated";
          old_values: Json | null;
          new_values: Json;
          created_at: string;
        },
        {
          id?: number;
          subscription_request_id: string;
          user_id: string;
          actor_user_id?: string | null;
          event_type: "submitted" | "resubmitted" | "payment_approved" | "payment_rejected" | "access_granted" | "access_revoked" | "access_updated";
          old_values?: Json | null;
          new_values: Json;
          created_at?: string;
        }
      >;
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

export type TelegramSessionUser = {
  id: string;
  displayName: string;
  username: string | null;
  isAdmin: boolean;
};

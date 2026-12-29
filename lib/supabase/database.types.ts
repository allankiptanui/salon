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
      admin_approval_requests: {
        Row: {
          action_type: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          payload: NonNullable<Json>
          reason: string
          requested_by: string
          salon_id: string
          status: string
          target_id: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          action_type: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          payload?: NonNullable<Json>
          reason: string
          requested_by: string
          salon_id: string
          status?: string
          target_id: string
          target_type: string
        }
        Update: {
          action_type?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          payload?: NonNullable<Json>
          reason?: string
          requested_by?: string
          salon_id?: string
          status?: string
          target_id?: string
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_approval_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_approval_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_approval_requests_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      api_rate_limits: {
        Row: {
          hit_count: number
          key_hash: string
          updated_at: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          hit_count: number
          key_hash: string
          updated_at?: string
          window_start: string
        }
        Update: {
          hit_count?: number
          key_hash?: string
          updated_at?: string
          window_start?: string
        }
        Relationships: []
      }
      appointment_consent_records: {
        Row: {
          accepted: boolean
          accepted_at: string
          appointment_id: string
          consent_type: string
          created_at: string
          customer_id: string | null
          id: string
          policy_version_id: string | null
          salon_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          accepted: boolean
          accepted_at?: string
          appointment_id: string
          consent_type: string
          created_at?: string
          customer_id?: string | null
          id?: string
          policy_version_id?: string | null
          salon_id: string
          source?: string
        }
        Update: {
          accepted?: boolean
          accepted_at?: string
          appointment_id?: string
          consent_type?: string
          created_at?: string
          customer_id?: string | null
          id?: string
          policy_version_id?: string | null
          salon_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_consent_records_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_consent_records_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_consent_records_policy_version_id_fkey"
            columns: ["policy_version_id"]
            isOneToOne: false
            referencedRelation: "salon_policy_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_consent_records_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_discounts: {
        Row: {
          actor_id: string
          appointment_id: string
          branch_id: string
          created_at: string
          discount_amount: number
          gross_price: number
          id: string
          idempotency_key: string
          net_price: number
          reason: string
          rule_id: string
          rule_snapshot: NonNullable<Json>
          salon_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          appointment_id: string
          branch_id: string
          created_at?: string
          discount_amount: number
          gross_price: number
          id?: string
          idempotency_key: string
          net_price: number
          reason: string
          rule_id: string
          rule_snapshot: NonNullable<Json>
          salon_id: string
        }
        Update: {
          actor_id?: string
          appointment_id?: string
          branch_id?: string
          created_at?: string
          discount_amount?: number
          gross_price?: number
          id?: string
          idempotency_key?: string
          net_price?: number
          reason?: string
          rule_id?: string
          rule_snapshot?: NonNullable<Json>
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_discounts_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_discounts_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_discounts_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "appointment_discounts_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "discount_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_discounts_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_followups: {
        Row: {
          appointment_id: string
          assigned_to: string | null
          branch_id: string
          created_at: string
          created_by: string | null
          followup_type: string
          id: string
          reason: string | null
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          salon_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          assigned_to?: string | null
          branch_id: string
          created_at?: string
          created_by?: string | null
          followup_type: string
          id?: string
          reason?: string | null
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          salon_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          appointment_id?: string
          assigned_to?: string | null
          branch_id?: string
          created_at?: string
          created_by?: string | null
          followup_type?: string
          id?: string
          reason?: string | null
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          salon_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_followups_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_followups_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_followups_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_followups_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_followups_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_followups_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_replacement_requests: {
        Row: {
          appointment_id: string
          branch_id: string
          created_at: string
          customer_responded_at: string | null
          customer_status: string
          decision_note: string | null
          id: string
          manager_decided_at: string | null
          manager_decided_by: string | null
          manager_status: string
          original_staff_id: string
          proposed_staff_id: string | null
          requested_by: string
          salon_id: string
          stylist_reason: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          branch_id: string
          created_at?: string
          customer_responded_at?: string | null
          customer_status?: string
          decision_note?: string | null
          id?: string
          manager_decided_at?: string | null
          manager_decided_by?: string | null
          manager_status?: string
          original_staff_id: string
          proposed_staff_id?: string | null
          requested_by: string
          salon_id: string
          stylist_reason: string
          updated_at?: string
        }
        Update: {
          appointment_id?: string
          branch_id?: string
          created_at?: string
          customer_responded_at?: string | null
          customer_status?: string
          decision_note?: string | null
          id?: string
          manager_decided_at?: string | null
          manager_decided_by?: string | null
          manager_status?: string
          original_staff_id?: string
          proposed_staff_id?: string | null
          requested_by?: string
          salon_id?: string
          stylist_reason?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_replacement_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "appointment_replacement_requests_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_replacement_requests_manager_decided_by_fkey"
            columns: ["manager_decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_replacement_requests_original_staff_id_fkey"
            columns: ["original_staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_replacement_requests_proposed_staff_id_fkey"
            columns: ["proposed_staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_replacement_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_replacement_requests_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_reviews: {
        Row: {
          appointment_id: string
          comment: string | null
          created_at: string
          customer_id: string
          id: string
          moderated_at: string | null
          moderated_by: string | null
          rating: number
          salon_id: string
          service_id: string
          staff_id: string
          status: string
          verified_completed: boolean
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          comment?: string | null
          created_at?: string
          customer_id: string
          id?: string
          moderated_at?: string | null
          moderated_by?: string | null
          rating: number
          salon_id: string
          service_id: string
          staff_id: string
          status?: string
          verified_completed?: boolean
        }
        Update: {
          appointment_id?: string
          comment?: string | null
          created_at?: string
          customer_id?: string
          id?: string
          moderated_at?: string | null
          moderated_by?: string | null
          rating?: number
          salon_id?: string
          service_id?: string
          staff_id?: string
          status?: string
          verified_completed?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "appointment_reviews_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_reviews_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_reviews_moderated_by_fkey"
            columns: ["moderated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_reviews_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_reviews_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "salon_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_reviews_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      appointment_service_attributions: {
        Row: {
          appointment_id: string
          branch_id: string
          created_at: string
          gross_amount: number
          id: string
          reason: string
          recorded_by: string
          salon_id: string
          service_id: string
          staff_id: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          branch_id: string
          created_at?: string
          gross_amount: number
          id?: string
          reason: string
          recorded_by: string
          salon_id: string
          service_id: string
          staff_id: string
        }
        Update: {
          appointment_id?: string
          branch_id?: string
          created_at?: string
          gross_amount?: number
          id?: string
          reason?: string
          recorded_by?: string
          salon_id?: string
          service_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_service_attribution_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "appointment_service_attributions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_service_attributions_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_service_attributions_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_service_attributions_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "salon_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_service_attributions_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      appointment_slot_holds: {
        Row: {
          branch_id: string
          created_at: string
          created_by: string
          ends_at: string
          expires_at: string
          id: string
          queue_entry_id: string
          salon_id: string
          service_id: string
          staff_id: string
          starts_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          created_by: string
          ends_at: string
          expires_at: string
          id?: string
          queue_entry_id: string
          salon_id: string
          service_id: string
          staff_id: string
          starts_at: string
          status?: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          created_by?: string
          ends_at?: string
          expires_at?: string
          id?: string
          queue_entry_id?: string
          salon_id?: string
          service_id?: string
          staff_id?: string
          starts_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_slot_holds_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "appointment_slot_holds_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_slot_holds_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_slot_holds_queue_entry_id_fkey"
            columns: ["queue_entry_id"]
            isOneToOne: false
            referencedRelation: "walk_in_queue_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_slot_holds_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_slot_holds_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "salon_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_slot_holds_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_tips: {
        Row: {
          amount: number
          appointment_id: string
          branch_id: string
          created_at: string
          currency: string
          customer_id: string
          id: string
          method: string
          paid_out_at: string | null
          paid_out_by: string | null
          payout_idempotency_key: string | null
          payout_method: string | null
          payout_reference: string | null
          provider_reference: string | null
          reconciled_at: string | null
          reconciled_by: string | null
          reconciliation_idempotency_key: string | null
          recorded_by: string
          salon_id: string
          staff_id: string
          status: string
          submission_idempotency_key: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          appointment_id: string
          branch_id: string
          created_at?: string
          currency?: string
          customer_id: string
          id?: string
          method: string
          paid_out_at?: string | null
          paid_out_by?: string | null
          payout_idempotency_key?: string | null
          payout_method?: string | null
          payout_reference?: string | null
          provider_reference?: string | null
          reconciled_at?: string | null
          reconciled_by?: string | null
          reconciliation_idempotency_key?: string | null
          recorded_by: string
          salon_id: string
          staff_id: string
          status?: string
          submission_idempotency_key?: string | null
        }
        Update: {
          amount?: number
          appointment_id?: string
          branch_id?: string
          created_at?: string
          currency?: string
          customer_id?: string
          id?: string
          method?: string
          paid_out_at?: string | null
          paid_out_by?: string | null
          payout_idempotency_key?: string | null
          payout_method?: string | null
          payout_reference?: string | null
          provider_reference?: string | null
          reconciled_at?: string | null
          reconciled_by?: string | null
          reconciliation_idempotency_key?: string | null
          recorded_by?: string
          salon_id?: string
          staff_id?: string
          status?: string
          submission_idempotency_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "appointment_tips_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_tips_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_tips_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_tips_paid_out_by_fkey"
            columns: ["paid_out_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_tips_reconciled_by_fkey"
            columns: ["reconciled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_tips_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_tips_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_tips_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      appointment_workflow_events: {
        Row: {
          actor_id: string | null
          appointment_id: string
          created_at: string
          event_type: string
          from_status: string | null
          id: string
          metadata: NonNullable<Json>
          reason: string | null
          salon_id: string
          to_status: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          appointment_id: string
          created_at?: string
          event_type: string
          from_status?: string | null
          id?: string
          metadata?: NonNullable<Json>
          reason?: string | null
          salon_id: string
          to_status?: string | null
        }
        Update: {
          actor_id?: string | null
          appointment_id?: string
          created_at?: string
          event_type?: string
          from_status?: string | null
          id?: string
          metadata?: NonNullable<Json>
          reason?: string | null
          salon_id?: string
          to_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "appointment_workflow_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_workflow_events_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_workflow_events_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          age_category_id: string | null
          age_category_label_snapshot: string | null
          arrived_at: string | null
          branch_id: string
          cancellation_reason: string | null
          cancellation_source: string | null
          created_at: string
          customer_id: string | null
          deposit_waived_amount: number | null
          deposit_waived_at: string | null
          deposit_waived_by: string | null
          deposit_waiver_policy: string | null
          deposit_waiver_reason: string | null
          discount_amount: number
          discount_rule_id: string | null
          discounted_at: string | null
          discounted_by: string | null
          ends_at: string
          gross_price: number | null
          guest_email: string | null
          guest_idempotency_key: string | null
          guest_name: string | null
          guest_phone: string | null
          id: string
          idempotency_key: string | null
          notes: string | null
          payment_hold_expires_at: string | null
          payment_status: string
          price: number
          price_source: string | null
          price_variant_id: string | null
          recipient_age: number | null
          recipient_name: string | null
          salon_id: string
          service_duration_min_snapshot: number | null
          service_ended_at: string | null
          service_id: string
          service_started_at: string | null
          staff_id: string
          starts_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          age_category_id?: string | null
          age_category_label_snapshot?: string | null
          arrived_at?: string | null
          branch_id: string
          cancellation_reason?: string | null
          cancellation_source?: string | null
          created_at?: string
          customer_id?: string | null
          deposit_waived_amount?: number | null
          deposit_waived_at?: string | null
          deposit_waived_by?: string | null
          deposit_waiver_policy?: string | null
          deposit_waiver_reason?: string | null
          discount_amount?: number
          discount_rule_id?: string | null
          discounted_at?: string | null
          discounted_by?: string | null
          ends_at: string
          gross_price?: number | null
          guest_email?: string | null
          guest_idempotency_key?: string | null
          guest_name?: string | null
          guest_phone?: string | null
          id?: string
          idempotency_key?: string | null
          notes?: string | null
          payment_hold_expires_at?: string | null
          payment_status?: string
          price: number
          price_source?: string | null
          price_variant_id?: string | null
          recipient_age?: number | null
          recipient_name?: string | null
          salon_id: string
          service_duration_min_snapshot?: number | null
          service_ended_at?: string | null
          service_id: string
          service_started_at?: string | null
          staff_id: string
          starts_at: string
          status?: string
          updated_at?: string
        }
        Update: {
          age_category_id?: string | null
          age_category_label_snapshot?: string | null
          arrived_at?: string | null
          branch_id?: string
          cancellation_reason?: string | null
          cancellation_source?: string | null
          created_at?: string
          customer_id?: string | null
          deposit_waived_amount?: number | null
          deposit_waived_at?: string | null
          deposit_waived_by?: string | null
          deposit_waiver_policy?: string | null
          deposit_waiver_reason?: string | null
          discount_amount?: number
          discount_rule_id?: string | null
          discounted_at?: string | null
          discounted_by?: string | null
          ends_at?: string
          gross_price?: number | null
          guest_email?: string | null
          guest_idempotency_key?: string | null
          guest_name?: string | null
          guest_phone?: string | null
          id?: string
          idempotency_key?: string | null
          notes?: string | null
          payment_hold_expires_at?: string | null
          payment_status?: string
          price?: number
          price_source?: string | null
          price_variant_id?: string | null
          recipient_age?: number | null
          recipient_name?: string | null
          salon_id?: string
          service_duration_min_snapshot?: number | null
          service_ended_at?: string | null
          service_id?: string
          service_started_at?: string | null
          staff_id?: string
          starts_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_age_category_fk"
            columns: ["salon_id", "age_category_id"]
            isOneToOne: false
            referencedRelation: "salon_age_categories"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "appointments_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "appointments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_deposit_waived_by_fkey"
            columns: ["deposit_waived_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_discount_rule_id_fkey"
            columns: ["discount_rule_id"]
            isOneToOne: false
            referencedRelation: "discount_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_discounted_by_fkey"
            columns: ["discounted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_price_variant_fk"
            columns: ["price_variant_id"]
            isOneToOne: false
            referencedRelation: "service_price_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_salon_fk"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "salon_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_service_tenant_fk"
            columns: ["salon_id", "service_id"]
            isOneToOne: false
            referencedRelation: "salon_services"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "appointments_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "appointments_staff_tenant_fk"
            columns: ["salon_id", "staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["salon_id", "user_id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity: string
          entity_id: string | null
          id: number
          meta: NonNullable<Json>
          salon_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity: string
          entity_id?: string | null
          id?: never
          meta?: NonNullable<Json>
          salon_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: never
          meta?: NonNullable<Json>
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_salon_fk"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      branch_checkin_qr: {
        Row: {
          active: boolean
          branch_id: string
          created_at: string
          created_by: string | null
          id: string
          revoked_at: string | null
          salon_id: string
          token_ciphertext: string | null
          token_hash: string
          token_iv: string | null
          token_tag: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          branch_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          revoked_at?: string | null
          salon_id: string
          token_ciphertext?: string | null
          token_hash: string
          token_iv?: string | null
          token_tag?: string | null
        }
        Update: {
          active?: boolean
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          revoked_at?: string | null
          salon_id?: string
          token_ciphertext?: string | null
          token_hash?: string
          token_iv?: string | null
          token_tag?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "branch_checkin_qr_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "branch_checkin_qr_branch_salon_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "branch_checkin_qr_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "branch_checkin_qr_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_day_reconciliations: {
        Row: {
          branch_id: string
          business_date: string
          collections: number
          counted_closing: number
          created_at: string
          expected_closing: number
          expenses: number
          id: string
          note: string | null
          opening_float: number
          prepared_by: string
          refunds: number
          salon_id: string
          variance: number
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          business_date: string
          collections: number
          counted_closing: number
          created_at?: string
          expected_closing: number
          expenses: number
          id?: string
          note?: string | null
          opening_float: number
          prepared_by: string
          refunds: number
          salon_id: string
          variance: number
        }
        Update: {
          branch_id?: string
          business_date?: string
          collections?: number
          counted_closing?: number
          created_at?: string
          expected_closing?: number
          expenses?: number
          id?: string
          note?: string | null
          opening_float?: number
          prepared_by?: string
          refunds?: number
          salon_id?: string
          variance?: number
        }
        Relationships: [
          {
            foreignKeyName: "cash_day_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "cash_day_reconciliations_prepared_by_fkey"
            columns: ["prepared_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_day_reconciliations_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_drawer_entries: {
        Row: {
          amount: number
          branch_id: string
          category: string | null
          created_at: string
          created_by: string
          direction: string
          entry_type: string
          id: string
          idempotency_key: string | null
          note: string | null
          payment_id: string | null
          reference: string | null
          salon_id: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          branch_id: string
          category?: string | null
          created_at?: string
          created_by: string
          direction: string
          entry_type: string
          id?: string
          idempotency_key?: string | null
          note?: string | null
          payment_id?: string | null
          reference?: string | null
          salon_id: string
          session_id: string
        }
        Update: {
          amount?: number
          branch_id?: string
          category?: string | null
          created_at?: string
          created_by?: string
          direction?: string
          entry_type?: string
          id?: string
          idempotency_key?: string | null
          note?: string | null
          payment_id?: string | null
          reference?: string | null
          salon_id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_drawer_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_drawer_entries_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "salon_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_drawer_entries_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_drawer_entries_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "cash_drawer_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_drawer_entry_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
        ]
      }
      cash_drawer_open_requests: {
        Row: {
          branch_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          drawer_session_id: string | null
          id: string
          opening_float: number
          requested_by: string
          salon_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          drawer_session_id?: string | null
          id?: string
          opening_float: number
          requested_by: string
          salon_id: string
          status?: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          drawer_session_id?: string | null
          id?: string
          opening_float?: number
          requested_by?: string
          salon_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_drawer_open_request_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "cash_drawer_open_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_drawer_open_requests_drawer_session_id_fkey"
            columns: ["drawer_session_id"]
            isOneToOne: false
            referencedRelation: "cash_drawer_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_drawer_open_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_drawer_open_requests_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_drawer_sessions: {
        Row: {
          branch_id: string
          closed_at: string | null
          closed_by: string | null
          closing_note: string | null
          counted_closing: number | null
          created_at: string
          expected_closing: number | null
          id: string
          opened_at: string
          opened_by: string
          opening_float: number
          salon_id: string
          variance: number | null
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          closed_at?: string | null
          closed_by?: string | null
          closing_note?: string | null
          counted_closing?: number | null
          created_at?: string
          expected_closing?: number | null
          id?: string
          opened_at?: string
          opened_by: string
          opening_float: number
          salon_id: string
          variance?: number | null
        }
        Update: {
          branch_id?: string
          closed_at?: string | null
          closed_by?: string | null
          closing_note?: string | null
          counted_closing?: number | null
          created_at?: string
          expected_closing?: number | null
          id?: string
          opened_at?: string
          opened_by?: string
          opening_float?: number
          salon_id?: string
          variance?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "cash_drawer_session_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "cash_drawer_sessions_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_drawer_sessions_opened_by_fkey"
            columns: ["opened_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_drawer_sessions_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_expense_approval_requests: {
        Row: {
          amount: number
          branch_id: string
          cash_entry_id: string | null
          category: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          idempotency_key: string
          note: string
          requested_by: string
          salon_id: string
          session_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          branch_id: string
          cash_entry_id?: string | null
          category: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          idempotency_key: string
          note: string
          requested_by: string
          salon_id: string
          session_id: string
          status?: string
        }
        Update: {
          amount?: number
          branch_id?: string
          cash_entry_id?: string | null
          category?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          idempotency_key?: string
          note?: string
          requested_by?: string
          salon_id?: string
          session_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_expense_approval_requests_cash_entry_id_fkey"
            columns: ["cash_entry_id"]
            isOneToOne: false
            referencedRelation: "cash_drawer_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_expense_approval_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_expense_approval_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_expense_approval_requests_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_expense_approval_requests_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "cash_drawer_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_expense_request_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
        ]
      }
      cash_expense_limits: {
        Row: {
          active: boolean
          branch_id: string
          category: string
          id: string
          limit_amount: number
          salon_id: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          branch_id: string
          category: string
          id?: string
          limit_amount: number
          salon_id: string
          updated_at?: string
          updated_by: string
        }
        Update: {
          active?: boolean
          branch_id?: string
          category?: string
          id?: string
          limit_amount?: number
          salon_id?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_expense_limit_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "cash_expense_limits_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_expense_limits_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_refund_requests: {
        Row: {
          amount: number
          branch_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          payment_id: string
          reason: string
          refund_reference: string | null
          requested_by: string
          salon_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          branch_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          payment_id: string
          reason: string
          refund_reference?: string | null
          requested_by: string
          salon_id: string
          status?: string
        }
        Update: {
          amount?: number
          branch_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          payment_id?: string
          reason?: string
          refund_reference?: string | null
          requested_by?: string
          salon_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_refund_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "cash_refund_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_refund_requests_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "salon_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_refund_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_refund_requests_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_family_link_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          family_member_id: string
          guardian_user_id: string
          id: string
          salon_id: string
          status: string
          target_customer_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          family_member_id: string
          guardian_user_id: string
          id?: string
          salon_id: string
          status?: string
          target_customer_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          family_member_id?: string
          guardian_user_id?: string
          id?: string
          salon_id?: string
          status?: string
          target_customer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_family_link_requests_family_member_id_fkey"
            columns: ["family_member_id"]
            isOneToOne: false
            referencedRelation: "customer_family_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_family_link_requests_guardian_user_id_fkey"
            columns: ["guardian_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_family_link_requests_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_family_link_requests_target_customer_id_fkey"
            columns: ["target_customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_family_members: {
        Row: {
          active: boolean
          created_at: string
          date_of_birth: string | null
          display_name: string
          guardian_consent_at: string
          guardian_user_id: string
          id: string
          link_status: string
          link_verified_at: string | null
          linked_customer_id: string | null
          relationship: string
          salon_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          date_of_birth?: string | null
          display_name: string
          guardian_consent_at: string
          guardian_user_id: string
          id?: string
          link_status?: string
          link_verified_at?: string | null
          linked_customer_id?: string | null
          relationship?: string
          salon_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          date_of_birth?: string | null
          display_name?: string
          guardian_consent_at?: string
          guardian_user_id?: string
          id?: string
          link_status?: string
          link_verified_at?: string | null
          linked_customer_id?: string | null
          relationship?: string
          salon_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_family_members_guardian_user_id_fkey"
            columns: ["guardian_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_family_members_linked_customer_id_fkey"
            columns: ["linked_customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_family_members_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_favorite_stylists: {
        Row: {
          created_at: string
          customer_id: string
          salon_id: string
          staff_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_id: string
          salon_id: string
          staff_id: string
        }
        Update: {
          created_at?: string
          customer_id?: string
          salon_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_favorite_stylists_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_favorite_stylists_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_favorite_stylists_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      customer_feed_items: {
        Row: {
          active: boolean
          body: string
          branch_id: string | null
          category: string
          created_at: string
          created_by: string
          ends_at: string | null
          id: string
          salon_id: string
          starts_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          body: string
          branch_id?: string | null
          category: string
          created_at?: string
          created_by: string
          ends_at?: string | null
          id?: string
          salon_id: string
          starts_at?: string
          title: string
        }
        Update: {
          active?: boolean
          body?: string
          branch_id?: string | null
          category?: string
          created_at?: string
          created_by?: string
          ends_at?: string | null
          id?: string
          salon_id?: string
          starts_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_feed_items_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_feed_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_feed_items_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_loyalty_accounts: {
        Row: {
          customer_id: string
          lifetime_points: number
          points_balance: number
          salon_id: string
          tier: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          customer_id: string
          lifetime_points?: number
          points_balance?: number
          salon_id: string
          tier?: string
          updated_at?: string
        }
        Update: {
          customer_id?: string
          lifetime_points?: number
          points_balance?: number
          salon_id?: string
          tier?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_loyalty_accounts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_loyalty_accounts_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_loyalty_transactions: {
        Row: {
          created_at: string
          created_by: string | null
          customer_id: string
          description: string
          id: string
          points: number
          reference_id: string | null
          salon_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_id: string
          description: string
          id?: string
          points: number
          reference_id?: string | null
          salon_id: string
          source: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_id?: string
          description?: string
          id?: string
          points?: number
          reference_id?: string | null
          salon_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_loyalty_transactions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_loyalty_transactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_loyalty_transactions_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_referral_codes: {
        Row: {
          active: boolean
          code: string
          created_at: string
          customer_id: string
          salon_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          customer_id: string
          salon_id: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          customer_id?: string
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_referral_codes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_referral_codes_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_referrals: {
        Row: {
          created_at: string
          id: string
          qualifying_appointment_id: string | null
          referral_code: string
          referred_customer_id: string
          referrer_id: string
          reward_points: number
          rewarded_at: string | null
          salon_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          qualifying_appointment_id?: string | null
          referral_code: string
          referred_customer_id: string
          referrer_id: string
          reward_points?: number
          rewarded_at?: string | null
          salon_id: string
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          qualifying_appointment_id?: string | null
          referral_code?: string
          referred_customer_id?: string
          referrer_id?: string
          reward_points?: number
          rewarded_at?: string | null
          salon_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_referrals_qualifying_appointment_id_fkey"
            columns: ["qualifying_appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_referrals_referred_customer_id_fkey"
            columns: ["referred_customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_referrals_referrer_id_fkey"
            columns: ["referrer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_referrals_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_reward_redemptions: {
        Row: {
          approved_by: string | null
          branch_id: string | null
          created_at: string
          customer_id: string
          id: string
          points_debited: number
          redeemed_at: string | null
          redeemed_by: string | null
          redemption_code: string
          reward_id: string
          salon_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          branch_id?: string | null
          created_at?: string
          customer_id: string
          id?: string
          points_debited: number
          redeemed_at?: string | null
          redeemed_by?: string | null
          redemption_code: string
          reward_id: string
          salon_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          approved_by?: string | null
          branch_id?: string | null
          created_at?: string
          customer_id?: string
          id?: string
          points_debited?: number
          redeemed_at?: string | null
          redeemed_by?: string | null
          redemption_code?: string
          reward_id?: string
          salon_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_reward_redemptions_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_reward_redemptions_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_reward_redemptions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_reward_redemptions_redeemed_by_fkey"
            columns: ["redeemed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_reward_redemptions_reward_id_fkey"
            columns: ["reward_id"]
            isOneToOne: false
            referencedRelation: "salon_reward_catalog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_reward_redemptions_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_waitlist: {
        Row: {
          appointment_id: string | null
          branch_id: string
          created_at: string
          customer_id: string
          customer_note: string | null
          desired_date: string | null
          id: string
          offer_expires_at: string | null
          offered_end: string | null
          offered_staff_id: string | null
          offered_start: string | null
          preferred_staff_id: string | null
          salon_id: string
          service_id: string
          status: string
          time_preference: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appointment_id?: string | null
          branch_id: string
          created_at?: string
          customer_id: string
          customer_note?: string | null
          desired_date?: string | null
          id?: string
          offer_expires_at?: string | null
          offered_end?: string | null
          offered_staff_id?: string | null
          offered_start?: string | null
          preferred_staff_id?: string | null
          salon_id: string
          service_id: string
          status?: string
          time_preference?: string
          updated_at?: string
        }
        Update: {
          appointment_id?: string | null
          branch_id?: string
          created_at?: string
          customer_id?: string
          customer_note?: string | null
          desired_date?: string | null
          id?: string
          offer_expires_at?: string | null
          offered_end?: string | null
          offered_staff_id?: string | null
          offered_start?: string | null
          preferred_staff_id?: string | null
          salon_id?: string
          service_id?: string
          status?: string
          time_preference?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_waitlist_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_waitlist_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_waitlist_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_waitlist_offered_staff_id_fkey"
            columns: ["offered_staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "customer_waitlist_preferred_staff_id_fkey"
            columns: ["preferred_staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "customer_waitlist_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_waitlist_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "salon_services"
            referencedColumns: ["id"]
          },
        ]
      }
      discount_rules: {
        Row: {
          active: boolean
          allow_stacking: boolean
          branch_id: string | null
          created_at: string
          created_by: string
          description: string | null
          discount_type: string
          discount_value: number
          ends_at: string | null
          id: string
          max_discount_amount: number | null
          name: string
          salon_id: string
          service_id: string | null
          starts_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          allow_stacking?: boolean
          branch_id?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          discount_type: string
          discount_value: number
          ends_at?: string | null
          id?: string
          max_discount_amount?: number | null
          name: string
          salon_id: string
          service_id?: string | null
          starts_at: string
        }
        Update: {
          active?: boolean
          allow_stacking?: boolean
          branch_id?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          discount_type?: string
          discount_value?: number
          ends_at?: string | null
          id?: string
          max_discount_amount?: number | null
          name?: string
          salon_id?: string
          service_id?: string | null
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "discount_rule_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "discount_rule_service_fk"
            columns: ["salon_id", "service_id"]
            isOneToOne: false
            referencedRelation: "salon_services"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "discount_rules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discount_rules_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      email_soft_bounces: {
        Row: {
          bounce_count: number
          email: string
          last_event_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bounce_count?: number
          email: string
          last_event_id?: string | null
          updated_at?: string
        }
        Update: {
          bounce_count?: number
          email?: string
          last_event_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      email_suppressions: {
        Row: {
          created_at: string
          details: NonNullable<Json>
          email: string
          reason: string
          source_event_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: NonNullable<Json>
          email: string
          reason: string
          source_event_id?: string | null
        }
        Update: {
          created_at?: string
          details?: NonNullable<Json>
          email?: string
          reason?: string
          source_event_id?: string | null
        }
        Relationships: []
      }
      gallery_images: {
        Row: {
          alt: string
          caption: string | null
          created_at: string
          created_by: string | null
          id: string
          path: string
          salon_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          alt?: string
          caption?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          path: string
          salon_id: string
          sort_order?: number
        }
        Update: {
          alt?: string
          caption?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          path?: string
          salon_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "gallery_images_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gallery_images_salon_fk"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      geo_regions: {
        Row: {
          active: boolean
          country_code: string
          created_at: string
          id: string
          name: string
          parent_id: string | null
          region_type: string
          slug: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          country_code: string
          created_at?: string
          id?: string
          name: string
          parent_id?: string | null
          region_type: string
          slug: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          country_code?: string
          created_at?: string
          id?: string
          name?: string
          parent_id?: string | null
          region_type?: string
          slug?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "geo_regions_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "geo_regions"
            referencedColumns: ["id"]
          },
        ]
      }
      google_calendar_connections: {
        Row: {
          calendar_id: string
          connected_at: string
          encrypted_refresh_token: string
          granted_scopes: string[]
          id: string
          salon_id: string
          sync_enabled: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          calendar_id?: string
          connected_at?: string
          encrypted_refresh_token: string
          granted_scopes?: string[]
          id?: string
          salon_id: string
          sync_enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          calendar_id?: string
          connected_at?: string
          encrypted_refresh_token?: string
          granted_scopes?: string[]
          id?: string
          salon_id?: string
          sync_enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "google_calendar_connections_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "google_calendar_connections_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      google_calendar_event_links: {
        Row: {
          appointment_id: string
          created_at: string
          google_event_id: string
          id: string
          last_error: string | null
          last_synced_at: string | null
          salon_id: string
          sync_status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          created_at?: string
          google_event_id: string
          id?: string
          last_error?: string | null
          last_synced_at?: string | null
          salon_id: string
          sync_status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          appointment_id?: string
          created_at?: string
          google_event_id?: string
          id?: string
          last_error?: string | null
          last_synced_at?: string | null
          salon_id?: string
          sync_status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "google_calendar_event_links_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "google_calendar_event_links_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "google_calendar_event_links_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_booking_claims: {
        Row: {
          appointment_id: string
          claimed_at: string | null
          claimed_by: string | null
          created_at: string
          expires_at: string
          id: string
          salon_id: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          expires_at: string
          id?: string
          salon_id: string
          token_hash: string
        }
        Update: {
          appointment_id?: string
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          salon_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_booking_claims_appointment_salon_fk"
            columns: ["appointment_id", "salon_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id", "salon_id"]
          },
          {
            foreignKeyName: "guest_booking_claims_claimed_by_fkey"
            columns: ["claimed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guest_booking_claims_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_notification_delivery_jobs: {
        Row: {
          attempts: number
          channel: string
          created_at: string
          delivered_at: string | null
          id: string
          idempotency_key: string
          invitation_id: string
          last_error: string | null
          locked_at: string | null
          max_attempts: number
          next_attempt_at: string
          payload_ciphertext: string
          payload_iv: string
          payload_tag: string
          provider_reference: string | null
          queue_entry_id: string
          salon_id: string
          sent_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          channel: string
          created_at?: string
          delivered_at?: string | null
          id?: string
          idempotency_key: string
          invitation_id: string
          last_error?: string | null
          locked_at?: string | null
          max_attempts?: number
          next_attempt_at?: string
          payload_ciphertext: string
          payload_iv: string
          payload_tag: string
          provider_reference?: string | null
          queue_entry_id: string
          salon_id: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          channel?: string
          created_at?: string
          delivered_at?: string | null
          id?: string
          idempotency_key?: string
          invitation_id?: string
          last_error?: string | null
          locked_at?: string | null
          max_attempts?: number
          next_attempt_at?: string
          payload_ciphertext?: string
          payload_iv?: string
          payload_tag?: string
          provider_reference?: string | null
          queue_entry_id?: string
          salon_id?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_notification_delivery_jobs_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "walk_in_booking_invites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guest_notification_delivery_jobs_queue_entry_id_fkey"
            columns: ["queue_entry_id"]
            isOneToOne: false
            referencedRelation: "walk_in_queue_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guest_notification_delivery_jobs_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      independent_appointment_events: {
        Row: {
          actor_id: string | null
          created_at: string
          event_type: string
          from_status: string | null
          id: number
          independent_appointment_id: string
          metadata: NonNullable<Json>
          professional_profile_id: string
          provider_account_id: string
          reason: string | null
          to_status: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          event_type: string
          from_status?: string | null
          id?: never
          independent_appointment_id: string
          metadata?: NonNullable<Json>
          professional_profile_id: string
          provider_account_id: string
          reason?: string | null
          to_status?: string | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          event_type?: string
          from_status?: string | null
          id?: never
          independent_appointment_id?: string
          metadata?: NonNullable<Json>
          professional_profile_id?: string
          provider_account_id?: string
          reason?: string | null
          to_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "independent_appointment_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_events_independent_appointment_id_fkey"
            columns: ["independent_appointment_id"]
            isOneToOne: false
            referencedRelation: "independent_appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_events_professional_profile_id_fkey"
            columns: ["professional_profile_id"]
            isOneToOne: false
            referencedRelation: "professional_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_events_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      independent_appointment_payment_events: {
        Row: {
          actor_user_id: string | null
          appointment_id: string
          created_at: string
          entity_id: string
          entity_type: string
          event_data: NonNullable<Json>
          event_type: string
          from_status: string | null
          id: string
          provider_account_id: string
          to_status: string | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          appointment_id: string
          created_at?: string
          entity_id: string
          entity_type: string
          event_data?: NonNullable<Json>
          event_type: string
          from_status?: string | null
          id?: string
          provider_account_id: string
          to_status?: string | null
        }
        Update: {
          actor_user_id?: string | null
          appointment_id?: string
          created_at?: string
          entity_id?: string
          entity_type?: string
          event_data?: NonNullable<Json>
          event_type?: string
          from_status?: string | null
          id?: string
          provider_account_id?: string
          to_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "independent_appointment_payment_events_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_payment_events_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "independent_appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_payment_events_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      independent_appointment_payment_intents: {
        Row: {
          amount_minor: number
          appointment_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          customer_id: string
          expires_at: string | null
          id: string
          idempotency_key: string
          metadata: NonNullable<Json>
          payment_method: string
          payment_provider: string
          payment_purpose: string
          provider_account_id: string
          provider_checkout_reference: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          appointment_id: string
          created_at?: string
          created_by?: string | null
          currency_code: string
          customer_id: string
          expires_at?: string | null
          id?: string
          idempotency_key: string
          metadata?: NonNullable<Json>
          payment_method: string
          payment_provider: string
          payment_purpose: string
          provider_account_id: string
          provider_checkout_reference?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_minor?: number
          appointment_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          customer_id?: string
          expires_at?: string | null
          id?: string
          idempotency_key?: string
          metadata?: NonNullable<Json>
          payment_method?: string
          payment_provider?: string
          payment_purpose?: string
          provider_account_id?: string
          provider_checkout_reference?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "independent_appointment_payment_intent_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_payment_intents_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "independent_appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_payment_intents_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_payment_intents_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      independent_appointment_payments: {
        Row: {
          amount_minor: number
          appointment_id: string
          authorized_at: string | null
          captured_at: string | null
          created_at: string
          currency_code: string
          customer_id: string
          id: string
          payment_intent_id: string
          payment_provider: string
          provider_account_id: string
          provider_metadata: NonNullable<Json>
          provider_transaction_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          appointment_id: string
          authorized_at?: string | null
          captured_at?: string | null
          created_at?: string
          currency_code: string
          customer_id: string
          id?: string
          payment_intent_id: string
          payment_provider: string
          provider_account_id: string
          provider_metadata?: NonNullable<Json>
          provider_transaction_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_minor?: number
          appointment_id?: string
          authorized_at?: string | null
          captured_at?: string | null
          created_at?: string
          currency_code?: string
          customer_id?: string
          id?: string
          payment_intent_id?: string
          payment_provider?: string
          provider_account_id?: string
          provider_metadata?: NonNullable<Json>
          provider_transaction_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "independent_appointment_payments_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "independent_appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_payments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_payments_payment_intent_id_fkey"
            columns: ["payment_intent_id"]
            isOneToOne: true
            referencedRelation: "independent_appointment_payment_intents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_payments_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      independent_appointment_refunds: {
        Row: {
          amount_minor: number
          appointment_id: string
          created_at: string
          currency_code: string
          customer_id: string
          id: string
          payment_id: string
          processed_at: string | null
          provider_account_id: string
          provider_refund_reference: string | null
          reason: string
          requested_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          appointment_id: string
          created_at?: string
          currency_code: string
          customer_id: string
          id?: string
          payment_id: string
          processed_at?: string | null
          provider_account_id: string
          provider_refund_reference?: string | null
          reason: string
          requested_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_minor?: number
          appointment_id?: string
          created_at?: string
          currency_code?: string
          customer_id?: string
          id?: string
          payment_id?: string
          processed_at?: string | null
          provider_account_id?: string
          provider_refund_reference?: string | null
          reason?: string
          requested_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "independent_appointment_refunds_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "independent_appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_refunds_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_refunds_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "independent_appointment_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_refunds_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_refunds_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      independent_appointment_review_events: {
        Row: {
          actor_id: string | null
          appointment_id: string
          created_at: string
          event_type: string
          from_status: string | null
          id: number
          metadata: NonNullable<Json>
          professional_profile_id: string
          reason: string | null
          review_id: string
          to_status: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          appointment_id: string
          created_at?: string
          event_type: string
          from_status?: string | null
          id?: never
          metadata?: NonNullable<Json>
          professional_profile_id: string
          reason?: string | null
          review_id: string
          to_status: string
        }
        Update: {
          actor_id?: string | null
          appointment_id?: string
          created_at?: string
          event_type?: string
          from_status?: string | null
          id?: never
          metadata?: NonNullable<Json>
          professional_profile_id?: string
          reason?: string | null
          review_id?: string
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "independent_appointment_review_eve_professional_profile_id_fkey"
            columns: ["professional_profile_id"]
            isOneToOne: false
            referencedRelation: "professional_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_review_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_review_events_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "independent_appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_review_events_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "independent_appointment_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      independent_appointment_reviews: {
        Row: {
          appointment_id: string
          comment: string | null
          created_at: string
          customer_id: string
          id: string
          moderated_at: string | null
          moderated_by: string | null
          moderation_reason: string | null
          professional_profile_id: string
          provider_account_id: string
          rating: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          comment?: string | null
          created_at?: string
          customer_id: string
          id?: string
          moderated_at?: string | null
          moderated_by?: string | null
          moderation_reason?: string | null
          professional_profile_id: string
          provider_account_id: string
          rating: number
          status?: string
          updated_at?: string
        }
        Update: {
          appointment_id?: string
          comment?: string | null
          created_at?: string
          customer_id?: string
          id?: string
          moderated_at?: string | null
          moderated_by?: string | null
          moderation_reason?: string | null
          professional_profile_id?: string
          provider_account_id?: string
          rating?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "independent_appointment_reviews_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "independent_appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_reviews_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_reviews_moderated_by_fkey"
            columns: ["moderated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_reviews_professional_profile_id_fkey"
            columns: ["professional_profile_id"]
            isOneToOne: false
            referencedRelation: "professional_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_reviews_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      independent_appointment_slot_holds: {
        Row: {
          buffer_after_snapshot: number
          buffer_before_snapshot: number
          busy_ends_at: string
          busy_starts_at: string
          created_at: string
          customer_id: string
          duration_minutes_snapshot: number
          ends_at: string
          expires_at: string
          id: string
          idempotency_key: string
          independent_service_id: string
          professional_profile_id: string
          provider_account_id: string
          starts_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          buffer_after_snapshot?: number
          buffer_before_snapshot?: number
          busy_ends_at: string
          busy_starts_at: string
          created_at?: string
          customer_id: string
          duration_minutes_snapshot: number
          ends_at: string
          expires_at: string
          id?: string
          idempotency_key: string
          independent_service_id: string
          professional_profile_id: string
          provider_account_id: string
          starts_at: string
          status?: string
          updated_at?: string
        }
        Update: {
          buffer_after_snapshot?: number
          buffer_before_snapshot?: number
          busy_ends_at?: string
          busy_starts_at?: string
          created_at?: string
          customer_id?: string
          duration_minutes_snapshot?: number
          ends_at?: string
          expires_at?: string
          id?: string
          idempotency_key?: string
          independent_service_id?: string
          professional_profile_id?: string
          provider_account_id?: string
          starts_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "independent_appointment_slot_holds_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointment_slot_holds_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_slot_holds_profile_provider_fk"
            columns: ["professional_profile_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "professional_profiles"
            referencedColumns: ["id", "provider_account_id"]
          },
          {
            foreignKeyName: "independent_slot_holds_service_provider_fk"
            columns: ["independent_service_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "independent_services"
            referencedColumns: ["id", "provider_account_id"]
          },
        ]
      }
      independent_appointments: {
        Row: {
          buffer_after_snapshot: number
          buffer_before_snapshot: number
          busy_ends_at: string
          busy_starts_at: string
          cancellation_reason: string | null
          created_at: string
          currency_code: string
          customer_destination_id: string | null
          customer_id: string
          delivery_mode: string
          duration_minutes_snapshot: number
          ends_at: string
          id: string
          idempotency_key: string
          independent_service_id: string
          location_label_snapshot: string | null
          notes: string | null
          price_minor: number
          professional_profile_id: string
          provider_account_id: string
          provider_location_id: string | null
          service_ended_at: string | null
          service_name_snapshot: string
          service_started_at: string | null
          starts_at: string
          status: string
          travel_fee_minor_snapshot: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          buffer_after_snapshot?: number
          buffer_before_snapshot?: number
          busy_ends_at: string
          busy_starts_at: string
          cancellation_reason?: string | null
          created_at?: string
          currency_code: string
          customer_destination_id?: string | null
          customer_id: string
          delivery_mode?: string
          duration_minutes_snapshot: number
          ends_at: string
          id?: string
          idempotency_key: string
          independent_service_id: string
          location_label_snapshot?: string | null
          notes?: string | null
          price_minor: number
          professional_profile_id: string
          provider_account_id: string
          provider_location_id?: string | null
          service_ended_at?: string | null
          service_name_snapshot: string
          service_started_at?: string | null
          starts_at: string
          status?: string
          travel_fee_minor_snapshot?: number
          updated_at?: string
        }
        Update: {
          buffer_after_snapshot?: number
          buffer_before_snapshot?: number
          busy_ends_at?: string
          busy_starts_at?: string
          cancellation_reason?: string | null
          created_at?: string
          currency_code?: string
          customer_destination_id?: string | null
          customer_id?: string
          delivery_mode?: string
          duration_minutes_snapshot?: number
          ends_at?: string
          id?: string
          idempotency_key?: string
          independent_service_id?: string
          location_label_snapshot?: string | null
          notes?: string | null
          price_minor?: number
          professional_profile_id?: string
          provider_account_id?: string
          provider_location_id?: string | null
          service_ended_at?: string | null
          service_name_snapshot?: string
          service_started_at?: string | null
          starts_at?: string
          status?: string
          travel_fee_minor_snapshot?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "independent_appointments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointments_location_provider_fk"
            columns: ["provider_account_id", "provider_location_id"]
            isOneToOne: false
            referencedRelation: "provider_locations"
            referencedColumns: ["provider_account_id", "id"]
          },
          {
            foreignKeyName: "independent_appointments_profile_provider_fk"
            columns: ["professional_profile_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "professional_profiles"
            referencedColumns: ["id", "provider_account_id"]
          },
          {
            foreignKeyName: "independent_appointments_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_appointments_service_provider_fk"
            columns: ["independent_service_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "independent_services"
            referencedColumns: ["id", "provider_account_id"]
          },
        ]
      }
      independent_booking_reschedule_requests: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          idempotency_key: string
          independent_appointment_id: string
          old_ends_at: string
          old_starts_at: string
          professional_profile_id: string
          proposed_busy_ends_at: string
          proposed_busy_starts_at: string
          proposed_ends_at: string
          proposed_starts_at: string
          provider_account_id: string
          reason: string | null
          requested_by: string
          slot_hold_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          idempotency_key: string
          independent_appointment_id: string
          old_ends_at: string
          old_starts_at: string
          professional_profile_id: string
          proposed_busy_ends_at: string
          proposed_busy_starts_at: string
          proposed_ends_at: string
          proposed_starts_at: string
          provider_account_id: string
          reason?: string | null
          requested_by: string
          slot_hold_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          idempotency_key?: string
          independent_appointment_id?: string
          old_ends_at?: string
          old_starts_at?: string
          professional_profile_id?: string
          proposed_busy_ends_at?: string
          proposed_busy_starts_at?: string
          proposed_ends_at?: string
          proposed_starts_at?: string
          provider_account_id?: string
          reason?: string | null
          requested_by?: string
          slot_hold_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "independent_booking_reschedule__independent_appointment_id_fkey"
            columns: ["independent_appointment_id"]
            isOneToOne: false
            referencedRelation: "independent_appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_booking_reschedule_req_professional_profile_id_fkey"
            columns: ["professional_profile_id"]
            isOneToOne: false
            referencedRelation: "professional_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_booking_reschedule_request_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_booking_reschedule_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_booking_reschedule_requests_slot_hold_id_fkey"
            columns: ["slot_hold_id"]
            isOneToOne: false
            referencedRelation: "independent_appointment_slot_holds"
            referencedColumns: ["id"]
          },
        ]
      }
      independent_notification_delivery_events: {
        Row: {
          delivery_job_id: string | null
          event_type: string
          id: string
          payload_sha256: string
          processed_at: string | null
          processing_error: string | null
          provider: string
          provider_event_key: string
          provider_reference: string
          received_at: string
        }
        ComputedFields: never
        Insert: {
          delivery_job_id?: string | null
          event_type: string
          id?: string
          payload_sha256: string
          processed_at?: string | null
          processing_error?: string | null
          provider: string
          provider_event_key: string
          provider_reference: string
          received_at?: string
        }
        Update: {
          delivery_job_id?: string | null
          event_type?: string
          id?: string
          payload_sha256?: string
          processed_at?: string | null
          processing_error?: string | null
          provider?: string
          provider_event_key?: string
          provider_reference?: string
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "independent_notification_delivery_events_delivery_job_id_fkey"
            columns: ["delivery_job_id"]
            isOneToOne: false
            referencedRelation: "independent_notification_delivery_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      independent_notification_delivery_jobs: {
        Row: {
          appointment_id: string
          attempts: number
          body: string
          channel: string
          created_at: string
          delivered_at: string | null
          event_type: string
          id: string
          last_error: string | null
          locked_at: string | null
          next_attempt_at: string
          provider_account_id: string
          provider_reference: string | null
          recipient_type: string
          recipient_user_id: string
          source_event_id: number
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          attempts?: number
          body: string
          channel?: string
          created_at?: string
          delivered_at?: string | null
          event_type: string
          id?: string
          last_error?: string | null
          locked_at?: string | null
          next_attempt_at?: string
          provider_account_id: string
          provider_reference?: string | null
          recipient_type: string
          recipient_user_id: string
          source_event_id: number
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          appointment_id?: string
          attempts?: number
          body?: string
          channel?: string
          created_at?: string
          delivered_at?: string | null
          event_type?: string
          id?: string
          last_error?: string | null
          locked_at?: string | null
          next_attempt_at?: string
          provider_account_id?: string
          provider_reference?: string | null
          recipient_type?: string
          recipient_user_id?: string
          source_event_id?: number
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "independent_notification_delivery_jobs_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "independent_appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_notification_delivery_jobs_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_notification_delivery_jobs_recipient_user_id_fkey"
            columns: ["recipient_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_notification_delivery_jobs_source_event_id_fkey"
            columns: ["source_event_id"]
            isOneToOne: false
            referencedRelation: "independent_appointment_events"
            referencedColumns: ["id"]
          },
        ]
      }
      independent_notification_preferences: {
        Row: {
          created_at: string
          email_enabled: boolean
          sms_consent_at: string | null
          sms_enabled: boolean
          updated_at: string
          user_id: string
          whatsapp_consent_at: string | null
          whatsapp_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_enabled?: boolean
          sms_consent_at?: string | null
          sms_enabled?: boolean
          updated_at?: string
          user_id: string
          whatsapp_consent_at?: string | null
          whatsapp_enabled?: boolean
        }
        Update: {
          created_at?: string
          email_enabled?: boolean
          sms_consent_at?: string | null
          sms_enabled?: boolean
          updated_at?: string
          user_id?: string
          whatsapp_consent_at?: string | null
          whatsapp_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "independent_notification_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      independent_payment_webhook_inbox: {
        Row: {
          error_code: string | null
          event_type: string
          id: string
          payload_sha256: string
          payment_provider: string
          processed_at: string | null
          processing_status: string
          provider_event_id: string
          received_at: string
          redacted_payload: NonNullable<Json>
          signature_verified: boolean
        }
        ComputedFields: never
        Insert: {
          error_code?: string | null
          event_type: string
          id?: string
          payload_sha256: string
          payment_provider: string
          processed_at?: string | null
          processing_status?: string
          provider_event_id: string
          received_at?: string
          redacted_payload?: NonNullable<Json>
          signature_verified?: boolean
        }
        Update: {
          error_code?: string | null
          event_type?: string
          id?: string
          payload_sha256?: string
          payment_provider?: string
          processed_at?: string | null
          processing_status?: string
          provider_event_id?: string
          received_at?: string
          redacted_payload?: NonNullable<Json>
          signature_verified?: boolean
        }
        Relationships: []
      }
      independent_provider_settlements: {
        Row: {
          appointment_id: string
          commission_minor: number
          created_at: string
          created_by: string | null
          currency_code: string
          gross_minor: number
          id: string
          paid_at: string | null
          payment_id: string
          provider_account_id: string
          provider_net_minor: number
          settlement_reference: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          commission_minor?: number
          created_at?: string
          created_by?: string | null
          currency_code: string
          gross_minor: number
          id?: string
          paid_at?: string | null
          payment_id: string
          provider_account_id: string
          provider_net_minor: number
          settlement_reference?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          appointment_id?: string
          commission_minor?: number
          created_at?: string
          created_by?: string | null
          currency_code?: string
          gross_minor?: number
          id?: string
          paid_at?: string | null
          payment_id?: string
          provider_account_id?: string
          provider_net_minor?: number
          settlement_reference?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "independent_provider_settlements_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "independent_appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_provider_settlements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_provider_settlements_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: true
            referencedRelation: "independent_appointment_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_provider_settlements_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      independent_services: {
        Row: {
          active: boolean
          buffer_after_minutes: number
          buffer_before_minutes: number
          category: string
          created_at: string
          created_by: string
          currency_code: string
          delivery_modes: string[]
          description: string | null
          duration_minutes: number
          id: string
          name: string
          price_minor: number
          professional_profile_id: string
          promotional_price_minor: number | null
          provider_account_id: string
          publication_status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          buffer_after_minutes?: number
          buffer_before_minutes?: number
          category: string
          created_at?: string
          created_by: string
          currency_code?: string
          delivery_modes?: string[]
          description?: string | null
          duration_minutes: number
          id?: string
          name: string
          price_minor: number
          professional_profile_id: string
          promotional_price_minor?: number | null
          provider_account_id: string
          publication_status?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          buffer_after_minutes?: number
          buffer_before_minutes?: number
          category?: string
          created_at?: string
          created_by?: string
          currency_code?: string
          delivery_modes?: string[]
          description?: string | null
          duration_minutes?: number
          id?: string
          name?: string
          price_minor?: number
          professional_profile_id?: string
          promotional_price_minor?: number | null
          provider_account_id?: string
          publication_status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "independent_services_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "independent_services_profile_provider_fk"
            columns: ["professional_profile_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "professional_profiles"
            referencedColumns: ["id", "provider_account_id"]
          },
          {
            foreignKeyName: "independent_services_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_authorization_policies: {
        Row: {
          allowed_roles: string[]
          capability: string
          id: string
          manager_approval_limit_minor: number
          owner_approval_required: boolean
          salon_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          allowed_roles: string[]
          capability: string
          id?: string
          manager_approval_limit_minor?: number
          owner_approval_required?: boolean
          salon_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          allowed_roles?: string[]
          capability?: string
          id?: string
          manager_approval_limit_minor?: number
          owner_approval_required?: boolean
          salon_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_authorization_policies_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_authorization_policies_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_barcodes: {
        Row: {
          active: boolean
          barcode: string
          created_at: string
          id: string
          packaging_id: string | null
          salon_id: string
          symbology: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          barcode: string
          created_at?: string
          id?: string
          packaging_id?: string | null
          salon_id: string
          symbology?: string
          variant_id: string
        }
        Update: {
          active?: boolean
          barcode?: string
          created_at?: string
          id?: string
          packaging_id?: string | null
          salon_id?: string
          symbology?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_barcodes_packaging_variant_fk"
            columns: ["salon_id", "variant_id", "packaging_id"]
            isOneToOne: false
            referencedRelation: "inventory_packaging"
            referencedColumns: ["salon_id", "variant_id", "id"]
          },
          {
            foreignKeyName: "inventory_barcodes_variant_fk"
            columns: ["salon_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "inventory_variants"
            referencedColumns: ["salon_id", "id"]
          },
        ]
      }
      inventory_batches: {
        Row: {
          batch_code: string
          created_at: string
          expires_on: string | null
          id: string
          manufactured_at: string | null
          recall_reason: string | null
          recalled_at: string | null
          received_at: string
          salon_id: string
          supplier_reference: string | null
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          batch_code: string
          created_at?: string
          expires_on?: string | null
          id?: string
          manufactured_at?: string | null
          recall_reason?: string | null
          recalled_at?: string | null
          received_at?: string
          salon_id: string
          supplier_reference?: string | null
          variant_id: string
        }
        Update: {
          batch_code?: string
          created_at?: string
          expires_on?: string | null
          id?: string
          manufactured_at?: string | null
          recall_reason?: string | null
          recalled_at?: string | null
          received_at?: string
          salon_id?: string
          supplier_reference?: string | null
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_batches_variant_fk"
            columns: ["salon_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "inventory_variants"
            referencedColumns: ["salon_id", "id"]
          },
        ]
      }
      inventory_branch_costing: {
        Row: {
          average_unit_cost_minor: number
          branch_id: string
          quantity_costed: number
          salon_id: string
          updated_at: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          average_unit_cost_minor?: number
          branch_id: string
          quantity_costed?: number
          salon_id: string
          updated_at?: string
          variant_id: string
        }
        Update: {
          average_unit_cost_minor?: number
          branch_id?: string
          quantity_costed?: number
          salon_id?: string
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_branch_costing_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "inventory_branch_costing_variant_fk"
            columns: ["salon_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "inventory_variants"
            referencedColumns: ["salon_id", "id"]
          },
        ]
      }
      inventory_categories: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          id: string
          name: string
          parent_id: string | null
          salon_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          name: string
          parent_id?: string | null
          salon_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          parent_id?: string | null
          salon_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_categories_parent_fk"
            columns: ["salon_id", "parent_id"]
            isOneToOne: false
            referencedRelation: "inventory_categories"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "inventory_categories_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_control_events: {
        Row: {
          actor_id: string
          branch_id: string | null
          correlation_id: string | null
          entity_id: string
          entity_type: string
          event_type: string
          id: string
          metadata: NonNullable<Json>
          occurred_at: string
          reason: string | null
          salon_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          branch_id?: string | null
          correlation_id?: string | null
          entity_id: string
          entity_type: string
          event_type: string
          id?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
          reason?: string | null
          salon_id: string
        }
        Update: {
          actor_id?: string
          branch_id?: string | null
          correlation_id?: string | null
          entity_id?: string
          entity_type?: string
          event_type?: string
          id?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
          reason?: string | null
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_control_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_control_events_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "inventory_control_events_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_custody_accounts: {
        Row: {
          account_type: string
          active: boolean
          branch_id: string
          created_at: string
          custodian_user_id: string | null
          external_reference: string | null
          id: string
          location_id: string
          salon_id: string
        }
        ComputedFields: never
        Insert: {
          account_type: string
          active?: boolean
          branch_id: string
          created_at?: string
          custodian_user_id?: string | null
          external_reference?: string | null
          id?: string
          location_id: string
          salon_id: string
        }
        Update: {
          account_type?: string
          active?: boolean
          branch_id?: string
          created_at?: string
          custodian_user_id?: string | null
          external_reference?: string | null
          id?: string
          location_id?: string
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_custody_accounts_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "inventory_custody_accounts_custodian_user_id_fkey"
            columns: ["custodian_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_custody_accounts_location_fk"
            columns: ["salon_id", "branch_id", "location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["salon_id", "branch_id", "id"]
          },
        ]
      }
      inventory_idempotency: {
        Row: {
          actor_id: string
          completed_at: string | null
          created_at: string
          id: string
          idempotency_key: string
          operation: string
          request_sha256: string
          result: Json | null
          salon_id: string
          state: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          completed_at?: string | null
          created_at?: string
          id?: string
          idempotency_key: string
          operation: string
          request_sha256: string
          result?: Json | null
          salon_id: string
          state?: string
        }
        Update: {
          actor_id?: string
          completed_at?: string | null
          created_at?: string
          id?: string
          idempotency_key?: string
          operation?: string
          request_sha256?: string
          result?: Json | null
          salon_id?: string
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_idempotency_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_idempotency_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_locations: {
        Row: {
          active: boolean
          branch_id: string
          code: string
          created_at: string
          id: string
          location_type: string
          name: string
          salon_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          branch_id: string
          code: string
          created_at?: string
          id?: string
          location_type: string
          name: string
          salon_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          branch_id?: string
          code?: string
          created_at?: string
          id?: string
          location_type?: string
          name?: string
          salon_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_locations_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "inventory_locations_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_movement_headers: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          branch_id: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          destination_branch_id: string | null
          dispatched_at: string | null
          dispatched_by: string | null
          id: string
          lifecycle_state: string
          movement_type: string
          parent_header_id: string | null
          posted_at: string | null
          reason: string | null
          reference_code: string | null
          requested_at: string | null
          requested_by: string
          salon_id: string
          source_branch_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          destination_branch_id?: string | null
          dispatched_at?: string | null
          dispatched_by?: string | null
          id?: string
          lifecycle_state?: string
          movement_type: string
          parent_header_id?: string | null
          posted_at?: string | null
          reason?: string | null
          reference_code?: string | null
          requested_at?: string | null
          requested_by: string
          salon_id: string
          source_branch_id?: string | null
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id?: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          destination_branch_id?: string | null
          dispatched_at?: string | null
          dispatched_by?: string | null
          id?: string
          lifecycle_state?: string
          movement_type?: string
          parent_header_id?: string | null
          posted_at?: string | null
          reason?: string | null
          reference_code?: string | null
          requested_at?: string | null
          requested_by?: string
          salon_id?: string
          source_branch_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movement_headers_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movement_headers_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "inventory_movement_headers_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movement_headers_destination_branch_fk"
            columns: ["salon_id", "destination_branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "inventory_movement_headers_dispatched_by_fkey"
            columns: ["dispatched_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movement_headers_parent_fk"
            columns: ["salon_id", "parent_header_id"]
            isOneToOne: false
            referencedRelation: "inventory_movement_headers"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "inventory_movement_headers_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movement_headers_source_branch_fk"
            columns: ["salon_id", "source_branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
        ]
      }
      inventory_movement_lines: {
        Row: {
          batch_id: string | null
          created_at: string
          created_by: string
          destination_branch_id: string | null
          destination_custody_account_id: string | null
          destination_location_id: string | null
          header_id: string
          id: string
          line_action: string
          line_number: number
          packaging_id: string | null
          quantity: number
          quantity_base: number
          salon_id: string
          source_branch_id: string | null
          source_custody_account_id: string | null
          source_location_id: string | null
          source_reference: string | null
          unit_cost_minor: number | null
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          created_at?: string
          created_by: string
          destination_branch_id?: string | null
          destination_custody_account_id?: string | null
          destination_location_id?: string | null
          header_id: string
          id?: string
          line_action: string
          line_number: number
          packaging_id?: string | null
          quantity: number
          quantity_base: number
          salon_id: string
          source_branch_id?: string | null
          source_custody_account_id?: string | null
          source_location_id?: string | null
          source_reference?: string | null
          unit_cost_minor?: number | null
          variant_id: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          created_by?: string
          destination_branch_id?: string | null
          destination_custody_account_id?: string | null
          destination_location_id?: string | null
          header_id?: string
          id?: string
          line_action?: string
          line_number?: number
          packaging_id?: string | null
          quantity?: number
          quantity_base?: number
          salon_id?: string
          source_branch_id?: string | null
          source_custody_account_id?: string | null
          source_location_id?: string | null
          source_reference?: string | null
          unit_cost_minor?: number | null
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movement_lines_batch_variant_fk"
            columns: ["salon_id", "variant_id", "batch_id"]
            isOneToOne: false
            referencedRelation: "inventory_batches"
            referencedColumns: ["salon_id", "variant_id", "id"]
          },
          {
            foreignKeyName: "inventory_movement_lines_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movement_lines_destination_custody_fk"
            columns: [
              "salon_id",
              "destination_branch_id",
              "destination_custody_account_id",
            ]
            isOneToOne: false
            referencedRelation: "inventory_custody_accounts"
            referencedColumns: ["salon_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "inventory_movement_lines_destination_location_fk"
            columns: [
              "salon_id",
              "destination_branch_id",
              "destination_location_id",
            ]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["salon_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "inventory_movement_lines_header_fk"
            columns: ["salon_id", "header_id"]
            isOneToOne: false
            referencedRelation: "inventory_movement_headers"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "inventory_movement_lines_packaging_variant_fk"
            columns: ["salon_id", "variant_id", "packaging_id"]
            isOneToOne: false
            referencedRelation: "inventory_packaging"
            referencedColumns: ["salon_id", "variant_id", "id"]
          },
          {
            foreignKeyName: "inventory_movement_lines_source_custody_fk"
            columns: [
              "salon_id",
              "source_branch_id",
              "source_custody_account_id",
            ]
            isOneToOne: false
            referencedRelation: "inventory_custody_accounts"
            referencedColumns: ["salon_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "inventory_movement_lines_source_location_fk"
            columns: ["salon_id", "source_branch_id", "source_location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["salon_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "inventory_movement_lines_variant_fk"
            columns: ["salon_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "inventory_variants"
            referencedColumns: ["salon_id", "id"]
          },
        ]
      }
      inventory_packaging: {
        Row: {
          active: boolean
          base_quantity: number
          created_at: string
          id: string
          is_default: boolean
          package_code: string
          package_label: string
          salon_id: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          base_quantity: number
          created_at?: string
          id?: string
          is_default?: boolean
          package_code: string
          package_label: string
          salon_id: string
          variant_id: string
        }
        Update: {
          active?: boolean
          base_quantity?: number
          created_at?: string
          id?: string
          is_default?: boolean
          package_code?: string
          package_label?: string
          salon_id?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_packaging_variant_fk"
            columns: ["salon_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "inventory_variants"
            referencedColumns: ["salon_id", "id"]
          },
        ]
      }
      inventory_price_history: {
        Row: {
          amount_minor: number
          changed_by: string | null
          created_at: string
          currency: string
          effective_at: string
          id: number
          price_type: string
          reason: string | null
          salon_id: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          changed_by?: string | null
          created_at?: string
          currency?: string
          effective_at?: string
          id?: never
          price_type: string
          reason?: string | null
          salon_id: string
          variant_id: string
        }
        Update: {
          amount_minor?: number
          changed_by?: string | null
          created_at?: string
          currency?: string
          effective_at?: string
          id?: never
          price_type?: string
          reason?: string | null
          salon_id?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_price_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_price_history_variant_fk"
            columns: ["salon_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "inventory_variants"
            referencedColumns: ["salon_id", "id"]
          },
        ]
      }
      inventory_products: {
        Row: {
          active: boolean
          archived_at: string | null
          brand: string | null
          category_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          product_type: string
          salon_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          archived_at?: string | null
          brand?: string | null
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          product_type: string
          salon_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          archived_at?: string | null
          brand?: string | null
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          product_type?: string
          salon_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_products_category_fk"
            columns: ["salon_id", "category_id"]
            isOneToOne: false
            referencedRelation: "inventory_categories"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "inventory_products_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_products_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_products_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_quality_events: {
        Row: {
          actor_id: string
          batch_id: string | null
          branch_id: string
          event_type: string
          id: string
          location_id: string | null
          metadata: NonNullable<Json>
          occurred_at: string
          outcome: string
          quantity: number | null
          reason: string
          salon_id: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          batch_id?: string | null
          branch_id: string
          event_type: string
          id?: string
          location_id?: string | null
          metadata?: NonNullable<Json>
          occurred_at?: string
          outcome: string
          quantity?: number | null
          reason: string
          salon_id: string
          variant_id: string
        }
        Update: {
          actor_id?: string
          batch_id?: string | null
          branch_id?: string
          event_type?: string
          id?: string
          location_id?: string | null
          metadata?: NonNullable<Json>
          occurred_at?: string
          outcome?: string
          quantity?: number | null
          reason?: string
          salon_id?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_quality_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_quality_events_batch_variant_fk"
            columns: ["salon_id", "variant_id", "batch_id"]
            isOneToOne: false
            referencedRelation: "inventory_batches"
            referencedColumns: ["salon_id", "variant_id", "id"]
          },
          {
            foreignKeyName: "inventory_quality_events_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "inventory_quality_events_location_fk"
            columns: ["salon_id", "branch_id", "location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["salon_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "inventory_quality_events_variant_fk"
            columns: ["salon_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "inventory_variants"
            referencedColumns: ["salon_id", "id"]
          },
        ]
      }
      inventory_stock_balances: {
        Row: {
          batch_id: string | null
          branch_id: string
          custody_account_id: string
          id: string
          location_id: string
          quantity_on_hand: number
          salon_id: string
          stock_condition: string
          updated_at: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          branch_id: string
          custody_account_id: string
          id?: string
          location_id: string
          quantity_on_hand?: number
          salon_id: string
          stock_condition?: string
          updated_at?: string
          variant_id: string
        }
        Update: {
          batch_id?: string | null
          branch_id?: string
          custody_account_id?: string
          id?: string
          location_id?: string
          quantity_on_hand?: number
          salon_id?: string
          stock_condition?: string
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_stock_balances_batch_variant_fk"
            columns: ["salon_id", "variant_id", "batch_id"]
            isOneToOne: false
            referencedRelation: "inventory_batches"
            referencedColumns: ["salon_id", "variant_id", "id"]
          },
          {
            foreignKeyName: "inventory_stock_balances_custody_fk"
            columns: [
              "salon_id",
              "branch_id",
              "location_id",
              "custody_account_id",
            ]
            isOneToOne: false
            referencedRelation: "inventory_custody_accounts"
            referencedColumns: ["salon_id", "branch_id", "location_id", "id"]
          },
          {
            foreignKeyName: "inventory_stock_balances_location_fk"
            columns: ["salon_id", "branch_id", "location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["salon_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "inventory_stock_balances_variant_fk"
            columns: ["salon_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "inventory_variants"
            referencedColumns: ["salon_id", "id"]
          },
        ]
      }
      inventory_units: {
        Row: {
          active: boolean
          code: string
          created_at: string
          dimension: string
          id: string
          label: string
          precision_scale: number
          salon_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          dimension: string
          id?: string
          label: string
          precision_scale?: number
          salon_id: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          dimension?: string
          id?: string
          label?: string
          precision_scale?: number
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_units_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_variants: {
        Row: {
          active: boolean
          archived_at: string | null
          base_unit_id: string
          created_at: string
          id: string
          name: string
          product_id: string
          reorder_level: number
          salon_id: string
          sku: string
          tracking_mode: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          archived_at?: string | null
          base_unit_id: string
          created_at?: string
          id?: string
          name: string
          product_id: string
          reorder_level?: number
          salon_id: string
          sku: string
          tracking_mode?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          archived_at?: string | null
          base_unit_id?: string
          created_at?: string
          id?: string
          name?: string
          product_id?: string
          reorder_level?: number
          salon_id?: string
          sku?: string
          tracking_mode?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_variants_product_fk"
            columns: ["salon_id", "product_id"]
            isOneToOne: false
            referencedRelation: "inventory_products"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "inventory_variants_unit_fk"
            columns: ["salon_id", "base_unit_id"]
            isOneToOne: false
            referencedRelation: "inventory_units"
            referencedColumns: ["salon_id", "id"]
          },
        ]
      }
      manager_request_idempotency: {
        Row: {
          created_at: string
          id: number
          idempotency_key: string
          request_id: string | null
          request_payload: NonNullable<Json>
          salon_id: string
          submitted_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          idempotency_key: string
          request_id?: string | null
          request_payload: NonNullable<Json>
          salon_id: string
          submitted_by: string
        }
        Update: {
          created_at?: string
          id?: number
          idempotency_key?: string
          request_id?: string | null
          request_payload?: NonNullable<Json>
          salon_id?: string
          submitted_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "manager_request_idempotency_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "manager_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manager_request_idempotency_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      manager_requests: {
        Row: {
          assigned_admin_id: string | null
          closed_by: string | null
          created_at: string
          description: string
          id: string
          incident_category: string | null
          incident_occurred_at: string | null
          origin_branch_id: string
          priority: string
          request_type: string
          resolution_summary: string | null
          resolved_at: string | null
          response: string | null
          salon_id: string
          status: string
          submitted_by: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_admin_id?: string | null
          closed_by?: string | null
          created_at?: string
          description: string
          id?: string
          incident_category?: string | null
          incident_occurred_at?: string | null
          origin_branch_id: string
          priority?: string
          request_type: string
          resolution_summary?: string | null
          resolved_at?: string | null
          response?: string | null
          salon_id: string
          status?: string
          submitted_by: string
          title: string
          updated_at?: string
        }
        Update: {
          assigned_admin_id?: string | null
          closed_by?: string | null
          created_at?: string
          description?: string
          id?: string
          incident_category?: string | null
          incident_occurred_at?: string | null
          origin_branch_id?: string
          priority?: string
          request_type?: string
          resolution_summary?: string | null
          resolved_at?: string | null
          response?: string | null
          salon_id?: string
          status?: string
          submitted_by?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "manager_requests_assigned_admin_id_fkey"
            columns: ["assigned_admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manager_requests_branch_fk"
            columns: ["salon_id", "origin_branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "manager_requests_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manager_requests_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manager_requests_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_consent_events: {
        Row: {
          action: string
          created_at: string
          email: string
          id: number
          source: string | null
          subscriber_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          email: string
          id?: never
          source?: string | null
          subscriber_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          email?: string
          id?: never
          source?: string | null
          subscriber_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "marketing_consent_events_subscriber_id_fkey"
            columns: ["subscriber_id"]
            isOneToOne: false
            referencedRelation: "marketing_subscribers"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_subscribers: {
        Row: {
          confirmation_expires_at: string | null
          confirmation_token_hash: string | null
          consent_at: string | null
          consent_source: string | null
          created_at: string
          email: string
          id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          confirmation_expires_at?: string | null
          confirmation_token_hash?: string | null
          consent_at?: string | null
          consent_source?: string | null
          created_at?: string
          email: string
          id?: string
          status?: string
          updated_at?: string
        }
        Update: {
          confirmation_expires_at?: string | null
          confirmation_token_hash?: string | null
          consent_at?: string | null
          consent_source?: string | null
          created_at?: string
          email?: string
          id?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      mpesa_callback_inbox: {
        Row: {
          checkout_request_id: string
          id: number
          last_error: string | null
          merchant_request_id: string
          payload: NonNullable<Json>
          processed_at: string | null
          received_at: string
        }
        ComputedFields: never
        Insert: {
          checkout_request_id: string
          id?: never
          last_error?: string | null
          merchant_request_id: string
          payload: NonNullable<Json>
          processed_at?: string | null
          received_at?: string
        }
        Update: {
          checkout_request_id?: string
          id?: never
          last_error?: string | null
          merchant_request_id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          received_at?: string
        }
        Relationships: []
      }
      notification_channel_preferences: {
        Row: {
          channel: string
          id: string
          marketing_opt_in: boolean
          opted_out_at: string | null
          salon_id: string
          transactional_opt_in: boolean
          updated_at: string
          user_id: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          channel: string
          id?: string
          marketing_opt_in?: boolean
          opted_out_at?: string | null
          salon_id: string
          transactional_opt_in?: boolean
          updated_at?: string
          user_id: string
          verified_at?: string | null
        }
        Update: {
          channel?: string
          id?: string
          marketing_opt_in?: boolean
          opted_out_at?: string | null
          salon_id?: string
          transactional_opt_in?: boolean
          updated_at?: string
          user_id?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notification_channel_preferences_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_channel_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_delivery_jobs: {
        Row: {
          attempts: number
          channel: string
          created_at: string
          delivered_at: string | null
          event_class: string
          id: string
          idempotency_key: string | null
          last_error: string | null
          locked_at: string | null
          max_attempts: number
          next_attempt_at: string
          notification_id: string | null
          provider_reference: string | null
          salon_id: string
          sent_at: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          channel: string
          created_at?: string
          delivered_at?: string | null
          event_class?: string
          id?: string
          idempotency_key?: string | null
          last_error?: string | null
          locked_at?: string | null
          max_attempts?: number
          next_attempt_at?: string
          notification_id?: string | null
          provider_reference?: string | null
          salon_id: string
          sent_at?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          channel?: string
          created_at?: string
          delivered_at?: string | null
          event_class?: string
          id?: string
          idempotency_key?: string | null
          last_error?: string | null
          locked_at?: string | null
          max_attempts?: number
          next_attempt_at?: string
          notification_id?: string | null
          provider_reference?: string | null
          salon_id?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_delivery_jobs_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_delivery_jobs_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_delivery_jobs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          event_class: string
          id: string
          read_at: string | null
          salon_id: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          event_class?: string
          id?: string
          read_at?: string | null
          salon_id: string
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          event_class?: string
          id?: string
          read_at?: string | null
          salon_id?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_salon_fk"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_application_events: {
        Row: {
          actor_user_id: string | null
          application_id: string
          created_at: string
          event_data: NonNullable<Json>
          event_type: string
          from_status: string | null
          id: number
          to_status: string | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          application_id: string
          created_at?: string
          event_data?: NonNullable<Json>
          event_type: string
          from_status?: string | null
          id?: never
          to_status?: string | null
        }
        Update: {
          actor_user_id?: string | null
          application_id?: string
          created_at?: string
          event_data?: NonNullable<Json>
          event_type?: string
          from_status?: string | null
          id?: never
          to_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "professional_application_events_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "professional_applications"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_application_sections: {
        Row: {
          application_id: string
          completed_at: string | null
          id: string
          section_key: string
          section_status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          application_id: string
          completed_at?: string | null
          id?: string
          section_key: string
          section_status?: string
          updated_at?: string
        }
        Update: {
          application_id?: string
          completed_at?: string | null
          id?: string
          section_key?: string
          section_status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_application_sections_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "professional_applications"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_applications: {
        Row: {
          application_status: string
          created_at: string
          current_section: string
          delivery_modes: string[]
          id: string
          professional_profile_id: string | null
          provider_account_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewer_note: string | null
          submitted_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          application_status?: string
          created_at?: string
          current_section?: string
          delivery_modes?: string[]
          id?: string
          professional_profile_id?: string | null
          provider_account_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewer_note?: string | null
          submitted_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          application_status?: string
          created_at?: string
          current_section?: string
          delivery_modes?: string[]
          id?: string
          professional_profile_id?: string | null
          provider_account_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewer_note?: string | null
          submitted_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_applications_professional_profile_id_fkey"
            columns: ["professional_profile_id"]
            isOneToOne: false
            referencedRelation: "professional_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_applications_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: true
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_applications_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_availability_exceptions: {
        Row: {
          created_at: string
          end_time: string | null
          exception_date: string
          exception_type: string
          id: string
          professional_profile_id: string
          provider_account_id: string
          reason: string | null
          start_time: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_time?: string | null
          exception_date: string
          exception_type: string
          id?: string
          professional_profile_id: string
          provider_account_id: string
          reason?: string | null
          start_time?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          end_time?: string | null
          exception_date?: string
          exception_type?: string
          id?: string
          professional_profile_id?: string
          provider_account_id?: string
          reason?: string | null
          start_time?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_availability_exc_professional_profile_id_prov_fkey"
            columns: ["professional_profile_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "professional_profiles"
            referencedColumns: ["id", "provider_account_id"]
          },
          {
            foreignKeyName: "professional_availability_exceptions_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_availability_rules: {
        Row: {
          active: boolean
          created_at: string
          end_time: string
          id: string
          professional_profile_id: string
          provider_account_id: string
          start_time: string
          updated_at: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          end_time: string
          id?: string
          professional_profile_id: string
          provider_account_id: string
          start_time: string
          updated_at?: string
          weekday: number
        }
        Update: {
          active?: boolean
          created_at?: string
          end_time?: string
          id?: string
          professional_profile_id?: string
          provider_account_id?: string
          start_time?: string
          updated_at?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "professional_availability_rul_professional_profile_id_prov_fkey"
            columns: ["professional_profile_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "professional_profiles"
            referencedColumns: ["id", "provider_account_id"]
          },
          {
            foreignKeyName: "professional_availability_rules_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_booking_policies: {
        Row: {
          advance_booking_days: number
          cancellation_notice_hours: number
          created_at: string
          customer_policy_note: string | null
          deposit_percentage: number
          deposit_required: boolean
          id: string
          minimum_notice_hours: number
          professional_profile_id: string
          reschedule_notice_hours: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          advance_booking_days?: number
          cancellation_notice_hours?: number
          created_at?: string
          customer_policy_note?: string | null
          deposit_percentage?: number
          deposit_required?: boolean
          id?: string
          minimum_notice_hours?: number
          professional_profile_id: string
          reschedule_notice_hours?: number
          updated_at?: string
        }
        Update: {
          advance_booking_days?: number
          cancellation_notice_hours?: number
          created_at?: string
          customer_policy_note?: string | null
          deposit_percentage?: number
          deposit_required?: boolean
          id?: string
          minimum_notice_hours?: number
          professional_profile_id?: string
          reschedule_notice_hours?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_booking_policies_professional_profile_id_fkey"
            columns: ["professional_profile_id"]
            isOneToOne: true
            referencedRelation: "professional_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_moderation_events: {
        Row: {
          actor_id: string | null
          created_at: string
          entity_id: string
          entity_type: string
          event_type: string
          from_status: string | null
          id: number
          metadata: NonNullable<Json>
          professional_profile_id: string | null
          provider_account_id: string
          reason: string | null
          to_status: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          entity_id: string
          entity_type: string
          event_type: string
          from_status?: string | null
          id?: never
          metadata?: NonNullable<Json>
          professional_profile_id?: string | null
          provider_account_id: string
          reason?: string | null
          to_status?: string | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          event_type?: string
          from_status?: string | null
          id?: never
          metadata?: NonNullable<Json>
          professional_profile_id?: string | null
          provider_account_id?: string
          reason?: string | null
          to_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "professional_moderation_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_moderation_events_professional_profile_id_fkey"
            columns: ["professional_profile_id"]
            isOneToOne: false
            referencedRelation: "professional_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_moderation_events_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_payout_readiness: {
        Row: {
          created_at: string
          currency_code: string
          id: string
          internal_note: string | null
          professional_profile_id: string
          readiness_status: string
          ready_at: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency_code?: string
          id?: string
          internal_note?: string | null
          professional_profile_id: string
          readiness_status?: string
          ready_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          currency_code?: string
          id?: string
          internal_note?: string | null
          professional_profile_id?: string
          readiness_status?: string
          ready_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_payout_readiness_professional_profile_id_fkey"
            columns: ["professional_profile_id"]
            isOneToOne: true
            referencedRelation: "professional_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_payout_readiness_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_portfolio_items: {
        Row: {
          consent_confirmed: boolean
          created_at: string
          description: string | null
          display_order: number
          id: string
          media_kind: string
          media_path: string
          moderation_note: string | null
          moderation_status: string
          professional_profile_id: string
          provider_account_id: string
          reviewed_at: string | null
          reviewed_by: string | null
          title: string
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          consent_confirmed?: boolean
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          media_kind: string
          media_path: string
          moderation_note?: string | null
          moderation_status?: string
          professional_profile_id: string
          provider_account_id: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          title: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          consent_confirmed?: boolean
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          media_kind?: string
          media_path?: string
          moderation_note?: string | null
          moderation_status?: string
          professional_profile_id?: string
          provider_account_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          title?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_portfolio_items_professional_profile_id_provi_fkey"
            columns: ["professional_profile_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "professional_profiles"
            referencedColumns: ["id", "provider_account_id"]
          },
          {
            foreignKeyName: "professional_portfolio_items_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_portfolio_items_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_profiles: {
        Row: {
          avatar_path: string | null
          bio: string | null
          cover_path: string | null
          created_at: string
          created_by: string
          discoverable: boolean
          display_name: string
          headline: string | null
          id: string
          languages: string[]
          provider_account_id: string
          publication_status: string
          published_at: string | null
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          specialties: string[]
          submitted_at: string | null
          timezone: string
          updated_at: string
          user_id: string
          years_experience: number | null
        }
        ComputedFields: never
        Insert: {
          avatar_path?: string | null
          bio?: string | null
          cover_path?: string | null
          created_at?: string
          created_by: string
          discoverable?: boolean
          display_name: string
          headline?: string | null
          id?: string
          languages?: string[]
          provider_account_id: string
          publication_status?: string
          published_at?: string | null
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          specialties?: string[]
          submitted_at?: string | null
          timezone?: string
          updated_at?: string
          user_id: string
          years_experience?: number | null
        }
        Update: {
          avatar_path?: string | null
          bio?: string | null
          cover_path?: string | null
          created_at?: string
          created_by?: string
          discoverable?: boolean
          display_name?: string
          headline?: string | null
          id?: string
          languages?: string[]
          provider_account_id?: string
          publication_status?: string
          published_at?: string | null
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          specialties?: string[]
          submitted_at?: string | null
          timezone?: string
          updated_at?: string
          user_id?: string
          years_experience?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "professional_profiles_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_profiles_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_profiles_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_qualifications: {
        Row: {
          created_at: string
          expires_on: string | null
          id: string
          institution: string | null
          is_public: boolean
          issued_on: string | null
          professional_profile_id: string
          qualification_type: string
          reviewed_at: string | null
          reviewed_by: string | null
          title: string
          updated_at: string
          verification_id: string | null
          verification_status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_on?: string | null
          id?: string
          institution?: string | null
          is_public?: boolean
          issued_on?: string | null
          professional_profile_id: string
          qualification_type: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          title: string
          updated_at?: string
          verification_id?: string | null
          verification_status?: string
        }
        Update: {
          created_at?: string
          expires_on?: string | null
          id?: string
          institution?: string | null
          is_public?: boolean
          issued_on?: string | null
          professional_profile_id?: string
          qualification_type?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          title?: string
          updated_at?: string
          verification_id?: string | null
          verification_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_qualifications_professional_profile_id_fkey"
            columns: ["professional_profile_id"]
            isOneToOne: false
            referencedRelation: "professional_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_qualifications_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_qualifications_verification_id_fkey"
            columns: ["verification_id"]
            isOneToOne: false
            referencedRelation: "professional_verifications"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_signup_consents: {
        Row: {
          acceptance_method: string
          accepted_at: string
          created_at: string
          id: string
          ip_hash: string | null
          privacy_version: string
          terms_version: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acceptance_method?: string
          accepted_at: string
          created_at?: string
          id?: string
          ip_hash?: string | null
          privacy_version: string
          terms_version: string
          user_id: string
        }
        Update: {
          acceptance_method?: string
          accepted_at?: string
          created_at?: string
          id?: string
          ip_hash?: string | null
          privacy_version?: string
          terms_version?: string
          user_id?: string
        }
        Relationships: []
      }
      professional_time_off: {
        Row: {
          created_at: string
          created_by: string
          ends_at: string
          id: string
          professional_profile_id: string
          provider_account_id: string
          reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          starts_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          ends_at: string
          id?: string
          professional_profile_id: string
          provider_account_id: string
          reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          starts_at: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          ends_at?: string
          id?: string
          professional_profile_id?: string
          provider_account_id?: string
          reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          starts_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_time_off_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_time_off_professional_profile_id_provider_acc_fkey"
            columns: ["professional_profile_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "professional_profiles"
            referencedColumns: ["id", "provider_account_id"]
          },
          {
            foreignKeyName: "professional_time_off_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_time_off_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_verification_documents: {
        Row: {
          created_at: string
          document_kind: string
          file_size_bytes: number
          id: string
          mime_type: string
          provider_account_id: string
          storage_path: string
          uploaded_by: string
          verification_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_kind: string
          file_size_bytes: number
          id?: string
          mime_type: string
          provider_account_id: string
          storage_path: string
          uploaded_by: string
          verification_id: string
        }
        Update: {
          created_at?: string
          document_kind?: string
          file_size_bytes?: number
          id?: string
          mime_type?: string
          provider_account_id?: string
          storage_path?: string
          uploaded_by?: string
          verification_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_verification_documents_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_verification_documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_verification_documents_verification_id_fkey"
            columns: ["verification_id"]
            isOneToOne: false
            referencedRelation: "professional_verifications"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_verifications: {
        Row: {
          created_at: string
          expires_at: string | null
          id: string
          professional_profile_id: string
          provider_account_id: string
          rejection_reason_code: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewer_note: string | null
          status: string
          submitted_at: string | null
          updated_at: string
          verification_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string | null
          id?: string
          professional_profile_id: string
          provider_account_id: string
          rejection_reason_code?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewer_note?: string | null
          status?: string
          submitted_at?: string | null
          updated_at?: string
          verification_type: string
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          id?: string
          professional_profile_id?: string
          provider_account_id?: string
          rejection_reason_code?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewer_note?: string | null
          status?: string
          submitted_at?: string | null
          updated_at?: string
          verification_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_verifications_professional_profile_id_provide_fkey"
            columns: ["professional_profile_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "professional_profiles"
            referencedColumns: ["id", "provider_account_id"]
          },
          {
            foreignKeyName: "professional_verifications_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_verifications_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          deleted_at: string | null
          email: string | null
          full_name: string | null
          global_suspended_by: string | null
          global_suspension_reason: string | null
          id: string
          phone: string | null
          role: string
          suspended_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          full_name?: string | null
          global_suspended_by?: string | null
          global_suspension_reason?: string | null
          id: string
          phone?: string | null
          role?: string
          suspended_at?: string | null
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          full_name?: string | null
          global_suspended_by?: string | null
          global_suspension_reason?: string | null
          id?: string
          phone?: string | null
          role?: string
          suspended_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_global_suspended_by_fkey"
            columns: ["global_suspended_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_account_events: {
        Row: {
          actor_user_id: string | null
          created_at: string
          event_data: NonNullable<Json>
          event_type: string
          id: number
          provider_account_id: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          event_data?: NonNullable<Json>
          event_type: string
          id?: never
          provider_account_id: string
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          event_data?: NonNullable<Json>
          event_type?: string
          id?: never
          provider_account_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_account_events_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_account_events_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_account_memberships: {
        Row: {
          active: boolean
          created_at: string
          id: string
          invited_by: string | null
          provider_account_id: string
          role: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          invited_by?: string | null
          provider_account_id: string
          role: string
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          invited_by?: string | null
          provider_account_id?: string
          role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_account_memberships_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_account_memberships_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_account_memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_accounts: {
        Row: {
          account_name: string | null
          created_at: string
          created_by: string | null
          id: string
          provider_type: string
          salon_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_name?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          provider_type: string
          salon_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          account_name?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          provider_type?: string
          salon_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_accounts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_accounts_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_locations: {
        Row: {
          active: boolean
          branch_id: string | null
          created_at: string
          created_by: string | null
          exact_address_visibility: string
          geog: unknown
          id: string
          is_public: boolean
          label: string | null
          latitude: number | null
          location_type: string
          longitude: number | null
          private_address: string | null
          provider_account_id: string
          public_address: string | null
          region_id: string | null
          salon_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          exact_address_visibility?: string
          geog?: unknown
          id?: string
          is_public?: boolean
          label?: string | null
          latitude?: number | null
          location_type: string
          longitude?: number | null
          private_address?: string | null
          provider_account_id: string
          public_address?: string | null
          region_id?: string | null
          salon_id?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          exact_address_visibility?: string
          geog?: unknown
          id?: string
          is_public?: boolean
          label?: string | null
          latitude?: number | null
          location_type?: string
          longitude?: number | null
          private_address?: string | null
          provider_account_id?: string
          public_address?: string | null
          region_id?: string | null
          salon_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_locations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_locations_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_locations_provider_account_id_salon_id_fkey"
            columns: ["provider_account_id", "salon_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id", "salon_id"]
          },
          {
            foreignKeyName: "provider_locations_region_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "geo_regions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_locations_salon_id_branch_id_fkey"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
        ]
      }
      provider_service_areas: {
        Row: {
          active: boolean
          area_type: string
          created_at: string
          currency_code: string
          id: string
          origin_location_id: string | null
          provider_account_id: string
          radius_meters: number | null
          region_id: string | null
          travel_fee_minor: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          area_type: string
          created_at?: string
          currency_code?: string
          id?: string
          origin_location_id?: string | null
          provider_account_id: string
          radius_meters?: number | null
          region_id?: string | null
          travel_fee_minor?: number | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          area_type?: string
          created_at?: string
          currency_code?: string
          id?: string
          origin_location_id?: string | null
          provider_account_id?: string
          radius_meters?: number | null
          region_id?: string | null
          travel_fee_minor?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_service_areas_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_service_areas_provider_account_id_origin_location_fkey"
            columns: ["provider_account_id", "origin_location_id"]
            isOneToOne: false
            referencedRelation: "provider_locations"
            referencedColumns: ["provider_account_id", "id"]
          },
          {
            foreignKeyName: "provider_service_areas_region_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "geo_regions"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_subscription_entitlements: {
        Row: {
          created_at: string
          effective_from: string
          effective_until: string | null
          feature_key: string
          feature_value: NonNullable<Json>
          id: string
          provider_account_id: string
          subscription_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          effective_from?: string
          effective_until?: string | null
          feature_key: string
          feature_value: NonNullable<Json>
          id?: string
          provider_account_id: string
          subscription_id: string
        }
        Update: {
          created_at?: string
          effective_from?: string
          effective_until?: string | null
          feature_key?: string
          feature_value?: NonNullable<Json>
          id?: string
          provider_account_id?: string
          subscription_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_subscription_entitle_subscription_id_provider_acc_fkey"
            columns: ["subscription_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_subscriptions"
            referencedColumns: ["id", "provider_account_id"]
          },
        ]
      }
      provider_subscription_lifecycle_operations: {
        Row: {
          created_at: string
          id: string
          idempotency_key: string
          operation_data: NonNullable<Json>
          operation_type: string
          provider_account_id: string
          source_subscription_id: string
          target_subscription_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          idempotency_key: string
          operation_data?: NonNullable<Json>
          operation_type: string
          provider_account_id: string
          source_subscription_id: string
          target_subscription_id: string
        }
        Update: {
          created_at?: string
          id?: string
          idempotency_key?: string
          operation_data?: NonNullable<Json>
          operation_type?: string
          provider_account_id?: string
          source_subscription_id?: string
          target_subscription_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_subscription_lifecyc_source_subscription_id_provi_fkey"
            columns: ["source_subscription_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_subscriptions"
            referencedColumns: ["id", "provider_account_id"]
          },
          {
            foreignKeyName: "provider_subscription_lifecyc_target_subscription_id_provi_fkey"
            columns: ["target_subscription_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_subscriptions"
            referencedColumns: ["id", "provider_account_id"]
          },
          {
            foreignKeyName: "provider_subscription_lifecycle_operat_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_subscription_trial_claims: {
        Row: {
          actor_user_id: string
          created_at: string
          free_fallback_plan_version_id: string
          idempotency_key: string
          plan_version_id: string
          provider_account_id: string
          subscription_id: string
          terms_acceptance_channel: string
          terms_accepted_at: string
          terms_version: string
          trial_days: number
          trial_ends_at: string
          trial_started_at: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id: string
          created_at?: string
          free_fallback_plan_version_id: string
          idempotency_key: string
          plan_version_id: string
          provider_account_id: string
          subscription_id: string
          terms_acceptance_channel: string
          terms_accepted_at: string
          terms_version: string
          trial_days: number
          trial_ends_at: string
          trial_started_at: string
        }
        Update: {
          actor_user_id?: string
          created_at?: string
          free_fallback_plan_version_id?: string
          idempotency_key?: string
          plan_version_id?: string
          provider_account_id?: string
          subscription_id?: string
          terms_acceptance_channel?: string
          terms_accepted_at?: string
          terms_version?: string
          trial_days?: number
          trial_ends_at?: string
          trial_started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_subscription_trial_c_free_fallback_plan_version_i_fkey"
            columns: ["free_fallback_plan_version_id"]
            isOneToOne: false
            referencedRelation: "subscription_plan_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_subscription_trial_c_subscription_id_provider_acc_fkey"
            columns: ["subscription_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_subscriptions"
            referencedColumns: ["id", "provider_account_id"]
          },
          {
            foreignKeyName: "provider_subscription_trial_claims_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_subscription_trial_claims_plan_version_id_fkey"
            columns: ["plan_version_id"]
            isOneToOne: false
            referencedRelation: "subscription_plan_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_subscription_trial_claims_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: true
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_subscriptions: {
        Row: {
          amount_minor: number
          billing_interval: string
          cancel_at_period_end: boolean
          cancelled_at: string | null
          created_at: string
          created_by: string | null
          currency_code: string
          current_period_end: string | null
          current_period_start: string | null
          ended_at: string | null
          grace_ends_at: string | null
          id: string
          plan_version_id: string
          provider_account_id: string
          started_at: string | null
          status: string
          trial_ends_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          billing_interval: string
          cancel_at_period_end?: boolean
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          currency_code: string
          current_period_end?: string | null
          current_period_start?: string | null
          ended_at?: string | null
          grace_ends_at?: string | null
          id?: string
          plan_version_id: string
          provider_account_id: string
          started_at?: string | null
          status: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          amount_minor?: number
          billing_interval?: string
          cancel_at_period_end?: boolean
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          currency_code?: string
          current_period_end?: string | null
          current_period_start?: string | null
          ended_at?: string | null
          grace_ends_at?: string | null
          id?: string
          plan_version_id?: string
          provider_account_id?: string
          started_at?: string | null
          status?: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_subscriptions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_subscriptions_plan_version_id_fkey"
            columns: ["plan_version_id"]
            isOneToOne: false
            referencedRelation: "subscription_plan_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_subscriptions_provider_account_id_fkey"
            columns: ["provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      reception_shift_handovers: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          branch_id: string
          cash_variance: number
          created_at: string
          created_by: string
          handover_to: string | null
          id: string
          notes: string
          open_queue_count: number
          pending_appointment_count: number
          salon_id: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          branch_id: string
          cash_variance?: number
          created_at?: string
          created_by: string
          handover_to?: string | null
          id?: string
          notes: string
          open_queue_count?: number
          pending_appointment_count?: number
          salon_id: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          branch_id?: string
          cash_variance?: number
          created_at?: string
          created_by?: string
          handover_to?: string | null
          id?: string
          notes?: string
          open_queue_count?: number
          pending_appointment_count?: number
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reception_shift_handovers_acknowledged_by_fkey"
            columns: ["acknowledged_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reception_shift_handovers_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "reception_shift_handovers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reception_shift_handovers_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      resend_webhook_events: {
        Row: {
          created_at: string
          email: string | null
          event_id: string
          event_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          event_id: string
          event_type: string
        }
        Update: {
          created_at?: string
          email?: string | null
          event_id?: string
          event_type?: string
        }
        Relationships: []
      }
      salon_age_categories: {
        Row: {
          active: boolean
          category_key: string
          created_at: string
          id: string
          label: string
          max_age: number | null
          min_age: number
          salon_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category_key: string
          created_at?: string
          id?: string
          label: string
          max_age?: number | null
          min_age: number
          salon_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          category_key?: string
          created_at?: string
          id?: string
          label?: string
          max_age?: number | null
          min_age?: number
          salon_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "salon_age_categories_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      salon_branch_assignments: {
        Row: {
          active: boolean
          assigned_by: string
          branch_id: string
          created_at: string
          id: string
          salon_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          assigned_by: string
          branch_id: string
          created_at?: string
          id?: string
          salon_id: string
          user_id: string
        }
        Update: {
          active?: boolean
          assigned_by?: string
          branch_id?: string
          created_at?: string
          id?: string
          salon_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "salon_branch_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_branch_assignments_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "salon_branch_assignments_member_fk"
            columns: ["salon_id", "user_id"]
            isOneToOne: false
            referencedRelation: "salon_memberships"
            referencedColumns: ["salon_id", "user_id"]
          },
          {
            foreignKeyName: "salon_branch_assignments_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      salon_branches: {
        Row: {
          active: boolean
          address: string | null
          code: string
          created_at: string
          id: string
          is_primary: boolean
          name: string
          phone: string | null
          salon_id: string
          timezone: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          address?: string | null
          code: string
          created_at?: string
          id?: string
          is_primary?: boolean
          name: string
          phone?: string | null
          salon_id: string
          timezone?: string
        }
        Update: {
          active?: boolean
          address?: string | null
          code?: string
          created_at?: string
          id?: string
          is_primary?: boolean
          name?: string
          phone?: string | null
          salon_id?: string
          timezone?: string
        }
        Relationships: [
          {
            foreignKeyName: "salon_branches_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      salon_customers: {
        Row: {
          active: boolean
          created_at: string
          customer_id: string
          salon_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          customer_id: string
          salon_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          customer_id?: string
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "salon_customers_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_customers_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      salon_memberships: {
        Row: {
          active: boolean
          created_at: string
          id: string
          role: string
          salon_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          role: string
          salon_id: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          role?: string
          salon_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "salon_memberships_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      salon_notification_delivery_events: {
        Row: {
          event_type: string
          id: string
          notification_delivery_job_id: string | null
          payload_sha256: string
          processed_at: string | null
          processing_error: string | null
          provider: string
          provider_event_key: string
          provider_reference: string
          received_at: string
        }
        ComputedFields: never
        Insert: {
          event_type: string
          id?: string
          notification_delivery_job_id?: string | null
          payload_sha256: string
          processed_at?: string | null
          processing_error?: string | null
          provider: string
          provider_event_key: string
          provider_reference: string
          received_at?: string
        }
        Update: {
          event_type?: string
          id?: string
          notification_delivery_job_id?: string | null
          payload_sha256?: string
          processed_at?: string | null
          processing_error?: string | null
          provider?: string
          provider_event_key?: string
          provider_reference?: string
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "salon_notification_delivery_e_notification_delivery_job_id_fkey"
            columns: ["notification_delivery_job_id"]
            isOneToOne: false
            referencedRelation: "notification_delivery_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      salon_payments: {
        Row: {
          amount: number
          amount_received: number | null
          appointment_id: string
          branch_id: string
          callback_payload: Json | null
          cash_drawer_session_id: string | null
          change_due: number
          checkout_request_id: string | null
          collected_by: string | null
          completed_at: string | null
          created_at: string
          currency: string
          customer_id: string
          id: string
          idempotency_key: string
          merchant_request_id: string | null
          mpesa_receipt_number: string | null
          payment_kind: string | null
          phone_number: string | null
          provider: string
          receipt_number: string | null
          refund_reason: string | null
          refund_reference: string | null
          refunded_at: string | null
          refunded_by: string | null
          result_code: number | null
          result_description: string | null
          salon_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          amount_received?: number | null
          appointment_id: string
          branch_id: string
          callback_payload?: Json | null
          cash_drawer_session_id?: string | null
          change_due?: number
          checkout_request_id?: string | null
          collected_by?: string | null
          completed_at?: string | null
          created_at?: string
          currency?: string
          customer_id: string
          id?: string
          idempotency_key: string
          merchant_request_id?: string | null
          mpesa_receipt_number?: string | null
          payment_kind?: string | null
          phone_number?: string | null
          provider?: string
          receipt_number?: string | null
          refund_reason?: string | null
          refund_reference?: string | null
          refunded_at?: string | null
          refunded_by?: string | null
          result_code?: number | null
          result_description?: string | null
          salon_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          amount_received?: number | null
          appointment_id?: string
          branch_id?: string
          callback_payload?: Json | null
          cash_drawer_session_id?: string | null
          change_due?: number
          checkout_request_id?: string | null
          collected_by?: string | null
          completed_at?: string | null
          created_at?: string
          currency?: string
          customer_id?: string
          id?: string
          idempotency_key?: string
          merchant_request_id?: string | null
          mpesa_receipt_number?: string | null
          payment_kind?: string | null
          phone_number?: string | null
          provider?: string
          receipt_number?: string | null
          refund_reason?: string | null
          refund_reference?: string | null
          refunded_at?: string | null
          refunded_by?: string | null
          result_code?: number | null
          result_description?: string | null
          salon_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "salon_payments_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_payments_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "salon_payments_cash_drawer_session_fk"
            columns: ["cash_drawer_session_id"]
            isOneToOne: false
            referencedRelation: "cash_drawer_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_payments_collected_by_fkey"
            columns: ["collected_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_payments_customer_fk"
            columns: ["salon_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "salon_customers"
            referencedColumns: ["salon_id", "customer_id"]
          },
          {
            foreignKeyName: "salon_payments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_payments_refunded_by_fkey"
            columns: ["refunded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_payments_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      salon_policy_versions: {
        Row: {
          content: string
          created_at: string
          created_by: string
          effective_from: string | null
          id: string
          policy_key: string
          published_at: string | null
          published_by: string | null
          salon_id: string
          status: string
          title: string
          version: number
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          created_by: string
          effective_from?: string | null
          id?: string
          policy_key: string
          published_at?: string | null
          published_by?: string | null
          salon_id: string
          status?: string
          title: string
          version: number
        }
        Update: {
          content?: string
          created_at?: string
          created_by?: string
          effective_from?: string | null
          id?: string
          policy_key?: string
          published_at?: string | null
          published_by?: string | null
          salon_id?: string
          status?: string
          title?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "salon_policy_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_policy_versions_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_policy_versions_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      salon_reward_catalog: {
        Row: {
          active: boolean
          branch_id: string | null
          created_at: string
          created_by: string
          description: string
          id: string
          points_cost: number
          redeemed_count: number
          salon_id: string
          stock_limit: number | null
          title: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          branch_id?: string | null
          created_at?: string
          created_by: string
          description: string
          id?: string
          points_cost: number
          redeemed_count?: number
          salon_id: string
          stock_limit?: number | null
          title: string
        }
        Update: {
          active?: boolean
          branch_id?: string | null
          created_at?: string
          created_by?: string
          description?: string
          id?: string
          points_cost?: number
          redeemed_count?: number
          salon_id?: string
          stock_limit?: number | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "salon_reward_catalog_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_reward_catalog_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salon_reward_catalog_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      salon_services: {
        Row: {
          active: boolean
          branch_id: string | null
          created_at: string
          deleted_at: string | null
          description: string | null
          duration_min: number
          id: string
          image_path: string | null
          name: string
          price: number
          salon_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          branch_id?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          duration_min: number
          id?: string
          image_path?: string | null
          name: string
          price: number
          salon_id: string
        }
        Update: {
          active?: boolean
          branch_id?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          duration_min?: number
          id?: string
          image_path?: string | null
          name?: string
          price?: number
          salon_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "salon_services_salon_fk"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      salon_settings: {
        Row: {
          key: string
          salon_id: string
          updated_at: string
          updated_by: string | null
          value: string
        }
        ComputedFields: never
        Insert: {
          key: string
          salon_id: string
          updated_at?: string
          updated_by?: string | null
          value: string
        }
        Update: {
          key?: string
          salon_id?: string
          updated_at?: string
          updated_by?: string | null
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "salon_settings_salon_fk"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      salons: {
        Row: {
          active: boolean
          created_at: string
          currency: string
          id: string
          name: string
          slug: string
          timezone: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          currency?: string
          id?: string
          name: string
          slug: string
          timezone?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          currency?: string
          id?: string
          name?: string
          slug?: string
          timezone?: string
        }
        Relationships: []
      }
      service_price_variants: {
        Row: {
          active: boolean
          age_category_id: string
          branch_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          effective_from: string
          effective_to: string | null
          id: string
          price: number
          salon_id: string
          service_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          age_category_id: string
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          price: number
          salon_id: string
          service_id: string
        }
        Update: {
          active?: boolean
          age_category_id?: string
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          price?: number
          salon_id?: string
          service_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_price_variants_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "service_price_variants_category_fk"
            columns: ["salon_id", "age_category_id"]
            isOneToOne: false
            referencedRelation: "salon_age_categories"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "service_price_variants_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_price_variants_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_price_variants_service_fk"
            columns: ["salon_id", "service_id"]
            isOneToOne: false
            referencedRelation: "salon_services"
            referencedColumns: ["salon_id", "id"]
          },
        ]
      }
      staff_attendance_correction_requests: {
        Row: {
          branch_id: string
          created_at: string
          id: string
          proposed_clock_in_at: string
          proposed_clock_out_at: string
          reason: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          salon_id: string
          staff_id: string
          status: string
          time_entry_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          id?: string
          proposed_clock_in_at: string
          proposed_clock_out_at: string
          reason: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salon_id: string
          staff_id: string
          status?: string
          time_entry_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          id?: string
          proposed_clock_in_at?: string
          proposed_clock_out_at?: string
          reason?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salon_id?: string
          staff_id?: string
          status?: string
          time_entry_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_attendance_correction_requests_time_entry_id_fkey"
            columns: ["time_entry_id"]
            isOneToOne: false
            referencedRelation: "staff_time_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_break_correction_requests: {
        Row: {
          branch_id: string
          break_id: string
          escalated_at: string | null
          escalated_by: string | null
          escalation_reason_code: string | null
          id: string
          original_ended_at: string | null
          proposed_ended_at: string
          reason: string
          requested_at: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          salon_id: string
          staff_id: string
          status: string
          time_entry_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          break_id: string
          escalated_at?: string | null
          escalated_by?: string | null
          escalation_reason_code?: string | null
          id?: string
          original_ended_at?: string | null
          proposed_ended_at: string
          reason: string
          requested_at?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salon_id: string
          staff_id: string
          status?: string
          time_entry_id: string
        }
        Update: {
          branch_id?: string
          break_id?: string
          escalated_at?: string | null
          escalated_by?: string | null
          escalation_reason_code?: string | null
          id?: string
          original_ended_at?: string | null
          proposed_ended_at?: string
          reason?: string
          requested_at?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salon_id?: string
          staff_id?: string
          status?: string
          time_entry_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_break_correction_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_break_correction_requests_break_id_fkey"
            columns: ["break_id"]
            isOneToOne: false
            referencedRelation: "staff_time_breaks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_break_correction_requests_escalated_by_fkey"
            columns: ["escalated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_break_correction_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_break_correction_requests_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_break_correction_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_break_correction_requests_time_entry_id_fkey"
            columns: ["time_entry_id"]
            isOneToOne: false
            referencedRelation: "staff_time_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_break_extension_requests: {
        Row: {
          branch_id: string
          break_id: string
          emergency_impossibility_reason: string | null
          id: string
          reason: string
          request_kind: string
          request_minutes: number
          requested_at: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewer_role: string
          salon_id: string
          staff_id: string
          status: string
          time_entry_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          break_id: string
          emergency_impossibility_reason?: string | null
          id?: string
          reason: string
          request_kind: string
          request_minutes?: number
          requested_at?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewer_role: string
          salon_id: string
          staff_id: string
          status?: string
          time_entry_id: string
        }
        Update: {
          branch_id?: string
          break_id?: string
          emergency_impossibility_reason?: string | null
          id?: string
          reason?: string
          request_kind?: string
          request_minutes?: number
          requested_at?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewer_role?: string
          salon_id?: string
          staff_id?: string
          status?: string
          time_entry_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_break_extension_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_break_extension_requests_break_id_fkey"
            columns: ["break_id"]
            isOneToOne: false
            referencedRelation: "staff_time_breaks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_break_extension_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_break_extension_requests_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_break_extension_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_break_extension_requests_time_entry_id_fkey"
            columns: ["time_entry_id"]
            isOneToOne: false
            referencedRelation: "staff_time_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_break_return_requests: {
        Row: {
          branch_id: string
          break_id: string
          created_at: string
          id: string
          reason: string
          reason_code: string
          request_type: string
          requested_by: string
          responded_at: string | null
          salon_id: string
          staff_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          break_id: string
          created_at?: string
          id?: string
          reason: string
          reason_code: string
          request_type: string
          requested_by: string
          responded_at?: string | null
          salon_id: string
          staff_id: string
          status?: string
        }
        Update: {
          branch_id?: string
          break_id?: string
          created_at?: string
          id?: string
          reason?: string
          reason_code?: string
          request_type?: string
          requested_by?: string
          responded_at?: string | null
          salon_id?: string
          staff_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_break_return_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_break_return_requests_break_id_fkey"
            columns: ["break_id"]
            isOneToOne: false
            referencedRelation: "staff_time_breaks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_break_return_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_break_return_requests_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_break_return_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_commission_adjustments: {
        Row: {
          adjustment_amount: number
          adjustment_type: string
          approved_at: string | null
          approved_by: string | null
          branch_id: string
          commission_ledger_id: string
          created_at: string
          created_by: string
          decision_idempotency_key: string | null
          id: string
          idempotency_key: string
          paid_at: string | null
          paid_by: string | null
          payout_id: string | null
          reason: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          salon_id: string
          staff_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          adjustment_amount: number
          adjustment_type: string
          approved_at?: string | null
          approved_by?: string | null
          branch_id: string
          commission_ledger_id: string
          created_at?: string
          created_by: string
          decision_idempotency_key?: string | null
          id?: string
          idempotency_key: string
          paid_at?: string | null
          paid_by?: string | null
          payout_id?: string | null
          reason: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salon_id: string
          staff_id: string
          status?: string
        }
        Update: {
          adjustment_amount?: number
          adjustment_type?: string
          approved_at?: string | null
          approved_by?: string | null
          branch_id?: string
          commission_ledger_id?: string
          created_at?: string
          created_by?: string
          decision_idempotency_key?: string | null
          id?: string
          idempotency_key?: string
          paid_at?: string | null
          paid_by?: string | null
          payout_id?: string | null
          reason?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salon_id?: string
          staff_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "commission_adjustment_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "staff_commission_adjustments_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_adjustments_commission_ledger_id_fkey"
            columns: ["commission_ledger_id"]
            isOneToOne: false
            referencedRelation: "staff_commission_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_adjustments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_adjustments_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_adjustments_payout_id_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "staff_commission_payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_adjustments_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_adjustments_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_adjustments_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      staff_commission_ledger: {
        Row: {
          appointment_id: string
          approved_at: string | null
          approved_by: string | null
          attribution_id: string | null
          basis_amount: number
          branch_id: string
          commission_amount: number
          created_at: string
          currency: string
          discount_amount: number
          gross_basis_amount: number
          id: string
          paid_at: string | null
          paid_by: string | null
          payout_id: string | null
          rule_id: string | null
          rule_snapshot: NonNullable<Json>
          salon_id: string
          service_id: string | null
          staff_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          approved_at?: string | null
          approved_by?: string | null
          attribution_id?: string | null
          basis_amount: number
          branch_id: string
          commission_amount: number
          created_at?: string
          currency?: string
          discount_amount?: number
          gross_basis_amount?: number
          id?: string
          paid_at?: string | null
          paid_by?: string | null
          payout_id?: string | null
          rule_id?: string | null
          rule_snapshot?: NonNullable<Json>
          salon_id: string
          service_id?: string | null
          staff_id: string
          status?: string
        }
        Update: {
          appointment_id?: string
          approved_at?: string | null
          approved_by?: string | null
          attribution_id?: string | null
          basis_amount?: number
          branch_id?: string
          commission_amount?: number
          created_at?: string
          currency?: string
          discount_amount?: number
          gross_basis_amount?: number
          id?: string
          paid_at?: string | null
          paid_by?: string | null
          payout_id?: string | null
          rule_id?: string | null
          rule_snapshot?: NonNullable<Json>
          salon_id?: string
          service_id?: string | null
          staff_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_commission_ledger_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_ledger_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_ledger_attribution_fk"
            columns: ["attribution_id"]
            isOneToOne: false
            referencedRelation: "appointment_service_attributions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_ledger_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_ledger_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_ledger_payout_id_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "staff_commission_payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_ledger_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "staff_commission_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_ledger_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_ledger_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "salon_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_ledger_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      staff_commission_payouts: {
        Row: {
          amount: number
          appointment_id: string | null
          branch_id: string
          commission_adjustment_id: string | null
          commission_ledger_id: string | null
          created_at: string
          direction: string
          id: string
          idempotency_key: string
          method: string
          paid_at: string
          paid_by: string
          reference: string
          salon_id: string
          service_id: string | null
          staff_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          appointment_id?: string | null
          branch_id: string
          commission_adjustment_id?: string | null
          commission_ledger_id?: string | null
          created_at?: string
          direction: string
          id?: string
          idempotency_key: string
          method: string
          paid_at?: string
          paid_by: string
          reference: string
          salon_id: string
          service_id?: string | null
          staff_id: string
        }
        Update: {
          amount?: number
          appointment_id?: string | null
          branch_id?: string
          commission_adjustment_id?: string | null
          commission_ledger_id?: string | null
          created_at?: string
          direction?: string
          id?: string
          idempotency_key?: string
          method?: string
          paid_at?: string
          paid_by?: string
          reference?: string
          salon_id?: string
          service_id?: string | null
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_commission_payout_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "staff_commission_payouts_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_payouts_commission_adjustment_id_fkey"
            columns: ["commission_adjustment_id"]
            isOneToOne: false
            referencedRelation: "staff_commission_adjustments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_payouts_commission_ledger_id_fkey"
            columns: ["commission_ledger_id"]
            isOneToOne: false
            referencedRelation: "staff_commission_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_payouts_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_payouts_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_payouts_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "salon_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_payouts_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      staff_commission_rules: {
        Row: {
          active: boolean
          branch_id: string | null
          calculation: string
          created_at: string
          created_by: string
          currency: string
          effective_from: string
          effective_to: string | null
          id: string
          label: string
          rate: number
          salon_id: string
          service_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          branch_id?: string | null
          calculation: string
          created_at?: string
          created_by: string
          currency?: string
          effective_from: string
          effective_to?: string | null
          id?: string
          label: string
          rate: number
          salon_id: string
          service_id?: string | null
        }
        Update: {
          active?: boolean
          branch_id?: string | null
          calculation?: string
          created_at?: string
          created_by?: string
          currency?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          label?: string
          rate?: number
          salon_id?: string
          service_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_commission_rules_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_rules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_rules_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_commission_rules_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "salon_services"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_early_start_requests: {
        Row: {
          actual_minutes: number | null
          branch_id: string
          created_at: string
          early_started_at: string | null
          id: string
          reason: string
          requested_at: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          salon_id: string
          scheduled_start_at: string
          staff_id: string
          status: string
          time_entry_id: string | null
          transitioned_at: string | null
        }
        ComputedFields: never
        Insert: {
          actual_minutes?: number | null
          branch_id: string
          created_at?: string
          early_started_at?: string | null
          id?: string
          reason: string
          requested_at?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salon_id: string
          scheduled_start_at: string
          staff_id: string
          status?: string
          time_entry_id?: string | null
          transitioned_at?: string | null
        }
        Update: {
          actual_minutes?: number | null
          branch_id?: string
          created_at?: string
          early_started_at?: string | null
          id?: string
          reason?: string
          requested_at?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salon_id?: string
          scheduled_start_at?: string
          staff_id?: string
          status?: string
          time_entry_id?: string | null
          transitioned_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_early_start_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_early_start_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_early_start_requests_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_early_start_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_early_start_requests_time_entry_id_fkey"
            columns: ["time_entry_id"]
            isOneToOne: false
            referencedRelation: "staff_time_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_hours: {
        Row: {
          branch_id: string | null
          end_time: string
          salon_id: string
          staff_id: string
          start_time: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          end_time: string
          salon_id: string
          staff_id: string
          start_time: string
          weekday: number
        }
        Update: {
          branch_id?: string | null
          end_time?: string
          salon_id?: string
          staff_id?: string
          start_time?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "staff_hours_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "staff_hours_salon_fk"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_hours_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "staff_hours_staff_tenant_fk"
            columns: ["salon_id", "staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["salon_id", "user_id"]
          },
        ]
      }
      staff_missed_clock_in_requests: {
        Row: {
          branch_id: string
          claimed_clock_in_at: string
          claimed_clock_out_at: string | null
          created_at: string
          created_time_entry_id: string | null
          id: string
          reason: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          salon_id: string
          staff_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          claimed_clock_in_at: string
          claimed_clock_out_at?: string | null
          created_at?: string
          created_time_entry_id?: string | null
          id?: string
          reason: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salon_id: string
          staff_id: string
          status?: string
        }
        Update: {
          branch_id?: string
          claimed_clock_in_at?: string
          claimed_clock_out_at?: string | null
          created_at?: string
          created_time_entry_id?: string | null
          id?: string
          reason?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salon_id?: string
          staff_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_missed_clock_in_requests_created_time_entry_id_fkey"
            columns: ["created_time_entry_id"]
            isOneToOne: false
            referencedRelation: "staff_time_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_overtime_requests: {
        Row: {
          actual_minutes: number | null
          approved_at: string | null
          branch_id: string
          created_at: string
          id: string
          overtime_ended_at: string | null
          overtime_started_at: string
          reason: string
          requested_minutes: number
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          salon_id: string
          staff_id: string
          status: string
          time_entry_id: string | null
        }
        ComputedFields: never
        Insert: {
          actual_minutes?: number | null
          approved_at?: string | null
          branch_id: string
          created_at?: string
          id?: string
          overtime_ended_at?: string | null
          overtime_started_at?: string
          reason: string
          requested_minutes: number
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salon_id: string
          staff_id: string
          status?: string
          time_entry_id?: string | null
        }
        Update: {
          actual_minutes?: number | null
          approved_at?: string | null
          branch_id?: string
          created_at?: string
          id?: string
          overtime_ended_at?: string | null
          overtime_started_at?: string
          reason?: string
          requested_minutes?: number
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salon_id?: string
          staff_id?: string
          status?: string
          time_entry_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_overtime_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_overtime_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_overtime_requests_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_overtime_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "staff_overtime_requests_time_entry_id_fkey"
            columns: ["time_entry_id"]
            isOneToOne: false
            referencedRelation: "staff_time_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_profiles: {
        Row: {
          active: boolean
          bio: string | null
          branch_id: string | null
          photo_path: string | null
          salon_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          bio?: string | null
          branch_id?: string | null
          photo_path?: string | null
          salon_id: string
          user_id: string
        }
        Update: {
          active?: boolean
          bio?: string | null
          branch_id?: string | null
          photo_path?: string | null
          salon_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_profiles_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "staff_profiles_salon_fk"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_service_changes: {
        Row: {
          branch_id: string | null
          change_type: string
          changed_by: string
          created_at: string
          id: string
          reason: string
          salon_id: string
          service_id: string
          staff_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          change_type: string
          changed_by: string
          created_at?: string
          id?: string
          reason: string
          salon_id: string
          service_id: string
          staff_id: string
        }
        Update: {
          branch_id?: string | null
          change_type?: string
          changed_by?: string
          created_at?: string
          id?: string
          reason?: string
          salon_id?: string
          service_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_service_changes_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_service_changes_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_service_changes_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_service_changes_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "salon_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_service_changes_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      staff_services: {
        Row: {
          salon_id: string
          service_id: string
          staff_id: string
        }
        ComputedFields: never
        Insert: {
          salon_id: string
          service_id: string
          staff_id: string
        }
        Update: {
          salon_id?: string
          service_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_services_salon_fk"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_services_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "salon_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_services_service_tenant_fk"
            columns: ["salon_id", "service_id"]
            isOneToOne: false
            referencedRelation: "salon_services"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "staff_services_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "staff_services_staff_tenant_fk"
            columns: ["salon_id", "staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["salon_id", "user_id"]
          },
        ]
      }
      staff_time_breaks: {
        Row: {
          branch_id: string
          created_at: string
          ended_at: string | null
          ended_by: string | null
          expected_end_at: string | null
          id: string
          overrun_flagged_at: string | null
          overrun_minutes: number
          planned_minutes: number
          salon_id: string
          staff_id: string
          started_at: string
          started_by: string
          time_entry_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          ended_at?: string | null
          ended_by?: string | null
          expected_end_at?: string | null
          id?: string
          overrun_flagged_at?: string | null
          overrun_minutes?: number
          planned_minutes?: number
          salon_id: string
          staff_id: string
          started_at: string
          started_by: string
          time_entry_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          ended_at?: string | null
          ended_by?: string | null
          expected_end_at?: string | null
          id?: string
          overrun_flagged_at?: string | null
          overrun_minutes?: number
          planned_minutes?: number
          salon_id?: string
          staff_id?: string
          started_at?: string
          started_by?: string
          time_entry_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_time_breaks_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_time_breaks_ended_by_fkey"
            columns: ["ended_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_time_breaks_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_time_breaks_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_time_breaks_started_by_fkey"
            columns: ["started_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_time_breaks_time_entry_id_fkey"
            columns: ["time_entry_id"]
            isOneToOne: false
            referencedRelation: "staff_time_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_time_entries: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          branch_id: string
          break_minutes: number
          break_started_at: string | null
          clock_in_at: string
          clock_out_at: string | null
          correction_reason: string | null
          created_at: string
          id: string
          ready_for_bookings_at: string | null
          recorded_by: string
          salon_id: string
          staff_id: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id: string
          break_minutes?: number
          break_started_at?: string | null
          clock_in_at?: string
          clock_out_at?: string | null
          correction_reason?: string | null
          created_at?: string
          id?: string
          ready_for_bookings_at?: string | null
          recorded_by: string
          salon_id: string
          staff_id: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id?: string
          break_minutes?: number
          break_started_at?: string | null
          clock_in_at?: string
          clock_out_at?: string | null
          correction_reason?: string | null
          created_at?: string
          id?: string
          ready_for_bookings_at?: string | null
          recorded_by?: string
          salon_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_time_entries_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_time_entries_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_time_entries_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_time_entries_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_time_entries_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_time_off_requests: {
        Row: {
          branch_id: string
          created_at: string
          end_at: string
          id: string
          reason: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          salon_id: string
          staff_id: string
          start_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          end_at: string
          id?: string
          reason: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salon_id: string
          staff_id: string
          start_at: string
          status?: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          end_at?: string
          id?: string
          reason?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salon_id?: string
          staff_id?: string
          start_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_time_off_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_time_off_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_time_off_requests_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_time_off_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      staff_transfer_requests: {
        Row: {
          created_at: string
          effective_date: string
          id: string
          reason: string
          requested_by: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          salon_id: string
          source_branch_id: string
          staff_id: string
          status: string
          target_branch_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          effective_date: string
          id?: string
          reason: string
          requested_by: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salon_id: string
          source_branch_id: string
          staff_id: string
          status?: string
          target_branch_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          effective_date?: string
          id?: string
          reason?: string
          requested_by?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          salon_id?: string
          source_branch_id?: string
          staff_id?: string
          status?: string
          target_branch_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_transfer_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_transfer_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_transfer_requests_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_transfer_requests_source_branch_id_fkey"
            columns: ["source_branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_transfer_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "staff_transfer_requests_target_branch_id_fkey"
            columns: ["target_branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_catalog_events: {
        Row: {
          actor_user_id: string | null
          created_at: string
          entity_id: string
          entity_type: string
          event_data: NonNullable<Json>
          event_type: string
          id: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          entity_id: string
          entity_type: string
          event_data?: NonNullable<Json>
          event_type: string
          id?: string
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          event_data?: NonNullable<Json>
          event_type?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_catalog_events_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_events: {
        Row: {
          actor_user_id: string | null
          created_at: string
          event_data: NonNullable<Json>
          event_type: string
          id: number
          provider_account_id: string
          subscription_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          event_data?: NonNullable<Json>
          event_type: string
          id?: never
          provider_account_id: string
          subscription_id?: string | null
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          event_data?: NonNullable<Json>
          event_type?: string
          id?: never
          provider_account_id?: string
          subscription_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subscription_events_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_events_subscription_id_provider_account_id_fkey"
            columns: ["subscription_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_subscriptions"
            referencedColumns: ["id", "provider_account_id"]
          },
        ]
      }
      subscription_features: {
        Row: {
          active: boolean
          commercial_classification: string
          created_at: string
          description: string | null
          feature_key: string
          feature_name: string
          id: string
          value_type: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          commercial_classification?: string
          created_at?: string
          description?: string | null
          feature_key: string
          feature_name: string
          id?: string
          value_type: string
        }
        Update: {
          active?: boolean
          commercial_classification?: string
          created_at?: string
          description?: string | null
          feature_key?: string
          feature_name?: string
          id?: string
          value_type?: string
        }
        Relationships: []
      }
      subscription_invoice_lines: {
        Row: {
          created_at: string
          description: string
          id: string
          invoice_id: string
          line_metadata: NonNullable<Json>
          line_total_minor: number
          provider_account_id: string
          quantity: number
          unit_amount_minor: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          id?: string
          invoice_id: string
          line_metadata?: NonNullable<Json>
          line_total_minor: number
          provider_account_id: string
          quantity?: number
          unit_amount_minor: number
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          invoice_id?: string
          line_metadata?: NonNullable<Json>
          line_total_minor?: number
          provider_account_id?: string
          quantity?: number
          unit_amount_minor?: number
        }
        Relationships: [
          {
            foreignKeyName: "subscription_invoice_lines_invoice_id_provider_account_id_fkey"
            columns: ["invoice_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "subscription_invoices"
            referencedColumns: ["id", "provider_account_id"]
          },
        ]
      }
      subscription_invoices: {
        Row: {
          created_at: string
          currency_code: string
          due_at: string | null
          id: string
          invoice_number: string
          issued_at: string | null
          paid_at: string | null
          period_end: string | null
          period_start: string | null
          provider_account_id: string
          status: string
          subscription_id: string
          subtotal_minor: number
          tax_minor: number
          total_minor: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency_code: string
          due_at?: string | null
          id?: string
          invoice_number: string
          issued_at?: string | null
          paid_at?: string | null
          period_end?: string | null
          period_start?: string | null
          provider_account_id: string
          status?: string
          subscription_id: string
          subtotal_minor?: number
          tax_minor?: number
          total_minor?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          currency_code?: string
          due_at?: string | null
          id?: string
          invoice_number?: string
          issued_at?: string | null
          paid_at?: string | null
          period_end?: string | null
          period_start?: string | null
          provider_account_id?: string
          status?: string
          subscription_id?: string
          subtotal_minor?: number
          tax_minor?: number
          total_minor?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_invoices_subscription_id_provider_account_id_fkey"
            columns: ["subscription_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_subscriptions"
            referencedColumns: ["id", "provider_account_id"]
          },
        ]
      }
      subscription_payment_events: {
        Row: {
          created_at: string
          event_data: NonNullable<Json>
          event_type: string
          id: number
          payment_id: string
          provider_account_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_data?: NonNullable<Json>
          event_type: string
          id?: never
          payment_id: string
          provider_account_id: string
        }
        Update: {
          created_at?: string
          event_data?: NonNullable<Json>
          event_type?: string
          id?: never
          payment_id?: string
          provider_account_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_payment_events_payment_id_provider_account_id_fkey"
            columns: ["payment_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "subscription_payments"
            referencedColumns: ["id", "provider_account_id"]
          },
        ]
      }
      subscription_payments: {
        Row: {
          amount_minor: number
          completed_at: string | null
          created_at: string
          currency_code: string
          id: string
          idempotency_key: string
          initiated_at: string
          invoice_id: string
          payment_provider: string
          provider_account_id: string
          provider_reference: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          completed_at?: string | null
          created_at?: string
          currency_code: string
          id?: string
          idempotency_key: string
          initiated_at?: string
          invoice_id: string
          payment_provider: string
          provider_account_id: string
          provider_reference?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_minor?: number
          completed_at?: string | null
          created_at?: string
          currency_code?: string
          id?: string
          idempotency_key?: string
          initiated_at?: string
          invoice_id?: string
          payment_provider?: string
          provider_account_id?: string
          provider_reference?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_payments_invoice_id_provider_account_id_fkey"
            columns: ["invoice_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "subscription_invoices"
            referencedColumns: ["id", "provider_account_id"]
          },
        ]
      }
      subscription_plan_version_features: {
        Row: {
          created_at: string
          feature_id: string
          feature_value: NonNullable<Json>
          id: string
          plan_version_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          feature_id: string
          feature_value: NonNullable<Json>
          id?: string
          plan_version_id: string
        }
        Update: {
          created_at?: string
          feature_id?: string
          feature_value?: NonNullable<Json>
          id?: string
          plan_version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_plan_version_features_feature_id_fkey"
            columns: ["feature_id"]
            isOneToOne: false
            referencedRelation: "subscription_features"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_plan_version_features_plan_version_id_fkey"
            columns: ["plan_version_id"]
            isOneToOne: false
            referencedRelation: "subscription_plan_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_plan_versions: {
        Row: {
          amount_minor: number
          billing_interval: string
          created_at: string
          currency_code: string
          id: string
          plan_id: string
          sales_enabled: boolean
          sales_ends_at: string | null
          sales_starts_at: string
          trial_days: number
          version_number: number
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          billing_interval: string
          created_at?: string
          currency_code: string
          id?: string
          plan_id: string
          sales_enabled?: boolean
          sales_ends_at?: string | null
          sales_starts_at?: string
          trial_days?: number
          version_number: number
        }
        Update: {
          amount_minor?: number
          billing_interval?: string
          created_at?: string
          currency_code?: string
          id?: string
          plan_id?: string
          sales_enabled?: boolean
          sales_ends_at?: string | null
          sales_starts_at?: string
          trial_days?: number
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "subscription_plan_versions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_plans: {
        Row: {
          active: boolean
          audience: string
          created_at: string
          description: string | null
          id: string
          plan_code: string
          plan_name: string
          sort_order: number
          tier_code: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          audience: string
          created_at?: string
          description?: string | null
          id?: string
          plan_code: string
          plan_name: string
          sort_order?: number
          tier_code?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          audience?: string
          created_at?: string
          description?: string | null
          id?: string
          plan_code?: string
          plan_name?: string
          sort_order?: number
          tier_code?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      subscription_usage: {
        Row: {
          feature_key: string
          id: string
          limit_snapshot: number | null
          period_end: string
          period_start: string
          provider_account_id: string
          subscription_id: string
          updated_at: string
          used_value: number
        }
        ComputedFields: never
        Insert: {
          feature_key: string
          id?: string
          limit_snapshot?: number | null
          period_end: string
          period_start: string
          provider_account_id: string
          subscription_id: string
          updated_at?: string
          used_value?: number
        }
        Update: {
          feature_key?: string
          id?: string
          limit_snapshot?: number | null
          period_end?: string
          period_start?: string
          provider_account_id?: string
          subscription_id?: string
          updated_at?: string
          used_value?: number
        }
        Relationships: [
          {
            foreignKeyName: "subscription_usage_subscription_id_provider_account_id_fkey"
            columns: ["subscription_id", "provider_account_id"]
            isOneToOne: false
            referencedRelation: "provider_subscriptions"
            referencedColumns: ["id", "provider_account_id"]
          },
        ]
      }
      user_workspace_preferences: {
        Row: {
          created_at: string
          preferences: NonNullable<Json>
          salon_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          preferences?: NonNullable<Json>
          salon_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          preferences?: NonNullable<Json>
          salon_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_workspace_preferences_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
        ]
      }
      walk_in_booking_invites: {
        Row: {
          claimed_at: string | null
          claimed_by: string | null
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: string
          queue_entry_id: string
          salon_id: string
          slot_hold_id: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string | null
          claimed_by?: string | null
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          queue_entry_id: string
          salon_id: string
          slot_hold_id: string
          token_hash: string
        }
        Update: {
          claimed_at?: string | null
          claimed_by?: string | null
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          queue_entry_id?: string
          salon_id?: string
          slot_hold_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "walk_in_booking_invites_claimed_by_fkey"
            columns: ["claimed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "walk_in_booking_invites_queue_entry_id_fkey"
            columns: ["queue_entry_id"]
            isOneToOne: false
            referencedRelation: "walk_in_queue_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "walk_in_booking_invites_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "walk_in_booking_invites_slot_hold_id_fkey"
            columns: ["slot_hold_id"]
            isOneToOne: false
            referencedRelation: "appointment_slot_holds"
            referencedColumns: ["id"]
          },
        ]
      }
      walk_in_queue_counters: {
        Row: {
          branch_id: string
          last_number: number
          queue_date: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          last_number?: number
          queue_date: string
        }
        Update: {
          branch_id?: string
          last_number?: number
          queue_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "walk_in_queue_counters_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
        ]
      }
      walk_in_queue_entries: {
        Row: {
          access_expires_at: string
          access_token_hash: string
          age_category_id: string
          age_category_label_snapshot: string
          appointment_id: string | null
          branch_id: string
          called_at: string | null
          checked_in_at: string
          completed_at: string | null
          converted_at: string | null
          created_at: string
          currency: string
          customer_id: string | null
          customer_name: string
          email: string | null
          id: string
          idempotency_key: string
          notification_channel: string
          phone_e164: string
          price_snapshot: number
          price_source: string
          price_variant_id: string | null
          queue_date: string
          queue_number: number
          recipient_age: number
          recipient_name: string
          request_fingerprint: string
          salon_id: string
          service_id: string
          status: string
          transactional_contact_consent: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_expires_at?: string
          access_token_hash: string
          age_category_id: string
          age_category_label_snapshot: string
          appointment_id?: string | null
          branch_id: string
          called_at?: string | null
          checked_in_at?: string
          completed_at?: string | null
          converted_at?: string | null
          created_at?: string
          currency?: string
          customer_id?: string | null
          customer_name: string
          email?: string | null
          id?: string
          idempotency_key: string
          notification_channel?: string
          phone_e164: string
          price_snapshot: number
          price_source: string
          price_variant_id?: string | null
          queue_date: string
          queue_number: number
          recipient_age: number
          recipient_name: string
          request_fingerprint: string
          salon_id: string
          service_id: string
          status?: string
          transactional_contact_consent?: boolean
          updated_at?: string
        }
        Update: {
          access_expires_at?: string
          access_token_hash?: string
          age_category_id?: string
          age_category_label_snapshot?: string
          appointment_id?: string | null
          branch_id?: string
          called_at?: string | null
          checked_in_at?: string
          completed_at?: string | null
          converted_at?: string | null
          created_at?: string
          currency?: string
          customer_id?: string | null
          customer_name?: string
          email?: string | null
          id?: string
          idempotency_key?: string
          notification_channel?: string
          phone_e164?: string
          price_snapshot?: number
          price_source?: string
          price_variant_id?: string | null
          queue_date?: string
          queue_number?: number
          recipient_age?: number
          recipient_name?: string
          request_fingerprint?: string
          salon_id?: string
          service_id?: string
          status?: string
          transactional_contact_consent?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "walk_in_queue_age_category_fk"
            columns: ["salon_id", "age_category_id"]
            isOneToOne: false
            referencedRelation: "salon_age_categories"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "walk_in_queue_branch_salon_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "walk_in_queue_entries_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "walk_in_queue_entries_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "walk_in_queue_entries_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "walk_in_queue_entries_price_variant_id_fkey"
            columns: ["price_variant_id"]
            isOneToOne: false
            referencedRelation: "service_price_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "walk_in_queue_entries_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "walk_in_queue_service_fk"
            columns: ["salon_id", "service_id"]
            isOneToOne: false
            referencedRelation: "salon_services"
            referencedColumns: ["salon_id", "id"]
          },
        ]
      }
      workforce_schedules: {
        Row: {
          assigned_by: string
          branch_id: string
          created_at: string
          end_time: string
          id: string
          salon_id: string
          start_time: string
          updated_at: string
          user_id: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          assigned_by: string
          branch_id: string
          created_at?: string
          end_time: string
          id?: string
          salon_id: string
          start_time: string
          updated_at?: string
          user_id: string
          weekday: number
        }
        Update: {
          assigned_by?: string
          branch_id?: string
          created_at?: string
          end_time?: string
          id?: string
          salon_id?: string
          start_time?: string
          updated_at?: string
          user_id?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "workforce_schedules_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workforce_schedules_branch_fk"
            columns: ["salon_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["salon_id", "id"]
          },
          {
            foreignKeyName: "workforce_schedules_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "salon_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workforce_schedules_salon_id_fkey"
            columns: ["salon_id"]
            isOneToOne: false
            referencedRelation: "salons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workforce_schedules_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      inventory_usable_stock_v1: {
        Row: {
          branch_id: string | null
          location_id: string | null
          quantity_usable: number | null
          salon_id: string | null
          variant_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "inventory_stock_balances_location_fk"
            columns: ["salon_id", "branch_id", "location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["salon_id", "branch_id", "id"]
          },
          {
            foreignKeyName: "inventory_stock_balances_variant_fk"
            columns: ["salon_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "inventory_variants"
            referencedColumns: ["salon_id", "id"]
          },
        ]
      }
      professional_moderation_queue: {
        Row: {
          entity_id: string | null
          entity_type: string | null
          professional_profile_id: string | null
          provider_account_id: string | null
          review_note: string | null
          status: string | null
          subject: string | null
          submitted_at: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      accept_waitlist_offer_for_salon: {
        Args: { p_customer: string; p_salon: string; p_waitlist: string }
        Returns: string
      }
      accept_walkin_booking_invite: {
        Args: { p_actor: string; p_token_hash: string }
        Returns: string
      }
      add_cash_expense_for_salon: {
        Args: {
          p_actor: string
          p_amount: number
          p_category: string
          p_idempotency_key: string
          p_note: string
          p_salon: string
          p_session: string
        }
        Returns: string
      }
      admin_create_subscription_feature: {
        Args: {
          p_description?: string
          p_feature_key: string
          p_feature_name: string
          p_value_type: string
        }
        Returns: string
      }
      admin_create_subscription_plan: {
        Args: {
          p_audience: string
          p_description?: string
          p_plan_code: string
          p_plan_name: string
        }
        Returns: string
      }
      admin_create_subscription_plan_version: {
        Args: {
          p_amount_minor: number
          p_billing_interval: string
          p_currency_code: string
          p_plan_id: string
          p_sales_ends_at?: string
          p_sales_starts_at?: string
          p_trial_days?: number
        }
        Returns: string
      }
      admin_set_role: {
        Args: { p_actor: string; p_role: string; p_user: string }
        Returns: undefined
      }
      admin_set_subscription_plan_active: {
        Args: { p_active: boolean; p_plan_id: string }
        Returns: boolean
      }
      admin_set_subscription_plan_version_feature: {
        Args: {
          p_feature_id: string
          p_feature_value: Json
          p_plan_version_id: string
        }
        Returns: string
      }
      admin_set_subscription_plan_version_sales: {
        Args: {
          p_sales_enabled: boolean
          p_sales_ends_at?: string
          p_sales_starts_at?: string
          p_version_id: string
        }
        Returns: boolean
      }
      admin_set_suspended: {
        Args: { p_actor: string; p_suspend: boolean; p_user: string }
        Returns: undefined
      }
      advance_due_provider_free_subscription_periods: {
        Args: { p_batch_size?: number }
        Returns: number
      }
      advance_independent_booking: {
        Args: {
          p_appointment_id: string
          p_next_status: string
          p_reason?: string
        }
        Returns: undefined
      }
      apply_appointment_discount_for_salon: {
        Args: {
          p_actor: string
          p_appointment: string
          p_idempotency_key: string
          p_reason: string
          p_rule: string
          p_salon: string
        }
        Returns: string
      }
      approve_cash_refund_for_salon: {
        Args: {
          p_actor: string
          p_approved: boolean
          p_cash_returned: boolean
          p_note: string
          p_request: string
          p_salon: string
          p_session: string
        }
        Returns: undefined
      }
      approve_staff_commission_for_salon: {
        Args: { p_actor: string; p_ledger: string; p_salon: string }
        Returns: string
      }
      auto_clock_out_scheduled_staff_shifts: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      book_appointment: {
        Args: {
          p_customer: string
          p_key: string
          p_notes: string
          p_service: string
          p_staff: string
          p_start: string
        }
        Returns: string
      }
      book_appointment_for_salon: {
        Args: {
          p_branch: string
          p_customer: string
          p_key: string
          p_notes: string
          p_salon: string
          p_service: string
          p_staff: string
          p_start: string
        }
        Returns: string
      }
      book_appointment_for_salon_with_age: {
        Args: {
          p_branch: string
          p_customer: string
          p_key: string
          p_notes: string
          p_recipient_age: number
          p_recipient_name: string
          p_salon: string
          p_service: string
          p_staff: string
          p_start: string
        }
        Returns: string
      }
      book_appointment_with_policy_consent_for_salon: {
        Args: {
          p_accepted_policy_ids: string[]
          p_branch: string
          p_customer: string
          p_key: string
          p_marketing_consent?: boolean
          p_marketing_policy_id?: string
          p_notes: string
          p_recipient_age: number
          p_recipient_name: string
          p_salon: string
          p_service: string
          p_staff: string
          p_start: string
        }
        Returns: string
      }
      book_guest_appointment_for_salon_with_age: {
        Args: {
          p_branch: string
          p_guest_email: string
          p_guest_name: string
          p_guest_phone: string
          p_key: string
          p_notes: string
          p_recipient_age: number
          p_recipient_name: string
          p_salon: string
          p_service: string
          p_staff: string
          p_start: string
          p_token_hash: string
        }
        Returns: string
      }
      book_guest_appointment_with_policy_consent_for_salon: {
        Args: {
          p_accepted_policy_ids: string[]
          p_branch: string
          p_guest_email: string
          p_guest_name: string
          p_guest_phone: string
          p_key: string
          p_marketing_consent?: boolean
          p_marketing_policy_id?: string
          p_notes: string
          p_recipient_age: number
          p_recipient_name: string
          p_salon: string
          p_service: string
          p_staff: string
          p_start: string
          p_token_hash: string
        }
        Returns: string
      }
      book_walk_in_appointment_for_salon: {
        Args: {
          p_actor: string
          p_branch: string
          p_customer: string
          p_key: string
          p_notes: string
          p_salon: string
          p_service: string
          p_staff: string
          p_start: string
        }
        Returns: string
      }
      book_walk_in_appointment_for_salon_with_age: {
        Args: {
          p_actor: string
          p_branch: string
          p_customer: string
          p_key: string
          p_notes: string
          p_recipient_age: number
          p_recipient_name: string
          p_salon: string
          p_service: string
          p_staff: string
          p_start: string
        }
        Returns: string
      }
      book_walkin_appointment_from_queue: {
        Args: {
          p_customer: string
          p_queue_entry: string
          p_salon: string
          p_staff: string
          p_start: string
        }
        Returns: string
      }
      broadcast_notification: {
        Args: {
          p_actor: string
          p_audience: string
          p_body: string
          p_title: string
        }
        Returns: number
      }
      broadcast_notification_for_salon: {
        Args: {
          p_actor: string
          p_audience: string
          p_body: string
          p_salon: string
          p_title: string
        }
        Returns: number
      }
      can_read_salon_branch: {
        Args: { p_branch_id: string; p_salon_id: string }
        Returns: boolean
      }
      cancel_independent_booking: {
        Args: { p_appointment_id: string; p_reason?: string }
        Returns: undefined
      }
      cash_actor_can_access_branch: {
        Args: {
          p_actor: string
          p_branch: string
          p_roles: string[]
          p_salon: string
        }
        Returns: boolean
      }
      claim_guest_booking_for_customer: {
        Args: { p_customer: string; p_token_hash: string }
        Returns: string
      }
      claim_guest_notification_jobs: {
        Args: { p_limit?: number }
        Returns: {
          attempts: number
          channel: string
          job_id: string
          max_attempts: number
          payload_ciphertext: string
          payload_iv: string
          payload_tag: string
        }[]
      }
      claim_independent_notification_delivery_jobs: {
        Args: { p_limit?: number }
        Returns: {
          attempts: number
          body: string
          channel: string
          email: string
          job_id: string
          phone: string
          title: string
        }[]
      }
      claim_notification_delivery_jobs: {
        Args: { p_limit?: number }
        Returns: {
          body: string
          channel: string
          email: string
          event_class: string
          job_id: string
          notification_id: string
          phone: string
          title: string
          user_id: string
        }[]
      }
      cleanup_api_rate_limits: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      close_cash_drawer_for_salon: {
        Args: {
          p_actor: string
          p_counted: number
          p_note?: string
          p_salon: string
          p_session: string
        }
        Returns: {
          closed_at: string
          counted_closing: number
          expected_closing: number
          variance: number
        }[]
      }
      complete_cash_refund_for_salon: {
        Args: {
          p_actor: string
          p_cash_returned: boolean
          p_payment: string
          p_reason: string
          p_reference: string
          p_salon: string
          p_session: string
        }
        Returns: undefined
      }
      complete_notification_delivery_job: {
        Args: { p_job_id: string; p_provider_reference: string }
        Returns: string
      }
      confirm_independent_booking: {
        Args: {
          p_hold_id: string
          p_notes?: string
          p_provider_location_id?: string
        }
        Returns: string
      }
      confirm_independent_booking_v2: {
        Args: {
          p_access_instructions?: string
          p_delivery_mode?: string
          p_destination_address?: string
          p_destination_latitude?: number
          p_destination_longitude?: number
          p_destination_region_id?: string
          p_hold_id: string
          p_notes?: string
          p_provider_location_id?: string
        }
        Returns: string
      }
      confirm_staff_ready_for_bookings_for_salon: {
        Args: { p_actor: string; p_salon: string; p_time_entry: string }
        Returns: string
      }
      consume_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number }
        Returns: boolean
      }
      correct_staff_time_entry_for_salon: {
        Args: {
          p_actor: string
          p_clock_in_at: string
          p_clock_out_at: string
          p_entry: string
          p_reason: string
          p_salon: string
        }
        Returns: string
      }
      create_independent_provider_account: {
        Args: { p_account_name?: string }
        Returns: string
      }
      create_mpesa_payment_for_salon: {
        Args: {
          p_actor: string
          p_appointment: string
          p_deposit_percent: number
          p_idempotency_key: string
          p_phone: string
          p_salon: string
        }
        Returns: {
          amount: number
          is_new: boolean
          payment_id: string
          status: string
        }[]
      }
      create_professional_application: {
        Args: { p_delivery_modes?: string[]; p_user_id: string }
        Returns: string
      }
      create_public_walkin_checkin: {
        Args: {
          p_access_token_hash: string
          p_customer_name: string
          p_email: string
          p_idempotency_key: string
          p_notification_channel: string
          p_phone_e164: string
          p_qr_token_hash: string
          p_recipient_age: number
          p_recipient_name: string
          p_request_fingerprint: string
          p_service_id: string
          p_transactional_contact_consent: boolean
        }
        Returns: Json
      }
      create_walkin_appointment_offer: {
        Args: {
          p_actor: string
          p_branch: string
          p_invite_token_hash: string
          p_queue_entry: string
          p_salon: string
          p_staff: string
          p_start: string
        }
        Returns: Json
      }
      dashboard_metrics: { Args: { p_now?: string }; Returns: Json }
      dashboard_metrics_for_branch: {
        Args: {
          p_actor: string
          p_branch: string
          p_now?: string
          p_salon: string
        }
        Returns: Json
      }
      dashboard_metrics_for_salon: {
        Args: { p_actor: string; p_now?: string; p_salon: string }
        Returns: Json
      }
      decide_admin_approval: {
        Args: {
          p_actor: string
          p_approve: boolean
          p_note?: string
          p_request: string
          p_salon: string
        }
        Returns: undefined
      }
      decide_appointment_replacement_for_salon: {
        Args: {
          p_actor: string
          p_approve: boolean
          p_note?: string
          p_request: string
          p_salon: string
        }
        Returns: undefined
      }
      decide_cash_drawer_open_request_for_salon: {
        Args: {
          p_actor: string
          p_approve: boolean
          p_note?: string
          p_request: string
          p_salon: string
        }
        Returns: string
      }
      decide_cash_expense_request_for_salon: {
        Args: {
          p_actor: string
          p_approve: boolean
          p_note?: string
          p_request: string
          p_salon: string
        }
        Returns: string
      }
      decide_staff_commission_adjustment_for_salon: {
        Args: {
          p_actor: string
          p_adjustment: string
          p_decision: string
          p_idempotency_key: string
          p_note: string
          p_salon: string
        }
        Returns: string
      }
      escalate_staff_break_correction_for_salon: {
        Args: {
          p_actor: string
          p_reason_code: string
          p_request: string
          p_salon: string
        }
        Returns: string
      }
      expire_due_provider_subscription_trials: {
        Args: { p_batch_size?: number }
        Returns: number
      }
      expire_guest_booking_holds: {
        Args: { p_branch?: string; p_salon: string }
        Returns: number
      }
      expire_unpaid_appointment_holds:
        | { Args: { p_actor: string; p_salon: string }; Returns: number }
        | {
            Args: { p_actor: string; p_branch: string; p_salon: string }
            Returns: number
          }
      expire_unpaid_provider_trial_to_free: {
        Args: { p_idempotency_key: string; p_subscription_id: string }
        Returns: string
      }
      expire_walkin_appointment_offers: {
        Args: { p_branch?: string; p_salon: string }
        Returns: number
      }
      fail_mpesa_payment: {
        Args: { p_payment_id: string; p_reason: string }
        Returns: undefined
      }
      filter_independent_marketplace_available_services: {
        Args: { p_date: string; p_service_ids: string[] }
        Returns: {
          service_id: string
        }[]
      }
      finish_staff_overtime_for_salon: {
        Args: { p_actor: string; p_request: string; p_salon: string }
        Returns: number
      }
      get_independent_booking_destination: {
        Args: { p_appointment_id: string }
        Returns: {
          access_instructions: string
          address_text: string
          latitude: number
          longitude: number
          region_name: string
        }[]
      }
      get_independent_booking_slots: {
        Args: {
          p_date: string
          p_independent_service_id: string
          p_professional_profile_id: string
        }
        Returns: {
          slot: string
        }[]
      }
      get_independent_professional_booking_options: {
        Args: { p_professional_profile_id: string }
        Returns: Json
      }
      get_independent_professional_public_profile: {
        Args: { p_professional_profile_id: string }
        Returns: Json
      }
      get_independent_professional_reputation: {
        Args: { p_professional_profile_id: string }
        Returns: {
          average_rating: number
          rating_distribution: Json
          review_count: number
          reviews: Json
        }[]
      }
      get_independent_professional_reputations: {
        Args: { p_professional_profile_ids: string[] }
        Returns: {
          average_rating: number
          professional_profile_id: string
          review_count: number
        }[]
      }
      get_independent_provider_booking_detail: {
        Args: { p_appointment_id: string; p_provider_account_id: string }
        Returns: Json
      }
      get_independent_provider_bookings: {
        Args: {
          p_from?: string
          p_limit?: number
          p_offset?: number
          p_professional_profile_id?: string
          p_provider_account_id: string
          p_status?: string
          p_to?: string
        }
        Returns: Json
      }
      get_independent_provider_location_settings: {
        Args: { p_provider_account_id: string }
        Returns: Json
      }
      get_independent_provider_reschedule_requests: {
        Args: { p_provider_account_id: string }
        Returns: Json
      }
      get_independent_provider_schedule_summary: {
        Args: {
          p_from_date: string
          p_professional_profile_id?: string
          p_provider_account_id: string
          p_timezone?: string
          p_to_date: string
        }
        Returns: Json
      }
      get_independent_review_moderation_queue: {
        Args: { p_limit?: number }
        Returns: {
          appointment_id: string
          comment: string
          created_at: string
          customer_id: string
          professional_name: string
          professional_profile_id: string
          rating: number
          review_id: string
        }[]
      }
      get_my_independent_booking_detail: {
        Args: { p_appointment_id: string }
        Returns: Json
      }
      get_my_independent_booking_reschedule_requests: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_my_independent_bookings: {
        Args: {
          p_from?: string
          p_limit?: number
          p_offset?: number
          p_status?: string
          p_to?: string
        }
        Returns: Json
      }
      get_my_independent_notification_preferences: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_my_independent_review_eligibility: {
        Args: Record<PropertyKey, never>
        Returns: {
          appointment_id: string
          can_review: boolean
          completed_at: string
          professional_name: string
          professional_profile_id: string
          service_name: string
        }[]
      }
      get_slots: {
        Args: { p_date: string; p_service: string; p_staff: string }
        Returns: {
          slot: string
        }[]
      }
      get_slots_for_salon: {
        Args: {
          p_branch: string
          p_date: string
          p_salon: string
          p_service: string
          p_staff: string
        }
        Returns: {
          slot: string
        }[]
      }
      get_walkin_queue_positions: {
        Args: { p_queue_entry_ids: string[]; p_salon: string }
        Returns: {
          queue_entry_id: string
          queue_position: number
        }[]
      }
      has_inventory_capability_v1: {
        Args: { p_branch_id: string; p_capability: string; p_salon_id: string }
        Returns: boolean
      }
      has_platform_capability: {
        Args: { p_capability: string }
        Returns: boolean
      }
      has_salon_membership: {
        Args: { p_roles?: string[]; p_salon: string; p_user: string }
        Returns: boolean
      }
      hold_independent_booking_slot: {
        Args: {
          p_idempotency_key: string
          p_independent_service_id: string
          p_professional_profile_id: string
          p_start: string
        }
        Returns: string
      }
      inventory_approve_transfer_reconciliation_v1: {
        Args: {
          p_branch_side: string
          p_decision: string
          p_movement_id: string
          p_reason?: string
          p_salon_id: string
        }
        Returns: Json
      }
      inventory_approve_transfer_v1: {
        Args: {
          p_branch_side: string
          p_decision: string
          p_movement_id: string
          p_reason?: string
          p_salon_id: string
        }
        Returns: Json
      }
      inventory_can_approve_v1: {
        Args: {
          p_amount_minor: number
          p_branch_id: string
          p_capability: string
          p_requester_id: string
          p_salon_id: string
        }
        Returns: boolean
      }
      inventory_confirm_wrong_item_return_receipt_v1: {
        Args: {
          p_reason?: string
          p_receipt_reference: string
          p_request_event_id: string
          p_salon_id: string
          p_source_quarantine_custody_account_id?: string
          p_source_quarantine_location_id?: string
        }
        Returns: Json
      }
      inventory_dispatch_transfer_v1: {
        Args: { p_movement_id: string; p_salon_id: string }
        Returns: Json
      }
      inventory_identify_transfer_wrong_item_v1: {
        Args: {
          p_actual_batch_id: string
          p_actual_variant_id: string
          p_idempotency_key: string
          p_line_number: number
          p_quarantine_custody_account_id: string
          p_quarantine_location_id: string
          p_reason: string
          p_receipt_event_id: string
          p_salon_id: string
          p_transfer_id: string
        }
        Returns: Json
      }
      inventory_owner_update_authorization_policy_v1: {
        Args: {
          p_allowed_roles: string[]
          p_capability: string
          p_manager_limit_minor: number
          p_owner_approval_required: boolean
          p_salon_id: string
        }
        Returns: undefined
      }
      inventory_post_approved_adjustment_v1: {
        Args: { p_movement_id: string; p_salon_id: string }
        Returns: Json
      }
      inventory_receive_delivery_v1: {
        Args: {
          p_branch_id: string
          p_idempotency_key: string
          p_lines: Json
          p_reason: string
          p_receiving_custody_account_id: string
          p_receiving_location_id: string
          p_salon_id: string
          p_supplier_reference: string
        }
        Returns: Json
      }
      inventory_receive_transfer_v1: {
        Args: {
          p_idempotency_key: string
          p_lines: Json
          p_movement_id: string
          p_quarantine_custody_account_id: string
          p_quarantine_location_id: string
          p_receiving_custody_account_id: string
          p_receiving_location_id: string
          p_salon_id: string
        }
        Returns: Json
      }
      inventory_request_adjustment_v1: {
        Args: {
          p_branch_id: string
          p_idempotency_key: string
          p_lines: Json
          p_reason: string
          p_salon_id: string
        }
        Returns: Json
      }
      inventory_request_transfer_v1: {
        Args: {
          p_destination_branch_id: string
          p_idempotency_key: string
          p_lines: Json
          p_reason: string
          p_salon_id: string
          p_source_branch_id: string
          p_transit_custody_account_id: string
          p_transit_location_id: string
        }
        Returns: Json
      }
      inventory_review_adjustment_v1: {
        Args: {
          p_decision: string
          p_movement_id: string
          p_reason?: string
          p_salon_id: string
        }
        Returns: Json
      }
      inventory_review_dispatch_wrong_item_return_v1: {
        Args: {
          p_decision: string
          p_reason?: string
          p_request_event_id: string
          p_salon_id: string
          p_transit_location_id: string
          p_transporter_user_id: string
        }
        Returns: Json
      }
      inventory_review_quarantine_disposition_v1: {
        Args: {
          p_decision: string
          p_reason?: string
          p_request_id: string
          p_salon_id: string
        }
        Returns: Json
      }
      inventory_review_wrong_item_acceptance_v1: {
        Args: {
          p_decision: string
          p_destination_custody_account_id?: string
          p_destination_location_id?: string
          p_reason?: string
          p_request_id: string
          p_salon_id: string
        }
        Returns: Json
      }
      inventory_submit_quarantine_disposition_v1: {
        Args: {
          p_branch_id: string
          p_idempotency_key: string
          p_lines: Json
          p_reason: string
          p_salon_id: string
        }
        Returns: Json
      }
      inventory_submit_transfer_reconciliation_v1: {
        Args: {
          p_idempotency_key: string
          p_lines: Json
          p_movement_id: string
          p_reason: string
          p_salon_id: string
        }
        Returns: Json
      }
      inventory_submit_wrong_item_acceptance_v1: {
        Args: {
          p_evidence_note: string
          p_idempotency_key: string
          p_invoice_date: string
          p_invoice_reference: string
          p_invoice_unit_cost_minor: number
          p_salon_id: string
          p_wrong_item_event_id: string
        }
        Returns: Json
      }
      inventory_submit_wrong_item_return_v1: {
        Args: {
          p_idempotency_key: string
          p_reason: string
          p_return_target: string
          p_salon_id: string
          p_supplier_reference: string
          p_wrong_item_event_id: string
        }
        Returns: Json
      }
      is_platform_owner: { Args: { p_user_id: string }; Returns: boolean }
      manage_staff: {
        Args: {
          p_active: boolean
          p_actor: string
          p_hours: Json
          p_services: string[]
          p_staff: string
        }
        Returns: undefined
      }
      manage_staff_for_salon: {
        Args: {
          p_active: boolean
          p_actor: string
          p_hours: Json
          p_salon: string
          p_services: string[]
          p_staff: string
        }
        Returns: undefined
      }
      manager_reactivate_appointment_for_salon: {
        Args: {
          p_actor: string
          p_appointment: string
          p_new_start: string
          p_reason: string
          p_salon: string
        }
        Returns: string
      }
      manager_waive_appointment_deposit_for_salon: {
        Args: {
          p_actor: string
          p_appointment: string
          p_policy: string
          p_reason: string
          p_salon: string
        }
        Returns: undefined
      }
      mark_notification_delivery_delivered: {
        Args: { p_job_id: string; p_provider_reference: string }
        Returns: string
      }
      moderate_independent_appointment_review: {
        Args: { p_decision: string; p_reason?: string; p_review_id: string }
        Returns: undefined
      }
      open_cash_drawer_for_salon: {
        Args: {
          p_actor: string
          p_branch: string
          p_opening_float: number
          p_salon: string
        }
        Returns: string
      }
      pay_out_customer_tip_for_salon: {
        Args: {
          p_actor: string
          p_idempotency_key: string
          p_method: string
          p_reference: string
          p_salon: string
          p_tip: string
        }
        Returns: string
      }
      platform_owner_create_subscription_feature: {
        Args: {
          p_description: string
          p_feature_key: string
          p_feature_name: string
          p_reason: string
          p_value_type: string
        }
        Returns: string
      }
      platform_owner_create_subscription_plan: {
        Args: {
          p_audience: string
          p_description: string
          p_plan_code: string
          p_plan_name: string
          p_reason: string
          p_sort_order: number
          p_tier_code: string
        }
        Returns: string
      }
      platform_owner_create_subscription_plan_version:
        | {
            Args: {
              p_amount_minor: number
              p_billing_interval: string
              p_currency_code: string
              p_plan_id: string
              p_reason: string
              p_sales_ends_at: string
              p_sales_starts_at: string
            }
            Returns: string
          }
        | {
            Args: {
              p_amount_minor: number
              p_billing_interval: string
              p_currency_code: string
              p_plan_id: string
              p_reason: string
              p_sales_ends_at: string
              p_sales_starts_at: string
              p_trial_days: number
            }
            Returns: string
          }
      platform_owner_get_subscription_rollout_draft: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      platform_owner_grant_capability: {
        Args: { p_capability: string; p_reason: string; p_user_id: string }
        Returns: string
      }
      platform_owner_list_capability_grants: {
        Args: Record<PropertyKey, never>
        Returns: {
          capability: string
          grant_reason: string
          granted_at: string
          granted_by: string
          id: string
          revocation_reason: string
          revoked_at: string
          revoked_by: string
          user_id: string
        }[]
      }
      platform_owner_list_security_audit_events: {
        Args: { p_limit?: number }
        Returns: {
          actor_user_id: string
          created_at: string
          event_type: string
          id: string
          metadata: Json
          reason: string
          target_user_id: string
        }[]
      }
      platform_owner_remove_subscription_plan_version_feature: {
        Args: {
          p_feature_id: string
          p_plan_version_id: string
          p_reason: string
        }
        Returns: boolean
      }
      platform_owner_revoke_capability: {
        Args: { p_capability: string; p_reason: string; p_user_id: string }
        Returns: string
      }
      platform_owner_save_subscription_rollout_draft: {
        Args: {
          p_monitoring_window_minutes: number
          p_pilot_percentage: number
          p_proposed_stage: string
          p_provider_account_ids: string[]
          p_reason: string
        }
        Returns: boolean
      }
      platform_owner_set_global_suspension: {
        Args: { p_reason: string; p_suspended: boolean; p_user_id: string }
        Returns: Json
      }
      platform_owner_set_subscription_feature_active: {
        Args: { p_active: boolean; p_feature_id: string; p_reason: string }
        Returns: boolean
      }
      platform_owner_set_subscription_feature_classification: {
        Args: {
          p_classification: string
          p_feature_id: string
          p_reason: string
        }
        Returns: boolean
      }
      platform_owner_set_subscription_plan_active: {
        Args: { p_active: boolean; p_plan_id: string; p_reason: string }
        Returns: boolean
      }
      platform_owner_set_subscription_plan_version_feature: {
        Args: {
          p_feature_id: string
          p_feature_value: Json
          p_plan_version_id: string
          p_reason: string
        }
        Returns: string
      }
      platform_owner_set_subscription_plan_version_sales: {
        Args: {
          p_reason: string
          p_sales_enabled: boolean
          p_version_id: string
        }
        Returns: boolean
      }
      platform_owner_update_subscription_feature: {
        Args: {
          p_description: string
          p_feature_id: string
          p_feature_name: string
          p_reason: string
        }
        Returns: boolean
      }
      platform_owner_update_subscription_plan: {
        Args: {
          p_description: string
          p_plan_id: string
          p_plan_name: string
          p_reason: string
          p_sort_order: number
        }
        Returns: boolean
      }
      preview_independent_marketplace_service_slots: {
        Args: { p_date: string; p_service_ids: string[] }
        Returns: {
          service_id: string
          slots: string[]
        }[]
      }
      process_mpesa_callback: {
        Args: {
          p_amount: number
          p_checkout_request_id: string
          p_merchant_request_id: string
          p_payload: Json
          p_phone: string
          p_receipt_number: string
          p_result_code: number
          p_result_description: string
        }
        Returns: boolean
      }
      propose_appointment_replacement_for_salon: {
        Args: {
          p_actor: string
          p_candidate: string
          p_request: string
          p_salon: string
        }
        Returns: undefined
      }
      provider_account_can_manage_billing: {
        Args: { p_provider_account_id: string }
        Returns: boolean
      }
      provider_account_has_access: {
        Args: { p_provider_account_id: string }
        Returns: boolean
      }
      provider_account_is_member: {
        Args: { p_provider_account_id: string }
        Returns: boolean
      }
      provider_account_is_salon_member: {
        Args: { p_salon_id: string }
        Returns: boolean
      }
      provider_can_start_subscription_trial: {
        Args: { p_provider_account_id: string }
        Returns: boolean
      }
      provider_reschedule_independent_booking: {
        Args: {
          p_appointment_id: string
          p_idempotency_key: string
          p_new_start: string
          p_reason: string
        }
        Returns: undefined
      }
      provider_start_subscription_trial: {
        Args: {
          p_idempotency_key: string
          p_plan_version_id: string
          p_provider_account_id: string
          p_terms_accepted: boolean
        }
        Returns: string
      }
      provision_receptionist_access: {
        Args: {
          p_active?: boolean
          p_actor: string
          p_branch_ids: string[]
          p_salon: string
          p_user: string
        }
        Returns: undefined
      }
      reconcile_branch_cash_day_for_salon: {
        Args: {
          p_actor: string
          p_branch: string
          p_counted: number
          p_date: string
          p_note?: string
          p_salon: string
        }
        Returns: {
          expected_closing: number
          reconciliation_id: string
          variance: number
        }[]
      }
      reconcile_customer_tip_for_salon: {
        Args: {
          p_actor: string
          p_idempotency_key: string
          p_salon: string
          p_tip: string
        }
        Returns: string
      }
      reconcile_staff_overtime_actuals_for_entry: {
        Args: { p_entry: string }
        Returns: undefined
      }
      record_appointment_service_attribution_for_salon: {
        Args: {
          p_actor: string
          p_appointment: string
          p_gross_amount: number
          p_reason: string
          p_salon: string
          p_service: string
          p_staff: string
        }
        Returns: string
      }
      record_cash_payment_for_salon: {
        Args: {
          p_actor: string
          p_amount_received: number
          p_appointment: string
          p_confirmed: boolean
          p_idempotency_key: string
          p_salon: string
          p_session: string
        }
        Returns: {
          amount_applied: number
          amount_received: number
          appointment_status: string
          change_due: number
          payment_id: string
          payment_status: string
          receipt_number: string
        }[]
      }
      record_mpesa_stk_request: {
        Args: {
          p_checkout_request_id: string
          p_merchant_request_id: string
          p_payment_id: string
        }
        Returns: undefined
      }
      record_provider_subscription_usage_event: {
        Args: {
          p_actor_id: string
          p_delta: number
          p_feature_key: string
          p_idempotency_key: string
          p_limit_snapshot?: number
          p_period_end: string
          p_period_start: string
          p_provider_account_id: string
          p_subscription_id: string
        }
        Returns: {
          usage_id: string
          used_value: number
          was_duplicate: boolean
        }[]
      }
      record_salon_balance_payment: {
        Args: {
          p_actor: string
          p_appointment: string
          p_idempotency_key: string
          p_method: string
          p_reference: string
          p_salon: string
        }
        Returns: {
          amount: number
          payment_id: string
          status: string
        }[]
      }
      record_salon_payment_refund: {
        Args: {
          p_actor: string
          p_payment_id: string
          p_reason: string
          p_refund_reference: string
          p_salon: string
        }
        Returns: undefined
      }
      record_staff_commission_adjustment_for_salon: {
        Args: {
          p_actor: string
          p_amount: number
          p_idempotency_key: string
          p_ledger: string
          p_reason: string
          p_salon: string
          p_type: string
        }
        Returns: string
      }
      record_staff_commission_payout_for_salon: {
        Args: {
          p_actor: string
          p_adjustment: string
          p_idempotency_key: string
          p_ledger: string
          p_method: string
          p_reference: string
          p_salon: string
        }
        Returns: string
      }
      record_staff_time_for_salon: {
        Args: {
          p_action: string
          p_actor: string
          p_branch: string
          p_reason?: string
          p_salon: string
          p_staff: string
        }
        Returns: string
      }
      record_workforce_time_for_salon:
        | {
            Args: {
              p_action: string
              p_actor: string
              p_branch: string
              p_reason?: string
              p_salon: string
              p_staff: string
            }
            Returns: string
          }
        | {
            Args: {
              p_action: string
              p_actor: string
              p_branch: string
              p_break_minutes: number
              p_reason: string
              p_salon: string
              p_staff: string
            }
            Returns: string
          }
      redeem_customer_reward_for_salon: {
        Args: { p_customer: string; p_reward: string; p_salon: string }
        Returns: string
      }
      reissue_walkin_booking_invite: {
        Args: {
          p_actor: string
          p_invite_token_hash: string
          p_queue_entry: string
          p_salon: string
        }
        Returns: Json
      }
      replay_pending_mpesa_callback: {
        Args: { p_checkout_request_id: string; p_merchant_request_id: string }
        Returns: boolean
      }
      request_appointment_replacement_for_salon: {
        Args: {
          p_actor: string
          p_appointment: string
          p_reason: string
          p_salon: string
        }
        Returns: string
      }
      request_cash_refund_for_salon: {
        Args: {
          p_actor: string
          p_payment: string
          p_reason: string
          p_salon: string
        }
        Returns: {
          amount: number
          request_id: string
          status: string
        }[]
      }
      request_independent_booking_reschedule: {
        Args: {
          p_appointment_id: string
          p_idempotency_key: string
          p_new_start: string
        }
        Returns: Json
      }
      request_staff_break_extension_for_salon: {
        Args: {
          p_actor: string
          p_break: string
          p_emergency_impossibility_reason?: string
          p_minutes: number
          p_reason: string
          p_salon: string
        }
        Returns: string
      }
      request_staff_break_return_choice_for_salon: {
        Args: {
          p_actor: string
          p_break: string
          p_reason_code: string
          p_request_type: string
          p_salon: string
        }
        Returns: string
      }
      request_staff_break_return_for_salon: {
        Args: {
          p_actor: string
          p_break: string
          p_reason: string
          p_request_type: string
          p_salon: string
        }
        Returns: string
      }
      request_staff_time_off_for_salon: {
        Args: {
          p_actor: string
          p_branch: string
          p_end_date: string
          p_reason: string
          p_salon: string
          p_start_date: string
        }
        Returns: string
      }
      request_staff_transfer_for_salon: {
        Args: {
          p_actor: string
          p_effective_date: string
          p_reason: string
          p_salon: string
          p_source_branch: string
          p_staff: string
          p_target_branch: string
        }
        Returns: string
      }
      reschedule_appointment_for_salon: {
        Args: {
          p_actor: string
          p_appointment: string
          p_new_start: string
          p_reason?: string
          p_salon: string
        }
        Returns: string
      }
      respond_appointment_replacement_for_salon: {
        Args: {
          p_accept: boolean
          p_actor: string
          p_request: string
          p_salon: string
        }
        Returns: undefined
      }
      respond_independent_booking: {
        Args: {
          p_appointment_id: string
          p_decision: string
          p_reason?: string
        }
        Returns: undefined
      }
      respond_independent_booking_reschedule: {
        Args: { p_decision: string; p_reason?: string; p_request_id: string }
        Returns: string
      }
      respond_staff_break_return_for_salon: {
        Args: {
          p_actor: string
          p_decision: string
          p_request: string
          p_salon: string
        }
        Returns: string
      }
      retry_independent_notification_delivery_job: {
        Args: { p_actor: string; p_job_id: string }
        Returns: string
      }
      review_customer_reward_redemption_for_salon: {
        Args: {
          p_action: string
          p_actor: string
          p_reason?: string
          p_redemption: string
          p_salon: string
        }
        Returns: string
      }
      review_professional_application: {
        Args: {
          p_application_id: string
          p_decision: string
          p_reviewer_note?: string
        }
        Returns: Json
      }
      review_staff_attendance_correction_for_salon: {
        Args: {
          p_actor: string
          p_decision: string
          p_note?: string
          p_request: string
          p_salon: string
        }
        Returns: Json
      }
      review_staff_break_correction_for_salon: {
        Args: {
          p_actor: string
          p_decision: string
          p_note?: string
          p_request: string
          p_salon: string
        }
        Returns: string
      }
      review_staff_break_extension_for_salon: {
        Args: {
          p_actor: string
          p_decision: string
          p_note?: string
          p_request: string
          p_salon: string
        }
        Returns: string
      }
      review_staff_early_start_for_salon: {
        Args: {
          p_actor: string
          p_decision: string
          p_note?: string
          p_request: string
          p_salon: string
        }
        Returns: string
      }
      review_staff_missed_clock_in_for_salon: {
        Args: {
          p_actor: string
          p_decision: string
          p_note?: string
          p_request: string
          p_salon: string
        }
        Returns: Json
      }
      review_staff_overtime_for_salon: {
        Args: {
          p_actor: string
          p_decision: string
          p_note: string
          p_request: string
          p_salon: string
        }
        Returns: undefined
      }
      review_staff_overtime_with_status_for_salon: {
        Args: {
          p_actor: string
          p_decision: string
          p_note: string
          p_request: string
          p_salon: string
        }
        Returns: string
      }
      review_staff_time_off_for_salon: {
        Args: {
          p_actor: string
          p_decision: string
          p_note?: string
          p_request: string
          p_salon: string
        }
        Returns: string
      }
      review_staff_transfer_for_salon: {
        Args: {
          p_actor: string
          p_decision: string
          p_note?: string
          p_request: string
          p_salon: string
        }
        Returns: string
      }
      rotate_branch_checkin_qr: {
        Args: {
          p_actor: string
          p_branch: string
          p_salon: string
          p_token_ciphertext: string
          p_token_hash: string
          p_token_iv: string
          p_token_tag: string
        }
        Returns: string
      }
      save_independent_provider_location: {
        Args: {
          p_exact_address_visibility: string
          p_is_public: boolean
          p_label: string
          p_latitude: number
          p_location_id: string
          p_location_type: string
          p_longitude: number
          p_private_address: string
          p_provider_account_id: string
          p_public_address: string
          p_region_id: string
        }
        Returns: string
      }
      save_independent_provider_service_area: {
        Args: {
          p_area_type: string
          p_currency_code: string
          p_origin_location_id: string
          p_provider_account_id: string
          p_radius_meters: number
          p_region_id: string
          p_service_area_id: string
          p_travel_fee_minor: number
        }
        Returns: string
      }
      save_my_independent_notification_preferences: {
        Args: {
          p_email_enabled: boolean
          p_sms_enabled: boolean
          p_whatsapp_enabled: boolean
        }
        Returns: Json
      }
      save_salon_policy_for_salon: {
        Args: {
          p_actor: string
          p_content: string
          p_effective_from?: string
          p_policy_key: string
          p_publish: boolean
          p_salon: string
          p_title: string
        }
        Returns: string
      }
      save_salon_settings: {
        Args: { p_actor: string; p_salon: string; p_values: Json }
        Returns: undefined
      }
      save_settings: {
        Args: { p_actor: string; p_values: Json }
        Returns: undefined
      }
      search_independent_marketplace: {
        Args: {
          p_category?: string
          p_limit?: number
          p_max_price_minor?: number
          p_min_price_minor?: number
          p_offset?: number
          p_query?: string
          p_region_id?: string
        }
        Returns: {
          bio: string
          currency_code: string
          duration_minutes: number
          headline: string
          languages: string[]
          location_options: Json
          mobile_service_areas: Json
          price_minor: number
          professional_id: string
          professional_name: string
          promotional_price_minor: number
          service_category: string
          service_description: string
          service_id: string
          service_name: string
          specialties: string[]
          timezone: string
          years_experience: number
        }[]
      }
      search_independent_marketplace_discovery: {
        Args: {
          p_category?: string
          p_delivery_mode?: string
          p_latitude?: number
          p_limit?: number
          p_longitude?: number
          p_max_price_minor?: number
          p_min_price_minor?: number
          p_offset?: number
          p_query?: string
          p_radius_meters?: number
          p_sort_by?: string
        }
        Returns: {
          bio: string
          currency_code: string
          delivery_modes: string[]
          duration_minutes: number
          headline: string
          languages: string[]
          location_options: Json
          mobile_service_areas: Json
          price_minor: number
          professional_id: string
          professional_name: string
          promotional_price_minor: number
          service_category: string
          service_description: string
          service_id: string
          service_name: string
          specialties: string[]
          timezone: string
          years_experience: number
        }[]
      }
      search_independent_marketplace_nearby: {
        Args: {
          p_category?: string
          p_latitude?: number
          p_limit?: number
          p_longitude?: number
          p_max_price_minor?: number
          p_min_price_minor?: number
          p_offset?: number
          p_query?: string
          p_radius_meters?: number
          p_region_id?: string
        }
        Returns: {
          bio: string
          currency_code: string
          duration_minutes: number
          headline: string
          languages: string[]
          location_options: Json
          mobile_service_areas: Json
          price_minor: number
          professional_id: string
          professional_name: string
          promotional_price_minor: number
          service_category: string
          service_description: string
          service_id: string
          service_name: string
          specialties: string[]
          timezone: string
          years_experience: number
        }[]
      }
      set_appointment_status: {
        Args: { p_actor: string; p_id: string; p_status: string }
        Returns: undefined
      }
      set_appointment_status_for_salon: {
        Args: {
          p_actor: string
          p_id: string
          p_salon: string
          p_status: string
        }
        Returns: undefined
      }
      set_appointment_status_with_reason_for_salon: {
        Args: {
          p_actor: string
          p_id: string
          p_reason?: string
          p_salon: string
          p_status: string
        }
        Returns: undefined
      }
      set_independent_provider_location_active: {
        Args: {
          p_active: boolean
          p_location_id: string
          p_provider_account_id: string
        }
        Returns: undefined
      }
      set_independent_provider_service_area_active: {
        Args: {
          p_active: boolean
          p_provider_account_id: string
          p_service_area_id: string
        }
        Returns: undefined
      }
      set_independent_service_delivery_modes: {
        Args: {
          p_delivery_modes: string[]
          p_provider_account_id: string
          p_service_id: string
        }
        Returns: undefined
      }
      set_manager_staff_active: {
        Args: {
          p_active: boolean
          p_actor: string
          p_reason: string
          p_salon: string
          p_staff: string
        }
        Returns: undefined
      }
      set_primary_branch_for_salon: {
        Args: { p_actor: string; p_branch: string; p_salon: string }
        Returns: undefined
      }
      set_salon_branch_assignment_for_salon: {
        Args: {
          p_active: boolean
          p_actor: string
          p_branch: string
          p_salon: string
          p_user: string
        }
        Returns: string
      }
      set_salon_media_target_for_actor: {
        Args: {
          p_actor: string
          p_entity_id: string
          p_path: string
          p_salon_id: string
          p_target: string
        }
        Returns: string
      }
      set_salon_member_active: {
        Args: {
          p_active: boolean
          p_actor: string
          p_salon: string
          p_user: string
        }
        Returns: undefined
      }
      set_salon_member_role: {
        Args: {
          p_actor: string
          p_role: string
          p_salon: string
          p_user: string
        }
        Returns: undefined
      }
      setting_int: {
        Args: { p_default: number; p_key: string }
        Returns: number
      }
      setting_int_for_salon: {
        Args: { p_default: number; p_key: string; p_salon: string }
        Returns: number
      }
      store_mpesa_callback_for_later: {
        Args: {
          p_checkout_request_id: string
          p_merchant_request_id: string
          p_payload: Json
        }
        Returns: undefined
      }
      store_mpesa_callback_for_later_v2: {
        Args: {
          p_checkout_request_id: string
          p_merchant_request_id: string
          p_payload: Json
        }
        Returns: boolean
      }
      submit_customer_tip_for_salon: {
        Args: {
          p_actor: string
          p_amount: number
          p_appointment: string
          p_idempotency_key: string
          p_salon: string
        }
        Returns: string
      }
      submit_independent_appointment_review: {
        Args: { p_appointment_id: string; p_comment?: string; p_rating: number }
        Returns: string
      }
      submit_manager_request_for_salon:
        | {
            Args: {
              p_actor: string
              p_branch: string
              p_description: string
              p_incident_category: string
              p_incident_occurred_at: string
              p_priority: string
              p_request_type: string
              p_salon: string
              p_title: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_actor: string
              p_branch: string
              p_description: string
              p_idempotency_key: string
              p_incident_category: string
              p_incident_occurred_at: string
              p_priority: string
              p_request_type: string
              p_salon: string
              p_title: string
            }
            Returns: Json
          }
      submit_professional_application: {
        Args: { p_professional_profile_id: string }
        Returns: Json
      }
      submit_staff_attendance_correction_for_salon: {
        Args: {
          p_actor: string
          p_clock_in_at: string
          p_clock_out_at: string
          p_entry: string
          p_reason: string
          p_salon: string
        }
        Returns: string
      }
      submit_staff_break_correction_for_salon: {
        Args: {
          p_actor: string
          p_break: string
          p_proposed_ended_at: string
          p_reason: string
          p_salon: string
        }
        Returns: string
      }
      submit_staff_early_start_for_salon: {
        Args: {
          p_actor: string
          p_branch: string
          p_reason: string
          p_salon: string
        }
        Returns: string
      }
      submit_staff_missed_clock_in_for_salon: {
        Args: {
          p_actor: string
          p_branch: string
          p_clock_in_at: string
          p_clock_out_at: string
          p_reason: string
          p_salon: string
        }
        Returns: string
      }
      submit_staff_overtime_for_salon: {
        Args: {
          p_actor: string
          p_branch: string
          p_minutes: number
          p_reason: string
          p_salon: string
          p_time_entry?: string
        }
        Returns: string
      }
      transition_approved_staff_early_starts: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      transition_walkin_queue_entry: {
        Args: {
          p_action: string
          p_actor: string
          p_queue_entry: string
          p_salon: string
        }
        Returns: Json
      }
      update_manager_request_for_salon: {
        Args: {
          p_actor: string
          p_assigned_admin: string
          p_expected_updated_at: string
          p_request: string
          p_resolution_summary: string
          p_response: string
          p_salon: string
          p_status: string
          p_update_assignee: boolean
          p_update_resolution: boolean
          p_update_response: boolean
          p_update_status: boolean
        }
        Returns: Json
      }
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

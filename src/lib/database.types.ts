
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "admin_settings": {
                  Row: {
                    "key": string,"updated_at": string,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"updated_at"?: string,"value"?: NonNullable<Json>
                  }
                  Update: {
                    "key"?: string,"updated_at"?: string,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"assignments": {
                  Row: {
                    "batch_id": string,"created_at": string,"due_on": string | null,"id": string,"instructions": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id": string,"created_at"?: string,"due_on"?: string | null,"id"?: string,"instructions"?: string,"title": string
                  }
                  Update: {
                    "batch_id"?: string,"created_at"?: string,"due_on"?: string | null,"id"?: string,"instructions"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assignments_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["id"]
    }
                  ]
                },"attendance": {
                  Row: {
                    "marked_at": string,"marked_by": string | null,"present": boolean,"session_id": string,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "marked_at"?: string,"marked_by"?: string | null,"present": boolean,"session_id": string,"student_id": string
                  }
                  Update: {
                    "marked_at"?: string,"marked_by"?: string | null,"present"?: boolean,"session_id"?: string,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "attendance_marked_by_fkey"
      columns: ["marked_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attendance_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "class_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attendance_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"batches": {
                  Row: {
                    "course_id": string,"created_at": string,"ends_on": string | null,"group_url": string | null,"id": string,"name": string,"published": boolean,"schedule": string,"seats": number | null,"starts_on": string,"trainer_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "course_id": string,"created_at"?: string,"ends_on"?: string | null,"group_url"?: string | null,"id"?: string,"name": string,"published"?: boolean,"schedule"?: string,"seats"?: number | null,"starts_on": string,"trainer_id"?: string | null
                  }
                  Update: {
                    "course_id"?: string,"created_at"?: string,"ends_on"?: string | null,"group_url"?: string | null,"id"?: string,"name"?: string,"published"?: boolean,"schedule"?: string,"seats"?: number | null,"starts_on"?: string,"trainer_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "batches_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "batches_trainer_id_fkey"
      columns: ["trainer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"broadcasts": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"recipients": number,"segment": NonNullable<Json>,"sent_by": string | null,"subject": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"recipients"?: number,"segment"?: NonNullable<Json>,"sent_by"?: string | null,"subject": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"recipients"?: number,"segment"?: NonNullable<Json>,"sent_by"?: string | null,"subject"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "broadcasts_sent_by_fkey"
      columns: ["sent_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"change_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_name": string | null,"at": string,"changed": (string)[],"id": number,"label": string | null,"row_id": string | null,"table_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_name"?: string | null,"at"?: string,"changed"?: (string)[],"id"?: never,"label"?: string | null,"row_id"?: string | null,"table_name": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_name"?: string | null,"at"?: string,"changed"?: (string)[],"id"?: never,"label"?: string | null,"row_id"?: string | null,"table_name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "change_log_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"class_sessions": {
                  Row: {
                    "batch_id": string,"created_at": string,"id": string,"meet_url": string | null,"minutes": number,"notes": string | null,"recording_url": string | null,"starts_at": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id": string,"created_at"?: string,"id"?: string,"meet_url"?: string | null,"minutes"?: number,"notes"?: string | null,"recording_url"?: string | null,"starts_at": string,"title"?: string
                  }
                  Update: {
                    "batch_id"?: string,"created_at"?: string,"id"?: string,"meet_url"?: string | null,"minutes"?: number,"notes"?: string | null,"recording_url"?: string | null,"starts_at"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "class_sessions_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["id"]
    }
                  ]
                },"coupons": {
                  Row: {
                    "active": boolean,"code": string,"course_id": string | null,"created_at": string,"description": string,"expires_at": string | null,"id": string,"kind": string,"max_uses": number | null,"referrer": string | null,"referrer_id": string | null,"value": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"code": string,"course_id"?: string | null,"created_at"?: string,"description"?: string,"expires_at"?: string | null,"id"?: string,"kind": string,"max_uses"?: number | null,"referrer"?: string | null,"referrer_id"?: string | null,"value": number
                  }
                  Update: {
                    "active"?: boolean,"code"?: string,"course_id"?: string | null,"created_at"?: string,"description"?: string,"expires_at"?: string | null,"id"?: string,"kind"?: string,"max_uses"?: number | null,"referrer"?: string | null,"referrer_id"?: string | null,"value"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "coupons_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "coupons_referrer_id_fkey"
      columns: ["referrer_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"course_resources": {
                  Row: {
                    "batch_id": string | null,"body": string | null,"course_id": string,"created_at": string,"file_path": string | null,"id": string,"kind": string,"sort_order": number,"title": string,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id"?: string | null,"body"?: string | null,"course_id": string,"created_at"?: string,"file_path"?: string | null,"id"?: string,"kind"?: string,"sort_order"?: number,"title": string,"url"?: string | null
                  }
                  Update: {
                    "batch_id"?: string | null,"body"?: string | null,"course_id"?: string,"created_at"?: string,"file_path"?: string | null,"id"?: string,"kind"?: string,"sort_order"?: number,"title"?: string,"url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "course_resources_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "course_resources_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    }
                  ]
                },"course_trainers": {
                  Row: {
                    "course_id": string,"trainer_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "course_id": string,"trainer_id": string
                  }
                  Update: {
                    "course_id"?: string,"trainer_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "course_trainers_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "course_trainers_trainer_id_fkey"
      columns: ["trainer_id"]
isOneToOne: false
      referencedRelation: "trainers"
      referencedColumns: ["id"]
    }
                  ]
                },"courses": {
                  Row: {
                    "created_at": string,"description": string,"duration": string,"fee": number,"id": string,"image_url": string | null,"included": (string)[],"mode": string,"original_fee": number | null,"published": boolean,"sample_url": string | null,"seo_description": string | null,"seo_title": string | null,"skills": (string)[],"slug": string,"sort_order": number,"summary": string,"syllabus": NonNullable<Json>,"syllabus_pdf_url": string | null,"title": string,"track": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string,"duration"?: string,"fee": number,"id"?: string,"image_url"?: string | null,"included"?: (string)[],"mode"?: string,"original_fee"?: number | null,"published"?: boolean,"sample_url"?: string | null,"seo_description"?: string | null,"seo_title"?: string | null,"skills"?: (string)[],"slug": string,"sort_order"?: number,"summary"?: string,"syllabus"?: NonNullable<Json>,"syllabus_pdf_url"?: string | null,"title": string,"track": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string,"duration"?: string,"fee"?: number,"id"?: string,"image_url"?: string | null,"included"?: (string)[],"mode"?: string,"original_fee"?: number | null,"published"?: boolean,"sample_url"?: string | null,"seo_description"?: string | null,"seo_title"?: string | null,"skills"?: (string)[],"slug"?: string,"sort_order"?: number,"summary"?: string,"syllabus"?: NonNullable<Json>,"syllabus_pdf_url"?: string | null,"title"?: string,"track"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "courses_track_fkey"
      columns: ["track"]
isOneToOne: false
      referencedRelation: "tracks"
      referencedColumns: ["slug"]
    }
                  ]
                },"email_optouts": {
                  Row: {
                    "created_at": string,"email": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string
                  }
                  Relationships: [
                    
                  ]
                },"enquiries": {
                  Row: {
                    "first_contact_at": string | null,
                    "channel": string | null,"college": string | null,"course_id": string | null,"course_label": string | null,"created_at": string,"email": string | null,"hot": boolean,"id": string,"landing_page": string | null,"lost_reason": string | null,"message": string | null,"name": string,"next_follow_up": string | null,"notes": string | null,"owner_id": string | null,"phone": string,"referrer": string | null,"source": string,"status": Database["public"]['Enums']["enquiry_status"],"student_id": string | null,"updated_at": string,"utm_campaign": string | null,"utm_medium": string | null,"utm_source": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "first_contact_at"?: string | null,
                    "channel"?: string | null,"college"?: string | null,"course_id"?: string | null,"course_label"?: string | null,"created_at"?: string,"email"?: string | null,"hot"?: boolean,"id"?: string,"landing_page"?: string | null,"lost_reason"?: string | null,"message"?: string | null,"name": string,"next_follow_up"?: string | null,"notes"?: string | null,"owner_id"?: string | null,"phone": string,"referrer"?: string | null,"source"?: string,"status"?: Database["public"]['Enums']["enquiry_status"],"student_id"?: string | null,"updated_at"?: string,"utm_campaign"?: string | null,"utm_medium"?: string | null,"utm_source"?: string | null
                  }
                  Update: {
                    "first_contact_at"?: string | null,
                    "channel"?: string | null,"college"?: string | null,"course_id"?: string | null,"course_label"?: string | null,"created_at"?: string,"email"?: string | null,"hot"?: boolean,"id"?: string,"landing_page"?: string | null,"lost_reason"?: string | null,"message"?: string | null,"name"?: string,"next_follow_up"?: string | null,"notes"?: string | null,"owner_id"?: string | null,"phone"?: string,"referrer"?: string | null,"source"?: string,"status"?: Database["public"]['Enums']["enquiry_status"],"student_id"?: string | null,"updated_at"?: string,"utm_campaign"?: string | null,"utm_medium"?: string | null,"utm_source"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "enquiries_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "enquiries_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "enquiries_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"enrolments": {
                  Row: {
                    "batch_id": string | null,"certificate_code": string | null,"completed_at": string | null,"course_id": string,"created_at": string,"id": string,"payment_id": string | null,"source": string,"status": string,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id"?: string | null,"certificate_code"?: string | null,"completed_at"?: string | null,"course_id": string,"created_at"?: string,"id"?: string,"payment_id"?: string | null,"source"?: string,"status"?: string,"student_id": string
                  }
                  Update: {
                    "batch_id"?: string | null,"certificate_code"?: string | null,"completed_at"?: string | null,"course_id"?: string,"created_at"?: string,"id"?: string,"payment_id"?: string | null,"source"?: string,"status"?: string,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "enrolments_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "enrolments_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "enrolments_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "enrolments_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"instalments": {
                  Row: {
                    "amount": number,"course_id": string,"created_at": string,"created_by": string | null,"due_on": string,"id": string,"note": string | null,"payment_id": string | null,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"course_id": string,"created_at"?: string,"created_by"?: string | null,"due_on": string,"id"?: string,"note"?: string | null,"payment_id"?: string | null,"student_id": string
                  }
                  Update: {
                    "amount"?: number,"course_id"?: string,"created_at"?: string,"created_by"?: string | null,"due_on"?: string,"id"?: string,"note"?: string | null,"payment_id"?: string | null,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "instalments_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "instalments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "instalments_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "instalments_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"message_templates": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"payments": {
                  Row: {
                    "credited_to": string | null,
                    "amount": number,"course_ids": string[] | null,"gst_amount": number,"link_code": string | null,"batch_id": string | null,"coupon_id": string | null,"course_id": string,"created_at": string,"currency": string,"error_code": string | null,"error_description": string | null,"id": string,"list_amount": number | null,"method": string | null,"notes": string | null,"paid_at": string | null,"provider": string,"razorpay_order_id": string | null,"razorpay_payment_id": string | null,"receipt_no": number | null,"recorded_by": string | null,"reference": string | null,"status": Database["public"]['Enums']["payment_status"],"student_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "credited_to"?: string | null,
                    "amount": number,"course_ids"?: string[] | null,"gst_amount"?: number,"link_code"?: string | null,"batch_id"?: string | null,"coupon_id"?: string | null,"course_id": string,"created_at"?: string,"currency"?: string,"error_code"?: string | null,"error_description"?: string | null,"id"?: string,"list_amount"?: number | null,"method"?: string | null,"notes"?: string | null,"paid_at"?: string | null,"provider"?: string,"razorpay_order_id"?: string | null,"razorpay_payment_id"?: string | null,"receipt_no"?: number | null,"recorded_by"?: string | null,"reference"?: string | null,"status"?: Database["public"]['Enums']["payment_status"],"student_id": string,"updated_at"?: string
                  }
                  Update: {
                    "credited_to"?: string | null,
                    "amount"?: number,"course_ids"?: string[] | null,"gst_amount"?: number,"link_code"?: string | null,"batch_id"?: string | null,"coupon_id"?: string | null,"course_id"?: string,"created_at"?: string,"currency"?: string,"error_code"?: string | null,"error_description"?: string | null,"id"?: string,"list_amount"?: number | null,"method"?: string | null,"notes"?: string | null,"paid_at"?: string | null,"provider"?: string,"razorpay_order_id"?: string | null,"razorpay_payment_id"?: string | null,"receipt_no"?: number | null,"recorded_by"?: string | null,"reference"?: string | null,"status"?: Database["public"]['Enums']["payment_status"],"student_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_coupon_id_fkey"
      columns: ["coupon_id"]
isOneToOne: false
      referencedRelation: "coupons"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"registration_links": {
                  Row: {
                    "approval": string | null,"approved_by": string | null,
                    "code": string,"enquiry_id": string | null,"name": string,"email": string | null,"phone": string | null,"course_ids": string[],"fee": number,"created_by": string | null,"created_at": string,"expires_at": string,"payment_id": string | null,"cancelled": boolean,"min_amount": number | null,"due_on": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "approval"?: string | null,"approved_by"?: string | null,
                    "code": string,"enquiry_id"?: string | null,"name"?: string,"email"?: string | null,"phone"?: string | null,"course_ids": string[],"fee": number,"created_by"?: string | null,"created_at"?: string,"expires_at": string,"payment_id"?: string | null,"cancelled"?: boolean,"min_amount"?: number | null,"due_on"?: string | null
                  }
                  Update: {
                    "approval"?: string | null,"approved_by"?: string | null,
                    "code"?: string,"enquiry_id"?: string | null,"name"?: string,"email"?: string | null,"phone"?: string | null,"course_ids"?: string[],"fee"?: number,"created_by"?: string | null,"created_at"?: string,"expires_at"?: string,"payment_id"?: string | null,"cancelled"?: boolean,"min_amount"?: number | null,"due_on"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"sales_targets": {
                  Row: {
                    "user_id": string,"month": string,"revenue": number,"enrolments": number
                  }
                  ComputedFields: never
                  Insert: {
                    "user_id": string,"month": string,"revenue"?: number,"enrolments"?: number
                  }
                  Update: {
                    "user_id"?: string,"month"?: string,"revenue"?: number,"enrolments"?: number
                  }
                  Relationships: [
                    
                  ]
                },"incentive_payouts": {
                  Row: {
                    "user_id": string,"month": string,"amount": number,"paid_at": string,"paid_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "user_id": string,"month": string,"amount": number,"paid_at"?: string,"paid_by"?: string | null
                  }
                  Update: {
                    "user_id"?: string,"month"?: string,"amount"?: number,"paid_at"?: string,"paid_by"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"call_logs": {
                  Row: {
                    "id": string,"enquiry_id": string,"user_id": string | null,"outcome": string,"note": string | null,"created_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"enquiry_id": string,"user_id"?: string | null,"outcome": string,"note"?: string | null,"created_at"?: string
                  }
                  Update: {
                    "id"?: string,"enquiry_id"?: string,"user_id"?: string | null,"outcome"?: string,"note"?: string | null,"created_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"cash_logs": {
                  Row: {
                    "id": string,"student_id": string,"course_id": string,"instalment_id": string | null,"amount": number,"method": string,"reference": string | null,"note": string | null,"logged_by": string | null,"status": string,"payment_id": string | null,"decided_by": string | null,"decided_at": string | null,"created_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"student_id": string,"course_id": string,"instalment_id"?: string | null,"amount": number,"method": string,"reference"?: string | null,"note"?: string | null,"logged_by"?: string | null,"status"?: string,"payment_id"?: string | null,"decided_by"?: string | null,"decided_at"?: string | null,"created_at"?: string
                  }
                  Update: {
                    "id"?: string,"student_id"?: string,"course_id"?: string,"instalment_id"?: string | null,"amount"?: number,"method"?: string,"reference"?: string | null,"note"?: string | null,"logged_by"?: string | null,"status"?: string,"payment_id"?: string | null,"decided_by"?: string | null,"decided_at"?: string | null,"created_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"placements": {
                  Row: {
                    "company": string,"company_logo_url": string | null,"course_id": string | null,"created_at": string,"id": string,"kind": string,"linkedin_url": string | null,"name": string,"offer_date": string | null,"photo_url": string | null,"public": boolean,"role": string,"salary_band": string | null,"student_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "company": string,"company_logo_url"?: string | null,"course_id"?: string | null,"created_at"?: string,"id"?: string,"kind"?: string,"linkedin_url"?: string | null,"name": string,"offer_date"?: string | null,"photo_url"?: string | null,"public"?: boolean,"role"?: string,"salary_band"?: string | null,"student_id"?: string | null
                  }
                  Update: {
                    "company"?: string,"company_logo_url"?: string | null,"course_id"?: string | null,"created_at"?: string,"id"?: string,"kind"?: string,"linkedin_url"?: string | null,"name"?: string,"offer_date"?: string | null,"photo_url"?: string | null,"public"?: boolean,"role"?: string,"salary_band"?: string | null,"student_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "placements_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "placements_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"posts": {
                  Row: {
                    "author_name": string,"body": string,"cover_url": string | null,"created_at": string,"created_by": string | null,"excerpt": string,"id": string,"published": boolean,"published_at": string | null,"seo_description": string | null,"seo_title": string | null,"slug": string,"tags": (string)[],"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_name"?: string,"body"?: string,"cover_url"?: string | null,"created_at"?: string,"created_by"?: string | null,"excerpt"?: string,"id"?: string,"published"?: boolean,"published_at"?: string | null,"seo_description"?: string | null,"seo_title"?: string | null,"slug": string,"tags"?: (string)[],"title": string,"updated_at"?: string
                  }
                  Update: {
                    "author_name"?: string,"body"?: string,"cover_url"?: string | null,"created_at"?: string,"created_by"?: string | null,"excerpt"?: string,"id"?: string,"published"?: boolean,"published_at"?: string | null,"seo_description"?: string | null,"seo_title"?: string | null,"slug"?: string,"tags"?: (string)[],"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "posts_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"departments": {
                  Row: { "created_at": string,"head_id": string | null,"id": string,"name": string,"sort_order": number }
                  Insert: { "created_at"?: string,"head_id"?: string | null,"id"?: string,"name": string,"sort_order"?: number }
                  Update: { "created_at"?: string,"head_id"?: string | null,"id"?: string,"name"?: string,"sort_order"?: number }
                  Relationships: []
                },"holidays": {
                  Row: { "day": string,"name": string }
                  Insert: { "day": string,"name": string }
                  Update: { "day"?: string,"name"?: string }
                  Relationships: []
                },"leave_requests": {
                  Row: { "created_at": string,"days": number,"decided_at": string | null,"decided_by": string | null,"from_day": string,"half_day": boolean,"id": string,"kind": string,"manager_at": string | null,"manager_id": string | null,"note": string | null,"reason": string,"status": string,"to_day": string,"user_id": string }
                  Insert: { "created_at"?: string,"days": number,"decided_at"?: string | null,"decided_by"?: string | null,"from_day": string,"half_day"?: boolean,"id"?: string,"kind": string,"manager_at"?: string | null,"manager_id"?: string | null,"note"?: string | null,"reason": string,"status"?: string,"to_day": string,"user_id": string }
                  Update: { "created_at"?: string,"days"?: number,"decided_at"?: string | null,"decided_by"?: string | null,"from_day"?: string,"half_day"?: boolean,"id"?: string,"kind"?: string,"manager_at"?: string | null,"manager_id"?: string | null,"note"?: string | null,"reason"?: string,"status"?: string,"to_day"?: string,"user_id"?: string }
                  Relationships: []
                },"staff_attendance": {
                  Row: { "check_in": string | null,"check_out": string | null,"day": string,"edited_by": string | null,"note": string | null,"user_id": string,"wfh": boolean }
                  Insert: { "check_in"?: string | null,"check_out"?: string | null,"day": string,"edited_by"?: string | null,"note"?: string | null,"user_id": string,"wfh"?: boolean }
                  Update: { "check_in"?: string | null,"check_out"?: string | null,"day"?: string,"edited_by"?: string | null,"note"?: string | null,"user_id"?: string,"wfh"?: boolean }
                  Relationships: []
                },"task_comments": {
                  Row: { "author_id": string | null,"body": string,"created_at": string,"file_path": string | null,"id": string,"task_id": string }
                  Insert: { "author_id"?: string | null,"body"?: string,"created_at"?: string,"file_path"?: string | null,"id"?: string,"task_id": string }
                  Update: { "author_id"?: string | null,"body"?: string,"created_at"?: string,"file_path"?: string | null,"id"?: string,"task_id"?: string }
                  Relationships: []
                },"tasks": {
                  Row: { "assignee_id": string,"created_at": string,"created_by": string | null,"details": string | null,"done_at": string | null,"due_on": string | null,"id": string,"meeting_id": string | null,"priority": string,"project_id": string | null,"status": string,"title": string,"updated_at": string }
                  Insert: { "assignee_id": string,"created_at"?: string,"created_by"?: string | null,"details"?: string | null,"done_at"?: string | null,"due_on"?: string | null,"id"?: string,"meeting_id"?: string | null,"priority"?: string,"project_id"?: string | null,"status"?: string,"title": string,"updated_at"?: string }
                  Update: { "assignee_id"?: string,"created_at"?: string,"created_by"?: string | null,"details"?: string | null,"done_at"?: string | null,"due_on"?: string | null,"id"?: string,"meeting_id"?: string | null,"priority"?: string,"project_id"?: string | null,"status"?: string,"title"?: string,"updated_at"?: string }
                  Relationships: []
                },"meetings": {
                  Row: { "agenda": string | null,"created_at": string,"created_by": string | null,"id": string,"minutes": number,"notes": string | null,"place": string | null,"starts_at": string,"title": string,"updated_at": string }
                  Insert: { "agenda"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"minutes"?: number,"notes"?: string | null,"place"?: string | null,"starts_at": string,"title": string,"updated_at"?: string }
                  Update: { "agenda"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"minutes"?: number,"notes"?: string | null,"place"?: string | null,"starts_at"?: string,"title"?: string,"updated_at"?: string }
                  Relationships: []
                },"meeting_people": {
                  Row: { "meeting_id": string,"user_id": string }
                  Insert: { "meeting_id": string,"user_id": string }
                  Update: { "meeting_id"?: string,"user_id"?: string }
                  Relationships: []
                },"projects": {
                  Row: { "created_at": string,"created_by": string | null,"details": string | null,"due_on": string | null,"id": string,"name": string,"owner_id": string | null,"status": string,"updated_at": string }
                  Insert: { "created_at"?: string,"created_by"?: string | null,"details"?: string | null,"due_on"?: string | null,"id"?: string,"name": string,"owner_id"?: string | null,"status"?: string,"updated_at"?: string }
                  Update: { "created_at"?: string,"created_by"?: string | null,"details"?: string | null,"due_on"?: string | null,"id"?: string,"name"?: string,"owner_id"?: string | null,"status"?: string,"updated_at"?: string }
                  Relationships: []
                },"expenses": {
                  Row: { "id": string,"spent_on": string,"category": string,"payee": string | null,"description": string,"amount": number,"gst_amount": number,"status": string,"paid_via": string | null,"reference": string | null,"paid_on": string | null,"bill_path": string | null,"claimed_by": string | null,"created_by": string | null,"decided_by": string | null,"decided_at": string | null,"note": string | null,"created_at": string }
                  Insert: { "id"?: string,"spent_on": string,"category": string,"payee"?: string | null,"description": string,"amount": number,"gst_amount"?: number,"status"?: string,"paid_via"?: string | null,"reference"?: string | null,"paid_on"?: string | null,"bill_path"?: string | null,"claimed_by"?: string | null,"created_by"?: string | null,"decided_by"?: string | null,"decided_at"?: string | null,"note"?: string | null,"created_at"?: string }
                  Update: { "id"?: string,"spent_on"?: string,"category"?: string,"payee"?: string | null,"description"?: string,"amount"?: number,"gst_amount"?: number,"status"?: string,"paid_via"?: string | null,"reference"?: string | null,"paid_on"?: string | null,"bill_path"?: string | null,"claimed_by"?: string | null,"created_by"?: string | null,"decided_by"?: string | null,"decided_at"?: string | null,"note"?: string | null,"created_at"?: string }
                  Relationships: []
                },"refunds": {
                  Row: { "id": string,"payment_id": string,"amount": number,"reason": string,"status": string,"method": string | null,"reference": string | null,"paid_on": string | null,"requested_by": string | null,"decided_by": string | null,"decided_at": string | null,"created_at": string }
                  Insert: { "id"?: string,"payment_id": string,"amount": number,"reason": string,"status"?: string,"method"?: string | null,"reference"?: string | null,"paid_on"?: string | null,"requested_by"?: string | null,"decided_by"?: string | null,"decided_at"?: string | null,"created_at"?: string }
                  Update: { "id"?: string,"payment_id"?: string,"amount"?: number,"reason"?: string,"status"?: string,"method"?: string | null,"reference"?: string | null,"paid_on"?: string | null,"requested_by"?: string | null,"decided_by"?: string | null,"decided_at"?: string | null,"created_at"?: string }
                  Relationships: []
                },"notifications": {
                  Row: { "body": string | null,"created_at": string,"id": string,"key": string | null,"read_at": string | null,"title": string,"url": string | null,"user_id": string }
                  Insert: { "body"?: string | null,"created_at"?: string,"id"?: string,"key"?: string | null,"read_at"?: string | null,"title": string,"url"?: string | null,"user_id": string }
                  Update: { "body"?: string | null,"created_at"?: string,"id"?: string,"key"?: string | null,"read_at"?: string | null,"title"?: string,"url"?: string | null,"user_id"?: string }
                  Relationships: []
                },"daily_reports": {
                  Row: { "blockers": string | null,"comment": string | null,"comment_at": string | null,"comment_by": string | null,"created_at": string,"day": string,"doing": string | null,"done": string,"tomorrow": string | null,"updated_at": string,"user_id": string }
                  Insert: { "blockers"?: string | null,"comment"?: string | null,"comment_at"?: string | null,"comment_by"?: string | null,"created_at"?: string,"day": string,"doing"?: string | null,"done": string,"tomorrow"?: string | null,"updated_at"?: string,"user_id": string }
                  Update: { "blockers"?: string | null,"comment"?: string | null,"comment_at"?: string | null,"comment_by"?: string | null,"created_at"?: string,"day"?: string,"doing"?: string | null,"done"?: string,"tomorrow"?: string | null,"updated_at"?: string,"user_id"?: string }
                  Relationships: []
                },"profiles": {
                  Row: {
                    "is_team_lead": boolean,"on_leave": boolean,"sales_level": string,"reports_to": string | null,"employee_code": string | null,"department_id": string | null,"designation": string | null,"joined_on": string | null,"employment_type": string,"employment_status": string,
                    "created_at": string,"email": string | null,"full_name": string,"id": string,"is_demo": boolean,"phone": string | null,"role": Database["public"]['Enums']["app_role"],"signup_channel": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "is_team_lead"?: boolean,"on_leave"?: boolean,"sales_level"?: string,"reports_to"?: string | null,"employee_code"?: string | null,"department_id"?: string | null,"designation"?: string | null,"joined_on"?: string | null,"employment_type"?: string,"employment_status"?: string,
                    "created_at"?: string,"email"?: string | null,"full_name"?: string,"id": string,"is_demo"?: boolean,"phone"?: string | null,"role"?: Database["public"]['Enums']["app_role"],"signup_channel"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "is_team_lead"?: boolean,"on_leave"?: boolean,"sales_level"?: string,"reports_to"?: string | null,"employee_code"?: string | null,"department_id"?: string | null,"designation"?: string | null,"joined_on"?: string | null,"employment_type"?: string,"employment_status"?: string,
                    "created_at"?: string,"email"?: string | null,"full_name"?: string,"id"?: string,"is_demo"?: boolean,"phone"?: string | null,"role"?: Database["public"]['Enums']["app_role"],"signup_channel"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"referrals": {
                  Row: {
                    "created_at": string,"id": string,"paid_at": string | null,"payment_id": string,"referred_id": string,"referrer_id": string,"reward": number,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"paid_at"?: string | null,"payment_id": string,"referred_id": string,"referrer_id": string,"reward": number,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"paid_at"?: string | null,"payment_id"?: string,"referred_id"?: string,"referrer_id"?: string,"reward"?: number,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "referrals_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: true
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "referrals_referred_id_fkey"
      columns: ["referred_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "referrals_referrer_id_fkey"
      columns: ["referrer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"site_content": {
                  Row: {
                    "key": string,"updated_at": string,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"updated_at"?: string,"value": NonNullable<Json>
                  }
                  Update: {
                    "key"?: string,"updated_at"?: string,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"submissions": {
                  Row: {
                    "assignment_id": string,"feedback": string | null,"grade": string | null,"id": string,"note": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"status": string,"student_id": string,"submitted_at": string,"url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assignment_id": string,"feedback"?: string | null,"grade"?: string | null,"id"?: string,"note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string,"student_id": string,"submitted_at"?: string,"url": string
                  }
                  Update: {
                    "assignment_id"?: string,"feedback"?: string | null,"grade"?: string | null,"id"?: string,"note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string,"student_id"?: string,"submitted_at"?: string,"url"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "submissions_assignment_id_fkey"
      columns: ["assignment_id"]
isOneToOne: false
      referencedRelation: "assignments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "submissions_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "submissions_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"testimonials": {
                  Row: {
                    "batch_label": string | null,"consent": boolean,"course_id": string | null,"created_at": string,"id": string,"name": string,"published": boolean,"quote": string,"rating": number | null,"role": string,"sort_order": number,"source": string,"student_id": string | null,"verified": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_label"?: string | null,"consent"?: boolean,"course_id"?: string | null,"created_at"?: string,"id"?: string,"name": string,"published"?: boolean,"quote": string,"rating"?: number | null,"role"?: string,"sort_order"?: number,"source"?: string,"student_id"?: string | null,"verified"?: boolean
                  }
                  Update: {
                    "batch_label"?: string | null,"consent"?: boolean,"course_id"?: string | null,"created_at"?: string,"id"?: string,"name"?: string,"published"?: boolean,"quote"?: string,"rating"?: number | null,"role"?: string,"sort_order"?: number,"source"?: string,"student_id"?: string | null,"verified"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "testimonials_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "testimonials_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"tracks": {
                  Row: {
                    "branch": string,"image_url": string | null,"lede": string,"name": string,"slug": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "branch"?: string,"image_url"?: string | null,"lede"?: string,"name": string,"slug": string,"sort_order"?: number
                  }
                  Update: {
                    "branch"?: string,"image_url"?: string | null,"lede"?: string,"name"?: string,"slug"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"trainers": {
                  Row: {
                    "bio": string,"created_at": string,"id": string,"linkedin_url": string | null,"name": string,"photo_url": string | null,"published": boolean,"sort_order": number,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bio"?: string,"created_at"?: string,"id"?: string,"linkedin_url"?: string | null,"name": string,"photo_url"?: string | null,"published"?: boolean,"sort_order"?: number,"title"?: string
                  }
                  Update: {
                    "bio"?: string,"created_at"?: string,"id"?: string,"linkedin_url"?: string | null,"name"?: string,"photo_url"?: string | null,"published"?: boolean,"sort_order"?: number,"title"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "public_placements": {
                  Row: {
                    "company": string,"company_logo_url": string | null,"course_id": string | null,"course_title": string | null,"kind": string,"name": string,"offer_date": string | null,"photo_url": string | null,"role": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "placements_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "my_sales_tree":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"in_batch":
{ Args: { "b": string }; Returns: boolean
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_hr":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_finance":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"my_reports":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"my_meetings":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"is_content_reader":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_counsellor":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_editor":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_enrolled":
{ Args: { "c": string }; Returns: boolean
                           },
"is_staff":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_team":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"seats_taken":
{ Args: { "b": string }; Returns: number
                           },
"trains_batch":
{ Args: { "b": string }; Returns: boolean
                           }
          }
          Enums: {
            "app_role": "student"|"admin"|"manager"|"counsellor"|"trainer"|"hr"|"accounts","enquiry_status": "new"|"contacted"|"interested"|"enrolled"|"closed","payment_status": "created"|"paid"|"failed"|"refunded"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "app_role": ["student", "admin", "manager", "counsellor", "trainer", "hr", "accounts"],"enquiry_status": ["new", "contacted", "interested", "enrolled", "closed"],"payment_status": ["created", "paid", "failed", "refunded"]
          }
        }
} as const

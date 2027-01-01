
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
                },"ai_calls": {
                  Row: {
                    "created_at": string,"id": number,"kind": string,"tokens": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"kind": string,"tokens"?: number,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"kind"?: string,"tokens"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_calls_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"announcements": {
                  Row: {
                    "audience": string,"batch_id": string | null,"body": string,"course_id": string | null,"created_at": string,"created_by": string | null,"id": string,"title": string,"until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "audience"?: string,"batch_id"?: string | null,"body": string,"course_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"title": string,"until"?: string | null
                  }
                  Update: {
                    "audience"?: string,"batch_id"?: string | null,"body"?: string,"course_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"title"?: string,"until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "announcements_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcements_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcements_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"assessment_attempts": {
                  Row: {
                    "answers": (number)[],"assessment_id": string,"id": string,"late": boolean,"max_score": number,"score": number,"started_at": string | null,"student_id": string,"submitted_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answers"?: (number)[],"assessment_id": string,"id"?: string,"late"?: boolean,"max_score": number,"score": number,"started_at"?: string | null,"student_id": string,"submitted_at": string
                  }
                  Update: {
                    "answers"?: (number)[],"assessment_id"?: string,"id"?: string,"late"?: boolean,"max_score"?: number,"score"?: number,"started_at"?: string | null,"student_id"?: string,"submitted_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assessment_attempts_assessment_id_fkey"
      columns: ["assessment_id"]
isOneToOne: false
      referencedRelation: "assessments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assessment_attempts_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"assessment_questions": {
                  Row: {
                    "answer": number,"assessment_id": string,"explanation": string | null,"id": string,"marks": number,"options": (string)[],"prompt": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "answer": number,"assessment_id": string,"explanation"?: string | null,"id"?: string,"marks"?: number,"options": (string)[],"prompt": string,"sort_order"?: number
                  }
                  Update: {
                    "answer"?: number,"assessment_id"?: string,"explanation"?: string | null,"id"?: string,"marks"?: number,"options"?: (string)[],"prompt"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "assessment_questions_assessment_id_fkey"
      columns: ["assessment_id"]
isOneToOne: false
      referencedRelation: "assessments"
      referencedColumns: ["id"]
    }
                  ]
                },"assessment_results": {
                  Row: {
                    "answers": (number)[] | null,"assessment_id": string,"id": string,"late": boolean,"marked_by": string | null,"max_score": number | null,"retake_started_at": string | null,"score": number | null,"started_at": string | null,"student_id": string,"submitted_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answers"?: (number)[] | null,"assessment_id": string,"id"?: string,"late"?: boolean,"marked_by"?: string | null,"max_score"?: number | null,"retake_started_at"?: string | null,"score"?: number | null,"started_at"?: string | null,"student_id": string,"submitted_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "answers"?: (number)[] | null,"assessment_id"?: string,"id"?: string,"late"?: boolean,"marked_by"?: string | null,"max_score"?: number | null,"retake_started_at"?: string | null,"score"?: number | null,"started_at"?: string | null,"student_id"?: string,"submitted_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assessment_results_assessment_id_fkey"
      columns: ["assessment_id"]
isOneToOne: false
      referencedRelation: "assessments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assessment_results_marked_by_fkey"
      columns: ["marked_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assessment_results_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"assessments": {
                  Row: {
                    "attempts": number,"batch_id": string,"created_at": string,"created_by": string | null,"due_on": string | null,"id": string,"instructions": string | null,"max_marks": number | null,"minutes": number | null,"mode": string,"module": string | null,"pass_percent": number,"published_at": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"batch_id": string,"created_at"?: string,"created_by"?: string | null,"due_on"?: string | null,"id"?: string,"instructions"?: string | null,"max_marks"?: number | null,"minutes"?: number | null,"mode"?: string,"module"?: string | null,"pass_percent"?: number,"published_at"?: string | null,"title": string
                  }
                  Update: {
                    "attempts"?: number,"batch_id"?: string,"created_at"?: string,"created_by"?: string | null,"due_on"?: string | null,"id"?: string,"instructions"?: string | null,"max_marks"?: number | null,"minutes"?: number | null,"mode"?: string,"module"?: string | null,"pass_percent"?: number,"published_at"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assessments_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assessments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"assets": {
                  Row: {
                    "created_at": string,"holder_id": string | null,"id": string,"issued_on": string | null,"kind": string,"name": string,"note": string | null,"recorded_by": string | null,"serial": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"holder_id"?: string | null,"id"?: string,"issued_on"?: string | null,"kind": string,"name": string,"note"?: string | null,"recorded_by"?: string | null,"serial"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"holder_id"?: string | null,"id"?: string,"issued_on"?: string | null,"kind"?: string,"name"?: string,"note"?: string | null,"recorded_by"?: string | null,"serial"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "assets_holder_id_fkey"
      columns: ["holder_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assets_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"assignments": {
                  Row: {
                    "batch_id": string,"created_at": string,"due_on": string | null,"id": string,"instructions": string,"kind": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id": string,"created_at"?: string,"due_on"?: string | null,"id"?: string,"instructions"?: string,"kind"?: string,"title": string
                  }
                  Update: {
                    "batch_id"?: string,"created_at"?: string,"due_on"?: string | null,"id"?: string,"instructions"?: string,"kind"?: string,"title"?: string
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
                },"batch_moves": {
                  Row: {
                    "at": string,"enrolment_id": string,"from_batch": string | null,"id": string,"moved_by": string | null,"student_id": string,"to_batch": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"enrolment_id": string,"from_batch"?: string | null,"id"?: string,"moved_by"?: string | null,"student_id": string,"to_batch"?: string | null
                  }
                  Update: {
                    "at"?: string,"enrolment_id"?: string,"from_batch"?: string | null,"id"?: string,"moved_by"?: string | null,"student_id"?: string,"to_batch"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "batch_moves_enrolment_id_fkey"
      columns: ["enrolment_id"]
isOneToOne: false
      referencedRelation: "enrolments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "batch_moves_from_batch_fkey"
      columns: ["from_batch"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "batch_moves_moved_by_fkey"
      columns: ["moved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "batch_moves_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "batch_moves_to_batch_fkey"
      columns: ["to_batch"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["id"]
    }
                  ]
                },"batch_requests": {
                  Row: {
                    "created_at": string,"decided_at": string | null,"decided_by": string | null,"enrolment_id": string,"from_batch": string | null,"id": string,"note": string | null,"reason": string,"status": string,"student_id": string,"to_batch": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"enrolment_id": string,"from_batch"?: string | null,"id"?: string,"note"?: string | null,"reason": string,"status"?: string,"student_id": string,"to_batch": string
                  }
                  Update: {
                    "created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"enrolment_id"?: string,"from_batch"?: string | null,"id"?: string,"note"?: string | null,"reason"?: string,"status"?: string,"student_id"?: string,"to_batch"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "batch_requests_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "batch_requests_enrolment_id_fkey"
      columns: ["enrolment_id"]
isOneToOne: false
      referencedRelation: "enrolments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "batch_requests_from_batch_fkey"
      columns: ["from_batch"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "batch_requests_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "batch_requests_to_batch_fkey"
      columns: ["to_batch"]
isOneToOne: false
      referencedRelation: "batches"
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
                },"call_logs": {
                  Row: {
                    "created_at": string,"enquiry_id": string,"id": string,"note": string | null,"outcome": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"enquiry_id": string,"id"?: string,"note"?: string | null,"outcome": string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"enquiry_id"?: string,"id"?: string,"note"?: string | null,"outcome"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "call_logs_enquiry_id_fkey"
      columns: ["enquiry_id"]
isOneToOne: false
      referencedRelation: "enquiries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "call_logs_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"candidates": {
                  Row: {
                    "created_at": string,"created_by": string | null,"email": string | null,"full_name": string,"id": string,"joining_on": string | null,"note": string | null,"offer_ctc": number | null,"offer_letter_path": string | null,"phone": string | null,"profile_id": string | null,"resume_path": string | null,"role": string,"source": string,"stage": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"email"?: string | null,"full_name": string,"id"?: string,"joining_on"?: string | null,"note"?: string | null,"offer_ctc"?: number | null,"offer_letter_path"?: string | null,"phone"?: string | null,"profile_id"?: string | null,"resume_path"?: string | null,"role": string,"source"?: string,"stage"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"email"?: string | null,"full_name"?: string,"id"?: string,"joining_on"?: string | null,"note"?: string | null,"offer_ctc"?: number | null,"offer_letter_path"?: string | null,"phone"?: string | null,"profile_id"?: string | null,"resume_path"?: string | null,"role"?: string,"source"?: string,"stage"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "candidates_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "candidates_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"career_resources": {
                  Row: {
                    "body": string | null,"course_id": string | null,"created_at": string,"created_by": string | null,"id": string,"kind": string,"title": string,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"course_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"kind": string,"title": string,"url"?: string | null
                  }
                  Update: {
                    "body"?: string | null,"course_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"kind"?: string,"title"?: string,"url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "career_resources_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "career_resources_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"cash_logs": {
                  Row: {
                    "amount": number,"course_id": string,"created_at": string,"decided_at": string | null,"decided_by": string | null,"id": string,"instalment_id": string | null,"logged_by": string | null,"method": string,"note": string | null,"payment_id": string | null,"reference": string | null,"status": string,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"course_id": string,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"id"?: string,"instalment_id"?: string | null,"logged_by"?: string | null,"method": string,"note"?: string | null,"payment_id"?: string | null,"reference"?: string | null,"status"?: string,"student_id": string
                  }
                  Update: {
                    "amount"?: number,"course_id"?: string,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"id"?: string,"instalment_id"?: string | null,"logged_by"?: string | null,"method"?: string,"note"?: string | null,"payment_id"?: string | null,"reference"?: string | null,"status"?: string,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cash_logs_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cash_logs_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cash_logs_instalment_id_fkey"
      columns: ["instalment_id"]
isOneToOne: false
      referencedRelation: "instalments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cash_logs_logged_by_fkey"
      columns: ["logged_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cash_logs_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cash_logs_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"challenge_solves": {
                  Row: {
                    "at": string,"resource_id": string,"student_id": string,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"resource_id": string,"student_id"?: string,"url"?: string | null
                  }
                  Update: {
                    "at"?: string,"resource_id"?: string,"student_id"?: string,"url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "challenge_solves_resource_id_fkey"
      columns: ["resource_id"]
isOneToOne: false
      referencedRelation: "career_resources"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "challenge_solves_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"change_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_name": string | null,"at": string,"changed": (string)[],"diff": Json | null,"id": number,"label": string | null,"row_id": string | null,"table_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_name"?: string | null,"at"?: string,"changed"?: (string)[],"diff"?: Json | null,"id"?: never,"label"?: string | null,"row_id"?: string | null,"table_name": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_name"?: string | null,"at"?: string,"changed"?: (string)[],"diff"?: Json | null,"id"?: never,"label"?: string | null,"row_id"?: string | null,"table_name"?: string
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
                },"class_absences": {
                  Row: {
                    "created_at": string,"reason": string,"session_id": string,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"reason": string,"session_id": string,"student_id": string
                  }
                  Update: {
                    "created_at"?: string,"reason"?: string,"session_id"?: string,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "class_absences_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "class_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "class_absences_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"class_feedback": {
                  Row: {
                    "comment": string | null,"created_at": string,"rating": number,"session_id": string,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "comment"?: string | null,"created_at"?: string,"rating": number,"session_id": string,"student_id": string
                  }
                  Update: {
                    "comment"?: string | null,"created_at"?: string,"rating"?: number,"session_id"?: string,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "class_feedback_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "class_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "class_feedback_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"class_messages": {
                  Row: {
                    "author_id": string,"body": string,"created_at": string,"id": string,"session_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"body": string,"created_at"?: string,"id"?: string,"session_id": string
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"created_at"?: string,"id"?: string,"session_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "class_messages_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "class_messages_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "class_sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"class_sessions": {
                  Row: {
                    "batch_id": string,"cancel_reason": string | null,"cancelled_at": string | null,"created_at": string,"id": string,"meet_url": string | null,"minutes": number,"notes": string | null,"recording_url": string | null,"started_at": string | null,"starts_at": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id": string,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"id"?: string,"meet_url"?: string | null,"minutes"?: number,"notes"?: string | null,"recording_url"?: string | null,"started_at"?: string | null,"starts_at": string,"title"?: string
                  }
                  Update: {
                    "batch_id"?: string,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"id"?: string,"meet_url"?: string | null,"minutes"?: number,"notes"?: string | null,"recording_url"?: string | null,"started_at"?: string | null,"starts_at"?: string,"title"?: string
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
                },"companies": {
                  Row: {
                    "city": string | null,"contact_email": string | null,"contact_name": string | null,"contact_phone": string | null,"contact_role": string | null,"created_at": string,"created_by": string | null,"id": string,"industry": string | null,"name": string,"notes": string | null,"recorded_by": string | null,"website": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "city"?: string | null,"contact_email"?: string | null,"contact_name"?: string | null,"contact_phone"?: string | null,"contact_role"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"industry"?: string | null,"name": string,"notes"?: string | null,"recorded_by"?: string | null,"website"?: string | null
                  }
                  Update: {
                    "city"?: string | null,"contact_email"?: string | null,"contact_name"?: string | null,"contact_phone"?: string | null,"contact_role"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"industry"?: string | null,"name"?: string,"notes"?: string | null,"recorded_by"?: string | null,"website"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "companies_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "companies_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"company_notes": {
                  Row: {
                    "company_id": string,"created_at": string,"created_by": string | null,"id": string,"note": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"note": string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"note"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_notes_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "company_notes_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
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
                    "batch_id": string | null,"body": string | null,"bunny_id": string | null,"course_id": string,"created_at": string,"file_path": string | null,"id": string,"kind": string,"module": string | null,"session_id": string | null,"sort_order": number,"summary": string | null,"title": string,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id"?: string | null,"body"?: string | null,"bunny_id"?: string | null,"course_id": string,"created_at"?: string,"file_path"?: string | null,"id"?: string,"kind"?: string,"module"?: string | null,"session_id"?: string | null,"sort_order"?: number,"summary"?: string | null,"title": string,"url"?: string | null
                  }
                  Update: {
                    "batch_id"?: string | null,"body"?: string | null,"bunny_id"?: string | null,"course_id"?: string,"created_at"?: string,"file_path"?: string | null,"id"?: string,"kind"?: string,"module"?: string | null,"session_id"?: string | null,"sort_order"?: number,"summary"?: string | null,"title"?: string,"url"?: string | null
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
    },{
      foreignKeyName: "course_resources_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "class_sessions"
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
                    "created_at": string,"description": string,"duration": string,"fee": number,"id": string,"image_url": string | null,"included": (string)[],"mode": string,"original_fee": number | null,"published": boolean,"renewal_fee": number | null,"review_at": string | null,"review_by": string | null,"review_note": string | null,"sample_url": string | null,"seo_description": string | null,"seo_title": string | null,"skills": (string)[],"slug": string,"sort_order": number,"summary": string,"syllabus": NonNullable<Json>,"syllabus_pdf_url": string | null,"title": string,"track": string,"updated_at": string,"validity_months": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string,"duration"?: string,"fee": number,"id"?: string,"image_url"?: string | null,"included"?: (string)[],"mode"?: string,"original_fee"?: number | null,"published"?: boolean,"renewal_fee"?: number | null,"review_at"?: string | null,"review_by"?: string | null,"review_note"?: string | null,"sample_url"?: string | null,"seo_description"?: string | null,"seo_title"?: string | null,"skills"?: (string)[],"slug": string,"sort_order"?: number,"summary"?: string,"syllabus"?: NonNullable<Json>,"syllabus_pdf_url"?: string | null,"title": string,"track": string,"updated_at"?: string,"validity_months"?: number | null
                  }
                  Update: {
                    "created_at"?: string,"description"?: string,"duration"?: string,"fee"?: number,"id"?: string,"image_url"?: string | null,"included"?: (string)[],"mode"?: string,"original_fee"?: number | null,"published"?: boolean,"renewal_fee"?: number | null,"review_at"?: string | null,"review_by"?: string | null,"review_note"?: string | null,"sample_url"?: string | null,"seo_description"?: string | null,"seo_title"?: string | null,"skills"?: (string)[],"slug"?: string,"sort_order"?: number,"summary"?: string,"syllabus"?: NonNullable<Json>,"syllabus_pdf_url"?: string | null,"title"?: string,"track"?: string,"updated_at"?: string,"validity_months"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "courses_review_by_fkey"
      columns: ["review_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "courses_track_fkey"
      columns: ["track"]
isOneToOne: false
      referencedRelation: "tracks"
      referencedColumns: ["slug"]
    }
                  ]
                },"daily_reports": {
                  Row: {
                    "blockers": string | null,"comment": string | null,"comment_at": string | null,"comment_by": string | null,"created_at": string,"day": string,"doing": string | null,"done": string,"tomorrow": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blockers"?: string | null,"comment"?: string | null,"comment_at"?: string | null,"comment_by"?: string | null,"created_at"?: string,"day": string,"doing"?: string | null,"done": string,"tomorrow"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "blockers"?: string | null,"comment"?: string | null,"comment_at"?: string | null,"comment_by"?: string | null,"created_at"?: string,"day"?: string,"doing"?: string | null,"done"?: string,"tomorrow"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "daily_reports_comment_by_fkey"
      columns: ["comment_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "daily_reports_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"departments": {
                  Row: {
                    "created_at": string,"head_id": string | null,"id": string,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"head_id"?: string | null,"id"?: string,"name": string,"sort_order"?: number
                  }
                  Update: {
                    "created_at"?: string,"head_id"?: string | null,"id"?: string,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "departments_head_id_fkey"
      columns: ["head_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"discussion_posts": {
                  Row: {
                    "author_id": string,"body": string,"course_id": string,"created_at": string,"id": string,"kind": string,"title": string,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string,"body": string,"course_id": string,"created_at"?: string,"id"?: string,"kind": string,"title": string,"url"?: string | null
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"course_id"?: string,"created_at"?: string,"id"?: string,"kind"?: string,"title"?: string,"url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "discussion_posts_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "discussion_posts_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    }
                  ]
                },"discussion_replies": {
                  Row: {
                    "author_id": string,"body": string,"created_at": string,"id": string,"post_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string,"body": string,"created_at"?: string,"id"?: string,"post_id": string
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"created_at"?: string,"id"?: string,"post_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "discussion_replies_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "discussion_replies_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "discussion_posts"
      referencedColumns: ["id"]
    }
                  ]
                },"document_acks": {
                  Row: {
                    "acked_at": string,"document_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "acked_at"?: string,"document_id": string,"user_id": string
                  }
                  Update: {
                    "acked_at"?: string,"document_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_acks_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_acks_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"documents": {
                  Row: {
                    "category": string,"company_id": string | null,"created_at": string,"created_by": string | null,"department_id": string | null,"description": string | null,"id": string,"needs_ack": boolean,"path": string,"recorded_by": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"department_id"?: string | null,"description"?: string | null,"id"?: string,"needs_ack"?: boolean,"path": string,"recorded_by"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "category"?: string,"company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"department_id"?: string | null,"description"?: string | null,"id"?: string,"needs_ack"?: boolean,"path"?: string,"recorded_by"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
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
                    "channel": string | null,"college": string | null,"course_id": string | null,"course_label": string | null,"created_at": string,"email": string | null,"expected_amount": number | null,"first_contact_at": string | null,"hot": boolean,"id": string,"landing_page": string | null,"lead_no": number,"lost_reason": string | null,"message": string | null,"name": string,"next_follow_up": string | null,"notes": string | null,"owner_id": string | null,"phone": string,"priority": string,"referrer": string | null,"source": string,"status": Database["public"]['Enums']["enquiry_status"],"student_id": string | null,"updated_at": string,"utm_campaign": string | null,"utm_medium": string | null,"utm_source": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "channel"?: string | null,"college"?: string | null,"course_id"?: string | null,"course_label"?: string | null,"created_at"?: string,"email"?: string | null,"expected_amount"?: number | null,"first_contact_at"?: string | null,"hot"?: boolean,"id"?: string,"landing_page"?: string | null,"lead_no"?: number,"lost_reason"?: string | null,"message"?: string | null,"name": string,"next_follow_up"?: string | null,"notes"?: string | null,"owner_id"?: string | null,"phone": string,"priority"?: string,"referrer"?: string | null,"source"?: string,"status"?: Database["public"]['Enums']["enquiry_status"],"student_id"?: string | null,"updated_at"?: string,"utm_campaign"?: string | null,"utm_medium"?: string | null,"utm_source"?: string | null
                  }
                  Update: {
                    "channel"?: string | null,"college"?: string | null,"course_id"?: string | null,"course_label"?: string | null,"created_at"?: string,"email"?: string | null,"expected_amount"?: number | null,"first_contact_at"?: string | null,"hot"?: boolean,"id"?: string,"landing_page"?: string | null,"lead_no"?: number,"lost_reason"?: string | null,"message"?: string | null,"name"?: string,"next_follow_up"?: string | null,"notes"?: string | null,"owner_id"?: string | null,"phone"?: string,"priority"?: string,"referrer"?: string | null,"source"?: string,"status"?: Database["public"]['Enums']["enquiry_status"],"student_id"?: string | null,"updated_at"?: string,"utm_campaign"?: string | null,"utm_medium"?: string | null,"utm_source"?: string | null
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
                    "access_until": string | null,"batch_id": string | null,"certificate_code": string | null,"completed_at": string | null,"course_id": string,"created_at": string,"id": string,"payment_id": string | null,"source": string,"status": string,"student_id": string,"target_on": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "access_until"?: string | null,"batch_id"?: string | null,"certificate_code"?: string | null,"completed_at"?: string | null,"course_id": string,"created_at"?: string,"id"?: string,"payment_id"?: string | null,"source"?: string,"status"?: string,"student_id": string,"target_on"?: string | null
                  }
                  Update: {
                    "access_until"?: string | null,"batch_id"?: string | null,"certificate_code"?: string | null,"completed_at"?: string | null,"course_id"?: string,"created_at"?: string,"id"?: string,"payment_id"?: string | null,"source"?: string,"status"?: string,"student_id"?: string,"target_on"?: string | null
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
                },"expenses": {
                  Row: {
                    "amount": number,"bill_path": string | null,"category": string,"claimed_by": string | null,"created_at": string,"created_by": string | null,"decided_at": string | null,"decided_by": string | null,"description": string,"gst_amount": number,"id": string,"note": string | null,"paid_on": string | null,"paid_via": string | null,"payee": string | null,"reference": string | null,"spent_on": string,"status": string,"vendor_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"bill_path"?: string | null,"category": string,"claimed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"description": string,"gst_amount"?: number,"id"?: string,"note"?: string | null,"paid_on"?: string | null,"paid_via"?: string | null,"payee"?: string | null,"reference"?: string | null,"spent_on": string,"status"?: string,"vendor_id"?: string | null
                  }
                  Update: {
                    "amount"?: number,"bill_path"?: string | null,"category"?: string,"claimed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"description"?: string,"gst_amount"?: number,"id"?: string,"note"?: string | null,"paid_on"?: string | null,"paid_via"?: string | null,"payee"?: string | null,"reference"?: string | null,"spent_on"?: string,"status"?: string,"vendor_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "expenses_claimed_by_fkey"
      columns: ["claimed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["id"]
    }
                  ]
                },"flashcard_reviews": {
                  Row: {
                    "box": number,"card_id": string,"due_on": string,"reviewed_at": string,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "box": number,"card_id": string,"due_on": string,"reviewed_at"?: string,"student_id": string
                  }
                  Update: {
                    "box"?: number,"card_id"?: string,"due_on"?: string,"reviewed_at"?: string,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "flashcard_reviews_card_id_fkey"
      columns: ["card_id"]
isOneToOne: false
      referencedRelation: "flashcards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "flashcard_reviews_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"flashcards": {
                  Row: {
                    "back": string,"course_id": string,"created_at": string,"created_by": string | null,"front": string,"id": string,"module": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "back": string,"course_id": string,"created_at"?: string,"created_by"?: string | null,"front": string,"id"?: string,"module"?: string | null
                  }
                  Update: {
                    "back"?: string,"course_id"?: string,"created_at"?: string,"created_by"?: string | null,"front"?: string,"id"?: string,"module"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "flashcards_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "flashcards_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"holidays": {
                  Row: {
                    "day": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"name": string
                  }
                  Update: {
                    "day"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"hr_requests": {
                  Row: {
                    "check_in": string | null,"check_out": string | null,"created_at": string,"day": string | null,"decided_at": string | null,"decided_by": string | null,"details": string,"id": string,"kind": string,"note": string | null,"recorded_by": string | null,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "check_in"?: string | null,"check_out"?: string | null,"created_at"?: string,"day"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"details": string,"id"?: string,"kind": string,"note"?: string | null,"recorded_by"?: string | null,"status"?: string,"user_id": string
                  }
                  Update: {
                    "check_in"?: string | null,"check_out"?: string | null,"created_at"?: string,"day"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"details"?: string,"id"?: string,"kind"?: string,"note"?: string | null,"recorded_by"?: string | null,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "hr_requests_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hr_requests_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hr_requests_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"improvement_plans": {
                  Row: {
                    "created_at": string,"created_by": string | null,"ends_on": string,"goals": string,"id": string,"outcome": string | null,"reason": string,"starts_on": string,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"ends_on": string,"goals": string,"id"?: string,"outcome"?: string | null,"reason": string,"starts_on": string,"status"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"ends_on"?: string,"goals"?: string,"id"?: string,"outcome"?: string | null,"reason"?: string,"starts_on"?: string,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "improvement_plans_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "improvement_plans_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"incentive_payouts": {
                  Row: {
                    "amount": number,"expense_id": string | null,"month": string,"paid_at": string,"paid_by": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"expense_id"?: string | null,"month": string,"paid_at"?: string,"paid_by"?: string | null,"user_id": string
                  }
                  Update: {
                    "amount"?: number,"expense_id"?: string | null,"month"?: string,"paid_at"?: string,"paid_by"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "incentive_payouts_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "incentive_payouts_paid_by_fkey"
      columns: ["paid_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "incentive_payouts_user_id_fkey"
      columns: ["user_id"]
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
                },"interviews": {
                  Row: {
                    "at": string,"candidate_id": string,"created_at": string,"feedback": string | null,"id": string,"interviewer_id": string | null,"mode": string,"rating": number | null,"recorded_by": string | null,"result": string,"round": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at": string,"candidate_id": string,"created_at"?: string,"feedback"?: string | null,"id"?: string,"interviewer_id"?: string | null,"mode"?: string,"rating"?: number | null,"recorded_by"?: string | null,"result"?: string,"round": string
                  }
                  Update: {
                    "at"?: string,"candidate_id"?: string,"created_at"?: string,"feedback"?: string | null,"id"?: string,"interviewer_id"?: string | null,"mode"?: string,"rating"?: number | null,"recorded_by"?: string | null,"result"?: string,"round"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "interviews_candidate_id_fkey"
      columns: ["candidate_id"]
isOneToOne: false
      referencedRelation: "candidates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "interviews_interviewer_id_fkey"
      columns: ["interviewer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "interviews_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"invoices": {
                  Row: {
                    "cancel_reason": string | null,"cgst": number,"created_at": string,"created_by": string | null,"customer_address": string | null,"customer_email": string | null,"customer_gstin": string | null,"customer_name": string,"customer_state": string,"due_date": string | null,"fy": number,"gst_rate": number,"id": string,"igst": number,"invoice_date": string,"items": NonNullable<Json>,"notes": string | null,"number": number,"paid_on": string | null,"paid_via": string | null,"recorded_by": string | null,"reference": string | null,"sgst": number,"status": string,"taxable": number,"total": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"cgst"?: number,"created_at"?: string,"created_by"?: string | null,"customer_address"?: string | null,"customer_email"?: string | null,"customer_gstin"?: string | null,"customer_name": string,"customer_state": string,"due_date"?: string | null,"fy": number,"gst_rate"?: number,"id"?: string,"igst"?: number,"invoice_date": string,"items": NonNullable<Json>,"notes"?: string | null,"number": number,"paid_on"?: string | null,"paid_via"?: string | null,"recorded_by"?: string | null,"reference"?: string | null,"sgst"?: number,"status"?: string,"taxable": number,"total": number,"updated_at"?: string
                  }
                  Update: {
                    "cancel_reason"?: string | null,"cgst"?: number,"created_at"?: string,"created_by"?: string | null,"customer_address"?: string | null,"customer_email"?: string | null,"customer_gstin"?: string | null,"customer_name"?: string,"customer_state"?: string,"due_date"?: string | null,"fy"?: number,"gst_rate"?: number,"id"?: string,"igst"?: number,"invoice_date"?: string,"items"?: NonNullable<Json>,"notes"?: string | null,"number"?: number,"paid_on"?: string | null,"paid_via"?: string | null,"recorded_by"?: string | null,"reference"?: string | null,"sgst"?: number,"status"?: string,"taxable"?: number,"total"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoices_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"issues": {
                  Row: {
                    "area": string,"assignee_id": string | null,"created_at": string,"details": string | null,"id": string,"photo_path": string | null,"place": string | null,"priority": string,"raised_by": string,"recorded_by": string | null,"resolution": string | null,"resolved_at": string | null,"status": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "area": string,"assignee_id"?: string | null,"created_at"?: string,"details"?: string | null,"id"?: string,"photo_path"?: string | null,"place"?: string | null,"priority"?: string,"raised_by": string,"recorded_by"?: string | null,"resolution"?: string | null,"resolved_at"?: string | null,"status"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "area"?: string,"assignee_id"?: string | null,"created_at"?: string,"details"?: string | null,"id"?: string,"photo_path"?: string | null,"place"?: string | null,"priority"?: string,"raised_by"?: string,"recorded_by"?: string | null,"resolution"?: string | null,"resolved_at"?: string | null,"status"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "issues_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "issues_raised_by_fkey"
      columns: ["raised_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "issues_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"learning_days": {
                  Row: {
                    "day": string,"seconds": number,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"seconds"?: number,"student_id": string
                  }
                  Update: {
                    "day"?: string,"seconds"?: number,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "learning_days_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"leave_requests": {
                  Row: {
                    "created_at": string,"days": number,"decided_at": string | null,"decided_by": string | null,"from_day": string,"half_day": boolean,"id": string,"kind": string,"manager_at": string | null,"manager_id": string | null,"note": string | null,"reason": string,"status": string,"to_day": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"days": number,"decided_at"?: string | null,"decided_by"?: string | null,"from_day": string,"half_day"?: boolean,"id"?: string,"kind": string,"manager_at"?: string | null,"manager_id"?: string | null,"note"?: string | null,"reason": string,"status"?: string,"to_day": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"days"?: number,"decided_at"?: string | null,"decided_by"?: string | null,"from_day"?: string,"half_day"?: boolean,"id"?: string,"kind"?: string,"manager_at"?: string | null,"manager_id"?: string | null,"note"?: string | null,"reason"?: string,"status"?: string,"to_day"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "leave_requests_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leave_requests_manager_id_fkey"
      columns: ["manager_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leave_requests_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"lesson_captions": {
                  Row: {
                    "resource_id": string,"updated_at": string,"updated_by": string | null,"vtt": string
                  }
                  ComputedFields: never
                  Insert: {
                    "resource_id": string,"updated_at"?: string,"updated_by"?: string | null,"vtt": string
                  }
                  Update: {
                    "resource_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"vtt"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lesson_captions_resource_id_fkey"
      columns: ["resource_id"]
isOneToOne: true
      referencedRelation: "course_resources"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lesson_captions_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"lesson_notes": {
                  Row: {
                    "at_second": number | null,"body": string,"course_id": string,"created_at": string,"id": string,"lesson": string,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at_second"?: number | null,"body": string,"course_id": string,"created_at"?: string,"id"?: string,"lesson": string,"student_id"?: string
                  }
                  Update: {
                    "at_second"?: number | null,"body"?: string,"course_id"?: string,"created_at"?: string,"id"?: string,"lesson"?: string,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lesson_notes_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lesson_notes_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"lesson_progress": {
                  Row: {
                    "at": string,"bookmarked": boolean,"course_id": string,"furthest": number,"lesson": string,"position": number,"seconds": number,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"bookmarked"?: boolean,"course_id": string,"furthest"?: number,"lesson": string,"position"?: number,"seconds"?: number,"student_id": string
                  }
                  Update: {
                    "at"?: string,"bookmarked"?: boolean,"course_id"?: string,"furthest"?: number,"lesson"?: string,"position"?: number,"seconds"?: number,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lesson_progress_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lesson_progress_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"lessons_watched": {
                  Row: {
                    "at": string,"course_id": string,"lesson": string,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"course_id": string,"lesson": string,"student_id": string
                  }
                  Update: {
                    "at"?: string,"course_id"?: string,"lesson"?: string,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lessons_watched_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lessons_watched_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"meeting_people": {
                  Row: {
                    "meeting_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "meeting_id": string,"user_id": string
                  }
                  Update: {
                    "meeting_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meeting_people_meeting_id_fkey"
      columns: ["meeting_id"]
isOneToOne: false
      referencedRelation: "meetings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "meeting_people_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"meetings": {
                  Row: {
                    "agenda": string | null,"created_at": string,"created_by": string | null,"enquiry_id": string | null,"id": string,"minutes": number,"notes": string | null,"place": string | null,"starts_at": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agenda"?: string | null,"created_at"?: string,"created_by"?: string | null,"enquiry_id"?: string | null,"id"?: string,"minutes"?: number,"notes"?: string | null,"place"?: string | null,"starts_at": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "agenda"?: string | null,"created_at"?: string,"created_by"?: string | null,"enquiry_id"?: string | null,"id"?: string,"minutes"?: number,"notes"?: string | null,"place"?: string | null,"starts_at"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meetings_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "meetings_enquiry_id_fkey"
      columns: ["enquiry_id"]
isOneToOne: false
      referencedRelation: "enquiries"
      referencedColumns: ["id"]
    }
                  ]
                },"message_templates": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"name": string,"sort_order": number,"subject": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"name": string,"sort_order"?: number,"subject"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"name"?: string,"sort_order"?: number,"subject"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"mock_interviews": {
                  Row: {
                    "at": string | null,"created_at": string,"feedback": string | null,"id": string,"interviewer_id": string | null,"note": string | null,"place": string | null,"rating": number | null,"status": string,"student_id": string,"topic": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string | null,"created_at"?: string,"feedback"?: string | null,"id"?: string,"interviewer_id"?: string | null,"note"?: string | null,"place"?: string | null,"rating"?: number | null,"status"?: string,"student_id": string,"topic": string,"updated_at"?: string
                  }
                  Update: {
                    "at"?: string | null,"created_at"?: string,"feedback"?: string | null,"id"?: string,"interviewer_id"?: string | null,"note"?: string | null,"place"?: string | null,"rating"?: number | null,"status"?: string,"student_id"?: string,"topic"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mock_interviews_interviewer_id_fkey"
      columns: ["interviewer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mock_interviews_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "body": string | null,"created_at": string,"id": string,"key": string | null,"read_at": string | null,"title": string,"url": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"created_at"?: string,"id"?: string,"key"?: string | null,"read_at"?: string | null,"title": string,"url"?: string | null,"user_id": string
                  }
                  Update: {
                    "body"?: string | null,"created_at"?: string,"id"?: string,"key"?: string | null,"read_at"?: string | null,"title"?: string,"url"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"onboarding_steps": {
                  Row: {
                    "done_at": string,"done_by": string | null,"step": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "done_at"?: string,"done_by"?: string | null,"step": string,"user_id": string
                  }
                  Update: {
                    "done_at"?: string,"done_by"?: string | null,"step"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "onboarding_steps_done_by_fkey"
      columns: ["done_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "onboarding_steps_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"openings": {
                  Row: {
                    "apply_by": string | null,"company_id": string,"courses": (string)[],"created_at": string,"created_by": string | null,"id": string,"kind": string,"location": string | null,"package": string | null,"positions": number,"recorded_by": string | null,"requirements": string | null,"status": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "apply_by"?: string | null,"company_id": string,"courses"?: (string)[],"created_at"?: string,"created_by"?: string | null,"id"?: string,"kind"?: string,"location"?: string | null,"package"?: string | null,"positions"?: number,"recorded_by"?: string | null,"requirements"?: string | null,"status"?: string,"title": string
                  }
                  Update: {
                    "apply_by"?: string | null,"company_id"?: string,"courses"?: (string)[],"created_at"?: string,"created_by"?: string | null,"id"?: string,"kind"?: string,"location"?: string | null,"package"?: string | null,"positions"?: number,"recorded_by"?: string | null,"requirements"?: string | null,"status"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "openings_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "openings_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "openings_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"payment_matches": {
                  Row: {
                    "bank_ref": string | null,"created_at": string,"matched_on": string,"payment_id": string,"recorded_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bank_ref"?: string | null,"created_at"?: string,"matched_on": string,"payment_id": string,"recorded_by"?: string | null
                  }
                  Update: {
                    "bank_ref"?: string | null,"created_at"?: string,"matched_on"?: string,"payment_id"?: string,"recorded_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_matches_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: true
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_matches_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount": number,"batch_id": string | null,"coupon_id": string | null,"course_id": string,"course_ids": (string)[] | null,"created_at": string,"credited_to": string | null,"currency": string,"error_code": string | null,"error_description": string | null,"fee_review": string | null,"gst_amount": number,"id": string,"link_code": string | null,"list_amount": number | null,"method": string | null,"notes": string | null,"paid_at": string | null,"provider": string,"razorpay_order_id": string | null,"razorpay_payment_id": string | null,"receipt_no": number | null,"recorded_by": string | null,"reference": string | null,"renewal": boolean,"status": Database["public"]['Enums']["payment_status"],"student_id": string,"supply_state": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"batch_id"?: string | null,"coupon_id"?: string | null,"course_id": string,"course_ids"?: (string)[] | null,"created_at"?: string,"credited_to"?: string | null,"currency"?: string,"error_code"?: string | null,"error_description"?: string | null,"fee_review"?: string | null,"gst_amount"?: number,"id"?: string,"link_code"?: string | null,"list_amount"?: number | null,"method"?: string | null,"notes"?: string | null,"paid_at"?: string | null,"provider"?: string,"razorpay_order_id"?: string | null,"razorpay_payment_id"?: string | null,"receipt_no"?: number | null,"recorded_by"?: string | null,"reference"?: string | null,"renewal"?: boolean,"status"?: Database["public"]['Enums']["payment_status"],"student_id": string,"supply_state"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"batch_id"?: string | null,"coupon_id"?: string | null,"course_id"?: string,"course_ids"?: (string)[] | null,"created_at"?: string,"credited_to"?: string | null,"currency"?: string,"error_code"?: string | null,"error_description"?: string | null,"fee_review"?: string | null,"gst_amount"?: number,"id"?: string,"link_code"?: string | null,"list_amount"?: number | null,"method"?: string | null,"notes"?: string | null,"paid_at"?: string | null,"provider"?: string,"razorpay_order_id"?: string | null,"razorpay_payment_id"?: string | null,"receipt_no"?: number | null,"recorded_by"?: string | null,"reference"?: string | null,"renewal"?: boolean,"status"?: Database["public"]['Enums']["payment_status"],"student_id"?: string,"supply_state"?: string | null,"updated_at"?: string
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
      foreignKeyName: "payments_credited_to_fkey"
      columns: ["credited_to"]
isOneToOne: false
      referencedRelation: "profiles"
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
                },"payroll_runs": {
                  Row: {
                    "created_at": string,"created_by": string | null,"finalised_at": string | null,"finalised_by": string | null,"id": string,"month": string,"paid_by": string | null,"paid_on": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"finalised_at"?: string | null,"finalised_by"?: string | null,"id"?: string,"month": string,"paid_by"?: string | null,"paid_on"?: string | null,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"finalised_at"?: string | null,"finalised_by"?: string | null,"id"?: string,"month"?: string,"paid_by"?: string | null,"paid_on"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payroll_runs_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payroll_runs_finalised_by_fkey"
      columns: ["finalised_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payroll_runs_paid_by_fkey"
      columns: ["paid_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"payslips": {
                  Row: {
                    "basic": number,"bonus": number,"days": number,"employer_esi": number,"employer_pf": number,"esi": number,"gross": number,"hra": number,"id": string,"incentive": number,"lop": number,"month": string,"net": number,"note": string | null,"other_deduction": number,"pf": number,"pt": number,"run_id": string,"special": number,"tds": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "basic"?: number,"bonus"?: number,"days": number,"employer_esi"?: number,"employer_pf"?: number,"esi"?: number,"gross"?: number,"hra"?: number,"id"?: string,"incentive"?: number,"lop"?: number,"month": string,"net"?: number,"note"?: string | null,"other_deduction"?: number,"pf"?: number,"pt"?: number,"run_id": string,"special"?: number,"tds"?: number,"user_id": string
                  }
                  Update: {
                    "basic"?: number,"bonus"?: number,"days"?: number,"employer_esi"?: number,"employer_pf"?: number,"esi"?: number,"gross"?: number,"hra"?: number,"id"?: string,"incentive"?: number,"lop"?: number,"month"?: string,"net"?: number,"note"?: string | null,"other_deduction"?: number,"pf"?: number,"pt"?: number,"run_id"?: string,"special"?: number,"tds"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payslips_run_id_fkey"
      columns: ["run_id"]
isOneToOne: false
      referencedRelation: "payroll_runs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payslips_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"placement_applications": {
                  Row: {
                    "applied_by": string | null,"created_at": string,"id": string,"joining_date": string | null,"note": string | null,"offer_ctc": number | null,"offer_date": string | null,"opening_id": string,"recorded_by": string | null,"status": string,"student_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "applied_by"?: string | null,"created_at"?: string,"id"?: string,"joining_date"?: string | null,"note"?: string | null,"offer_ctc"?: number | null,"offer_date"?: string | null,"opening_id": string,"recorded_by"?: string | null,"status"?: string,"student_id": string,"updated_at"?: string
                  }
                  Update: {
                    "applied_by"?: string | null,"created_at"?: string,"id"?: string,"joining_date"?: string | null,"note"?: string | null,"offer_ctc"?: number | null,"offer_date"?: string | null,"opening_id"?: string,"recorded_by"?: string | null,"status"?: string,"student_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "placement_applications_applied_by_fkey"
      columns: ["applied_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "placement_applications_opening_id_fkey"
      columns: ["opening_id"]
isOneToOne: false
      referencedRelation: "openings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "placement_applications_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "placement_applications_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"placement_interviews": {
                  Row: {
                    "application_id": string,"at": string,"created_at": string,"created_by": string | null,"feedback": string | null,"id": string,"mode": string,"place": string | null,"recorded_by": string | null,"result": string,"round": string
                  }
                  ComputedFields: never
                  Insert: {
                    "application_id": string,"at": string,"created_at"?: string,"created_by"?: string | null,"feedback"?: string | null,"id"?: string,"mode"?: string,"place"?: string | null,"recorded_by"?: string | null,"result"?: string,"round": string
                  }
                  Update: {
                    "application_id"?: string,"at"?: string,"created_at"?: string,"created_by"?: string | null,"feedback"?: string | null,"id"?: string,"mode"?: string,"place"?: string | null,"recorded_by"?: string | null,"result"?: string,"round"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "placement_interviews_application_id_fkey"
      columns: ["application_id"]
isOneToOne: false
      referencedRelation: "placement_applications"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "placement_interviews_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "placement_interviews_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"placement_students": {
                  Row: {
                    "note": string | null,"skills": string | null,"status": string | null,"student_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "note"?: string | null,"skills"?: string | null,"status"?: string | null,"student_id": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "note"?: string | null,"skills"?: string | null,"status"?: string | null,"student_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "placement_students_student_id_fkey"
      columns: ["student_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "placement_students_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"placements": {
                  Row: {
                    "application_id": string | null,"company": string,"company_logo_url": string | null,"course_id": string | null,"created_at": string,"id": string,"kind": string,"linkedin_url": string | null,"name": string,"offer_date": string | null,"photo_url": string | null,"public": boolean,"role": string,"salary_band": string | null,"student_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "application_id"?: string | null,"company": string,"company_logo_url"?: string | null,"course_id"?: string | null,"created_at"?: string,"id"?: string,"kind"?: string,"linkedin_url"?: string | null,"name": string,"offer_date"?: string | null,"photo_url"?: string | null,"public"?: boolean,"role"?: string,"salary_band"?: string | null,"student_id"?: string | null
                  }
                  Update: {
                    "application_id"?: string | null,"company"?: string,"company_logo_url"?: string | null,"course_id"?: string | null,"created_at"?: string,"id"?: string,"kind"?: string,"linkedin_url"?: string | null,"name"?: string,"offer_date"?: string | null,"photo_url"?: string | null,"public"?: boolean,"role"?: string,"salary_band"?: string | null,"student_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "placements_application_id_fkey"
      columns: ["application_id"]
isOneToOne: true
      referencedRelation: "placement_applications"
      referencedColumns: ["id"]
    },{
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
                },"portfolios": {
                  Row: {
                    "about": string,"github_url": string | null,"headline": string,"is_public": boolean,"linkedin_url": string | null,"projects": NonNullable<Json>,"skills": string,"slug": string,"student_id": string,"updated_at": string,"website_url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "about"?: string,"github_url"?: string | null,"headline"?: string,"is_public"?: boolean,"linkedin_url"?: string | null,"projects"?: NonNullable<Json>,"skills"?: string,"slug": string,"student_id": string,"updated_at"?: string,"website_url"?: string | null
                  }
                  Update: {
                    "about"?: string,"github_url"?: string | null,"headline"?: string,"is_public"?: boolean,"linkedin_url"?: string | null,"projects"?: NonNullable<Json>,"skills"?: string,"slug"?: string,"student_id"?: string,"updated_at"?: string,"website_url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "portfolios_student_id_fkey"
      columns: ["student_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"posts": {
                  Row: {
                    "author_name": string,"body": string,"cover_url": string | null,"created_at": string,"created_by": string | null,"excerpt": string,"id": string,"published": boolean,"published_at": string | null,"review_at": string | null,"review_by": string | null,"review_note": string | null,"seo_description": string | null,"seo_title": string | null,"slug": string,"tags": (string)[],"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_name"?: string,"body"?: string,"cover_url"?: string | null,"created_at"?: string,"created_by"?: string | null,"excerpt"?: string,"id"?: string,"published"?: boolean,"published_at"?: string | null,"review_at"?: string | null,"review_by"?: string | null,"review_note"?: string | null,"seo_description"?: string | null,"seo_title"?: string | null,"slug": string,"tags"?: (string)[],"title": string,"updated_at"?: string
                  }
                  Update: {
                    "author_name"?: string,"body"?: string,"cover_url"?: string | null,"created_at"?: string,"created_by"?: string | null,"excerpt"?: string,"id"?: string,"published"?: boolean,"published_at"?: string | null,"review_at"?: string | null,"review_by"?: string | null,"review_note"?: string | null,"seo_description"?: string | null,"seo_title"?: string | null,"slug"?: string,"tags"?: (string)[],"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "posts_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "posts_review_by_fkey"
      columns: ["review_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"practice_problems": {
                  Row: {
                    "body": string,"course_id": string | null,"created_at": string,"created_by": string | null,"id": string,"level": string,"sort_order": number,"starter": NonNullable<Json>,"tests": NonNullable<Json>,"title": string,"topic": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"course_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"level": string,"sort_order"?: number,"starter"?: NonNullable<Json>,"tests": NonNullable<Json>,"title": string,"topic"?: string | null
                  }
                  Update: {
                    "body"?: string,"course_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"level"?: string,"sort_order"?: number,"starter"?: NonNullable<Json>,"tests"?: NonNullable<Json>,"title"?: string,"topic"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "practice_problems_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "practice_problems_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"practice_solves": {
                  Row: {
                    "code": string,"language": string,"passed": number,"problem_id": string,"solved_at": string | null,"student_id": string,"total": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"language": string,"passed": number,"problem_id": string,"solved_at"?: string | null,"student_id": string,"total": number,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"language"?: string,"passed"?: number,"problem_id"?: string,"solved_at"?: string | null,"student_id"?: string,"total"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "practice_solves_problem_id_fkey"
      columns: ["problem_id"]
isOneToOne: false
      referencedRelation: "practice_problems"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "practice_solves_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profile_shares": {
                  Row: {
                    "created_at": string,"expires_on": string,"id": string,"message": string | null,"opening_id": string,"sent_by": string | null,"sent_to": string,"student_ids": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_on": string,"id"?: string,"message"?: string | null,"opening_id": string,"sent_by"?: string | null,"sent_to": string,"student_ids": (string)[]
                  }
                  Update: {
                    "created_at"?: string,"expires_on"?: string,"id"?: string,"message"?: string | null,"opening_id"?: string,"sent_by"?: string | null,"sent_to"?: string,"student_ids"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "profile_shares_opening_id_fkey"
      columns: ["opening_id"]
isOneToOne: false
      referencedRelation: "openings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "profile_shares_sent_by_fkey"
      columns: ["sent_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "address": string | null,"city": string | null,"class_reminders": boolean,"college": string | null,"created_at": string,"daily_email": boolean,"date_of_birth": string | null,"delete_reason": string | null,"delete_requested_at": string | null,"department_id": string | null,"designation": string | null,"email": string | null,"email_alerts": boolean,"emergency_name": string | null,"emergency_phone": string | null,"emergency_relation": string | null,"employee_code": string | null,"employment_status": string,"employment_type": string,"erased_at": string | null,"extra_roles": (string)[],"full_name": string,"graduation_year": number | null,"hide_leaderboard": boolean,"id": string,"is_demo": boolean,"is_team_lead": boolean,"joined_on": string | null,"linkedin_url": string | null,"on_leave": boolean,"phone": string | null,"qualification": string | null,"reports_to": string | null,"role": Database["public"]['Enums']["app_role"],"sales_level": string,"signup_channel": string | null,"specialization": string | null,"state_code": string | null,"student_code": string | null,"updated_at": string,"work_location": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"city"?: string | null,"class_reminders"?: boolean,"college"?: string | null,"created_at"?: string,"daily_email"?: boolean,"date_of_birth"?: string | null,"delete_reason"?: string | null,"delete_requested_at"?: string | null,"department_id"?: string | null,"designation"?: string | null,"email"?: string | null,"email_alerts"?: boolean,"emergency_name"?: string | null,"emergency_phone"?: string | null,"emergency_relation"?: string | null,"employee_code"?: string | null,"employment_status"?: string,"employment_type"?: string,"erased_at"?: string | null,"extra_roles"?: (string)[],"full_name"?: string,"graduation_year"?: number | null,"hide_leaderboard"?: boolean,"id": string,"is_demo"?: boolean,"is_team_lead"?: boolean,"joined_on"?: string | null,"linkedin_url"?: string | null,"on_leave"?: boolean,"phone"?: string | null,"qualification"?: string | null,"reports_to"?: string | null,"role"?: Database["public"]['Enums']["app_role"],"sales_level"?: string,"signup_channel"?: string | null,"specialization"?: string | null,"state_code"?: string | null,"student_code"?: string | null,"updated_at"?: string,"work_location"?: string | null
                  }
                  Update: {
                    "address"?: string | null,"city"?: string | null,"class_reminders"?: boolean,"college"?: string | null,"created_at"?: string,"daily_email"?: boolean,"date_of_birth"?: string | null,"delete_reason"?: string | null,"delete_requested_at"?: string | null,"department_id"?: string | null,"designation"?: string | null,"email"?: string | null,"email_alerts"?: boolean,"emergency_name"?: string | null,"emergency_phone"?: string | null,"emergency_relation"?: string | null,"employee_code"?: string | null,"employment_status"?: string,"employment_type"?: string,"erased_at"?: string | null,"extra_roles"?: (string)[],"full_name"?: string,"graduation_year"?: number | null,"hide_leaderboard"?: boolean,"id"?: string,"is_demo"?: boolean,"is_team_lead"?: boolean,"joined_on"?: string | null,"linkedin_url"?: string | null,"on_leave"?: boolean,"phone"?: string | null,"qualification"?: string | null,"reports_to"?: string | null,"role"?: Database["public"]['Enums']["app_role"],"sales_level"?: string,"signup_channel"?: string | null,"specialization"?: string | null,"state_code"?: string | null,"student_code"?: string | null,"updated_at"?: string,"work_location"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "profiles_reports_to_fkey"
      columns: ["reports_to"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"projects": {
                  Row: {
                    "created_at": string,"created_by": string | null,"details": string | null,"due_on": string | null,"id": string,"name": string,"owner_id": string | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"details"?: string | null,"due_on"?: string | null,"id"?: string,"name": string,"owner_id"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"details"?: string | null,"due_on"?: string | null,"id"?: string,"name"?: string,"owner_id"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "projects_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "projects_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"purchase_requests": {
                  Row: {
                    "created_at": string,"decided_at": string | null,"decided_by": string | null,"decision_note": string | null,"department_id": string | null,"details": string | null,"estimate": number,"expense_id": string | null,"id": string,"item": string,"needed_by": string | null,"quantity": number,"quote_path": string | null,"recorded_by": string | null,"requested_by": string,"status": string,"updated_at": string,"vendor_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"department_id"?: string | null,"details"?: string | null,"estimate": number,"expense_id"?: string | null,"id"?: string,"item": string,"needed_by"?: string | null,"quantity"?: number,"quote_path"?: string | null,"recorded_by"?: string | null,"requested_by": string,"status"?: string,"updated_at"?: string,"vendor_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"department_id"?: string | null,"details"?: string | null,"estimate"?: number,"expense_id"?: string | null,"id"?: string,"item"?: string,"needed_by"?: string | null,"quantity"?: number,"quote_path"?: string | null,"recorded_by"?: string | null,"requested_by"?: string,"status"?: string,"updated_at"?: string,"vendor_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "purchase_requests_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purchase_requests_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purchase_requests_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purchase_requests_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purchase_requests_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purchase_requests_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["id"]
    }
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"p256dh": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"p256dh": string,"user_id": string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"p256dh"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"recognitions": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"note": string | null,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"note"?: string | null,"title": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"note"?: string | null,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recognitions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recognitions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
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
                },"refunds": {
                  Row: {
                    "amount": number,"created_at": string,"decided_at": string | null,"decided_by": string | null,"decline_reason": string | null,"id": string,"method": string | null,"paid_on": string | null,"payment_id": string,"reason": string,"reference": string | null,"requested_by": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decline_reason"?: string | null,"id"?: string,"method"?: string | null,"paid_on"?: string | null,"payment_id": string,"reason": string,"reference"?: string | null,"requested_by"?: string | null,"status"?: string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decline_reason"?: string | null,"id"?: string,"method"?: string | null,"paid_on"?: string | null,"payment_id"?: string,"reason"?: string,"reference"?: string | null,"requested_by"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "refunds_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "refunds_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "refunds_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"registration_links": {
                  Row: {
                    "approval": string | null,"approved_by": string | null,"cancelled": boolean,"code": string,"course_ids": (string)[],"created_at": string,"created_by": string | null,"due_on": string | null,"email": string | null,"enquiry_id": string | null,"expires_at": string,"fee": number,"min_amount": number | null,"name": string,"payment_id": string | null,"phone": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "approval"?: string | null,"approved_by"?: string | null,"cancelled"?: boolean,"code": string,"course_ids": (string)[],"created_at"?: string,"created_by"?: string | null,"due_on"?: string | null,"email"?: string | null,"enquiry_id"?: string | null,"expires_at": string,"fee": number,"min_amount"?: number | null,"name"?: string,"payment_id"?: string | null,"phone"?: string | null
                  }
                  Update: {
                    "approval"?: string | null,"approved_by"?: string | null,"cancelled"?: boolean,"code"?: string,"course_ids"?: (string)[],"created_at"?: string,"created_by"?: string | null,"due_on"?: string | null,"email"?: string | null,"enquiry_id"?: string | null,"expires_at"?: string,"fee"?: number,"min_amount"?: number | null,"name"?: string,"payment_id"?: string | null,"phone"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "registration_links_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "registration_links_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "registration_links_enquiry_id_fkey"
      columns: ["enquiry_id"]
isOneToOne: false
      referencedRelation: "enquiries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "registration_links_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    }
                  ]
                },"renewals": {
                  Row: {
                    "amount": number | null,"created_at": string,"due_on": string,"every_months": number | null,"id": string,"kind": string,"name": string,"note": string | null,"owner_id": string | null,"recorded_by": string | null,"vendor_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number | null,"created_at"?: string,"due_on": string,"every_months"?: number | null,"id"?: string,"kind"?: string,"name": string,"note"?: string | null,"owner_id"?: string | null,"recorded_by"?: string | null,"vendor_id"?: string | null
                  }
                  Update: {
                    "amount"?: number | null,"created_at"?: string,"due_on"?: string,"every_months"?: number | null,"id"?: string,"kind"?: string,"name"?: string,"note"?: string | null,"owner_id"?: string | null,"recorded_by"?: string | null,"vendor_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "renewals_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "renewals_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "renewals_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["id"]
    }
                  ]
                },"resignations": {
                  Row: {
                    "access_removed": boolean,"assets": string | null,"assets_returned": boolean,"created_at": string,"decided_at": string | null,"decided_by": string | null,"exit_at": string | null,"exit_feedback": string | null,"exit_rating": number | null,"handover_done": boolean,"handover_notes": string | null,"handover_to": string | null,"id": string,"last_day": string | null,"last_day_asked": string,"note": string | null,"reason": string,"recorded_by": string | null,"settled_on": string | null,"settlement_amount": number | null,"settlement_note": string | null,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "access_removed"?: boolean,"assets"?: string | null,"assets_returned"?: boolean,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"exit_at"?: string | null,"exit_feedback"?: string | null,"exit_rating"?: number | null,"handover_done"?: boolean,"handover_notes"?: string | null,"handover_to"?: string | null,"id"?: string,"last_day"?: string | null,"last_day_asked": string,"note"?: string | null,"reason": string,"recorded_by"?: string | null,"settled_on"?: string | null,"settlement_amount"?: number | null,"settlement_note"?: string | null,"status"?: string,"user_id": string
                  }
                  Update: {
                    "access_removed"?: boolean,"assets"?: string | null,"assets_returned"?: boolean,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"exit_at"?: string | null,"exit_feedback"?: string | null,"exit_rating"?: number | null,"handover_done"?: boolean,"handover_notes"?: string | null,"handover_to"?: string | null,"id"?: string,"last_day"?: string | null,"last_day_asked"?: string,"note"?: string | null,"reason"?: string,"recorded_by"?: string | null,"settled_on"?: string | null,"settlement_amount"?: number | null,"settlement_note"?: string | null,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "resignations_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "resignations_handover_to_fkey"
      columns: ["handover_to"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "resignations_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "resignations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"resumes": {
                  Row: {
                    "data": NonNullable<Json>,"student_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "data"?: NonNullable<Json>,"student_id": string,"updated_at"?: string
                  }
                  Update: {
                    "data"?: NonNullable<Json>,"student_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "resumes_student_id_fkey"
      columns: ["student_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reviews": {
                  Row: {
                    "created_at": string,"created_by": string | null,"due_on": string,"goals": string | null,"hr_at": string | null,"hr_by": string | null,"hr_note": string | null,"hr_rating": number | null,"id": string,"manager_at": string | null,"manager_by": string | null,"manager_note": string | null,"manager_rating": number | null,"period": string,"recorded_by": string | null,"reviewer_id": string | null,"self_at": string | null,"self_note": string | null,"self_rating": number | null,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"due_on": string,"goals"?: string | null,"hr_at"?: string | null,"hr_by"?: string | null,"hr_note"?: string | null,"hr_rating"?: number | null,"id"?: string,"manager_at"?: string | null,"manager_by"?: string | null,"manager_note"?: string | null,"manager_rating"?: number | null,"period": string,"recorded_by"?: string | null,"reviewer_id"?: string | null,"self_at"?: string | null,"self_note"?: string | null,"self_rating"?: number | null,"status"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"due_on"?: string,"goals"?: string | null,"hr_at"?: string | null,"hr_by"?: string | null,"hr_note"?: string | null,"hr_rating"?: number | null,"id"?: string,"manager_at"?: string | null,"manager_by"?: string | null,"manager_note"?: string | null,"manager_rating"?: number | null,"period"?: string,"recorded_by"?: string | null,"reviewer_id"?: string | null,"self_at"?: string | null,"self_note"?: string | null,"self_rating"?: number | null,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reviews_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_hr_by_fkey"
      columns: ["hr_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_manager_by_fkey"
      columns: ["manager_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_reviewer_id_fkey"
      columns: ["reviewer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"salary_structures": {
                  Row: {
                    "basic": number,"created_at": string,"created_by": string | null,"effective_from": string,"esi": boolean,"hra": number,"id": string,"note": string | null,"pf": boolean,"pt": boolean,"special": number,"tds": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "basic": number,"created_at"?: string,"created_by"?: string | null,"effective_from": string,"esi"?: boolean,"hra"?: number,"id"?: string,"note"?: string | null,"pf"?: boolean,"pt"?: boolean,"special"?: number,"tds"?: number,"user_id": string
                  }
                  Update: {
                    "basic"?: number,"created_at"?: string,"created_by"?: string | null,"effective_from"?: string,"esi"?: boolean,"hra"?: number,"id"?: string,"note"?: string | null,"pf"?: boolean,"pt"?: boolean,"special"?: number,"tds"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "salary_structures_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "salary_structures_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"sales_targets": {
                  Row: {
                    "enrolments": number,"month": string,"revenue": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "enrolments"?: number,"month": string,"revenue"?: number,"user_id": string
                  }
                  Update: {
                    "enrolments"?: number,"month"?: string,"revenue"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sales_targets_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"sensitive_views": {
                  Row: {
                    "at": string,"id": number,"kind": string,"ref": string | null,"subject_id": string | null,"viewer_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"id"?: never,"kind": string,"ref"?: string | null,"subject_id"?: string | null,"viewer_id"?: string | null
                  }
                  Update: {
                    "at"?: string,"id"?: never,"kind"?: string,"ref"?: string | null,"subject_id"?: string | null,"viewer_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sensitive_views_subject_id_fkey"
      columns: ["subject_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sensitive_views_viewer_id_fkey"
      columns: ["viewer_id"]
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
                },"skill_checks": {
                  Row: {
                    "course_id": string,"id": string,"kind": string,"right_count": number,"scores": NonNullable<Json>,"student_id": string,"taken_at": string,"total": number
                  }
                  ComputedFields: never
                  Insert: {
                    "course_id": string,"id"?: string,"kind": string,"right_count": number,"scores": NonNullable<Json>,"student_id": string,"taken_at"?: string,"total": number
                  }
                  Update: {
                    "course_id"?: string,"id"?: string,"kind"?: string,"right_count"?: number,"scores"?: NonNullable<Json>,"student_id"?: string,"taken_at"?: string,"total"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "skill_checks_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "skill_checks_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"skill_questions": {
                  Row: {
                    "answer": number,"course_id": string,"created_at": string,"id": string,"options": (string)[],"prompt": string,"skill": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "answer": number,"course_id": string,"created_at"?: string,"id"?: string,"options": (string)[],"prompt": string,"skill": string,"sort_order"?: number
                  }
                  Update: {
                    "answer"?: number,"course_id"?: string,"created_at"?: string,"id"?: string,"options"?: (string)[],"prompt"?: string,"skill"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "skill_questions_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    }
                  ]
                },"staff_attendance": {
                  Row: {
                    "break_minutes": number,"break_start": string | null,"check_in": string | null,"check_in_distance": number | null,"check_in_lat": number | null,"check_in_lng": number | null,"check_out": string | null,"day": string,"edited_by": string | null,"note": string | null,"user_id": string,"wfh": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "break_minutes"?: number,"break_start"?: string | null,"check_in"?: string | null,"check_in_distance"?: number | null,"check_in_lat"?: number | null,"check_in_lng"?: number | null,"check_out"?: string | null,"day": string,"edited_by"?: string | null,"note"?: string | null,"user_id": string,"wfh"?: boolean
                  }
                  Update: {
                    "break_minutes"?: number,"break_start"?: string | null,"check_in"?: string | null,"check_in_distance"?: number | null,"check_in_lat"?: number | null,"check_in_lng"?: number | null,"check_out"?: string | null,"day"?: string,"edited_by"?: string | null,"note"?: string | null,"user_id"?: string,"wfh"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_attendance_edited_by_fkey"
      columns: ["edited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "staff_attendance_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"staff_documents": {
                  Row: {
                    "added_by": string | null,"created_at": string,"file_path": string,"id": string,"kind": string,"note": string | null,"user_id": string,"verified_at": string | null,"verified_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "added_by"?: string | null,"created_at"?: string,"file_path": string,"id"?: string,"kind": string,"note"?: string | null,"user_id": string,"verified_at"?: string | null,"verified_by"?: string | null
                  }
                  Update: {
                    "added_by"?: string | null,"created_at"?: string,"file_path"?: string,"id"?: string,"kind"?: string,"note"?: string | null,"user_id"?: string,"verified_at"?: string | null,"verified_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_documents_added_by_fkey"
      columns: ["added_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "staff_documents_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "staff_documents_verified_by_fkey"
      columns: ["verified_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"student_documents": {
                  Row: {
                    "created_at": string,"file_path": string,"id": string,"kind": string,"student_id": string,"verified_at": string | null,"verified_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"file_path": string,"id"?: string,"kind": string,"student_id": string,"verified_at"?: string | null,"verified_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"file_path"?: string,"id"?: string,"kind"?: string,"student_id"?: string,"verified_at"?: string | null,"verified_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_documents_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_documents_verified_by_fkey"
      columns: ["verified_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"submissions": {
                  Row: {
                    "assignment_id": string,"feedback": string | null,"file_path": string | null,"grade": string | null,"id": string,"note": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"status": string,"student_id": string,"submitted_at": string,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "assignment_id": string,"feedback"?: string | null,"file_path"?: string | null,"grade"?: string | null,"id"?: string,"note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string,"student_id": string,"submitted_at"?: string,"url"?: string | null
                  }
                  Update: {
                    "assignment_id"?: string,"feedback"?: string | null,"file_path"?: string | null,"grade"?: string | null,"id"?: string,"note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string,"student_id"?: string,"submitted_at"?: string,"url"?: string | null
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
                },"task_comments": {
                  Row: {
                    "author_id": string | null,"body": string,"created_at": string,"file_path": string | null,"id": string,"task_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"body"?: string,"created_at"?: string,"file_path"?: string | null,"id"?: string,"task_id": string
                  }
                  Update: {
                    "author_id"?: string | null,"body"?: string,"created_at"?: string,"file_path"?: string | null,"id"?: string,"task_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "task_comments_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_comments_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"tasks": {
                  Row: {
                    "assignee_id": string,"created_at": string,"created_by": string | null,"details": string | null,"done_at": string | null,"due_on": string | null,"id": string,"meeting_id": string | null,"priority": string,"project_id": string | null,"status": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assignee_id": string,"created_at"?: string,"created_by"?: string | null,"details"?: string | null,"done_at"?: string | null,"due_on"?: string | null,"id"?: string,"meeting_id"?: string | null,"priority"?: string,"project_id"?: string | null,"status"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "assignee_id"?: string,"created_at"?: string,"created_by"?: string | null,"details"?: string | null,"done_at"?: string | null,"due_on"?: string | null,"id"?: string,"meeting_id"?: string | null,"priority"?: string,"project_id"?: string | null,"status"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tasks_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_meeting_id_fkey"
      columns: ["meeting_id"]
isOneToOne: false
      referencedRelation: "meetings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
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
                },"ticket_messages": {
                  Row: {
                    "author_id": string | null,"body": string,"created_at": string,"file_path": string | null,"id": string,"ticket_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"body": string,"created_at"?: string,"file_path"?: string | null,"id"?: string,"ticket_id": string
                  }
                  Update: {
                    "author_id"?: string | null,"body"?: string,"created_at"?: string,"file_path"?: string | null,"id"?: string,"ticket_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ticket_messages_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_messages_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"tickets": {
                  Row: {
                    "at_second": number | null,"batch_id": string | null,"category": string,"course_id": string | null,"created_at": string,"id": string,"lesson": string | null,"status": string,"student_id": string,"subject": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at_second"?: number | null,"batch_id"?: string | null,"category"?: string,"course_id"?: string | null,"created_at"?: string,"id"?: string,"lesson"?: string | null,"status"?: string,"student_id": string,"subject": string,"updated_at"?: string
                  }
                  Update: {
                    "at_second"?: number | null,"batch_id"?: string | null,"category"?: string,"course_id"?: string | null,"created_at"?: string,"id"?: string,"lesson"?: string | null,"status"?: string,"student_id"?: string,"subject"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tickets_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_student_id_fkey"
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
                },"trainer_payouts": {
                  Row: {
                    "amount": number,"classes": number,"created_at": string,"expense_id": string | null,"id": string,"minutes": number,"month": string,"paid_on": string,"recorded_by": string | null,"trainer_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"classes"?: number,"created_at"?: string,"expense_id"?: string | null,"id"?: string,"minutes"?: number,"month": string,"paid_on": string,"recorded_by"?: string | null,"trainer_id": string
                  }
                  Update: {
                    "amount"?: number,"classes"?: number,"created_at"?: string,"expense_id"?: string | null,"id"?: string,"minutes"?: number,"month"?: string,"paid_on"?: string,"recorded_by"?: string | null,"trainer_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trainer_payouts_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trainer_payouts_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trainer_payouts_trainer_id_fkey"
      columns: ["trainer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"trainer_rates": {
                  Row: {
                    "batch_id": string,"rate": number,"recorded_by": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id": string,"rate": number,"recorded_by"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "batch_id"?: string,"rate"?: number,"recorded_by"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trainer_rates_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: true
      referencedRelation: "batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trainer_rates_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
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
                },"vacancies": {
                  Row: {
                    "created_at": string,"created_by": string | null,"department_id": string | null,"id": string,"note": string | null,"reports_to": string | null,"sales_level": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"department_id"?: string | null,"id"?: string,"note"?: string | null,"reports_to"?: string | null,"sales_level"?: string | null,"title": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"department_id"?: string | null,"id"?: string,"note"?: string | null,"reports_to"?: string | null,"sales_level"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vacancies_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vacancies_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vacancies_reports_to_fkey"
      columns: ["reports_to"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"vendors": {
                  Row: {
                    "active": boolean,"created_at": string,"created_by": string | null,"email": string | null,"gstin": string | null,"id": string,"kind": string | null,"name": string,"notes": string | null,"pay_to": string | null,"phone": string | null,"recorded_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"gstin"?: string | null,"id"?: string,"kind"?: string | null,"name": string,"notes"?: string | null,"pay_to"?: string | null,"phone"?: string | null,"recorded_by"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"gstin"?: string | null,"id"?: string,"kind"?: string | null,"name"?: string,"notes"?: string | null,"pay_to"?: string | null,"phone"?: string | null,"recorded_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "vendors_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vendors_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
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
            "erase_student":
{ Args: { "by": string,"sid": string }; Returns: {
              "bucket": string,"path": string
            }[]
                           },
"in_batch":
{ Args: { "b": string }; Returns: boolean
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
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
"is_finance":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_hr":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_ops":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_placement":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_sales_lead":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_staff":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_team":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"moderates_course":
{ Args: { "c": string }; Returns: boolean
                           },
"my_meetings":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"my_reports":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"my_sales_tree":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"next_student_code":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"renew_access":
{ Args: { "p_enrolment": string }; Returns: string
                           },
"seats_taken":
{ Args: { "b": string }; Returns: number
                           },
"trains_batch":
{ Args: { "b": string }; Returns: boolean
                           },
"two_step_ok":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           }
          }
          Enums: {
            "app_role": "student"|"admin"|"manager"|"counsellor"|"trainer"|"hr"|"accounts"|"placement"|"operations","enquiry_status": "new"|"contacted"|"interested"|"counselling"|"follow_up"|"payment_pending"|"enrolled"|"closed","payment_status": "created"|"paid"|"failed"|"refunded"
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
            "app_role": ["student", "admin", "manager", "counsellor", "trainer", "hr", "accounts", "placement", "operations"],"enquiry_status": ["new", "contacted", "interested", "counselling", "follow_up", "payment_pending", "enrolled", "closed"],"payment_status": ["created", "paid", "failed", "refunded"]
          }
        }
} as const

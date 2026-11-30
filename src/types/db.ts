export type Role = 'admin' | 'facilitador_a' | 'instructor_b' | 'observador';
export type GroupCode = 'A' | 'B';
export type GroupScope = GroupCode | 'AB';

export interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  role: Role | null;
  allowed_groups: GroupCode[];
  active: boolean;
}

export interface Dynamic {
  id: string;
  number: number;
  name: string;
  topic: string | null;
  description: string | null;
  group_a_condition: string | null;
  group_b_condition: string | null;
  status: 'configurada' | 'pendiente_configuracion';
}

export interface ResearchSession {
  id: string;
  session_date: string;
  label: string;
  notes: string | null;
  timer_started_at: string | null;
  timer_dynamic_id: string | null;
}

export interface AppSettings {
  active_session_id: string | null;
  active_dynamic_id: string | null;
}

export interface Participant {
  id: string;
  code: string;
  registration_order: number | null;
  age: number | null;
  grade: number | null;
  status: 'activo' | 'retirado' | 'inactivo';
  notes: string | null;
  created_at: string;
  participant_identities?: { full_name: string } | null;
  consent_records?: ConsentRecord[];
}

export type ConsentType = 'participacion' | 'uso_imagen' | 'diadema';
export type ConsentStatus = 'pendiente' | 'autorizado' | 'no_autorizado' | 'no_aplica';
export interface ConsentRecord {
  id: string;
  participant_id: string;
  consent_type: ConsentType;
  status: ConsentStatus;
  verified_at: string | null;
  notes: string | null;
}

export interface GroupAssignment {
  id: string;
  participant_id: string;
  session_id: string;
  dynamic_id: string;
  group_code: GroupCode;
  is_current: boolean;
  method: string;
  reason: string | null;
  created_at: string;
  replaced_at: string | null;
  created_by: string | null;
}

export type AttendanceStatus = 'pendiente' | 'presente' | 'ausente' | 'llegada_tardia' | 'retiro_anticipado' | 'cancelada';
export interface Attendance {
  id: string;
  participant_id: string;
  session_id: string;
  status: AttendanceStatus;
  arrival_at: string | null;
  departure_at: string | null;
  notes: string | null;
  updated_at: string;
}

export interface InteractionType {
  code: string;
  label: string;
  sort: number;
  deviation_in_group_a: boolean;
}

export interface Interaction {
  id: string;
  client_id: string;
  session_id: string;
  dynamic_id: string;
  group_code: GroupCode;
  occurred_at: string;
  session_block: string | null;
  topic: string | null;
  grade: number | null;
  lesson_activity: string | null;
  interaction_code: string;
  observed_request: string | null;
  staff_response: string | null;
  outcome: string | null;
  duration_seconds: number | null;
  observable_reaction: string | null;
  resolution_status: string | null;
  observations: string | null;
  is_collective: boolean;
  capsule_number: number | null;
  capsule_objective: string | null;
  question_raised: string | null;
  explanation_given: string | null;
  capsule_had_info: string | null;
  extra_explanation_needed: boolean | null;
  extra_explanation_seconds: number | null;
  extra_content_description: string | null;
  possible_protocol_deviation: boolean;
  voided_at: string | null;
  void_reason: string | null;
  created_at: string;
  created_by: string | null;
  interaction_participants?: { participant_id: string }[];
}

export interface Incident {
  id: string;
  client_id: string;
  session_id: string;
  dynamic_id: string | null;
  started_at: string;
  ended_at: string | null;
  group_scope: GroupScope;
  incident_type: string;
  incident_type_other: string | null;
  affected_activity: string | null;
  description: string;
  actions_taken: string | null;
  actions_responsible: string | null;
  time_lost_minutes: number | null;
  affected_count: number | null;
  altered_condition: string | null;
  status: 'pendiente' | 'resuelto' | 'escalado';
  followup: string | null;
  resolution: string | null;
  resolved_at: string | null;
  voided_at: string | null;
  void_reason: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  incident_participants?: { participant_id: string }[];
}

export interface Followup {
  id: string;
  participant_id: string;
  session_id: string;
  dynamic_id: string;
  group_code: GroupCode;
  last_activity: string | null;
  progress_text: string | null;
  progress_source: 'observacion_manual' | 'pendiente_importacion' | 'no_disponible';
  data_quality: 'suficiente' | 'dato_no_disponible' | 'observacion_insuficiente' | null;
  observations: string | null;
  updated_at: string;
}

export interface FollowupCounts {
  participant_id: string;
  session_id: string;
  dynamic_id: string;
  group_code: GroupCode;
  total_events: number;
  con_count: number;
  tec_count: number;
  nav_count: number;
  ins_count: number;
  blo_count: number;
  ret_count: number;
  aut_count: number;
  ext_count: number;
  last_event_at: string | null;
  last_capsule: number | null;
  last_activity_logged: string | null;
}

export interface OperationalScript {
  id: string;
  dynamic_id: string;
  group_code: GroupCode;
  sort: number;
  start_minute: number;
  end_minute: number;
  moment: string;
  capsule_number: number | null;
  instructions: string | null;
  text_to_say: string | null;
  action: string | null;
  protocol_ref: string | null;
  source_status: 'pendiente_transcripcion' | 'transcrito';
}

export interface InterventionProtocol {
  id: string;
  dynamic_id: string;
  group_code: GroupCode | 'COMUN';
  sort: number;
  kind: 'permitido' | 'prohibido' | 'registro' | 'regla';
  title: string;
  body: string | null;
}

export interface InstrumentDocument {
  code: string;
  title: string;
  group_code: GroupCode | null;
  body: string | null;
  status: 'pendiente_transcripcion' | 'transcrito';
  updated_at: string;
}

export interface QuestionnaireTemplate {
  id: string;
  code: string;
  dynamic_id: string;
  group_code: GroupCode;
  title: string;
  intro: string;
  questionnaire_questions?: QuestionnaireQuestion[];
}

export interface QuestionnaireQuestion {
  id: string;
  template_id: string;
  number: number;
  text: string;
  qtype: 'likert4' | 'abierta';
  variable: string;
}

export interface QuestionnaireSubmission {
  id: string;
  template_id: string;
  participant_id: string;
  session_id: string;
  group_code: GroupCode;
  status: 'borrador' | 'entregado';
  capture_mode: 'digital' | 'transcripcion_papel';
  started_at: string;
  submitted_at: string | null;
  questionnaire_answers?: { question_id: string; value_numeric: number | null; value_text: string | null; answered_at: string }[];
}

export interface ComprehensionSummary {
  id: string;
  participant_id: string;
  session_id: string;
  dynamic_id: string;
  group_code: GroupCode | null;
  topic: string | null;
  grade: number | null;
  original_text: string | null;
  started_at: string | null;
  submitted_at: string | null;
  time_spent_seconds: number | null;
  status: 'borrador' | 'entregado';
  capture_mode: 'digital' | 'transcripcion_papel';
  admin_revised_text: string | null;
  admin_revision_note: string | null;
  revised_at: string | null;
}

export interface DemographicResponse {
  id: string;
  participant_id: string;
  session_id: string;
  dynamic_id: string | null;
  first_name: string | null;
  age: number | null;
  grade: number | null;
  gender: string | null;
  group_code: GroupCode | null;
  source: 'participante' | 'personal';
  collected_at: string;
}

export interface AccessToken {
  id: string;
  participant_id: string;
  session_id: string;
  dynamic_id: string;
  purposes: string[];
  expires_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
}

export interface AuditLog {
  id: number;
  table_name: string;
  record_id: string | null;
  action: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  actor_id: string | null;
  created_at: string;
}

-- The Big Science — Jornada Research Manager · SCRIPT DE INSTALACIÓN
-- Generado con `npm run build:install-sql`. Ejecutar UNA vez en un proyecto Supabase NUEVO.
-- No contiene datos personales.
begin;

-- >>>>>>>>>> 20261130000001_schema.sql
-- =====================================================================
-- The Big Science — Jornada Research Manager
-- 0001 · Esquema relacional
-- Todas las marcas temporales son timestamptz (UTC); la app las muestra
-- en America/Monterrey. Este archivo NO contiene datos personales.
-- =====================================================================

-- ---------- utilidades ----------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if to_jsonb(new) ? 'updated_by' then
    new := jsonb_populate_record(new, jsonb_build_object('updated_by', auth.uid()));
  end if;
  return new;
end $$;

-- ---------- personal ----------
create table public.profiles (
  id             uuid primary key references auth.users(id) on delete cascade,
  email          text,
  full_name      text,
  role           text check (role in ('admin','facilitador_a','instructor_b','observador')),
  allowed_groups text[] not null default '{}'::text[] check (allowed_groups <@ array['A','B']::text[]),
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
comment on column public.profiles.role is 'NULL = sin acceso. El administrador asigna el rol.';
comment on column public.profiles.allowed_groups is 'Grupos autorizados para observadores.';

-- ---------- catálogos de la jornada ----------
create table public.dynamics (
  id                 uuid primary key default gen_random_uuid(),
  number             smallint not null unique check (number between 1 and 20),
  name               text not null,
  topic              text,
  description        text,
  group_a_condition  text,
  group_b_condition  text,
  status             text not null default 'pendiente_configuracion'
                     check (status in ('configurada','pendiente_configuracion')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid default auth.uid() references auth.users(id) on delete set null
);

create table public.research_sessions (
  id                uuid primary key default gen_random_uuid(),
  session_date      date not null unique,
  label             text not null,
  notes             text,
  timer_started_at  timestamptz,
  timer_dynamic_id  uuid references public.dynamics(id) on delete set null,
  timer_started_by  uuid references auth.users(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid default auth.uid() references auth.users(id) on delete set null
);

create table public.app_settings (
  id                 boolean primary key default true check (id),
  active_session_id  uuid references public.research_sessions(id) on delete set null,
  active_dynamic_id  uuid references public.dynamics(id) on delete set null,
  updated_at         timestamptz not null default now(),
  updated_by         uuid references auth.users(id) on delete set null
);

create table public.interaction_types (
  code                  text primary key check (code ~ '^[A-Z]{3}$'),
  label                 text not null,
  description           text,
  sort                  smallint not null default 0,
  deviation_in_group_a  boolean not null default false,
  active                boolean not null default true
);

-- ---------- participantes ----------
-- Datos no identificativos (código neutral, edad, grado)
create table public.participants (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique check (code ~ '^P[0-9]{3,4}$'),
  registration_order  integer check (registration_order > 0),
  age                 smallint check (age between 8 and 20),
  grade               smallint check (grade between 1 and 3),
  status              text not null default 'activo' check (status in ('activo','retirado','inactivo')),
  notes               text check (length(notes) <= 2000),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid default auth.uid() references auth.users(id) on delete set null,
  updated_by          uuid references auth.users(id) on delete set null
);
create index participants_grade_idx on public.participants(grade);

-- Datos identificativos separados de los registros de investigación
create table public.participant_identities (
  participant_id  uuid primary key references public.participants(id) on delete restrict,
  full_name       text not null check (length(btrim(full_name)) between 2 and 200),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid default auth.uid() references auth.users(id) on delete set null,
  updated_by      uuid references auth.users(id) on delete set null
);

create table public.consent_records (
  id              uuid primary key default gen_random_uuid(),
  participant_id  uuid not null references public.participants(id) on delete restrict,
  consent_type    text not null check (consent_type in ('participacion','uso_imagen','diadema')),
  status          text not null default 'pendiente'
                  check (status in ('pendiente','autorizado','no_autorizado','no_aplica')),
  verified_by     uuid references auth.users(id) on delete set null,
  verified_at     timestamptz,
  notes           text check (length(notes) <= 1000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid default auth.uid() references auth.users(id) on delete set null,
  updated_by      uuid references auth.users(id) on delete set null,
  unique (participant_id, consent_type)
);

-- Al crear un participante, sus tres autorizaciones comienzan como "pendiente".
create or replace function public.create_pending_consents()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into consent_records (participant_id, consent_type)
  select new.id, t from unnest(array['participacion','uso_imagen','diadema']) t
  on conflict do nothing;
  return new;
end $$;

create trigger participants_pending_consents
after insert on public.participants
for each row execute function public.create_pending_consents();

-- ---------- grupos (por sesión y dinámica; historial conservado) ----------
create table public.group_assignments (
  id              uuid primary key default gen_random_uuid(),
  participant_id  uuid not null references public.participants(id) on delete restrict,
  session_id      uuid not null references public.research_sessions(id) on delete restrict,
  dynamic_id      uuid not null references public.dynamics(id) on delete restrict,
  group_code      text not null check (group_code in ('A','B')),
  is_current      boolean not null default true,
  method          text not null default 'manual' check (method in ('manual','propuesta_aleatoria_estratificada')),
  reason          text,
  replaced_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid default auth.uid() references auth.users(id) on delete set null
);
create unique index group_assignments_current_uq
  on public.group_assignments(participant_id, session_id, dynamic_id) where is_current;
create index group_assignments_lookup_idx on public.group_assignments(session_id, dynamic_id, group_code) where is_current;
create index group_assignments_participant_idx on public.group_assignments(participant_id);

-- ---------- asistencia ----------
create table public.attendance (
  id              uuid primary key default gen_random_uuid(),
  participant_id  uuid not null references public.participants(id) on delete restrict,
  session_id      uuid not null references public.research_sessions(id) on delete restrict,
  status          text not null default 'pendiente' check (status in
                  ('pendiente','presente','ausente','llegada_tardia','retiro_anticipado','cancelada')),
  arrival_at      timestamptz,
  departure_at    timestamptz,
  notes           text check (length(notes) <= 1000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid default auth.uid() references auth.users(id) on delete set null,
  updated_by      uuid references auth.users(id) on delete set null,
  unique (participant_id, session_id),
  check (departure_at is null or arrival_at is null or departure_at >= arrival_at)
);
create index attendance_session_idx on public.attendance(session_id, status);

-- ---------- datos demográficos ----------
create table public.demographic_responses (
  id              uuid primary key default gen_random_uuid(),
  participant_id  uuid not null references public.participants(id) on delete restrict,
  session_id      uuid not null references public.research_sessions(id) on delete restrict,
  dynamic_id      uuid references public.dynamics(id) on delete set null,
  first_name      text check (length(first_name) <= 60),
  age             smallint check (age between 8 and 20),
  grade           smallint check (grade between 1 and 3),
  gender          text check (gender in ('masculino','femenino','no_binario','otra','prefiero_no_responder')),
  group_code      text check (group_code in ('A','B')),
  source          text not null default 'participante' check (source in ('participante','personal')),
  collected_at    timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid default auth.uid() references auth.users(id) on delete set null,
  unique (participant_id, session_id)
);

-- ---------- bitácoras / interacciones ----------
create table public.interactions (
  id                         uuid primary key default gen_random_uuid(),
  client_id                  uuid not null unique,  -- idempotencia: reintentos no duplican
  session_id                 uuid not null references public.research_sessions(id) on delete restrict,
  dynamic_id                 uuid not null references public.dynamics(id) on delete restrict,
  group_code                 text not null check (group_code in ('A','B')),
  occurred_at                timestamptz not null default now(),
  session_block              text check (length(session_block) <= 120),
  topic                      text check (length(topic) <= 200),
  grade                      smallint check (grade between 1 and 3),
  lesson_activity            text check (length(lesson_activity) <= 200),
  interaction_code           text not null references public.interaction_types(code),
  observed_request           text check (length(observed_request) <= 4000),
  staff_response             text check (length(staff_response) <= 4000),
  outcome                    text check (length(outcome) <= 2000),
  duration_seconds           integer check (duration_seconds between 0 and 36000),
  observable_reaction        text check (length(observable_reaction) <= 2000),
  resolution_status          text check (resolution_status in ('resuelto','parcialmente_resuelto','no_resuelto','pendiente')),
  observations               text check (length(observations) <= 4000),
  is_collective              boolean not null default false,
  -- específicos de la bitácora del instructor (Grupo B)
  capsule_number             smallint check (capsule_number between 1 and 20),
  capsule_objective          text check (length(capsule_objective) <= 1000),
  question_raised            text check (length(question_raised) <= 4000),
  explanation_given          text check (length(explanation_given) <= 4000),
  capsule_had_info           text check (capsule_had_info in ('si','no','parcialmente','no_determinado')),
  extra_explanation_needed   boolean,
  extra_explanation_seconds  integer check (extra_explanation_seconds between 0 and 36000),
  extra_content_description  text check (length(extra_content_description) <= 4000),
  possible_protocol_deviation boolean not null default false,
  voided_at                  timestamptz,
  voided_by                  uuid references auth.users(id) on delete set null,
  void_reason                text,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  created_by                 uuid default auth.uid() references auth.users(id) on delete set null,
  updated_by                 uuid references auth.users(id) on delete set null,
  check (voided_at is null or void_reason is not null)
);
create index interactions_session_group_idx on public.interactions(session_id, dynamic_id, group_code, occurred_at desc);
create index interactions_code_idx on public.interactions(interaction_code);

create table public.interaction_participants (
  interaction_id  uuid not null references public.interactions(id) on delete cascade,
  participant_id  uuid not null references public.participants(id) on delete restrict,
  created_at      timestamptz not null default now(),
  primary key (interaction_id, participant_id)
);
create index interaction_participants_participant_idx on public.interaction_participants(participant_id);

-- Marca automática: explicación adicional (EXT) en Grupo A = posible desviación del protocolo.
-- El responsable se fija desde la sesión autenticada (no puede suplantarse).
create or replace function public.interactions_before_write()
returns trigger language plpgsql as $$
begin
  new.possible_protocol_deviation :=
    coalesce((select deviation_in_group_a from public.interaction_types where code = new.interaction_code), false)
    and new.group_code = 'A';
  if tg_op = 'INSERT' and auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  return new;
end $$;
create trigger interactions_before_write before insert or update on public.interactions
for each row execute function public.interactions_before_write();

-- ---------- seguimiento individual (complementa los conteos automáticos) ----------
create table public.participant_followups (
  id               uuid primary key default gen_random_uuid(),
  participant_id   uuid not null references public.participants(id) on delete restrict,
  session_id       uuid not null references public.research_sessions(id) on delete restrict,
  dynamic_id       uuid not null references public.dynamics(id) on delete restrict,
  group_code       text not null check (group_code in ('A','B')),
  last_activity    text check (length(last_activity) <= 300),
  progress_text    text check (length(progress_text) <= 1000),
  progress_source  text not null default 'no_disponible'
                   check (progress_source in ('observacion_manual','pendiente_importacion','no_disponible')),
  data_quality     text check (data_quality in ('suficiente','dato_no_disponible','observacion_insuficiente')),
  observations     text check (length(observations) <= 4000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid default auth.uid() references auth.users(id) on delete set null,
  updated_by       uuid references auth.users(id) on delete set null,
  unique (participant_id, session_id, dynamic_id)
);

-- ---------- incidencias ----------
create table public.incidents (
  id                    uuid primary key default gen_random_uuid(),
  client_id             uuid not null unique,
  session_id            uuid not null references public.research_sessions(id) on delete restrict,
  dynamic_id            uuid references public.dynamics(id) on delete set null,
  started_at            timestamptz not null,
  ended_at              timestamptz,
  group_scope           text not null check (group_scope in ('A','B','AB')),
  incident_type         text not null check (incident_type in
                        ('conectividad','dispositivo','plataforma','interrupcion','desviacion_protocolo','retiro_voluntario','otro')),
  incident_type_other   text check (length(incident_type_other) <= 200),
  affected_activity     text check (length(affected_activity) <= 300),
  description           text not null check (length(btrim(description)) between 3 and 4000),
  actions_taken         text check (length(actions_taken) <= 4000),
  actions_responsible   text check (length(actions_responsible) <= 200),
  time_lost_minutes     numeric(6,1) check (time_lost_minutes >= 0),
  affected_count        integer check (affected_count >= 0),
  altered_condition     text check (altered_condition in ('si','no','no_determinado')),
  status                text not null default 'pendiente' check (status in ('pendiente','resuelto','escalado')),
  followup              text check (length(followup) <= 4000),
  resolution            text check (length(resolution) <= 4000),
  resolved_at           timestamptz,
  voided_at             timestamptz,
  void_reason           text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  created_by            uuid default auth.uid() references auth.users(id) on delete set null,
  updated_by            uuid references auth.users(id) on delete set null,
  check (ended_at is null or ended_at >= started_at),
  check (voided_at is null or void_reason is not null)
);
create index incidents_session_idx on public.incidents(session_id, status);

create or replace function public.incidents_before_write()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' and auth.uid() is not null then new.created_by := auth.uid(); end if;
  if new.status = 'resuelto' and new.resolved_at is null then new.resolved_at := now(); end if;
  if new.status <> 'resuelto' then new.resolved_at := null; end if;
  return new;
end $$;
create trigger incidents_before_write before insert or update on public.incidents
for each row execute function public.incidents_before_write();

create table public.incident_participants (
  incident_id     uuid not null references public.incidents(id) on delete cascade,
  participant_id  uuid not null references public.participants(id) on delete restrict,
  created_at      timestamptz not null default now(),
  primary key (incident_id, participant_id)
);

-- ---------- guiones, protocolos y documentos oficiales ----------
create table public.instrument_documents (
  code        text primary key check (code ~ '^D[0-9]+-[A-Z]{1,3}$'),
  title       text not null,
  group_code  text check (group_code in ('A','B')),
  body        text,
  status      text not null default 'pendiente_transcripcion' check (status in ('pendiente_transcripcion','transcrito')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null
);

create table public.operational_scripts (
  id             uuid primary key default gen_random_uuid(),
  dynamic_id     uuid not null references public.dynamics(id) on delete restrict,
  group_code     text not null check (group_code in ('A','B')),
  sort           smallint not null,
  start_minute   smallint not null check (start_minute >= 0),
  end_minute     smallint not null,
  moment         text not null,
  capsule_number smallint,
  instructions   text,
  text_to_say    text,
  action         text,
  protocol_ref   text,
  source_status  text not null default 'pendiente_transcripcion'
                 check (source_status in ('pendiente_transcripcion','transcrito')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  updated_by     uuid references auth.users(id) on delete set null,
  unique (dynamic_id, group_code, sort),
  check (end_minute > start_minute)
);

create table public.intervention_protocols (
  id          uuid primary key default gen_random_uuid(),
  dynamic_id  uuid not null references public.dynamics(id) on delete restrict,
  group_code  text not null check (group_code in ('A','B','COMUN')),
  sort        smallint not null,
  kind        text not null check (kind in ('permitido','prohibido','registro','regla')),
  title       text not null,
  body        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  unique (dynamic_id, group_code, sort)
);

-- ---------- cuestionarios ----------
create table public.questionnaire_templates (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  dynamic_id  uuid not null references public.dynamics(id) on delete restrict,
  group_code  text not null check (group_code in ('A','B')),
  title       text not null,
  intro       text not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (dynamic_id, group_code)
);

create table public.questionnaire_questions (
  id           uuid primary key default gen_random_uuid(),
  template_id  uuid not null references public.questionnaire_templates(id) on delete restrict,
  number       smallint not null check (number > 0),
  text         text not null,
  qtype        text not null check (qtype in ('likert4','abierta')),
  variable     text not null check (variable ~ '^[a-z0-9_]+$'),
  created_at   timestamptz not null default now(),
  unique (template_id, number),
  unique (template_id, variable)
);

create table public.questionnaire_submissions (
  id              uuid primary key default gen_random_uuid(),
  template_id     uuid not null references public.questionnaire_templates(id) on delete restrict,
  participant_id  uuid not null references public.participants(id) on delete restrict,
  session_id      uuid not null references public.research_sessions(id) on delete restrict,
  group_code      text not null check (group_code in ('A','B')),
  status          text not null default 'borrador' check (status in ('borrador','entregado')),
  capture_mode    text not null default 'digital' check (capture_mode in ('digital','transcripcion_papel')),
  started_at      timestamptz not null default now(),
  submitted_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid default auth.uid() references auth.users(id) on delete set null,
  unique (template_id, participant_id, session_id),
  check ((status = 'entregado') = (submitted_at is not null))
);

create table public.questionnaire_answers (
  id             uuid primary key default gen_random_uuid(),
  submission_id  uuid not null references public.questionnaire_submissions(id) on delete restrict,
  question_id    uuid not null references public.questionnaire_questions(id) on delete restrict,
  value_numeric  smallint check (value_numeric between 1 and 4),   -- NULL = omitida (nunca 0)
  value_text     text check (length(value_text) <= 4000),
  answered_at    timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (submission_id, question_id),
  check (value_numeric is null or value_text is null)
);

-- ---------- resumen de comprensión ----------
create table public.comprehension_summaries (
  id                   uuid primary key default gen_random_uuid(),
  participant_id       uuid not null references public.participants(id) on delete restrict,
  session_id           uuid not null references public.research_sessions(id) on delete restrict,
  dynamic_id           uuid not null references public.dynamics(id) on delete restrict,
  group_code           text check (group_code in ('A','B')),
  topic                text check (length(topic) <= 200),
  grade                smallint check (grade between 1 and 3),
  original_text        text check (length(original_text) <= 20000),
  started_at           timestamptz,
  submitted_at         timestamptz,
  time_spent_seconds   integer generated always as
                       (case when submitted_at is not null and started_at is not null
                             then greatest(0, extract(epoch from (submitted_at - started_at)))::integer end) stored,
  status               text not null default 'borrador' check (status in ('borrador','entregado')),
  capture_mode         text not null default 'digital' check (capture_mode in ('digital','transcripcion_papel')),
  admin_revised_text   text check (length(admin_revised_text) <= 20000),
  admin_revision_note  text check (length(admin_revision_note) <= 1000),
  revised_by           uuid references auth.users(id) on delete set null,
  revised_at           timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  created_by           uuid default auth.uid() references auth.users(id) on delete set null,
  unique (participant_id, session_id, dynamic_id),
  check ((status = 'entregado') = (submitted_at is not null))
);

-- El texto original entregado es inmutable: las modificaciones administrativas van a admin_revised_text.
create or replace function public.protect_original_summary()
returns trigger language plpgsql as $$
begin
  if old.status = 'entregado' and new.original_text is distinct from old.original_text then
    raise exception 'El texto original entregado no puede modificarse. Use la revisión administrativa.'
      using errcode = 'check_violation';
  end if;
  if new.admin_revised_text is distinct from old.admin_revised_text then
    new.revised_by := auth.uid();
    new.revised_at := now();
  end if;
  return new;
end $$;
create trigger comprehension_summaries_protect before update on public.comprehension_summaries
for each row execute function public.protect_original_summary();

-- Las respuestas de un cuestionario entregado no pueden alterarse.
create or replace function public.protect_submitted_answers()
returns trigger language plpgsql as $$
declare v_status text;
begin
  select status into v_status from public.questionnaire_submissions
   where id = coalesce(new.submission_id, old.submission_id);
  if v_status = 'entregado' and tg_op <> 'INSERT' then
    raise exception 'El cuestionario ya fue entregado; sus respuestas no pueden modificarse.'
      using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end $$;
create trigger questionnaire_answers_protect before update or delete on public.questionnaire_answers
for each row execute function public.protect_submitted_answers();

-- ---------- acceso temporal de participantes ----------
create table public.participant_access_tokens (
  id              uuid primary key default gen_random_uuid(),
  token_hash      text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  participant_id  uuid not null references public.participants(id) on delete restrict,
  session_id      uuid not null references public.research_sessions(id) on delete restrict,
  dynamic_id      uuid not null references public.dynamics(id) on delete restrict,
  purposes        text[] not null check (purposes <@ array['demografico','cuestionario','resumen']::text[] and cardinality(purposes) > 0),
  expires_at      timestamptz not null,
  revoked_at      timestamptz,
  last_used_at    timestamptz,
  created_at      timestamptz not null default now(),
  created_by      uuid default auth.uid() references auth.users(id) on delete set null
);
create index participant_access_tokens_participant_idx on public.participant_access_tokens(participant_id, session_id);

-- ---------- auditoría ----------
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  table_name  text not null,
  record_id   text,
  action      text not null check (action in ('INSERT','UPDATE','DELETE')),
  old_data    jsonb,
  new_data    jsonb,
  actor_id    uuid,
  created_at  timestamptz not null default now()
);
create index audit_logs_record_idx on public.audit_logs(table_name, record_id, created_at desc);

create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  v_id  text  := coalesce(v_new->>'id', v_old->>'id', v_new->>'participant_id', v_old->>'participant_id',
                          v_new->>'interaction_id', v_old->>'interaction_id', v_new->>'incident_id', v_old->>'incident_id');
begin
  insert into audit_logs(table_name, record_id, action, old_data, new_data, actor_id)
  values (tg_table_name, v_id, tg_op, v_old, v_new, auth.uid());
  return coalesce(new, old);
end $$;

-- ---------- triggers updated_at y auditoría ----------
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','dynamics','research_sessions','app_settings','participants','participant_identities',
    'consent_records','group_assignments','attendance','demographic_responses','interactions',
    'participant_followups','incidents','instrument_documents','operational_scripts',
    'intervention_protocols','questionnaire_templates','questionnaire_submissions',
    'questionnaire_answers','comprehension_summaries']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
                   t || '_updated_at', t);
  end loop;

  foreach t in array array[
    'profiles','dynamics','research_sessions','app_settings','participants','participant_identities',
    'consent_records','group_assignments','attendance','demographic_responses','interactions',
    'interaction_participants','participant_followups','incidents','incident_participants',
    'instrument_documents','operational_scripts','intervention_protocols','questionnaire_templates',
    'questionnaire_questions','questionnaire_submissions','questionnaire_answers',
    'comprehension_summaries','participant_access_tokens']
  loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_trigger()',
                   t || '_audit', t);
  end loop;
end $$;

-- ---------- vistas ----------
-- Conteos automáticos para el seguimiento individual (respeta RLS del usuario).
create view public.v_followup_counts with (security_invoker = true) as
select
  ip.participant_id,
  i.session_id,
  i.dynamic_id,
  i.group_code,
  count(*)                                                   as total_events,
  count(*) filter (where i.interaction_code = 'CON')         as con_count,
  count(*) filter (where i.interaction_code = 'TEC')         as tec_count,
  count(*) filter (where i.interaction_code = 'NAV')         as nav_count,
  count(*) filter (where i.interaction_code = 'INS')         as ins_count,
  count(*) filter (where i.interaction_code = 'BLO')         as blo_count,
  count(*) filter (where i.interaction_code = 'RET')         as ret_count,
  count(*) filter (where i.interaction_code = 'AUT')         as aut_count,
  count(*) filter (where i.interaction_code = 'EXT' or i.extra_explanation_needed) as ext_count,
  max(i.occurred_at)                                         as last_event_at,
  (array_agg(i.capsule_number order by i.occurred_at desc) filter (where i.capsule_number is not null))[1] as last_capsule,
  (array_agg(i.lesson_activity order by i.occurred_at desc) filter (where i.lesson_activity is not null))[1] as last_activity_logged
from public.interaction_participants ip
join public.interactions i on i.id = ip.interaction_id
where i.voided_at is null
group by ip.participant_id, i.session_id, i.dynamic_id, i.group_code;


-- >>>>>>>>>> 20261130000002_security.sql
-- =====================================================================
-- 0002 · Seguridad: roles, Row Level Security, funciones RPC y permisos
-- Principios:
--   * El rol anónimo NO tiene acceso a ninguna tabla ni función.
--   * Los permisos se aplican en la base de datos (RLS), no solo en la UI.
--   * Los participantes solo acceden mediante la Edge Function
--     participant-portal, que invoca funciones portal_* con service_role.
-- =====================================================================

-- ---------- alta automática de perfil (sin rol = sin acceso) ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name)
  values (new.id, new.email, nullif(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------- funciones auxiliares de autorización ----------
create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and active
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role is not null from profiles where id = auth.uid() and active), false)
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from profiles where id = auth.uid() and active), false)
$$;

-- g: 'A', 'B' o 'AB' (ambos: basta con tener acceso a uno)
create or replace function public.can_access_group(g text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select p.role = 'admin' or exists (
      select 1 from unnest(case when g = 'AB' then array['A','B'] else array[g] end) x(grp)
      where (p.role = 'facilitador_a' and x.grp = 'A')
         or (p.role = 'instructor_b'  and x.grp = 'B')
         or (p.role = 'observador'    and x.grp = any(p.allowed_groups))
    )
    from profiles p where p.id = auth.uid() and p.active and p.role is not null
  ), false)
$$;

-- Personal de campo (no observador) puede tomar asistencia.
create or replace function public.can_take_attendance()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('admin','facilitador_a','instructor_b') from profiles where id = auth.uid() and active), false)
$$;

-- Un participante es visible si el usuario es admin o si el participante
-- tiene una asignación vigente a un grupo autorizado para el usuario.
create or replace function public.participant_visible(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from group_assignments ga
    where ga.participant_id = pid and ga.is_current and public.can_access_group(ga.group_code)
  )
$$;

create or replace function public.server_now()
returns timestamptz language sql stable as $$ select now() $$;

-- ---------- habilitar RLS en todas las tablas ----------
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','dynamics','research_sessions','app_settings','interaction_types','participants',
    'participant_identities','consent_records','group_assignments','attendance','demographic_responses',
    'interactions','interaction_participants','participant_followups','incidents','incident_participants',
    'instrument_documents','operational_scripts','intervention_protocols','questionnaire_templates',
    'questionnaire_questions','questionnaire_submissions','questionnaire_answers',
    'comprehension_summaries','participant_access_tokens','audit_logs']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ---------- políticas ----------
-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff());
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- catálogos: lectura para personal, escritura para administración
do $$
declare t text;
begin
  foreach t in array array['dynamics','research_sessions','app_settings','interaction_types',
                           'instrument_documents','operational_scripts','intervention_protocols',
                           'questionnaire_templates','questionnaire_questions']
  loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_staff())', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_admin())', t || '_admin_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin_update', t);
  end loop;
end $$;

-- participantes e identidades
create policy participants_select on public.participants for select to authenticated
  using (public.participant_visible(id));
create policy participants_admin_insert on public.participants for insert to authenticated
  with check (public.is_admin());
create policy participants_admin_update on public.participants for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy identities_select on public.participant_identities for select to authenticated
  using (public.participant_visible(participant_id));
create policy identities_admin_insert on public.participant_identities for insert to authenticated
  with check (public.is_admin());
create policy identities_admin_update on public.participant_identities for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy consents_select on public.consent_records for select to authenticated
  using (public.participant_visible(participant_id));
create policy consents_admin_insert on public.consent_records for insert to authenticated
  with check (public.is_admin());
create policy consents_admin_update on public.consent_records for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- grupos
create policy assignments_select on public.group_assignments for select to authenticated
  using (public.is_admin() or public.can_access_group(group_code));
create policy assignments_admin_insert on public.group_assignments for insert to authenticated
  with check (public.is_admin());
create policy assignments_admin_update on public.group_assignments for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- asistencia
create policy attendance_select on public.attendance for select to authenticated
  using (public.participant_visible(participant_id));
create policy attendance_insert on public.attendance for insert to authenticated
  with check (public.can_take_attendance() and public.participant_visible(participant_id));
create policy attendance_update on public.attendance for update to authenticated
  using (public.can_take_attendance() and public.participant_visible(participant_id))
  with check (public.can_take_attendance() and public.participant_visible(participant_id));

-- interacciones
create policy interactions_select on public.interactions for select to authenticated
  using (public.can_access_group(group_code));
create policy interactions_insert on public.interactions for insert to authenticated
  with check (public.is_staff() and public.can_access_group(group_code) and voided_at is null);
create policy interactions_update on public.interactions for update to authenticated
  using (public.is_admin() or (created_by = auth.uid() and public.can_access_group(group_code)))
  with check (public.is_admin() or (created_by = auth.uid() and public.can_access_group(group_code)));

create policy interaction_participants_select on public.interaction_participants for select to authenticated
  using (exists (select 1 from public.interactions i where i.id = interaction_id));
create policy interaction_participants_insert on public.interaction_participants for insert to authenticated
  with check (
    public.participant_visible(participant_id) and exists (
      select 1 from public.interactions i
      where i.id = interaction_id and (public.is_admin() or i.created_by = auth.uid())))
;
create policy interaction_participants_delete on public.interaction_participants for delete to authenticated
  using (exists (select 1 from public.interactions i
                 where i.id = interaction_id and (public.is_admin() or i.created_by = auth.uid())));

-- seguimiento
create policy followups_select on public.participant_followups for select to authenticated
  using (public.can_access_group(group_code));
create policy followups_insert on public.participant_followups for insert to authenticated
  with check (public.can_access_group(group_code) and public.participant_visible(participant_id));
create policy followups_update on public.participant_followups for update to authenticated
  using (public.can_access_group(group_code))
  with check (public.can_access_group(group_code) and public.participant_visible(participant_id));

-- incidencias
create policy incidents_select on public.incidents for select to authenticated
  using (public.can_access_group(group_scope));
create policy incidents_insert on public.incidents for insert to authenticated
  with check (public.is_staff() and public.can_access_group(group_scope) and voided_at is null);
create policy incidents_update on public.incidents for update to authenticated
  using (public.can_access_group(group_scope))
  with check (public.can_access_group(group_scope));

create policy incident_participants_select on public.incident_participants for select to authenticated
  using (exists (select 1 from public.incidents i where i.id = incident_id));
create policy incident_participants_insert on public.incident_participants for insert to authenticated
  with check (public.participant_visible(participant_id)
              and exists (select 1 from public.incidents i where i.id = incident_id));
create policy incident_participants_delete on public.incident_participants for delete to authenticated
  using (exists (select 1 from public.incidents i where i.id = incident_id));

-- instrumentos de participantes: lectura para personal autorizado; captura en papel solo administración
create policy demographics_select on public.demographic_responses for select to authenticated
  using (public.participant_visible(participant_id));
create policy demographics_admin_insert on public.demographic_responses for insert to authenticated
  with check (public.is_admin());
create policy demographics_admin_update on public.demographic_responses for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy submissions_select on public.questionnaire_submissions for select to authenticated
  using (public.is_admin() or (public.can_access_group(group_code) and public.participant_visible(participant_id)));
create policy submissions_admin_insert on public.questionnaire_submissions for insert to authenticated
  with check (public.is_admin());
create policy submissions_admin_update on public.questionnaire_submissions for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy answers_select on public.questionnaire_answers for select to authenticated
  using (exists (select 1 from public.questionnaire_submissions s where s.id = submission_id));
create policy answers_admin_insert on public.questionnaire_answers for insert to authenticated
  with check (public.is_admin());
create policy answers_admin_update on public.questionnaire_answers for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy summaries_select on public.comprehension_summaries for select to authenticated
  using (public.participant_visible(participant_id));
create policy summaries_admin_insert on public.comprehension_summaries for insert to authenticated
  with check (public.is_admin());
create policy summaries_admin_update on public.comprehension_summaries for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- tokens: solo se ven metadatos (nunca el código); se emiten/revocan por RPC
create policy tokens_select on public.participant_access_tokens for select to authenticated
  using (public.is_admin() or created_by = auth.uid());

-- auditoría: solo lectura para administración; nadie puede modificarla
create policy audit_admin_select on public.audit_logs for select to authenticated
  using (public.is_admin());

-- ---------- RPC del personal ----------
-- Registro atómico e idempotente de una interacción con uno o varios participantes.
create or replace function public.log_interaction(p jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
  v_client uuid := (p->>'client_id')::uuid;
  v_pid uuid;
begin
  if v_client is null then raise exception 'client_id requerido'; end if;
  if jsonb_typeof(p->'participant_ids') <> 'array' or jsonb_array_length(p->'participant_ids') = 0 then
    raise exception 'Seleccione al menos un participante';
  end if;

  select id into v_id from interactions where client_id = v_client;
  if v_id is not null then return v_id; end if;   -- reintento: ya guardado

  insert into interactions (
    client_id, session_id, dynamic_id, group_code, occurred_at, session_block, topic, grade,
    lesson_activity, interaction_code, observed_request, staff_response, outcome, duration_seconds,
    observable_reaction, resolution_status, observations, is_collective, capsule_number,
    capsule_objective, question_raised, explanation_given, capsule_had_info,
    extra_explanation_needed, extra_explanation_seconds, extra_content_description)
  values (
    v_client, (p->>'session_id')::uuid, (p->>'dynamic_id')::uuid, p->>'group_code',
    coalesce((p->>'occurred_at')::timestamptz, now()), nullif(p->>'session_block',''), nullif(p->>'topic',''),
    (p->>'grade')::smallint, nullif(p->>'lesson_activity',''), p->>'interaction_code',
    nullif(p->>'observed_request',''), nullif(p->>'staff_response',''), nullif(p->>'outcome',''),
    (p->>'duration_seconds')::int, nullif(p->>'observable_reaction',''), nullif(p->>'resolution_status',''),
    nullif(p->>'observations',''), jsonb_array_length(p->'participant_ids') > 1 or coalesce((p->>'is_collective')::boolean, false),
    (p->>'capsule_number')::smallint, nullif(p->>'capsule_objective',''), nullif(p->>'question_raised',''),
    nullif(p->>'explanation_given',''), nullif(p->>'capsule_had_info',''),
    (p->>'extra_explanation_needed')::boolean, (p->>'extra_explanation_seconds')::int,
    nullif(p->>'extra_content_description',''))
  on conflict (client_id) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from interactions where client_id = v_client;
    return v_id;
  end if;

  for v_pid in select (jsonb_array_elements_text(p->'participant_ids'))::uuid loop
    insert into interaction_participants (interaction_id, participant_id) values (v_id, v_pid)
    on conflict do nothing;
  end loop;
  return v_id;
end $$;

-- Alta o edición de incidencia con participantes afectados.
create or replace function public.save_incident(p jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid := (p->>'id')::uuid;
  v_client uuid := (p->>'client_id')::uuid;
  v_pid uuid;
begin
  if v_id is null then
    select id into v_id from incidents where client_id = v_client;
  end if;

  if v_id is null then
    insert into incidents (client_id, session_id, dynamic_id, started_at, ended_at, group_scope, incident_type,
      incident_type_other, affected_activity, description, actions_taken, actions_responsible, time_lost_minutes,
      affected_count, altered_condition, status, followup, resolution)
    values (v_client, (p->>'session_id')::uuid, (p->>'dynamic_id')::uuid, (p->>'started_at')::timestamptz,
      (p->>'ended_at')::timestamptz, p->>'group_scope', p->>'incident_type', nullif(p->>'incident_type_other',''),
      nullif(p->>'affected_activity',''), p->>'description', nullif(p->>'actions_taken',''),
      nullif(p->>'actions_responsible',''), (p->>'time_lost_minutes')::numeric, (p->>'affected_count')::int,
      nullif(p->>'altered_condition',''), coalesce(nullif(p->>'status',''),'pendiente'),
      nullif(p->>'followup',''), nullif(p->>'resolution',''))
    on conflict (client_id) do nothing
    returning id into v_id;
    if v_id is null then
      select id into v_id from incidents where client_id = v_client;
      return v_id;
    end if;
  else
    update incidents set
      started_at = (p->>'started_at')::timestamptz, ended_at = (p->>'ended_at')::timestamptz,
      group_scope = p->>'group_scope', incident_type = p->>'incident_type',
      incident_type_other = nullif(p->>'incident_type_other',''), affected_activity = nullif(p->>'affected_activity',''),
      description = p->>'description', actions_taken = nullif(p->>'actions_taken',''),
      actions_responsible = nullif(p->>'actions_responsible',''), time_lost_minutes = (p->>'time_lost_minutes')::numeric,
      affected_count = (p->>'affected_count')::int, altered_condition = nullif(p->>'altered_condition',''),
      status = coalesce(nullif(p->>'status',''),'pendiente'), followup = nullif(p->>'followup',''),
      resolution = nullif(p->>'resolution','')
    where id = v_id;
    if not found then raise exception 'Incidencia no encontrada o sin permiso'; end if;
    delete from incident_participants where incident_id = v_id
      and participant_id not in (select (jsonb_array_elements_text(coalesce(p->'participant_ids','[]'::jsonb)))::uuid);
  end if;

  for v_pid in select (jsonb_array_elements_text(coalesce(p->'participant_ids','[]'::jsonb)))::uuid loop
    insert into incident_participants (incident_id, participant_id) values (v_id, v_pid) on conflict do nothing;
  end loop;
  return v_id;
end $$;

-- Asignación de grupos por sesión y dinámica conservando el historial.
-- p_items: [{"participant_id": "...", "group_code": "A"|"B"|null}]
create or replace function public.assign_groups(p_session uuid, p_dynamic uuid, p_items jsonb,
                                                p_method text default 'manual', p_reason text default null)
returns integer language plpgsql security invoker set search_path = public as $$
declare
  it jsonb;
  v_pid uuid;
  v_group text;
  v_current text;
  v_changed int := 0;
begin
  if not public.is_admin() then raise exception 'Solo administración puede asignar grupos'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    v_pid := (it->>'participant_id')::uuid;
    v_group := nullif(it->>'group_code','');
    select group_code into v_current from group_assignments
      where participant_id = v_pid and session_id = p_session and dynamic_id = p_dynamic and is_current;
    if v_current is not distinct from v_group then continue; end if;
    update group_assignments set is_current = false, replaced_at = now()
      where participant_id = v_pid and session_id = p_session and dynamic_id = p_dynamic and is_current;
    if v_group is not null then
      insert into group_assignments (participant_id, session_id, dynamic_id, group_code, method, reason)
      values (v_pid, p_session, p_dynamic, v_group, coalesce(p_method,'manual'), p_reason);
    end if;
    v_changed := v_changed + 1;
  end loop;
  return v_changed;
end $$;

-- Cronómetro compartido: la hora de inicio la fija el servidor.
create or replace function public.start_session_timer(p_session uuid, p_dynamic uuid, p_offset_minutes integer default 0)
returns timestamptz language plpgsql security invoker set search_path = public as $$
declare v_start timestamptz := now() - make_interval(mins => greatest(0, coalesce(p_offset_minutes,0)));
begin
  if not public.is_admin() then raise exception 'Solo administración puede iniciar el cronómetro'; end if;
  update research_sessions set timer_started_at = v_start, timer_dynamic_id = p_dynamic, timer_started_by = auth.uid()
   where id = p_session;
  return v_start;
end $$;

create or replace function public.stop_session_timer(p_session uuid)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Solo administración puede detener el cronómetro'; end if;
  update research_sessions set timer_started_at = null where id = p_session;
end $$;

-- ---------- tokens de acceso para participantes ----------
create or replace function public._hash_access_code(p_code text)
returns text language sql immutable as $$
  select encode(sha256(convert_to(upper(regexp_replace(coalesce(p_code,''), '[^A-Za-z0-9]', '', 'g')), 'UTF8')), 'hex')
$$;

-- Código de 12 caracteres (alfabeto sin caracteres ambiguos, ~59 bits) generado con el CSPRNG de PostgreSQL.
create or replace function public._random_access_code()
returns text language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  n constant int := 31;
  out text := '';
  b int;
begin
  while length(out) < 12 loop
    b := get_byte(uuid_send(gen_random_uuid()), 0);
    if b < 248 then  -- 248 = 31*8: evita sesgo de módulo
      out := out || substr(alphabet, (b % n) + 1, 1);
    end if;
  end loop;
  return substr(out,1,4) || '-' || substr(out,5,4) || '-' || substr(out,9,4);
end $$;

create or replace function public.issue_participant_token(
  p_participant uuid, p_session uuid, p_dynamic uuid,
  p_purposes text[] default array['demografico','cuestionario','resumen'],
  p_hours integer default 4)
returns table (token_id uuid, access_code text, expires_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_code text := public._random_access_code();
  v_group text;
  v_id uuid;
  v_exp timestamptz := now() + make_interval(hours => least(greatest(coalesce(p_hours,4),1),48));
begin
  select group_code into v_group from group_assignments
   where participant_id = p_participant and session_id = p_session and dynamic_id = p_dynamic and is_current;
  if not (public.is_admin() or (public.can_take_attendance() and v_group is not null and public.can_access_group(v_group))) then
    raise exception 'Sin autorización para emitir accesos para este participante' using errcode = '42501';
  end if;
  -- un solo acceso vigente por participante/sesión/dinámica
  update participant_access_tokens set revoked_at = now()
   where participant_id = p_participant and session_id = p_session and dynamic_id = p_dynamic
     and revoked_at is null and participant_access_tokens.expires_at > now();
  insert into participant_access_tokens (token_hash, participant_id, session_id, dynamic_id, purposes, expires_at, created_by)
  values (public._hash_access_code(v_code), p_participant, p_session, p_dynamic, p_purposes, v_exp, auth.uid())
  returning id into v_id;
  return query select v_id, v_code, v_exp;
end $$;

create or replace function public.revoke_participant_token(p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update participant_access_tokens set revoked_at = now()
   where id = p_token and revoked_at is null and (public.is_admin() or created_by = auth.uid());
  if not found then raise exception 'Acceso no encontrado o sin permiso' using errcode = '42501'; end if;
end $$;

-- ---------- funciones del portal de participantes (solo service_role) ----------
create or replace function public._portal_token(p_code text)
returns public.participant_access_tokens
language plpgsql security definer set search_path = public as $$
declare t participant_access_tokens;
begin
  select * into t from participant_access_tokens where token_hash = public._hash_access_code(p_code);
  if t.id is null or t.revoked_at is not null or t.expires_at <= now() then
    raise exception 'Código no válido o vencido' using errcode = '28000';
  end if;
  update participant_access_tokens set last_used_at = now() where id = t.id;
  return t;
end $$;

create or replace function public.portal_open(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  t participant_access_tokens := public._portal_token(p_code);
  v_part participants;
  v_group text;
  v_tpl questionnaire_templates;
  v_sub questionnaire_submissions;
  v_dem demographic_responses;
  v_sum comprehension_summaries;
  v_dyn dynamics;
  v_sess research_sessions;
begin
  select * into v_part from participants where id = t.participant_id;
  select * into v_dyn from dynamics where id = t.dynamic_id;
  select * into v_sess from research_sessions where id = t.session_id;
  select group_code into v_group from group_assignments
   where participant_id = t.participant_id and session_id = t.session_id and dynamic_id = t.dynamic_id and is_current;
  select * into v_tpl from questionnaire_templates where dynamic_id = t.dynamic_id and group_code = v_group and active;
  if v_tpl.id is not null then
    select * into v_sub from questionnaire_submissions
     where template_id = v_tpl.id and participant_id = t.participant_id and session_id = t.session_id;
  end if;
  select * into v_dem from demographic_responses where participant_id = t.participant_id and session_id = t.session_id;
  select * into v_sum from comprehension_summaries
   where participant_id = t.participant_id and session_id = t.session_id and dynamic_id = t.dynamic_id;

  return jsonb_build_object(
    'participant_code', v_part.code,
    'session_date', v_sess.session_date,
    'dynamic', jsonb_build_object('number', v_dyn.number, 'name', v_dyn.name, 'topic', v_dyn.topic),
    'group_code', v_group,
    'purposes', to_jsonb(t.purposes),
    'expires_at', t.expires_at,
    'demographic', jsonb_build_object(
       'submitted', v_dem.id is not null,
       'prefill', jsonb_build_object('age', coalesce(v_dem.age, v_part.age), 'grade', coalesce(v_dem.grade, v_part.grade)),
       'gender', v_dem.gender, 'first_name', v_dem.first_name),
    'questionnaire', case when v_tpl.id is null then null else jsonb_build_object(
       'code', v_tpl.code, 'title', v_tpl.title, 'intro', v_tpl.intro,
       'status', coalesce(v_sub.status, 'sin_iniciar'),
       'questions', (select jsonb_agg(jsonb_build_object('id', q.id, 'number', q.number, 'text', q.text, 'qtype', q.qtype) order by q.number)
                       from questionnaire_questions q where q.template_id = v_tpl.id),
       'answers', (select coalesce(jsonb_object_agg(a.question_id, jsonb_build_object('n', a.value_numeric, 't', a.value_text)), '{}'::jsonb)
                     from questionnaire_answers a where a.submission_id = v_sub.id)) end,
    'summary', jsonb_build_object(
       'status', coalesce(v_sum.status, 'sin_iniciar'),
       'text', case when v_sum.status = 'entregado' then null else v_sum.original_text end,
       'started_at', v_sum.started_at,
       'topic', coalesce(v_sum.topic, v_dyn.topic))
  );
end $$;

create or replace function public.portal_save_demographic(p_code text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  t participant_access_tokens := public._portal_token(p_code);
  v_group text;
begin
  if not ('demografico' = any(t.purposes)) then raise exception 'Formulario no habilitado' using errcode = '42501'; end if;
  select group_code into v_group from group_assignments
   where participant_id = t.participant_id and session_id = t.session_id and dynamic_id = t.dynamic_id and is_current;
  insert into demographic_responses (participant_id, session_id, dynamic_id, first_name, age, grade, gender, group_code, source, created_by)
  values (t.participant_id, t.session_id, t.dynamic_id,
          nullif(left(btrim(p_data->>'first_name'), 60), ''), (p_data->>'age')::smallint, (p_data->>'grade')::smallint,
          nullif(p_data->>'gender',''), v_group, 'participante', null)
  on conflict (participant_id, session_id) do nothing;
  if not found then raise exception 'Ya registraste tus datos para esta sesión' using errcode = '23505'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- p_answers: {"<question_id>": {"n": 1-4|null, "t": "texto"|null}}
create or replace function public.portal_save_questionnaire(p_code text, p_answers jsonb, p_submit boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  t participant_access_tokens := public._portal_token(p_code);
  v_group text;
  v_tpl questionnaire_templates;
  v_sub questionnaire_submissions;
  q questionnaire_questions;
  v_n smallint;
  v_t text;
begin
  if not ('cuestionario' = any(t.purposes)) then raise exception 'Cuestionario no habilitado' using errcode = '42501'; end if;
  select group_code into v_group from group_assignments
   where participant_id = t.participant_id and session_id = t.session_id and dynamic_id = t.dynamic_id and is_current;
  select * into v_tpl from questionnaire_templates where dynamic_id = t.dynamic_id and group_code = v_group and active;
  if v_tpl.id is null then raise exception 'No hay cuestionario para tu grupo' using errcode = 'P0002'; end if;

  insert into questionnaire_submissions (template_id, participant_id, session_id, group_code, created_by)
  values (v_tpl.id, t.participant_id, t.session_id, v_group, null)
  on conflict (template_id, participant_id, session_id) do nothing;
  select * into v_sub from questionnaire_submissions
   where template_id = v_tpl.id and participant_id = t.participant_id and session_id = t.session_id
   for update;
  if v_sub.status = 'entregado' then raise exception 'Este cuestionario ya fue entregado' using errcode = '23505'; end if;

  for q in select * from questionnaire_questions where template_id = v_tpl.id loop
    if p_answers ? q.id::text or p_submit then
      v_n := case when q.qtype = 'likert4' then nullif(p_answers->q.id::text->>'n','')::smallint end;
      v_t := case when q.qtype = 'abierta' then nullif(btrim(left(p_answers->q.id::text->>'t', 4000)), '') end;
      insert into questionnaire_answers (submission_id, question_id, value_numeric, value_text)
      values (v_sub.id, q.id, v_n, v_t)
      on conflict (submission_id, question_id)
      do update set value_numeric = excluded.value_numeric, value_text = excluded.value_text, answered_at = now();
    end if;
  end loop;

  if p_submit then
    update questionnaire_submissions set status = 'entregado', submitted_at = now() where id = v_sub.id;
  end if;
  return jsonb_build_object('ok', true, 'status', case when p_submit then 'entregado' else 'borrador' end);
end $$;

create or replace function public.portal_save_summary(p_code text, p_text text, p_submit boolean, p_started_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  t participant_access_tokens := public._portal_token(p_code);
  v_group text;
  v_part participants;
  v_dyn dynamics;
  v_sum comprehension_summaries;
begin
  if not ('resumen' = any(t.purposes)) then raise exception 'Resumen no habilitado' using errcode = '42501'; end if;
  select * into v_part from participants where id = t.participant_id;
  select * into v_dyn from dynamics where id = t.dynamic_id;
  select group_code into v_group from group_assignments
   where participant_id = t.participant_id and session_id = t.session_id and dynamic_id = t.dynamic_id and is_current;

  insert into comprehension_summaries (participant_id, session_id, dynamic_id, group_code, topic, grade, started_at, created_by)
  values (t.participant_id, t.session_id, t.dynamic_id, v_group, v_dyn.topic, v_part.grade,
          least(coalesce(p_started_at, now()), now()), null)
  on conflict (participant_id, session_id, dynamic_id) do nothing;
  select * into v_sum from comprehension_summaries
   where participant_id = t.participant_id and session_id = t.session_id and dynamic_id = t.dynamic_id for update;
  if v_sum.status = 'entregado' then raise exception 'Tu resumen ya fue entregado' using errcode = '23505'; end if;

  update comprehension_summaries
     set original_text = left(p_text, 20000),
         status = case when p_submit then 'entregado' else 'borrador' end,
         submitted_at = case when p_submit then now() else null end
   where id = v_sum.id;
  return jsonb_build_object('ok', true, 'status', case when p_submit then 'entregado' else 'borrador' end);
end $$;

-- ---------- permisos de ejecución ----------
-- Supabase concede por defecto privilegios amplios a anon/authenticated: se retiran a anon.
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from public, anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from public, anon;

grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on public.v_followup_counts to authenticated;
-- La auditoría es inmutable incluso para usuarios autenticados.
revoke insert, update, delete on public.audit_logs from authenticated;
-- No se permite borrar registros de investigación desde el cliente (se anulan).
revoke delete on public.participants, public.participant_identities, public.attendance, public.interactions,
                 public.incidents, public.group_assignments, public.questionnaire_submissions,
                 public.questionnaire_answers, public.comprehension_summaries, public.demographic_responses,
                 public.consent_records, public.participant_followups, public.participant_access_tokens
  from authenticated;
-- Los tokens solo se crean/revocan mediante RPC.
revoke insert, update on public.participant_access_tokens from authenticated;

grant execute on function
  public.my_role(), public.is_staff(), public.is_admin(), public.can_access_group(text),
  public.can_take_attendance(), public.participant_visible(uuid), public.server_now(),
  public.log_interaction(jsonb), public.save_incident(jsonb),
  public.assign_groups(uuid, uuid, jsonb, text, text),
  public.start_session_timer(uuid, uuid, integer), public.stop_session_timer(uuid),
  public.issue_participant_token(uuid, uuid, uuid, text[], integer),
  public.revoke_participant_token(uuid)
to authenticated;

grant execute on function
  public.portal_open(text), public.portal_save_demographic(text, jsonb),
  public.portal_save_questionnaire(text, jsonb, boolean),
  public.portal_save_summary(text, text, boolean, timestamptz)
to service_role;

-- ---------- tiempo real (asistencia, cronómetro, bitácoras, incidencias) ----------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.attendance, public.research_sessions, public.app_settings, public.interactions, public.incidents,
      public.group_assignments;
  end if;
end $$;


-- >>>>>>>>>> 20261130000003_seed_catalogs.sql
-- =====================================================================
-- 0003 · Datos iniciales NO personales: catálogos, cronograma, protocolos
-- y preguntas oficiales. No contiene datos de participantes.
--
-- IMPORTANTE: los textos completos de los guiones (D1-GA, D1-GB) y de los
-- protocolos (D1-PA, D1-PB) deben transcribirse desde el PDF oficial en
-- Configuración → Instrumentos. Aquí solo se precarga la estructura que
-- está definida en la especificación del proyecto; no se inventa contenido.
-- =====================================================================

insert into public.dynamics (number, name, description, group_a_condition, group_b_condition, status) values
  (1, 'Dinámica 1', null, 'Módulo PBL autónomo sin instructor', 'Microaprendizaje con instructor de acompañamiento', 'configurada'),
  (2, 'Dinámica 2', null, null, null, 'pendiente_configuracion'),
  (3, 'Dinámica 3', null, null, null, 'pendiente_configuracion')
on conflict (number) do nothing;

insert into public.research_sessions (session_date, label) values
  ('2026-11-30', 'Jornada · día 1'),
  ('2026-12-01', 'Jornada · día 2'),
  ('2026-12-02', 'Jornada · día 3')
on conflict (session_date) do nothing;

insert into public.app_settings (id, active_session_id, active_dynamic_id)
select true,
       (select id from public.research_sessions where session_date = '2026-11-30'),
       (select id from public.dynamics where number = 1)
on conflict (id) do nothing;

insert into public.interaction_types (code, label, sort, deviation_in_group_a) values
  ('CON', 'Duda conceptual', 1, false),
  ('TEC', 'Problema técnico', 2, false),
  ('NAV', 'Problema de navegación', 3, false),
  ('INS', 'Duda sobre instrucciones', 4, false),
  ('BLO', 'Bloqueo', 5, false),
  ('RET', 'Abandono de actividad', 6, false),
  ('AUT', 'Resolución autónoma', 7, false),
  ('EXT', 'Explicación adicional', 8, true)
on conflict (code) do nothing;

insert into public.instrument_documents (code, title, group_code) values
  ('D1-BA', 'Bitácora del facilitador — Grupo A', 'A'),
  ('D1-BB', 'Bitácora del instructor — Grupo B', 'B'),
  ('D1-SA', 'Seguimiento individual — Grupo A', 'A'),
  ('D1-SB', 'Seguimiento individual — Grupo B', 'B'),
  ('D1-GA', 'Guion operativo — Grupo A', 'A'),
  ('D1-GB', 'Guion operativo — Grupo B', 'B'),
  ('D1-PA', 'Protocolo de intervención — Grupo A', 'A'),
  ('D1-PB', 'Protocolo de intervención — Grupo B', 'B'),
  ('D1-I',  'Registro de incidencias', null),
  ('D1-EA', 'Cuestionario de salida — Grupo A', 'A'),
  ('D1-EB', 'Cuestionario de salida — Grupo B', 'B')
on conflict (code) do nothing;

-- Cronograma de 120 minutos (estructura definida en la especificación)
with d as (select id from public.dynamics where number = 1)
insert into public.operational_scripts (dynamic_id, group_code, sort, start_minute, end_minute, moment, capsule_number, protocol_ref)
select d.id, v.g, v.sort, v.s, v.e, v.moment, v.cap, v.proto
from d, (values
  ('A', 1,   0,   5, 'Bienvenida',                      null::smallint, 'D1-PA'),
  ('A', 2,   5,  10, 'Inicio del módulo',               null, 'D1-PA'),
  ('A', 3,  10,  50, 'Primer bloque de aprendizaje',    null, 'D1-PA'),
  ('A', 4,  50,  60, 'Descanso',                        null, 'D1-PA'),
  ('A', 5,  60,  95, 'Segundo bloque de aprendizaje',   null, 'D1-PA'),
  ('A', 6,  95, 100, 'Resumen de comprensión',          null, 'D1-PA'),
  ('A', 7, 100, 110, 'Discusión de experiencia',        null, 'D1-PA'),
  ('A', 8, 110, 120, 'Encuesta de salida',              null, 'D1-PA'),
  ('B', 1,   0,   5, 'Bienvenida',                      null, 'D1-PB'),
  ('B', 2,   5,  10, 'Introducción',                    null, 'D1-PB'),
  ('B', 3,  10,  20, 'Primer bloque · Cápsula 1',       1,    'D1-PB'),
  ('B', 4,  20,  30, 'Primer bloque · Cápsula 2',       2,    'D1-PB'),
  ('B', 5,  30,  40, 'Primer bloque · Cápsula 3',       3,    'D1-PB'),
  ('B', 6,  40,  50, 'Primer bloque · Cápsula 4',       4,    'D1-PB'),
  ('B', 7,  50,  60, 'Descanso',                        null, 'D1-PB'),
  ('B', 8,  60,  70, 'Segundo bloque · Cápsula 5',      5,    'D1-PB'),
  ('B', 9,  70,  80, 'Segundo bloque · Cápsula 6',      6,    'D1-PB'),
  ('B',10,  80,  90, 'Segundo bloque · Cápsula 7',      7,    'D1-PB'),
  ('B',11,  90,  95, 'Cierre de actividades',           null, 'D1-PB'),
  ('B',12,  95, 100, 'Resumen de comprensión',          null, 'D1-PB'),
  ('B',13, 100, 110, 'Discusión de experiencia',        null, 'D1-PB'),
  ('B',14, 110, 120, 'Encuesta de salida',              null, 'D1-PB')
) as v(g, sort, s, e, moment, cap, proto)
on conflict (dynamic_id, group_code, sort) do nothing;

-- Tarjetas de consulta rápida (enunciados de la especificación; el texto completo va en D1-PA / D1-PB)
with d as (select id from public.dynamics where number = 1)
insert into public.intervention_protocols (dynamic_id, group_code, sort, kind, title)
select d.id, v.g, v.sort, v.kind, v.title
from d, (values
  ('A', 1, 'permitido', 'Intervención exclusivamente técnica'),
  ('A', 2, 'regla',     'Respuesta neutral ante dudas conceptuales'),
  ('A', 3, 'registro',  'Registro de bloqueos'),
  ('A', 4, 'registro',  'Registro de abandono'),
  ('A', 5, 'prohibido', 'Prohibición de dar pistas científicas'),
  ('B', 1, 'regla',     'Presentación de objetivos'),
  ('B', 2, 'permitido', 'Resolución de dudas conceptuales'),
  ('B', 3, 'permitido', 'Acompañamiento académico'),
  ('B', 4, 'registro',  'Registro de explicaciones adicionales'),
  ('B', 5, 'prohibido', 'Prohibición de completar actividades por el estudiante'),
  ('COMUN', 1, 'prohibido', 'No utilizar recursos externos'),
  ('COMUN', 2, 'prohibido', 'No emitir juicios sobre el desempeño'),
  ('COMUN', 3, 'prohibido', 'No compartir respuestas entre grupos'),
  ('COMUN', 4, 'regla',     'Mantener tiempos equivalentes'),
  ('COMUN', 5, 'regla',     'Priorizar el bienestar del participante'),
  ('COMUN', 6, 'regla',     'Respetar los retiros voluntarios'),
  ('COMUN', 7, 'prohibido', 'No realizar grabaciones sin autorización')
) as v(g, sort, kind, title)
on conflict (dynamic_id, group_code, sort) do nothing;

-- Cuestionarios de salida D1-EA / D1-EB (preguntas oficiales, sin cambios)
with d as (select id from public.dynamics where number = 1)
insert into public.questionnaire_templates (code, dynamic_id, group_code, title, intro)
select v.code, d.id, v.g, v.title,
       'Queremos conocer tu experiencia. No es un examen. No hay respuestas correctas o incorrectas. Puedes dejar sin responder cualquier pregunta.'
from d, (values ('D1-EA','A','Cuestionario de salida — Grupo A'),
                ('D1-EB','B','Cuestionario de salida — Grupo B')) as v(code, g, title)
on conflict (code) do nothing;

insert into public.questionnaire_questions (template_id, number, text, qtype, variable)
select t.id, q.number, q.text, q.qtype, q.variable
from public.questionnaire_templates t
join (values
  (1, 'El contenido de la lección fue claro y fácil de entender.', 'likert4', 'q1_contenido_claro'),
  (2, 'Las actividades o el proyecto de la plataforma me ayudaron a comprender el tema.', 'likert4', 'q2_actividades_comprension'),
  (3, 'La plataforma me resultó intuitiva y fácil de utilizar.', 'likert4', 'q3_plataforma_intuitiva'),
  (4, 'Sentí que podía avanzar a mi propio ritmo.', 'likert4', 'q4_ritmo_propio'),
  (6, '¿Qué fue lo más difícil de entender del tema y por qué?', 'abierta', 'q6_mas_dificil'),
  (7, '¿En qué momento sentiste que necesitabas más ayuda de la que tenías disponible?', 'abierta', 'q7_necesidad_ayuda')
) as q(number, text, qtype, variable) on true
where t.code in ('D1-EA','D1-EB')
on conflict (template_id, number) do nothing;

insert into public.questionnaire_questions (template_id, number, text, qtype, variable)
select t.id, 5, v.text, 'likert4', v.variable
from public.questionnaire_templates t
join (values ('D1-EA', 'Pude resolver el módulo sin la ayuda de un instructor.', 'q5a_sin_instructor'),
             ('D1-EB', 'El acompañamiento del instructor me ayudó a comprender el tema.', 'q5b_acompanamiento_instructor')
     ) as v(code, text, variable) on v.code = t.code
on conflict (template_id, number) do nothing;


-- >>>>>>>>>> 20261130000004_harden_functions.sql
-- =====================================================================
-- 0004 · Endurecimiento de funciones (hallazgos del Security Advisor)
-- * Supabase concede EXECUTE por defecto a `authenticated` en funciones nuevas:
--   se retira de todas las funciones propias y se vuelve a conceder solo lo necesario.
--   Las funciones portal_* quedan exclusivas de service_role (Edge Function).
-- * search_path fijo en todas las funciones.
-- =====================================================================

revoke execute on function
  public._portal_token(text), public.portal_open(text), public.portal_save_demographic(text, jsonb),
  public.portal_save_questionnaire(text, jsonb, boolean), public.portal_save_summary(text, text, boolean, timestamptz),
  public._hash_access_code(text), public._random_access_code(),
  public.audit_trigger(), public.create_pending_consents(), public.handle_new_user(),
  public.set_updated_at(), public.interactions_before_write(), public.incidents_before_write(),
  public.protect_original_summary(), public.protect_submitted_answers()
from public, anon, authenticated;

alter default privileges in schema public revoke execute on functions from authenticated;

-- Concesiones explícitas (helpers de RLS y RPC del personal)
grant execute on function
  public.my_role(), public.is_staff(), public.is_admin(), public.can_access_group(text),
  public.can_take_attendance(), public.participant_visible(uuid), public.server_now(),
  public.log_interaction(jsonb), public.save_incident(jsonb),
  public.assign_groups(uuid, uuid, jsonb, text, text),
  public.start_session_timer(uuid, uuid, integer), public.stop_session_timer(uuid),
  public.issue_participant_token(uuid, uuid, uuid, text[], integer),
  public.revoke_participant_token(uuid)
to authenticated;

grant execute on function
  public.portal_open(text), public.portal_save_demographic(text, jsonb),
  public.portal_save_questionnaire(text, jsonb, boolean),
  public.portal_save_summary(text, text, boolean, timestamptz)
to service_role;

alter function public.set_updated_at()              set search_path = public;
alter function public.interactions_before_write()   set search_path = public;
alter function public.incidents_before_write()      set search_path = public;
alter function public.protect_original_summary()    set search_path = public;
alter function public.protect_submitted_answers()   set search_path = public;
alter function public._hash_access_code(text)       set search_path = public;
alter function public._random_access_code()         set search_path = public;
alter function public.server_now()                  set search_path = public;

commit;
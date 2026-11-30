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

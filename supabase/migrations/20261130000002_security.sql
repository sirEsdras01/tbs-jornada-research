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

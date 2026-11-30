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

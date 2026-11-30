import { supabase } from '../lib/supabase';
import { CONSENT_STATUS, CONSENT_TYPES } from '../lib/constants';
import type { Attendance, GroupAssignment, GroupCode, Participant } from '../types/db';

export interface RosterEntry {
  p: Participant;
  name: string;
  group: GroupCode | null;
  attendance: Attendance | null;
  consentWarnings: string[];
}

export function consentWarnings(p: Participant): string[] {
  const out: string[] = [];
  for (const c of p.consent_records ?? []) {
    if (c.status === 'autorizado' || c.status === 'no_aplica') continue;
    out.push(`${CONSENT_TYPES[c.consent_type]}: ${CONSENT_STATUS[c.status].toLowerCase()}`);
  }
  return out;
}

export async function fetchParticipants(): Promise<Participant[]> {
  const { data, error } = await supabase
    .from('participants')
    .select('*, participant_identities(full_name), consent_records(*)')
    .order('code');
  if (error) throw error;
  return (data ?? []) as Participant[];
}

export async function fetchAssignments(sessionId: string, dynamicId: string): Promise<GroupAssignment[]> {
  const { data, error } = await supabase
    .from('group_assignments')
    .select('*')
    .eq('session_id', sessionId)
    .eq('dynamic_id', dynamicId)
    .eq('is_current', true);
  if (error) throw error;
  return (data ?? []) as GroupAssignment[];
}

/** Participantes visibles + grupo vigente + asistencia de la sesión seleccionada. */
export async function fetchRoster(sessionId: string | null, dynamicId: string | null): Promise<RosterEntry[]> {
  const [participants, assignments, attendance] = await Promise.all([
    fetchParticipants(),
    sessionId && dynamicId ? fetchAssignments(sessionId, dynamicId) : Promise.resolve([]),
    sessionId
      ? supabase.from('attendance').select('*').eq('session_id', sessionId).then(({ data, error }) => {
          if (error) throw error;
          return (data ?? []) as Attendance[];
        })
      : Promise.resolve([] as Attendance[]),
  ]);
  const g = new Map(assignments.map((a) => [a.participant_id, a.group_code]));
  const at = new Map(attendance.map((a) => [a.participant_id, a]));
  return participants.map((p) => ({
    p,
    name: p.participant_identities?.full_name ?? '(sin nombre)',
    group: g.get(p.id) ?? null,
    attendance: at.get(p.id) ?? null,
    consentWarnings: consentWarnings(p),
  }));
}

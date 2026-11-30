import { supabase } from '../lib/supabase';
import type {
  Attendance, ComprehensionSummary, DemographicResponse, Dynamic, Followup, FollowupCounts, GroupAssignment, Incident,
  Interaction, Participant, Profile, QuestionnaireSubmission, QuestionnaireTemplate, ResearchSession,
} from '../types/db';
import { sanitizeRows, type Row } from '../utils/csv';
import type { ExportData } from '../utils/exportBuild';

export interface ExportFilters {
  sessionId: string | null; // null = todas las fechas
  dynamicId: string | null;
  group: 'A' | 'B' | null;
  participantId: string | null;
}

async function all<T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as T[];
}

/** Descarga todo lo que el usuario puede ver (RLS) y aplica los filtros seleccionados. */
export async function fetchExportData(f: ExportFilters, base: { sessions: ResearchSession[]; dynamics: Dynamic[]; staff: Profile[] }): Promise<ExportData> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bySession = (q: any) => (f.sessionId ? q.eq('session_id', f.sessionId) : q);
  const [participants, attendance, assignments, demographics, interactions, followups, followupCounts, incidents, templates, submissions, summaries] = await Promise.all([
    all<Participant>(supabase.from('participants').select('*, participant_identities(full_name), consent_records(*)').order('code')),
    all<Attendance>(bySession(supabase.from('attendance').select('*'))),
    all<GroupAssignment>(bySession(supabase.from('group_assignments').select('*').order('created_at'))),
    all<DemographicResponse>(bySession(supabase.from('demographic_responses').select('*'))),
    all<Interaction>(bySession(supabase.from('interactions').select('*, interaction_participants(participant_id)').order('occurred_at'))),
    all<Followup>(bySession(supabase.from('participant_followups').select('*'))),
    all<FollowupCounts>(bySession(supabase.from('v_followup_counts').select('*'))),
    all<Incident>(bySession(supabase.from('incidents').select('*, incident_participants(participant_id)').order('started_at'))),
    all<QuestionnaireTemplate>(supabase.from('questionnaire_templates').select('*, questionnaire_questions(*)')),
    all<QuestionnaireSubmission>(bySession(supabase.from('questionnaire_submissions').select('*, questionnaire_answers(*)'))),
    all<ComprehensionSummary>(bySession(supabase.from('comprehension_summaries').select('*'))),
  ]);

  const dyn = <T extends { dynamic_id?: string | null }>(rows: T[]) => (f.dynamicId ? rows.filter((r) => !('dynamic_id' in r) || r.dynamic_id == null || r.dynamic_id === f.dynamicId) : rows);
  const grp = <T,>(rows: T[], get: (r: T) => string | null | undefined) => (f.group ? rows.filter((r) => { const g = get(r); return g === f.group || g === 'AB'; }) : rows);
  const pid = f.participantId;
  const templatesById = new Map(templates.map((t) => [t.id, t]));

  // Participantes del grupo filtrado (según asignaciones en el alcance)
  let allowedP: Set<string> | null = null;
  if (f.group) {
    allowedP = new Set(assignments.filter((a) => a.group_code === f.group && (!f.dynamicId || a.dynamic_id === f.dynamicId)).map((a) => a.participant_id));
  }
  if (pid) allowedP = new Set([pid]);
  const byP = <T extends { participant_id: string }>(rows: T[]) => (allowedP ? rows.filter((r) => allowedP!.has(r.participant_id)) : rows);

  return {
    participants: allowedP ? participants.filter((p) => allowedP!.has(p.id)) : participants,
    sessions: base.sessions,
    dynamics: base.dynamics,
    profiles: base.staff,
    attendance: byP(attendance),
    assignments: byP(grp(dyn(assignments), (a) => a.group_code)),
    demographics: byP(grp(dyn(demographics), (d) => d.group_code)),
    interactions: grp(dyn(interactions), (i) => i.group_code).filter((i) => !pid || i.interaction_participants?.some((x) => x.participant_id === pid)),
    followups: byP(grp(dyn(followups), (x) => x.group_code)),
    followupCounts: byP(grp(dyn(followupCounts), (x) => x.group_code)),
    incidents: grp(dyn(incidents), (i) => i.group_scope).filter((i) => !pid || i.incident_participants?.some((x) => x.participant_id === pid)),
    templates,
    submissions: byP(grp(submissions, (s) => s.group_code)).filter((s) => !f.dynamicId || templatesById.get(s.template_id)?.dynamic_id === f.dynamicId),
    summaries: byP(grp(dyn(summaries), (s) => s.group_code)),
  };
}

/** Escribe un XLSX con una pestaña por hoja; protege contra inyección de fórmulas. */
export async function writeWorkbook(sheets: Record<string, Row[]>, filename: string) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    const safe = sanitizeRows(rows);
    const ws = safe.length ? XLSX.utils.json_to_sheet(safe) : XLSX.utils.aoa_to_sheet([['(sin registros)']]);
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename, { compression: true });
}

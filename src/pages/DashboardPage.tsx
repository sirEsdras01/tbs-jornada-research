import { Link } from 'react-router-dom';
import { AlertTriangle, ClipboardCheck, Download, ListChecks, Plus, ScrollText, Users } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { useAuth } from '../hooks/useAuth';
import { useAsync } from '../hooks/useAsync';
import { useRealtime } from '../hooks/useRealtime';
import { useQuickInteraction } from '../components/QuickInteraction';
import { Badge, Card, GroupBadge, Notice, PageHeader, Spinner, Stat } from '../components/ui';
import { supabase } from '../lib/supabase';
import { ABSENT_STATUSES, ATTENDANCE_STATUS, INCIDENT_TYPES, PRESENT_STATUSES } from '../lib/constants';
import { fetchRoster } from '../services/roster';
import type { Incident, Interaction } from '../types/db';
import { fmtDate, fmtTime } from '../utils/time';

export default function DashboardPage() {
  const { sessionId, dynamicId, session, dynamic, staffName } = useApp();
  const { profile, canTakeAttendance, groups } = useAuth();
  const { openInteraction, lastSavedAt } = useQuickInteraction();

  const { data, loading, error, reload } = useAsync(async () => {
    if (!sessionId || !dynamicId) return null;
    const [roster, inter, inc, subs, sums] = await Promise.all([
      fetchRoster(sessionId, dynamicId),
      supabase.from('interactions').select('id, interaction_code, group_code, occurred_at, created_by, is_collective, possible_protocol_deviation, interaction_participants(participant_id)')
        .eq('session_id', sessionId).is('voided_at', null).order('occurred_at', { ascending: false }),
      supabase.from('incidents').select('id, status, incident_type, group_scope, started_at, created_by, description').eq('session_id', sessionId).is('voided_at', null).order('started_at', { ascending: false }),
      supabase.from('questionnaire_submissions').select('id, status').eq('session_id', sessionId),
      supabase.from('comprehension_summaries').select('id, status').eq('session_id', sessionId).eq('dynamic_id', dynamicId),
    ]);
    for (const r of [inter, inc, subs, sums]) if (r.error) throw r.error;
    return {
      roster,
      interactions: (inter.data ?? []) as unknown as Interaction[],
      incidents: (inc.data ?? []) as Incident[],
      submissions: (subs.data ?? []) as { status: string }[],
      summaries: (sums.data ?? []) as { status: string }[],
    };
  }, [sessionId, dynamicId, lastSavedAt]);

  useRealtime(['attendance', 'interactions', 'incidents', 'group_assignments'], () => reload(true));

  if (loading && !data) return <Spinner />;
  if (error) return <Notice tone="error">{error}</Notice>;
  if (!data) return <Notice tone="warn">Selecciona una sesión y una dinámica.</Notice>;

  const { roster, interactions, incidents, submissions, summaries } = data;
  const st = (s: string[]) => roster.filter((r) => r.attendance && s.includes(r.attendance.status)).length;
  const present = st(PRESENT_STATUSES);
  const absent = st(ABSENT_STATUSES);
  const pending = roster.length - present - absent;
  const codes = (c: string) => interactions.filter((i) => i.interaction_code === c).length;
  const openIncidents = incidents.filter((i) => i.status !== 'resuelto').length;
  const consentIssues = roster.filter((r) => r.consentWarnings.length).length;
  const codeOf = (id: string) => roster.find((r) => r.p.id === id)?.p.code ?? '?';

  const recent = [
    ...interactions.slice(0, 12).map((i) => ({
      at: i.occurred_at,
      node: (
        <span>
          <Badge tone={i.group_code === 'A' ? 'blue' : 'green'}>{i.interaction_code}</Badge>{' '}
          {(i.interaction_participants ?? []).map((p) => codeOf(p.participant_id)).join(', ')}
          {i.is_collective && <span className="text-neutral-500"> · colectiva</span>}
          {i.possible_protocol_deviation && <Badge tone="amber" className="ml-1">posible desviación</Badge>}
          <span className="text-neutral-500"> · {staffName(i.created_by)}</span>
        </span>
      ),
    })),
    ...incidents.slice(0, 6).map((i) => ({
      at: i.started_at,
      node: (
        <span>
          <Badge tone={i.status === 'resuelto' ? 'neutral' : 'red'}>Incidencia</Badge> {INCIDENT_TYPES[i.incident_type]} · <GroupBadge group={i.group_scope} />
          <span className="text-neutral-500"> · {staffName(i.created_by)}</span>
        </span>
      ),
    })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12);

  const quick = [
    canTakeAttendance && { to: '/asistencia', label: 'Tomar asistencia', icon: ClipboardCheck },
    { to: '/incidencias?nueva=1', label: 'Nueva incidencia', icon: AlertTriangle },
    { to: '/guiones', label: 'Consultar guion', icon: ScrollText },
    { to: '/participantes', label: 'Ver participantes', icon: Users },
    { to: '/cuestionarios', label: 'Aplicar cuestionario', icon: ListChecks },
    { to: '/exportaciones', label: 'Exportar datos', icon: Download },
  ].filter(Boolean) as { to: string; label: string; icon: typeof Users }[];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Hola, ${profile?.full_name?.split(' ')[0] ?? ''}`.trim()}
        subtitle={<>{session ? fmtDate(session.session_date) : 'Sin sesión'} · Dinámica {dynamic?.number ?? '—'}{dynamic?.topic ? ` · ${dynamic.topic}` : ''}</>}
      />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        <button type="button" disabled={!groups.length} onClick={() => openInteraction()} className="col-span-2 flex min-h-16 items-center justify-center gap-2 rounded-xl bg-neutral-900 px-4 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-40 sm:col-span-4 lg:col-span-2">
          <Plus className="h-5 w-5" /> Nueva interacción
        </button>
        {quick.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} className="flex min-h-16 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 text-sm font-medium hover:bg-neutral-50">
            <Icon className="h-4 w-4 text-neutral-500" /> {label}
          </Link>
        ))}
      </div>

      {consentIssues > 0 && (
        <Notice tone="warn">
          {consentIssues} participante(s) tienen autorizaciones pendientes o no otorgadas. <Link to="/participantes?f=consent" className="underline">Revisar</Link>
        </Notice>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Inscritos" value={roster.length} />
        <Stat label="Presentes" value={present} tone="green" />
        <Stat label="Ausentes" value={absent} tone={absent ? 'red' : undefined} />
        <Stat label="Pendientes de registrar" value={pending} tone={pending ? 'amber' : undefined} />
        <Stat label="Grupo A" value={roster.filter((r) => r.group === 'A').length} tone="blue" />
        <Stat label="Grupo B" value={roster.filter((r) => r.group === 'B').length} tone="green" />
        <Stat label="Interacciones" value={interactions.length} hint="eventos registrados" />
        <Stat label="Dudas conceptuales" value={codes('CON')} />
        <Stat label="Problemas técnicos" value={codes('TEC')} />
        <Stat label="Incidencias abiertas" value={openIncidents} tone={openIncidents ? 'red' : undefined} />
        <Stat label="Cuestionarios completados" value={submissions.filter((s) => s.status === 'entregado').length} />
        <Stat label="Resúmenes entregados" value={summaries.filter((s) => s.status === 'entregado').length} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Actividad reciente">
          {recent.length ? (
            <ul className="divide-y divide-neutral-100">
              {recent.map((r, i) => (
                <li key={i} className="flex gap-3 py-2 text-sm">
                  <span className="w-12 shrink-0 tabular-nums text-neutral-500">{fmtTime(r.at)}</span>
                  <span className="min-w-0">{r.node}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-neutral-500">Aún no hay actividad registrada en esta sesión.</p>}
        </Card>
        <Card title="Asistencia de la sesión" actions={canTakeAttendance && <Link to="/asistencia" className="text-sm underline">Abrir</Link>}>
          <ul className="divide-y divide-neutral-100">
            {roster.slice(0, 20).map((r) => (
              <li key={r.p.id} className="flex items-center gap-2 py-1.5 text-sm">
                <span className="w-12 font-mono text-xs text-neutral-500">{r.p.code}</span>
                <span className="min-w-0 flex-1 truncate">{r.name}</span>
                <GroupBadge group={r.group} />
                <Badge tone={r.attendance && PRESENT_STATUSES.includes(r.attendance.status) ? 'green' : r.attendance && ABSENT_STATUSES.includes(r.attendance.status) ? 'red' : 'neutral'}>
                  {ATTENDANCE_STATUS[r.attendance?.status ?? 'pendiente']}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

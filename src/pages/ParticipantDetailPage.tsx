import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { useAuth } from '../hooks/useAuth';
import { useAsync } from '../hooks/useAsync';
import { Badge, Button, Card, GroupBadge, Notice, PageHeader, Spinner } from '../components/ui';
import { supabase } from '../lib/supabase';
import {
  ATTENDANCE_STATUS, CONSENT_STATUS, CONSENT_TYPES, FOLLOWUP_QUALITY, GENDER_OPTIONS, INCIDENT_STATUS, INCIDENT_TYPES,
  LIKERT, PROGRESS_SOURCE, RESOLUTION_STATUS, gradeLabel,
} from '../lib/constants';
import type {
  Attendance, ComprehensionSummary, DemographicResponse, Followup, GroupAssignment, Incident, Interaction, Participant,
  QuestionnaireSubmission, QuestionnaireTemplate,
} from '../types/db';
import { fmtDate, fmtDateTime, fmtDuration, fmtTime } from '../utils/time';
import { buildSheets } from '../utils/exportBuild';
import { writeWorkbook } from '../services/exports';

export default function ParticipantDetailPage() {
  const { id } = useParams();
  const { sessions, dynamics, staffName } = useApp();
  const { isAdmin } = useAuth();

  const { data, loading, error } = useAsync(async () => {
    const [p, att, ga, ip, inc, fu, dem, subs, tpl, sums] = await Promise.all([
      supabase.from('participants').select('*, participant_identities(full_name), consent_records(*)').eq('id', id!).maybeSingle(),
      supabase.from('attendance').select('*').eq('participant_id', id!),
      supabase.from('group_assignments').select('*').eq('participant_id', id!).order('created_at'),
      supabase.from('interaction_participants').select('interaction_id').eq('participant_id', id!),
      supabase.from('incident_participants').select('incident_id').eq('participant_id', id!),
      supabase.from('participant_followups').select('*').eq('participant_id', id!),
      supabase.from('demographic_responses').select('*').eq('participant_id', id!),
      supabase.from('questionnaire_submissions').select('*, questionnaire_answers(*)').eq('participant_id', id!),
      supabase.from('questionnaire_templates').select('*, questionnaire_questions(*)'),
      supabase.from('comprehension_summaries').select('*').eq('participant_id', id!),
    ]);
    if (p.error) throw p.error;
    if (!p.data) return null;
    const iids = (ip.data ?? []).map((x) => x.interaction_id);
    const cids = (inc.data ?? []).map((x) => x.incident_id);
    const [inter, incidents] = await Promise.all([
      iids.length ? supabase.from('interactions').select('*, interaction_participants(participant_id)').in('id', iids).order('occurred_at') : Promise.resolve({ data: [] }),
      cids.length ? supabase.from('incidents').select('*, incident_participants(participant_id)').in('id', cids).order('started_at') : Promise.resolve({ data: [] }),
    ]);
    return {
      p: p.data as Participant,
      attendance: (att.data ?? []) as Attendance[],
      assignments: (ga.data ?? []) as GroupAssignment[],
      interactions: (inter.data ?? []) as Interaction[],
      incidents: (incidents.data ?? []) as Incident[],
      followups: (fu.data ?? []) as Followup[],
      demographics: (dem.data ?? []) as DemographicResponse[],
      submissions: (subs.data ?? []) as QuestionnaireSubmission[],
      templates: (tpl.data ?? []) as QuestionnaireTemplate[],
      summaries: (sums.data ?? []) as ComprehensionSummary[],
    };
  }, [id]);

  if (loading) return <Spinner />;
  if (error) return <Notice tone="error">{error}</Notice>;
  if (!data) return <Notice tone="warn">Participante no encontrado o sin autorización para consultarlo.</Notice>;

  const { p } = data;
  const sDate = (sid: string) => sessions.find((s) => s.id === sid)?.session_date ?? '';
  const dNum = (did: string | null) => dynamics.find((d) => d.id === did)?.number ?? '—';

  const exportOne = () => {
    const sheets = buildSheets({
      participants: [p], sessions, dynamics, profiles: [], attendance: data.attendance, assignments: data.assignments,
      demographics: data.demographics, interactions: data.interactions, followups: data.followups, followupCounts: [],
      incidents: data.incidents, templates: data.templates, submissions: data.submissions, summaries: data.summaries,
    }, { pseudonymize: !isAdmin });
    void writeWorkbook(sheets, `expediente_${p.code}${isAdmin ? '_identificado' : ''}.xlsx`);
  };

  // Línea de tiempo cronológica
  type Ev = { at: string; kind: string; node: ReactNode };
  const events: Ev[] = [
    ...data.attendance.filter((a) => a.arrival_at).map((a) => ({ at: a.arrival_at!, kind: 'Asistencia', node: <>Llegada · {ATTENDANCE_STATUS[a.status]}</> })),
    ...data.attendance.filter((a) => a.departure_at).map((a) => ({ at: a.departure_at!, kind: 'Asistencia', node: <>Salida</> })),
    ...data.assignments.map((g) => ({ at: g.created_at, kind: 'Grupo', node: <>Asignado a <GroupBadge group={g.group_code} /> · {fmtDate(sDate(g.session_id))} · Dinámica {dNum(g.dynamic_id)} {!g.is_current && <Badge>reemplazada</Badge>}</> })),
    ...data.interactions.map((i) => ({
      at: i.occurred_at, kind: 'Interacción',
      node: <><Badge tone={i.group_code === 'A' ? 'blue' : 'green'}>{i.interaction_code}</Badge> {i.observed_request || i.question_raised || ''} {i.is_collective && <Badge>colectiva ({i.interaction_participants?.length})</Badge>} {i.resolution_status && <span className="text-neutral-500">· {RESOLUTION_STATUS[i.resolution_status]}</span>} {i.voided_at && <Badge tone="red">anulada</Badge>} <span className="text-neutral-400">· {staffName(i.created_by)}</span></>,
    })),
    ...data.incidents.map((x) => ({ at: x.started_at, kind: 'Incidencia', node: <>{INCIDENT_TYPES[x.incident_type]} · {INCIDENT_STATUS[x.status]} · {x.description}</> })),
    ...data.demographics.map((d) => ({ at: d.collected_at, kind: 'Demográficos', node: <>Edad {d.age ?? '—'} · {gradeLabel(d.grade)} · Género: {d.gender ? GENDER_OPTIONS.find((g) => g.value === d.gender)?.label : 'sin respuesta'}</> })),
    ...data.submissions.filter((s) => s.submitted_at).map((s) => ({ at: s.submitted_at!, kind: 'Cuestionario', node: <>Entregado ({data.templates.find((t) => t.id === s.template_id)?.code}) · {s.capture_mode === 'transcripcion_papel' ? 'transcrito de papel' : 'digital'}</> })),
    ...data.summaries.filter((s) => s.submitted_at).map((s) => ({ at: s.submitted_at!, kind: 'Resumen', node: <>Resumen entregado · {fmtDuration(s.time_spent_seconds)}</> })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <div className="space-y-4">
      <Link to="/participantes" className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900"><ArrowLeft className="h-4 w-4" /> Participantes</Link>
      <PageHeader
        title={`${p.code} · ${p.participant_identities?.full_name ?? ''}`}
        subtitle={`${p.age ?? '—'} años · ${gradeLabel(p.grade)} de secundaria · ${p.status}`}
        actions={<Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={exportOne}>{isAdmin ? 'Exportar expediente' : 'Exportar (seudonimizado)'}</Button>}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Autorizaciones">
          <ul className="space-y-1.5 text-sm">
            {(p.consent_records ?? []).map((c) => (
              <li key={c.id} className="flex justify-between gap-2">
                <span>{CONSENT_TYPES[c.consent_type]}</span>
                <Badge tone={c.status === 'autorizado' ? 'green' : c.status === 'no_autorizado' ? 'red' : c.status === 'no_aplica' ? 'neutral' : 'amber'}>{CONSENT_STATUS[c.status]}</Badge>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Asistencia por fecha">
          <ul className="space-y-1.5 text-sm">
            {sessions.map((s) => {
              const a = data.attendance.find((x) => x.session_id === s.id);
              return <li key={s.id} className="flex justify-between gap-2"><span>{fmtDate(s.session_date)}</span><span className="text-neutral-600">{a ? `${ATTENDANCE_STATUS[a.status]} · ${fmtTime(a.arrival_at)}–${fmtTime(a.departure_at)}` : 'Sin registro'}</span></li>;
            })}
          </ul>
        </Card>
        <Card title="Historial de grupos">
          {data.assignments.length ? (
            <ul className="space-y-1.5 text-sm">
              {data.assignments.map((g) => (
                <li key={g.id} className="flex items-center justify-between gap-2">
                  <span>{fmtDate(sDate(g.session_id))} · D{dNum(g.dynamic_id)}</span>
                  <span className="flex items-center gap-1"><GroupBadge group={g.group_code} />{!g.is_current && <Badge>histórica</Badge>}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-neutral-500">Sin asignaciones.</p>}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Resumen de interacciones">
          <ul className="grid grid-cols-2 gap-1 text-sm">
            {['CON', 'TEC', 'NAV', 'INS', 'BLO', 'RET', 'AUT', 'EXT'].map((c) => (
              <li key={c} className="flex justify-between rounded bg-neutral-50 px-2 py-1"><span className="font-mono">{c}</span><b>{data.interactions.filter((i) => !i.voided_at && i.interaction_code === c).length}</b></li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-neutral-500">Cero = cero eventos registrados; no implica ausencia de dificultades.</p>
        </Card>
        <Card title="Seguimiento manual">
          {data.followups.length ? data.followups.map((f) => (
            <div key={f.id} className="mb-2 text-sm">
              <p className="text-xs text-neutral-500">{fmtDate(sDate(f.session_id))} · D{dNum(f.dynamic_id)}</p>
              <p>Avance: {f.progress_text ?? '—'} <span className="text-neutral-500">({PROGRESS_SOURCE[f.progress_source]})</span></p>
              {f.data_quality && <p>{FOLLOWUP_QUALITY[f.data_quality]}</p>}
              {f.observations && <p className="text-neutral-600">{f.observations}</p>}
            </div>
          )) : <p className="text-sm text-neutral-500">Sin observaciones complementarias.</p>}
        </Card>
        <Card title="Datos demográficos">
          {data.demographics.length ? data.demographics.map((d) => (
            <p key={d.id} className="text-sm">{fmtDate(sDate(d.session_id))}: {d.age ?? '—'} años · {gradeLabel(d.grade)} · {d.gender ? GENDER_OPTIONS.find((g) => g.value === d.gender)?.label : 'Género sin respuesta'}</p>
          )) : <p className="text-sm text-neutral-500">No recopilados.</p>}
        </Card>
      </div>

      <Card title="Cuestionarios">
        {data.submissions.length ? data.submissions.map((s) => {
          const t = data.templates.find((x) => x.id === s.template_id);
          return (
            <div key={s.id} className="mb-3">
              <p className="mb-1 text-sm font-medium">{t?.code} · {s.status === 'entregado' ? `entregado ${fmtDateTime(s.submitted_at)}` : 'borrador'} · {s.capture_mode === 'digital' ? 'digital' : 'transcrito de papel'}</p>
              <ol className="space-y-1 text-sm">
                {[...(t?.questionnaire_questions ?? [])].sort((a, b) => a.number - b.number).map((q) => {
                  const a = s.questionnaire_answers?.find((x) => x.question_id === q.id);
                  const v = q.qtype === 'likert4' ? (a?.value_numeric ? `${a.value_numeric} · ${LIKERT.find((l) => l.value === a.value_numeric)?.label}` : null) : a?.value_text;
                  return <li key={q.id}><span className="text-neutral-500">{q.number}.</span> {q.text} — <b>{v ?? <span className="font-normal italic text-neutral-400">sin respuesta</span>}</b></li>;
                })}
              </ol>
            </div>
          );
        }) : <p className="text-sm text-neutral-500">Sin cuestionarios.</p>}
      </Card>

      <Card title="Resúmenes de comprensión">
        {data.summaries.length ? data.summaries.map((s) => (
          <div key={s.id} className="mb-3 text-sm">
            <p className="text-xs text-neutral-500">{fmtDate(sDate(s.session_id))} · {s.status} · {s.capture_mode === 'digital' ? 'digital' : 'transcrito de papel'} · tiempo {fmtDuration(s.time_spent_seconds)}</p>
            <p className="whitespace-pre-wrap">{s.original_text ?? <i className="text-neutral-400">vacío</i>}</p>
            {s.admin_revised_text && <p className="mt-1 whitespace-pre-wrap rounded bg-amber-50 p-2 text-amber-900"><b>Revisión administrativa:</b> {s.admin_revised_text}</p>}
          </div>
        )) : <p className="text-sm text-neutral-500">Sin resúmenes.</p>}
      </Card>

      <Card title="Línea de tiempo">
        {events.length ? (
          <ol className="space-y-2">
            {events.map((e, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="w-28 shrink-0 text-xs tabular-nums text-neutral-500">{fmtDateTime(e.at)}</span>
                <Badge className="h-fit">{e.kind}</Badge>
                <span className="min-w-0">{e.node}</span>
              </li>
            ))}
          </ol>
        ) : <p className="text-sm text-neutral-500">Sin eventos registrados.</p>}
      </Card>
    </div>
  );
}

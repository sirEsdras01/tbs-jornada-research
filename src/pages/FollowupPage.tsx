import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../hooks/useApp';
import { useAuth } from '../hooks/useAuth';
import { useAsync } from '../hooks/useAsync';
import { useRealtime } from '../hooks/useRealtime';
import { Badge, Button, Field, Input, Modal, Notice, PageHeader, Select, Spinner, Tabs, Textarea, cx, useFeedback } from '../components/ui';
import { saveOrQueue } from '../lib/outbox';
import { errorMessage, supabase } from '../lib/supabase';
import { ATTENDANCE_STATUS, FOLLOWUP_QUALITY, PROGRESS_SOURCE } from '../lib/constants';
import { fetchRoster, type RosterEntry } from '../services/roster';
import type { Followup, FollowupCounts, GroupCode } from '../types/db';
import { fmtTime } from '../utils/time';

/** Muestra el conteo distinguiendo "0 registrados" de "dato no disponible" / "observación insuficiente". */
function CountCell({ n, f }: { n: number; f: Followup | undefined }) {
  if (n > 0) return <span className="font-semibold tabular-nums">{n}</span>;
  if (f?.data_quality === 'dato_no_disponible') return <span className="text-xs text-neutral-400" title="Dato no disponible">n/d</span>;
  if (f?.data_quality === 'observacion_insuficiente') return <span className="text-xs text-amber-600" title="Observación insuficiente">insuf.</span>;
  return <span className="tabular-nums text-neutral-400" title="Cero eventos registrados">0</span>;
}

export default function FollowupPage() {
  const { groups } = useAuth();
  const { sessionId, dynamicId } = useApp();
  const [group, setGroup] = useState<GroupCode>(groups[0] ?? 'A');
  const [editing, setEditing] = useState<RosterEntry | null>(null);

  const { data, loading, error, reload } = useAsync(async () => {
    const [roster, counts, fus] = await Promise.all([
      fetchRoster(sessionId, dynamicId),
      supabase.from('v_followup_counts').select('*').eq('session_id', sessionId!).eq('dynamic_id', dynamicId!).eq('group_code', group),
      supabase.from('participant_followups').select('*').eq('session_id', sessionId!).eq('dynamic_id', dynamicId!).eq('group_code', group),
    ]);
    if (counts.error) throw counts.error;
    if (fus.error) throw fus.error;
    return { roster: roster.filter((r) => r.group === group), counts: (counts.data ?? []) as FollowupCounts[], followups: (fus.data ?? []) as Followup[] };
  }, [sessionId, dynamicId, group]);
  useRealtime(['interactions'], () => reload(true));

  if (!groups.length) return <Notice tone="warn">Tu usuario no tiene grupos autorizados.</Notice>;
  if (loading && !data) return <Spinner />;
  if (error) return <Notice tone="error">{error}</Notice>;

  const cols = group === 'A'
    ? [{ k: 'con', l: 'Dudas conceptuales', f: (c: FollowupCounts) => c.con_count }, { k: 'tn', l: 'Técnicos y navegación', f: (c: FollowupCounts) => c.tec_count + c.nav_count }, { k: 'blo', l: 'Bloqueos', f: (c: FollowupCounts) => c.blo_count }, { k: 'ret', l: 'Abandonos', f: (c: FollowupCounts) => c.ret_count }]
    : [{ k: 'con', l: 'Dudas conceptuales', f: (c: FollowupCounts) => c.con_count }, { k: 'tn', l: 'Técnicos y navegación', f: (c: FollowupCounts) => c.tec_count + c.nav_count }, { k: 'blo', l: 'Bloqueos', f: (c: FollowupCounts) => c.blo_count }, { k: 'ext', l: 'Explicaciones adicionales', f: (c: FollowupCounts) => c.ext_count }];

  return (
    <div>
      <PageHeader title="Seguimiento individual" subtitle={group === 'A' ? 'D1-SA · Grupo A' : 'D1-SB · Grupo B'} />
      {groups.length > 1 && <Tabs value={group} onChange={setGroup} tabs={groups.map((g) => ({ value: g, label: `Grupo ${g}` }))} />}
      <Notice tone="info" className="mb-4">
        Los conteos se calculan automáticamente desde las bitácoras. <b>0</b> = cero eventos registrados (no implica que no hubo dificultades). <b>n/d</b> = dato no disponible. <b>insuf.</b> = observación insuficiente. El avance es manual: no hay integración con la plataforma educativa.
      </Notice>
      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
            <tr>
              <th className="px-3 py-2">Participante</th>
              <th className="px-3 py-2">Asistencia</th>
              {cols.map((c) => <th key={c.k} className="px-3 py-2 text-center">{c.l}</th>)}
              <th className="px-3 py-2">{group === 'A' ? 'Última actividad' : 'Última cápsula / actividad'}</th>
              <th className="px-3 py-2">Avance</th>
              <th className="px-3 py-2">Observaciones</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {data!.roster.map((r) => {
              const c = data!.counts.find((x) => x.participant_id === r.p.id);
              const f = data!.followups.find((x) => x.participant_id === r.p.id);
              const last = f?.last_activity ?? (group === 'B' && c?.last_capsule ? `Cápsula ${c.last_capsule}` : c?.last_activity_logged) ?? null;
              return (
                <tr key={r.p.id}>
                  <td className="px-3 py-2"><Link to={`/participantes/${r.p.id}`} className="hover:underline"><span className="font-mono text-xs">{r.p.code}</span> {r.name}</Link></td>
                  <td className="px-3 py-2 text-xs">{ATTENDANCE_STATUS[r.attendance?.status ?? 'pendiente']}</td>
                  {cols.map((col) => <td key={col.k} className="px-3 py-2 text-center"><CountCell n={c ? col.f(c) : 0} f={f} /></td>)}
                  <td className="px-3 py-2 text-xs">{last ?? <span className="text-neutral-400">—</span>}{c?.last_event_at && <span className="block text-neutral-400">último evento {fmtTime(c.last_event_at)}</span>}</td>
                  <td className="px-3 py-2 text-xs">{f?.progress_text ?? <span className="text-neutral-400">—</span>}{f && <span className="block text-neutral-400">{PROGRESS_SOURCE[f.progress_source]}</span>}</td>
                  <td className="max-w-56 px-3 py-2 text-xs">{f?.data_quality && <Badge tone={f.data_quality === 'suficiente' ? 'neutral' : 'amber'}>{FOLLOWUP_QUALITY[f.data_quality]}</Badge>} <span className="line-clamp-2">{f?.observations}</span></td>
                  <td className="px-3 py-2"><Button size="sm" variant="ghost" onClick={() => setEditing(r)}>Completar</Button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!data!.roster.length && <p className="px-3 py-6 text-center text-sm text-neutral-500">No hay participantes asignados al Grupo {group} en esta sesión/dinámica.</p>}
      </div>
      {editing && <FollowupEditor entry={editing} group={group} current={data!.followups.find((x) => x.participant_id === editing.p.id)} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(true); }} />}
    </div>
  );
}

function FollowupEditor({ entry, group, current, onClose, onSaved }: { entry: RosterEntry; group: GroupCode; current?: Followup; onClose: () => void; onSaved: () => void }) {
  const { sessionId, dynamicId } = useApp();
  const { toast } = useFeedback();
  const [last, setLast] = useState(current?.last_activity ?? '');
  const [progress, setProgress] = useState(current?.progress_text ?? '');
  const [source, setSource] = useState(current?.progress_source ?? 'no_disponible');
  const [quality, setQuality] = useState(current?.data_quality ?? '');
  const [obs, setObs] = useState(current?.observations ?? '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const r = await saveOrQueue(`fu-${entry.p.id}-${sessionId}-${dynamicId}`, 'followup', `Seguimiento ${entry.p.code}`, {
        participant_id: entry.p.id, session_id: sessionId, dynamic_id: dynamicId, group_code: group,
        last_activity: last || null, progress_text: progress || null, progress_source: progress ? source : 'no_disponible',
        data_quality: quality || null, observations: obs || null,
      });
      toast(r === 'saved' ? 'Seguimiento guardado' : 'Pendiente de sincronización', r === 'saved' ? 'success' : 'warn');
      onSaved();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={`Seguimiento · ${entry.p.code} ${entry.name}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={busy} onClick={save}>Guardar</Button></>}>
      <div className="space-y-4">
        <Field label={group === 'A' ? 'Última actividad' : 'Última cápsula o actividad'} hint="Solo si hay evidencia observada"><Input value={last} onChange={(e) => setLast(e.target.value)} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Avance" hint="Ej. 'módulo 3 de 5' según evidencia disponible"><Input value={progress} onChange={(e) => setProgress(e.target.value)} /></Field>
          <Field label="Fuente del avance"><Select value={source} onChange={(e) => setSource(e.target.value as typeof source)} options={Object.entries(PROGRESS_SOURCE).map(([value, label]) => ({ value, label }))} /></Field>
        </div>
        <Field label="Calidad del dato" hint="Distingue explícitamente cuando no hay dato u observación suficiente">
          <Select value={quality} onChange={(e) => setQuality(e.target.value as typeof quality)} placeholder="— Sin indicar —" options={Object.entries(FOLLOWUP_QUALITY).map(([value, label]) => ({ value, label }))} />
        </Field>
        <Field label="Observaciones complementarias"><Textarea value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
        <p className={cx('text-xs text-neutral-500')}>Los conteos de dudas, problemas y bloqueos no se capturan aquí: provienen de las bitácoras.</p>
      </div>
    </Modal>
  );
}

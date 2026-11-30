import { useMemo, useState } from 'react';
import { Copy, Shuffle } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { useAuth } from '../hooks/useAuth';
import { useAsync } from '../hooks/useAsync';
import { Badge, Button, Card, GroupBadge, Modal, Notice, PageHeader, Select, Spinner, cx, useFeedback } from '../components/ui';
import { errorMessage, supabase } from '../lib/supabase';
import { gradeLabel } from '../lib/constants';
import { fetchRoster } from '../services/roster';
import type { GroupAssignment, GroupCode } from '../types/db';
import { stratifiedProposal } from '../utils/assign';
import { fmtDate, fmtDateTime } from '../utils/time';

export default function GroupsPage() {
  const { sessionId, dynamicId, session, dynamic, sessions, staffName } = useApp();
  const { isAdmin } = useAuth();
  const { toast, confirm } = useFeedback();
  const [draft, setDraft] = useState<Record<string, GroupCode | null>>({});
  const [proposal, setProposal] = useState<Map<string, GroupCode> | null>(null);
  const [busy, setBusy] = useState(false);
  const [copyFrom, setCopyFrom] = useState('');

  const { data, loading, error, reload } = useAsync(async () => {
    const roster = await fetchRoster(sessionId, dynamicId);
    const { data: hist, error: e } = await supabase.from('group_assignments').select('*').eq('session_id', sessionId!).eq('dynamic_id', dynamicId!).order('created_at', { ascending: false });
    if (e) throw e;
    return { roster, history: (hist ?? []) as GroupAssignment[] };
  }, [sessionId, dynamicId]);

  const roster = useMemo(() => (data?.roster ?? []).filter((r) => r.p.status === 'activo' || r.group), [data]);
  const effective = (pid: string, current: GroupCode | null) => (pid in draft ? draft[pid] : current);
  const changes = Object.entries(draft).filter(([pid, g]) => roster.find((r) => r.p.id === pid)?.group !== g);

  const persist = async (items: { participant_id: string; group_code: GroupCode | null }[], method: string, reason: string | null) => {
    setBusy(true);
    const { data: n, error: e } = await supabase.rpc('assign_groups', { p_session: sessionId, p_dynamic: dynamicId, p_items: items, p_method: method, p_reason: reason });
    setBusy(false);
    if (e) return toast(errorMessage(e), 'error');
    toast(`${n} asignación(es) actualizadas; el historial se conserva`);
    setDraft({});
    setProposal(null);
    reload(true);
  };

  const saveDraft = async () => {
    const ok = await confirm({ title: 'Guardar asignaciones', message: <>Se registrarán {changes.length} cambio(s) para {session ? fmtDate(session.session_date) : ''} · Dinámica {dynamic?.number}. Las asignaciones anteriores quedan en el historial.</> });
    if (ok) persist(changes.map(([participant_id, group_code]) => ({ participant_id, group_code })), 'manual', null);
  };

  const copy = async () => {
    if (!copyFrom) return;
    const { data: src, error: e } = await supabase.from('group_assignments').select('participant_id, group_code').eq('session_id', copyFrom).eq('dynamic_id', dynamicId!).eq('is_current', true);
    if (e) return toast(errorMessage(e), 'error');
    const next: Record<string, GroupCode | null> = {};
    (src ?? []).forEach((a) => { next[a.participant_id] = a.group_code as GroupCode; });
    setDraft(next);
    toast(`Se cargaron ${src?.length ?? 0} asignaciones como borrador. Revisa y guarda.`, 'info');
  };

  if (loading && !data) return <Spinner />;
  if (error) return <Notice tone="error">{error}</Notice>;

  const count = (g: GroupCode, grade?: number) => roster.filter((r) => effective(r.p.id, r.group) === g && (grade == null || r.p.grade === grade)).length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Grupos"
        subtitle={<>Asignación para {session ? fmtDate(session.session_date) : '—'} · Dinámica {dynamic?.number ?? '—'} ({dynamic?.group_a_condition ?? 'A'} / {dynamic?.group_b_condition ?? 'B'})</>}
        actions={isAdmin && <>
          <Button variant="secondary" icon={<Shuffle className="h-4 w-4" />} onClick={() => setProposal(stratifiedProposal(roster.filter((r) => r.p.status === 'activo').map((r) => ({ id: r.p.id, grade: r.p.grade }))))}>Propuesta aleatoria estratificada</Button>
          <Button disabled={!changes.length} loading={busy} onClick={saveDraft}>Guardar {changes.length || ''} cambio(s)</Button>
        </>}
      />
      {!isAdmin && <Notice tone="info">Solo la administración puede modificar las asignaciones. Aquí ves las de tus grupos.</Notice>}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(['A', 'B'] as GroupCode[]).map((g) => (
          <div key={g} className={cx('rounded-xl border bg-white px-4 py-3', g === 'A' ? 'border-blue-200' : 'border-emerald-200')}>
            <p className={cx('text-xs font-medium', g === 'A' ? 'text-blue-700' : 'text-emerald-700')}>Grupo {g}</p>
            <p className="text-2xl font-semibold">{count(g)}</p>
            <p className="text-xs text-neutral-500">{[1, 2, 3].map((gr) => `${gradeLabel(gr).slice(0, 3)}. ${count(g, gr)}`).join(' · ')}</p>
          </div>
        ))}
        {isAdmin && (
          <div className="col-span-2 flex items-end gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-3">
            <Select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)} placeholder="Copiar de otra fecha…" options={sessions.filter((s) => s.id !== sessionId).map((s) => ({ value: s.id, label: fmtDate(s.session_date) }))} />
            <Button variant="secondary" icon={<Copy className="h-4 w-4" />} disabled={!copyFrom} onClick={copy}>Cargar</Button>
          </div>
        )}
      </div>

      <Card>
        <ul className="divide-y divide-neutral-100">
          {roster.map((r) => {
            const g = effective(r.p.id, r.group);
            const changed = r.p.id in draft && draft[r.p.id] !== r.group;
            return (
              <li key={r.p.id} className={cx('flex flex-wrap items-center gap-2 py-2', changed && 'bg-amber-50')}>
                <span className="w-12 font-mono text-xs font-semibold">{r.p.code}</span>
                <span className="min-w-0 flex-1 truncate text-sm">{r.name}</span>
                <span className="text-xs text-neutral-500">{gradeLabel(r.p.grade)}</span>
                {isAdmin ? (
                  <div className="flex gap-1">
                    {(['A', 'B', null] as (GroupCode | null)[]).map((opt) => (
                      <button key={String(opt)} type="button" onClick={() => setDraft((d) => ({ ...d, [r.p.id]: opt }))}
                        className={cx('h-9 min-w-12 rounded-lg border px-2 text-sm font-medium',
                          g === opt ? (opt === 'A' ? 'border-blue-600 bg-blue-600 text-white' : opt === 'B' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-neutral-500 bg-neutral-500 text-white') : 'border-neutral-300 bg-white text-neutral-700')}>
                        {opt ?? '—'}
                      </button>
                    ))}
                  </div>
                ) : <GroupBadge group={g} />}
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title="Historial de asignaciones (esta fecha y dinámica)">
        {data?.history.length ? (
          <ul className="space-y-1 text-sm">
            {data.history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-2">
                <span className="w-28 text-xs text-neutral-500">{fmtDateTime(h.created_at)}</span>
                <span className="font-mono text-xs">{data.roster.find((r) => r.p.id === h.participant_id)?.p.code ?? '—'}</span>
                <GroupBadge group={h.group_code} />
                {h.is_current ? <Badge tone="dark">vigente</Badge> : <Badge>reemplazada {fmtDateTime(h.replaced_at)}</Badge>}
                <span className="text-xs text-neutral-500">{h.method === 'manual' ? 'manual' : 'propuesta estratificada'} · {staffName(h.created_by)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-neutral-500">Sin asignaciones registradas.</p>}
      </Card>

      {proposal && (
        <Modal open wide onClose={() => setProposal(null)} title="Propuesta aleatoria estratificada por grado" footer={<>
          <Button variant="secondary" onClick={() => setProposal(stratifiedProposal(roster.filter((r) => r.p.status === 'activo').map((r) => ({ id: r.p.id, grade: r.p.grade }))))}>Generar otra</Button>
          <Button variant="secondary" onClick={() => setProposal(null)}>Descartar</Button>
          <Button loading={busy} onClick={async () => {
            const ok = await confirm({ title: 'Confirmar propuesta', message: 'Se guardará esta asignación para la fecha y dinámica seleccionadas. El historial anterior se conserva.' });
            if (ok) persist([...proposal.entries()].map(([participant_id, group_code]) => ({ participant_id, group_code })), 'propuesta_aleatoria_estratificada', 'Propuesta aleatoria estratificada por grado, revisada y confirmada');
          }}>Confirmar y guardar</Button>
        </>}>
          <Notice tone="info" className="mb-3">Es solo una propuesta. Revísala; nada se guarda hasta confirmar. Tamaños equilibrados en total y dentro de cada grado (diferencia máxima de 1).</Notice>
          <div className="grid gap-3 sm:grid-cols-2">
            {(['A', 'B'] as GroupCode[]).map((g) => (
              <div key={g}>
                <p className="mb-1 text-sm font-semibold"><GroupBadge group={g} /> {[...proposal.values()].filter((x) => x === g).length} participantes</p>
                <ul className="space-y-0.5 text-sm">
                  {roster.filter((r) => proposal.get(r.p.id) === g).sort((a, b) => (a.p.grade ?? 9) - (b.p.grade ?? 9)).map((r) => (
                    <li key={r.p.id}><span className="font-mono text-xs">{r.p.code}</span> {r.name} <span className="text-xs text-neutral-500">· {gradeLabel(r.p.grade)}</span>{r.group && r.group !== g && <Badge tone="amber" className="ml-1">antes {r.group}</Badge>}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}

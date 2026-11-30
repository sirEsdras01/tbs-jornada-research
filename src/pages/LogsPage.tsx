import { useState } from 'react';
import { Ban, Pencil } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { useAuth } from '../hooks/useAuth';
import { useAsync } from '../hooks/useAsync';
import { useRealtime } from '../hooks/useRealtime';
import { InteractionForm } from '../components/InteractionForm';
import { useQuickInteraction } from '../components/QuickInteraction';
import { Badge, Button, Card, Field, Modal, Notice, PageHeader, Select, Spinner, Stat, Tabs, Textarea, useFeedback } from '../components/ui';
import { errorMessage, supabase } from '../lib/supabase';
import { CAPSULE_INFO, RESOLUTION_STATUS } from '../lib/constants';
import { fetchRoster } from '../services/roster';
import type { GroupCode, Interaction } from '../types/db';
import { fmtDuration, fmtTime } from '../utils/time';

export default function LogsPage() {
  const { groups, isAdmin, profile } = useAuth();
  const { sessionId, dynamicId, interactionTypes, staffName } = useApp();
  const { lastSavedAt } = useQuickInteraction();
  const { toast } = useFeedback();
  const [group, setGroup] = useState<GroupCode>(groups[0] ?? 'A');
  const [fCode, setFCode] = useState('');
  const [showVoided, setShowVoided] = useState(false);
  const [editing, setEditing] = useState<Interaction | null>(null);
  const [voiding, setVoiding] = useState<Interaction | null>(null);
  const [reason, setReason] = useState('');
  const [tick, setTick] = useState(0);

  const { data, loading, error, reload } = useAsync(async () => {
    const [roster, res] = await Promise.all([
      fetchRoster(sessionId, dynamicId),
      supabase.from('interactions').select('*, interaction_participants(participant_id)')
        .eq('session_id', sessionId!).eq('dynamic_id', dynamicId!).eq('group_code', group).order('occurred_at', { ascending: false }),
    ]);
    if (res.error) throw res.error;
    return { roster, interactions: (res.data ?? []) as Interaction[] };
  }, [sessionId, dynamicId, group, lastSavedAt, tick]);
  useRealtime(['interactions'], () => reload(true));

  if (!groups.length) return <Notice tone="warn">Tu usuario no tiene grupos autorizados.</Notice>;
  if (loading && !data) return <Spinner />;
  if (error) return <Notice tone="error">{error}</Notice>;

  const all = data?.interactions ?? [];
  const valid = all.filter((i) => !i.voided_at);
  const list = all.filter((i) => (showVoided || !i.voided_at) && (!fCode || i.interaction_code === fCode));
  const code = (pid: string) => data?.roster.find((r) => r.p.id === pid)?.p.code ?? '?';
  const involved = new Set(valid.flatMap((i) => (i.interaction_participants ?? []).map((x) => x.participant_id))).size;
  const links = valid.reduce((n, i) => n + (i.interaction_participants?.length ?? 0), 0);

  const doVoid = async () => {
    if (!voiding || reason.trim().length < 3) return;
    const { error: e } = await supabase.from('interactions').update({ voided_at: new Date().toISOString(), voided_by: profile?.id, void_reason: reason.trim() }).eq('id', voiding.id);
    if (e) toast(errorMessage(e), 'error');
    else toast('Registro anulado (se conserva en el historial)');
    setVoiding(null);
    setReason('');
    reload(true);
  };

  return (
    <div>
      <PageHeader title="Bitácoras" subtitle={group === 'A' ? 'D1-BA · Bitácora del facilitador — Grupo A (PBL autónomo)' : 'D1-BB · Bitácora del instructor — Grupo B (microaprendizaje)'} />
      {groups.length > 1 && <Tabs value={group} onChange={setGroup} tabs={groups.map((g) => ({ value: g, label: `Grupo ${g}` }))} />}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="Registrar interacción">
          <InteractionForm key={group} group={group} roster={data?.roster ?? []} onSaved={() => setTick((t) => t + 1)} />
        </Card>

        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Eventos" value={valid.length} />
            <Stat label="Participantes involucrados" value={involved} hint={`${links} vínculos evento–participante`} />
            <Stat label={group === 'A' ? 'Posibles desviaciones' : 'Explicaciones colectivas'} value={group === 'A' ? valid.filter((i) => i.possible_protocol_deviation).length : valid.filter((i) => i.is_collective).length} tone={group === 'A' && valid.some((i) => i.possible_protocol_deviation) ? 'amber' : undefined} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select className="w-56" value={fCode} onChange={(e) => setFCode(e.target.value)} placeholder="Todos los códigos" options={interactionTypes.map((t) => ({ value: t.code, label: `${t.code} · ${t.label}` }))} />
            <label className="flex items-center gap-2 text-sm text-neutral-600"><input type="checkbox" checked={showVoided} onChange={(e) => setShowVoided(e.target.checked)} /> Mostrar anulados</label>
          </div>
          <ul className="space-y-2">
            {list.map((i) => {
              const mine = isAdmin || i.created_by === profile?.id;
              return (
                <li key={i.id} className={`rounded-xl border bg-white p-3 text-sm ${i.voided_at ? 'border-red-200 opacity-60' : 'border-neutral-200'}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="tabular-nums text-neutral-500">{fmtTime(i.occurred_at)}</span>
                    <Badge tone={group === 'A' ? 'blue' : 'green'}>{i.interaction_code}</Badge>
                    <span className="font-mono text-xs">{(i.interaction_participants ?? []).map((x) => code(x.participant_id)).sort().join(' ')}</span>
                    {i.is_collective && <Badge>colectiva · {i.interaction_participants?.length}</Badge>}
                    {i.capsule_number && <Badge>Cápsula {i.capsule_number}</Badge>}
                    {i.possible_protocol_deviation && <Badge tone="amber">posible desviación</Badge>}
                    {i.voided_at && <Badge tone="red">anulado: {i.void_reason}</Badge>}
                    {mine && !i.voided_at && (
                      <span className="ml-auto flex gap-1">
                        <button type="button" onClick={() => setEditing(i)} className="rounded p-1.5 text-neutral-500 hover:bg-neutral-100" aria-label="Editar"><Pencil className="h-4 w-4" /></button>
                        <button type="button" onClick={() => setVoiding(i)} className="rounded p-1.5 text-neutral-500 hover:bg-neutral-100" aria-label="Anular"><Ban className="h-4 w-4" /></button>
                      </span>
                    )}
                  </div>
                  {(i.observed_request || i.question_raised) && <p className="mt-1">{i.question_raised ?? i.observed_request}</p>}
                  {(i.staff_response || i.explanation_given) && <p className="mt-0.5 text-neutral-600">↳ {i.explanation_given ?? i.staff_response}</p>}
                  <p className="mt-1 text-xs text-neutral-500">
                    {[i.resolution_status && RESOLUTION_STATUS[i.resolution_status], i.duration_seconds != null && `duración ${fmtDuration(i.duration_seconds)}`,
                      i.capsule_had_info && `cápsula con info: ${CAPSULE_INFO[i.capsule_had_info]}`,
                      i.extra_explanation_needed && `explicación adicional ${fmtDuration(i.extra_explanation_seconds)}`, staffName(i.created_by)].filter(Boolean).join(' · ')}
                  </p>
                </li>
              );
            })}
            {!list.length && <li className="py-6 text-center text-sm text-neutral-500">Sin interacciones registradas.</li>}
          </ul>
        </div>
      </div>

      {editing && (
        <Modal open onClose={() => setEditing(null)} title="Editar interacción">
          <InteractionForm group={editing.group_code} roster={data?.roster ?? []} editing={editing} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); reload(true); }} />
        </Modal>
      )}
      <Modal open={!!voiding} onClose={() => setVoiding(null)} title="Anular registro" footer={<>
        <Button variant="secondary" onClick={() => setVoiding(null)}>Cancelar</Button>
        <Button variant="danger" disabled={reason.trim().length < 3} onClick={doVoid}>Anular</Button>
      </>}>
        <p className="mb-3 text-sm text-neutral-600">El registro no se borra: queda marcado como anulado, con el motivo y tu usuario, y se excluye de los conteos.</p>
        <Field label="Motivo de la anulación" required><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </Modal>
    </div>
  );
}

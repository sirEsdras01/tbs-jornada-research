import { useState } from 'react';
import { Eye, PenLine } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { useAuth } from '../hooks/useAuth';
import { useAsync } from '../hooks/useAsync';
import { Badge, Button, Field, GroupBadge, Input, Modal, Notice, PageHeader, Spinner, Textarea, useFeedback } from '../components/ui';
import { errorMessage, supabase } from '../lib/supabase';
import { SUMMARY_INSTRUCTIONS, SUMMARY_MINUTES } from '../lib/constants';
import { fetchRoster, type RosterEntry } from '../services/roster';
import type { ComprehensionSummary } from '../types/db';
import { dateAndTimeToISO, fmtDateTime, fmtDuration } from '../utils/time';

export default function SummariesPage() {
  const { sessionId, dynamicId } = useApp();
  const { isAdmin, canGroup } = useAuth();
  const [view, setView] = useState<{ entry: RosterEntry; s: ComprehensionSummary } | null>(null);
  const [paper, setPaper] = useState<RosterEntry | null>(null);

  const { data, loading, error, reload } = useAsync(async () => {
    const [roster, res] = await Promise.all([
      fetchRoster(sessionId, dynamicId),
      supabase.from('comprehension_summaries').select('*').eq('session_id', sessionId!).eq('dynamic_id', dynamicId!),
    ]);
    if (res.error) throw res.error;
    return { roster: roster.filter((r) => r.group && canGroup(r.group)), sums: (res.data ?? []) as ComprehensionSummary[] };
  }, [sessionId, dynamicId]);

  if (loading && !data) return <Spinner />;
  if (error) return <Notice tone="error">{error}</Notice>;

  return (
    <div>
      <PageHeader title="Resúmenes de comprensión" subtitle={`Formulario idéntico para ambos grupos · duración prevista ${SUMMARY_MINUTES} minutos`} />
      <Notice tone="info" className="mb-4">
        <p className="font-medium">Instrucción para el participante</p>
        <p className="mt-1">“{SUMMARY_INSTRUCTIONS}”</p>
        <p className="mt-2 text-xs">Se aplica desde el enlace/QR de Cuestionarios. No se usa IA para corregir o completar respuestas. El texto original es inmutable tras la entrega; cualquier revisión administrativa se guarda por separado.</p>
      </Notice>
      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
            <tr><th className="px-3 py-2">Participante</th><th className="px-3 py-2">Grupo</th><th className="px-3 py-2">Estado</th><th className="px-3 py-2">Modalidad</th><th className="px-3 py-2">Entrega</th><th className="px-3 py-2">Tiempo</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {data!.roster.map((r) => {
              const s = data!.sums.find((x) => x.participant_id === r.p.id);
              return (
                <tr key={r.p.id}>
                  <td className="px-3 py-2"><span className="font-mono text-xs">{r.p.code}</span> {r.name}</td>
                  <td className="px-3 py-2"><GroupBadge group={r.group} /></td>
                  <td className="px-3 py-2">{s?.status === 'entregado' ? <Badge tone="green">Entregado</Badge> : s ? <Badge tone="amber">Borrador</Badge> : <Badge>Sin iniciar</Badge>} {s?.admin_revised_text && <Badge tone="amber">revisión admin.</Badge>}</td>
                  <td className="px-3 py-2 text-xs">{s ? (s.capture_mode === 'digital' ? 'Digital' : 'Transcripción de papel') : '—'}</td>
                  <td className="px-3 py-2 text-xs">{fmtDateTime(s?.submitted_at)}</td>
                  <td className="px-3 py-2 text-xs">{fmtDuration(s?.time_spent_seconds)}</td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      {s && <Button size="sm" variant="ghost" icon={<Eye className="h-4 w-4" />} onClick={() => setView({ entry: r, s })}>Ver</Button>}
                      {isAdmin && s?.status !== 'entregado' && <Button size="sm" variant="ghost" icon={<PenLine className="h-4 w-4" />} onClick={() => setPaper(r)}>Papel</Button>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {view && <SummaryView entry={view.entry} s={view.s} onClose={() => setView(null)} onSaved={() => { setView(null); reload(true); }} />}
      {paper && <PaperTranscription entry={paper} existing={data!.sums.find((x) => x.participant_id === paper.p.id) ?? null} onClose={() => setPaper(null)} onSaved={() => { setPaper(null); reload(true); }} />}
    </div>
  );
}

function SummaryView({ entry, s, onClose, onSaved }: { entry: RosterEntry; s: ComprehensionSummary; onClose: () => void; onSaved: () => void }) {
  const { isAdmin } = useAuth();
  const { toast } = useFeedback();
  const [edit, setEdit] = useState(false);
  const [rev, setRev] = useState(s.admin_revised_text ?? s.original_text ?? '');
  const [note, setNote] = useState(s.admin_revision_note ?? '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!note.trim()) return toast('Indica el motivo de la revisión', 'error');
    setBusy(true);
    const { error } = await supabase.from('comprehension_summaries').update({ admin_revised_text: rev, admin_revision_note: note }).eq('id', s.id);
    setBusy(false);
    if (error) return toast(errorMessage(error), 'error');
    toast('Revisión guardada (el original no cambia)');
    onSaved();
  };
  return (
    <Modal open wide onClose={onClose} title={`Resumen · ${entry.p.code}`} footer={isAdmin && s.status === 'entregado' ? (edit ? <>
      <Button variant="secondary" onClick={() => setEdit(false)}>Cancelar</Button><Button loading={busy} onClick={save}>Guardar revisión</Button>
    </> : <Button variant="secondary" onClick={() => setEdit(true)}>Revisión administrativa</Button>) : undefined}>
      <p className="mb-2 text-xs text-neutral-500">{s.topic ?? 'Sin tema'} · inicio {fmtDateTime(s.started_at)} · entrega {fmtDateTime(s.submitted_at)} · {fmtDuration(s.time_spent_seconds)} · {s.capture_mode === 'digital' ? 'digital' : 'transcrito de papel'}</p>
      <p className="mb-1 text-sm font-medium">Texto original del participante</p>
      <div className="whitespace-pre-wrap rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-sm">{s.original_text || <i className="text-neutral-400">vacío</i>}</div>
      {edit ? (
        <div className="mt-4 space-y-3">
          <Notice tone="warn">La revisión se guarda aparte. Úsala solo para correcciones de transcripción documentadas; nunca para mejorar o completar la respuesta.</Notice>
          <Field label="Texto revisado"><Textarea rows={8} value={rev} onChange={(e) => setRev(e.target.value)} /></Field>
          <Field label="Motivo de la revisión" required><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
      ) : s.admin_revised_text && (
        <div className="mt-4">
          <p className="mb-1 text-sm font-medium">Revisión administrativa <span className="font-normal text-neutral-500">({s.admin_revision_note} · {fmtDateTime(s.revised_at)})</span></p>
          <div className="whitespace-pre-wrap rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">{s.admin_revised_text}</div>
        </div>
      )}
    </Modal>
  );
}

function PaperTranscription({ entry, existing, onClose, onSaved }: { entry: RosterEntry; existing: ComprehensionSummary | null; onClose: () => void; onSaved: () => void }) {
  const { sessionId, dynamicId, session, dynamic } = useApp();
  const { toast, confirm } = useFeedback();
  const [text, setText] = useState(existing?.original_text ?? '');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [topic, setTopic] = useState(existing?.topic ?? dynamic?.topic ?? '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!end) return toast('Indica la hora de entrega', 'error');
    if (start && end < start) return toast('La entrega no puede ser anterior al inicio', 'error');
    const ok = await confirm({ title: 'Guardar transcripción', message: 'Se registrará como entregado (transcripción de papel). El texto debe ser literal.' });
    if (!ok) return;
    setBusy(true);
    const row = {
      participant_id: entry.p.id, session_id: sessionId, dynamic_id: dynamicId, group_code: entry.group, topic: topic || null, grade: entry.p.grade,
      original_text: text, started_at: start ? dateAndTimeToISO(session!.session_date, start) : null, submitted_at: dateAndTimeToISO(session!.session_date, end),
      status: 'entregado', capture_mode: 'transcripcion_papel',
    };
    const { error } = existing
      ? await supabase.from('comprehension_summaries').update(row).eq('id', existing.id)
      : await supabase.from('comprehension_summaries').insert(row);
    setBusy(false);
    if (error) return toast(errorMessage(error), 'error');
    toast('Resumen transcrito');
    onSaved();
  };
  return (
    <Modal open wide onClose={onClose} title={`Transcribir resumen en papel · ${entry.p.code}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={busy} onClick={save}>Guardar</Button></>}>
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          <Field label="Tema"><Input value={topic} onChange={(e) => setTopic(e.target.value)} /></Field>
          <Field label="Hora de inicio"><Input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Hora de entrega" required><Input type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
        </div>
        <Field label="Texto literal del resumen"><Textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <p className="text-xs text-neutral-500">Respeta ortografía y redacción originales. Las correcciones, si fueran necesarias, se registran después como revisión administrativa.</p>
      </div>
    </Modal>
  );
}

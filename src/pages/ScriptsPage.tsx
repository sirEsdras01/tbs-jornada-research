import { useEffect, useRef, useState } from 'react';
import { BookOpen, Pause, Pencil, Play } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { useAuth } from '../hooks/useAuth';
import { useAsync } from '../hooks/useAsync';
import { useServerNow } from '../hooks/useServerClock';
import { DocumentModal } from '../components/DocumentModal';
import { Badge, Button, Field, Input, Modal, Notice, PageHeader, Spinner, Tabs, Textarea, cx, useFeedback } from '../components/ui';
import { errorMessage, supabase } from '../lib/supabase';
import { CAPSULE_PHASES, GROUP_A_REMINDER, GROUP_B_REMINDER } from '../lib/constants';
import type { GroupCode, OperationalScript } from '../types/db';
import { capsulePhase, currentMoment, fmtDuration, fmtTime } from '../utils/time';

const TOTAL_MIN = 120;

export default function ScriptsPage() {
  const { groups, isAdmin } = useAuth();
  const { session, sessionId, dynamicId, dynamic, reload: reloadApp } = useApp();
  const { toast, confirm } = useFeedback();
  const [group, setGroup] = useState<GroupCode>(groups[0] ?? 'A');
  const [doc, setDoc] = useState<string | null>(null);
  const [editing, setEditing] = useState<OperationalScript | null>(null);
  const [offset, setOffset] = useState('0');
  const now = useServerNow();
  const currentRef = useRef<HTMLLIElement | null>(null);

  const { data: moments, loading, error, reload } = useAsync(async () => {
    const { data, error: e } = await supabase.from('operational_scripts').select('*').eq('dynamic_id', dynamicId!).eq('group_code', group).order('sort');
    if (e) throw e;
    return (data ?? []) as OperationalScript[];
  }, [dynamicId, group]);

  const startedAt = session?.timer_started_at && session.timer_dynamic_id === dynamicId ? new Date(session.timer_started_at).getTime() : null;
  const elapsed = startedAt ? Math.max(0, (now - startedAt) / 1000) : 0;
  const cur = currentMoment(moments ?? [], elapsed);
  const phase = cur.moment?.capsule_number ? capsulePhase(CAPSULE_PHASES, cur.elapsedInMoment) : null;

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [cur.index]);

  const start = async () => {
    const ok = await confirm({ title: 'Iniciar cronómetro de sesión', message: <>Todos los dispositivos verán el mismo cronograma a partir de la hora del servidor{Number(offset) > 0 ? `, comenzando en el minuto ${offset}` : ''}.</>, confirmText: 'Iniciar' });
    if (!ok) return;
    const { error: e } = await supabase.rpc('start_session_timer', { p_session: sessionId, p_dynamic: dynamicId, p_offset_minutes: Number(offset) || 0 });
    if (e) toast(errorMessage(e), 'error');
    else { toast('Cronómetro iniciado'); reloadApp(); }
  };
  const stop = async () => {
    const ok = await confirm({ title: 'Detener cronómetro', message: 'Se detendrá el cronograma en todos los dispositivos.', danger: true, confirmText: 'Detener' });
    if (!ok) return;
    const { error: e } = await supabase.rpc('stop_session_timer', { p_session: sessionId });
    if (e) toast(errorMessage(e), 'error');
    else reloadApp();
  };

  if (!groups.length) return <Notice tone="warn">Tu usuario no tiene grupos autorizados.</Notice>;
  if (loading && !moments) return <Spinner />;
  if (error) return <Notice tone="error">{error}</Notice>;


  return (
    <div>
      <PageHeader
        title="Guiones operativos"
        subtitle={`${group === 'A' ? 'D1-GA' : 'D1-GB'} · Dinámica ${dynamic?.number ?? '—'} · ${group === 'A' ? dynamic?.group_a_condition ?? '' : dynamic?.group_b_condition ?? ''}`}
        actions={<Button variant="secondary" icon={<BookOpen className="h-4 w-4" />} onClick={() => setDoc(group === 'A' ? 'D1-GA' : 'D1-GB')}>Documento completo</Button>}
      />
      {groups.length > 1 && <Tabs value={group} onChange={setGroup} tabs={groups.map((g) => ({ value: g, label: `Grupo ${g}` }))} />}

      {/* Cronómetro compartido */}
      <div className={cx('sticky top-[57px] z-20 mb-4 rounded-xl border bg-white p-4 shadow-sm', group === 'A' ? 'border-blue-200' : 'border-emerald-200')}>
        {startedAt ? (
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
            <div>
              <p className="text-xs text-neutral-500">Inicio {fmtTime(new Date(startedAt).toISOString())} · transcurrido {fmtDuration(elapsed)} · restante {fmtDuration(Math.max(0, TOTAL_MIN * 60 - elapsed))}</p>
              <p className={cx('mt-1 text-lg font-semibold', group === 'A' ? 'text-blue-700' : 'text-emerald-700')}>
                {cur.moment ? cur.moment.moment : elapsed >= TOTAL_MIN * 60 ? 'Sesión concluida' : '—'}
              </p>
              {phase && phase.index >= 0 && <p className="text-sm text-neutral-700">Fase de cápsula: <b>{phase.label}</b> · quedan {fmtDuration(phase.remaining)}</p>}
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-100">
                <div className={cx('h-full', group === 'A' ? 'bg-blue-600' : 'bg-emerald-600')} style={{ width: `${Math.min(100, (elapsed / (TOTAL_MIN * 60)) * 100)}%` }} />
              </div>
            </div>
            {cur.moment && (
              <div className="text-right">
                <p className="text-xs text-neutral-500">Restante del momento</p>
                <p className="text-3xl font-semibold tabular-nums">{fmtDuration(cur.remainingInMoment)}</p>
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-neutral-600">El cronómetro de esta sesión no se ha iniciado{isAdmin ? '.' : '. La administración lo inicia y aparecerá aquí automáticamente.'}</p>
        )}
        {isAdmin && (
          <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-neutral-100 pt-3">
            {!startedAt ? (
              <>
                <Field label="Iniciar desde minuto" className="w-36"><Input inputMode="numeric" value={offset} onChange={(e) => setOffset(e.target.value.replace(/\D/g, ''))} /></Field>
                <Button icon={<Play className="h-4 w-4" />} onClick={start}>Iniciar sesión</Button>
              </>
            ) : <Button variant="secondary" icon={<Pause className="h-4 w-4" />} onClick={stop}>Detener cronómetro</Button>}
          </div>
        )}
      </div>

      <Notice tone={group === 'A' ? 'info' : 'success'} className="mb-4">{group === 'A' ? GROUP_A_REMINDER : GROUP_B_REMINDER}</Notice>

      <ol className="space-y-2">
        {(moments ?? []).map((m, i) => {
          const isCur = i === cur.index && !!startedAt;
          const done = !!startedAt && elapsed / 60 >= m.end_minute;
          const pending = !m.instructions && !m.text_to_say && !m.action;
          return (
            <li key={m.id} ref={isCur ? currentRef : undefined} className={cx('rounded-xl border bg-white p-4', isCur ? (group === 'A' ? 'border-blue-500 ring-2 ring-blue-100' : 'border-emerald-500 ring-2 ring-emerald-100') : 'border-neutral-200', done && 'opacity-60')}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm tabular-nums text-neutral-500">{String(m.start_minute).padStart(2, '0')}–{String(m.end_minute).padStart(2, '0')} min</span>
                <span className="font-semibold">{m.moment}</span>
                <Badge>{m.end_minute - m.start_minute} min</Badge>
                {isCur && <Badge tone={group === 'A' ? 'blue' : 'green'}>Ahora</Badge>}
                {m.protocol_ref && <button type="button" onClick={() => setDoc(m.protocol_ref!)} className="text-xs text-neutral-500 underline">Protocolo {m.protocol_ref}</button>}
                {isAdmin && <button type="button" onClick={() => setEditing(m)} className="ml-auto rounded p-1.5 text-neutral-400 hover:bg-neutral-100" aria-label="Editar"><Pencil className="h-4 w-4" /></button>}
              </div>
              {m.capsule_number && (
                <p className="mt-1 text-xs text-neutral-500">Estructura de la cápsula: {CAPSULE_PHASES.map((p) => `${p.label} (${p.minutes} min)`).join(' → ')}</p>
              )}
              {pending ? (
                <p className="mt-2 text-sm italic text-neutral-400">Instrucciones, texto y acción pendientes de transcribir del documento oficial {group === 'A' ? 'D1-GA' : 'D1-GB'}.</p>
              ) : (
                <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-3">
                  {m.instructions && <div><dt className="text-xs font-medium text-neutral-500">Instrucciones</dt><dd className="whitespace-pre-wrap">{m.instructions}</dd></div>}
                  {m.text_to_say && <div><dt className="text-xs font-medium text-neutral-500">Texto que debe comunicar</dt><dd className="whitespace-pre-wrap rounded bg-neutral-50 p-2">“{m.text_to_say}”</dd></div>}
                  {m.action && <div><dt className="text-xs font-medium text-neutral-500">Acción</dt><dd className="whitespace-pre-wrap">{m.action}</dd></div>}
                </dl>
              )}
            </li>
          );
        })}
      </ol>

      {doc && <DocumentModal code={doc} onClose={() => setDoc(null)} />}
      {editing && <ScriptEditor m={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(true); }} />}
    </div>
  );
}

function ScriptEditor({ m, onClose, onSaved }: { m: OperationalScript; onClose: () => void; onSaved: () => void }) {
  const { toast } = useFeedback();
  const [f, setF] = useState({ moment: m.moment, instructions: m.instructions ?? '', text_to_say: m.text_to_say ?? '', action: m.action ?? '', protocol_ref: m.protocol_ref ?? '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { error } = await supabase.from('operational_scripts').update({
      moment: f.moment, instructions: f.instructions || null, text_to_say: f.text_to_say || null, action: f.action || null, protocol_ref: f.protocol_ref || null,
      source_status: f.instructions || f.text_to_say || f.action ? 'transcrito' : 'pendiente_transcripcion',
    }).eq('id', m.id);
    setBusy(false);
    if (error) return toast(errorMessage(error), 'error');
    toast('Momento actualizado');
    onSaved();
  };
  return (
    <Modal open onClose={onClose} title={`${m.start_minute}–${m.end_minute} min · ${m.moment}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={busy} onClick={save}>Guardar</Button></>}>
      <Notice tone="warn" className="mb-3">Copia el texto literal del guion oficial. No lo resumas ni lo sustituyas.</Notice>
      <div className="space-y-3">
        <Field label="Momento"><Input value={f.moment} onChange={(e) => setF({ ...f, moment: e.target.value })} /></Field>
        <Field label="Instrucciones"><Textarea rows={4} value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} /></Field>
        <Field label="Texto que debe comunicar"><Textarea rows={4} value={f.text_to_say} onChange={(e) => setF({ ...f, text_to_say: e.target.value })} /></Field>
        <Field label="Acción que debe realizar"><Textarea rows={3} value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} /></Field>
        <Field label="Protocolo aplicable (código)"><Input value={f.protocol_ref} onChange={(e) => setF({ ...f, protocol_ref: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { useAuth } from '../hooks/useAuth';
import { saveOrQueue } from '../lib/outbox';
import { errorMessage, newId, supabase } from '../lib/supabase';
import { CAPSULE_INFO, GROUP_A_REMINDER, GROUP_B_REMINDER, RESOLUTION_STATUS, SESSION_BLOCKS } from '../lib/constants';
import type { GroupCode, Interaction } from '../types/db';
import type { RosterEntry } from '../services/roster';
import { isoToZonedLocal, zonedLocalToISO } from '../utils/time';
import { ParticipantPicker } from './ParticipantPicker';
import { Button, Field, Input, Notice, SaveState, Segmented, Select, Textarea, cx, useFeedback } from './ui';

interface FormState {
  participant_ids: string[];
  interaction_code: string;
  observed_request: string;
  staff_response: string;
  outcome: string;
  resolution_status: string;
  occurred_at: string; // local Monterrey, vacío = ahora
  session_block: string;
  topic: string;
  grade: string;
  lesson_activity: string;
  duration_seconds: string;
  observable_reaction: string;
  observations: string;
  capsule_number: string;
  capsule_objective: string;
  question_raised: string;
  explanation_given: string;
  capsule_had_info: string;
  extra_explanation_needed: string;
  extra_explanation_seconds: string;
  extra_content_description: string;
}

const empty = (keep?: Partial<FormState>): FormState => ({
  participant_ids: [], interaction_code: '', observed_request: '', staff_response: '', outcome: '', resolution_status: '',
  occurred_at: '', session_block: keep?.session_block ?? '', topic: keep?.topic ?? '', grade: '', lesson_activity: keep?.lesson_activity ?? '',
  duration_seconds: '', observable_reaction: '', observations: '', capsule_number: keep?.capsule_number ?? '', capsule_objective: keep?.capsule_objective ?? '',
  question_raised: '', explanation_given: '', capsule_had_info: '', extra_explanation_needed: '', extra_explanation_seconds: '', extra_content_description: '',
});

const fromInteraction = (i: Interaction): FormState => ({
  participant_ids: (i.interaction_participants ?? []).map((x) => x.participant_id),
  interaction_code: i.interaction_code, observed_request: i.observed_request ?? '', staff_response: i.staff_response ?? '',
  outcome: i.outcome ?? '', resolution_status: i.resolution_status ?? '', occurred_at: isoToZonedLocal(i.occurred_at),
  session_block: i.session_block ?? '', topic: i.topic ?? '', grade: i.grade ? String(i.grade) : '', lesson_activity: i.lesson_activity ?? '',
  duration_seconds: i.duration_seconds != null ? String(i.duration_seconds) : '', observable_reaction: i.observable_reaction ?? '',
  observations: i.observations ?? '', capsule_number: i.capsule_number ? String(i.capsule_number) : '', capsule_objective: i.capsule_objective ?? '',
  question_raised: i.question_raised ?? '', explanation_given: i.explanation_given ?? '', capsule_had_info: i.capsule_had_info ?? '',
  extra_explanation_needed: i.extra_explanation_needed == null ? '' : i.extra_explanation_needed ? 'si' : 'no',
  extra_explanation_seconds: i.extra_explanation_seconds != null ? String(i.extra_explanation_seconds) : '',
  extra_content_description: i.extra_content_description ?? '',
});

const num = (s: string) => (s.trim() === '' ? null : Number(s));
const quickDurations = [15, 30, 60, 120, 300];

export function InteractionForm({
  group, roster, onSaved, editing, onCancel,
}: {
  group: GroupCode;
  roster: RosterEntry[];
  onSaved?: () => void;
  editing?: Interaction | null;
  onCancel?: () => void;
}) {
  const { sessionId, dynamicId, dynamic, interactionTypes } = useApp();
  const { profile, isAdmin } = useAuth();
  const { toast } = useFeedback();
  const [f, setF] = useState<FormState>(() => (editing ? fromInteraction(editing) : empty({ topic: dynamic?.topic ?? '' })));
  const [clientId, setClientId] = useState(() => editing?.client_id ?? newId());
  const [more, setMore] = useState(!!editing);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'queued' | 'error'>('idle');
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));

  const groupRoster = useMemo(() => roster.filter((r) => r.group === group), [roster, group]);
  const isB = group === 'B';
  const isExtA = group === 'A' && f.interaction_code === 'EXT';
  const canEditThis = !editing || isAdmin || editing.created_by === profile?.id;

  const validate = (): string | null => {
    if (!sessionId || !dynamicId) return 'Selecciona sesión y dinámica en la barra superior.';
    if (!f.participant_ids.length) return 'Selecciona al menos un participante.';
    if (!f.interaction_code) return 'Selecciona el código de interacción.';
    for (const k of ['duration_seconds', 'extra_explanation_seconds'] as const) {
      const v = num(f[k]);
      if (v != null && (!Number.isInteger(v) || v < 0 || v > 36000)) return 'La duración debe ser un número entero de segundos.';
    }
    return null;
  };

  const payload = () => {
    const singleGrade = f.participant_ids.length === 1 ? roster.find((r) => r.p.id === f.participant_ids[0])?.p.grade ?? null : null;
    return {
      client_id: clientId,
      session_id: sessionId,
      dynamic_id: dynamicId,
      group_code: group,
      participant_ids: f.participant_ids,
      occurred_at: f.occurred_at ? zonedLocalToISO(f.occurred_at) : new Date().toISOString(),
      session_block: f.session_block || null,
      topic: f.topic || null,
      grade: num(f.grade) ?? singleGrade,
      lesson_activity: f.lesson_activity || null,
      interaction_code: f.interaction_code,
      observed_request: f.observed_request || null,
      staff_response: f.staff_response || null,
      outcome: f.outcome || null,
      duration_seconds: num(f.duration_seconds),
      observable_reaction: f.observable_reaction || null,
      resolution_status: f.resolution_status || null,
      observations: f.observations || null,
      is_collective: f.participant_ids.length > 1,
      ...(isB
        ? {
            capsule_number: num(f.capsule_number),
            capsule_objective: f.capsule_objective || null,
            question_raised: f.question_raised || null,
            explanation_given: f.explanation_given || null,
            capsule_had_info: f.capsule_had_info || null,
            extra_explanation_needed: f.extra_explanation_needed === '' ? null : f.extra_explanation_needed === 'si',
            extra_explanation_seconds: num(f.extra_explanation_seconds),
            extra_content_description: f.extra_content_description || null,
          }
        : {}),
    };
  };

  const save = async () => {
    const v = validate();
    if (v) { setErr(v); setState('error'); return; }
    setErr(null);
    setState('saving');
    try {
      if (editing) {
        const p = payload();
        const { participant_ids, client_id: _c, session_id: _s, dynamic_id: _d, group_code: _g, ...cols } = p;
        void _c; void _s; void _d; void _g;
        const { error } = await supabase.from('interactions').update(cols).eq('id', editing.id);
        if (error) throw error;
        const prev = (editing.interaction_participants ?? []).map((x) => x.participant_id);
        const toAdd = participant_ids.filter((id) => !prev.includes(id));
        const toRemove = prev.filter((id) => !participant_ids.includes(id));
        if (toAdd.length) {
          const { error: e1 } = await supabase.from('interaction_participants').insert(toAdd.map((participant_id) => ({ interaction_id: editing.id, participant_id })));
          if (e1) throw e1;
        }
        if (toRemove.length) {
          const { error: e2 } = await supabase.from('interaction_participants').delete().eq('interaction_id', editing.id).in('participant_id', toRemove);
          if (e2) throw e2;
        }
        setState('saved');
        toast('Cambios guardados');
        onSaved?.();
        return;
      }
      const codes = f.participant_ids.map((id) => roster.find((r) => r.p.id === id)?.p.code).filter(Boolean).join(' ');
      const result = await saveOrQueue(clientId, 'interaction', `${f.interaction_code} · Grupo ${group} · ${codes}`, payload());
      setState(result);
      toast(result === 'saved' ? 'Interacción guardada' : 'Sin conexión: quedó pendiente de sincronización', result === 'saved' ? 'success' : 'warn');
      // Listo para registrar otra interacción de inmediato
      setF(empty(f));
      setClientId(newId());
      onSaved?.();
    } catch (e) {
      setErr(errorMessage(e));
      setState('error');
    }
  };

  const codeTone = group === 'A' ? 'border-blue-600 bg-blue-600 text-white' : 'border-emerald-600 bg-emerald-600 text-white';

  return (
    <div className="space-y-4">
      <Notice tone={group === 'A' ? 'info' : 'success'}>{group === 'A' ? GROUP_A_REMINDER : GROUP_B_REMINDER}</Notice>

      <Field label={isB ? 'Participantes (selecciona varios si fue una explicación colectiva)' : 'Participante(s)'} required>
        <ParticipantPicker roster={groupRoster} selected={f.participant_ids} onChange={(ids) => set('participant_ids', ids)} accent={group} />
        {f.participant_ids.length > 1 && (
          <p className="mt-1 text-xs text-neutral-600">Se guardará como <b>1 evento</b> con <b>{f.participant_ids.length} participantes</b> involucrados.</p>
        )}
      </Field>

      <Field label="Código de interacción" required>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {interactionTypes.map((t) => (
            <button
              key={t.code}
              type="button"
              onClick={() => set('interaction_code', t.code)}
              className={cx('min-h-12 rounded-lg border px-2 py-1.5 text-left', f.interaction_code === t.code ? codeTone : 'border-neutral-300 bg-white hover:bg-neutral-50')}
            >
              <span className="block font-mono text-sm font-semibold">{t.code}</span>
              <span className={cx('block text-xs', f.interaction_code === t.code ? 'text-white/90' : 'text-neutral-500')}>{t.label}</span>
            </button>
          ))}
        </div>
      </Field>
      {isExtA && (
        <Notice tone="warn">
          Una explicación adicional en el Grupo A <b>podría constituir una desviación del protocolo</b>. Regístrala tal como ocurrió; quedará marcada para revisión.
        </Notice>
      )}

      {isB ? (
        <>
          <Field label="Duda planteada">
            <Textarea value={f.question_raised} onChange={(e) => set('question_raised', e.target.value)} placeholder="Descripción breve de la duda" />
          </Field>
          <Field label="Explicación proporcionada">
            <Textarea value={f.explanation_given} onChange={(e) => set('explanation_given', e.target.value)} />
          </Field>
          <Field label="Número de cápsula">
            <Segmented value={f.capsule_number} onChange={(v) => set('capsule_number', v === f.capsule_number ? '' : v)} options={['1', '2', '3', '4', '5', '6', '7'].map((v) => ({ value: v, label: v, tone: codeTone }))} />
          </Field>
        </>
      ) : (
        <>
          <Field label="Solicitud o conducta observada">
            <Textarea value={f.observed_request} onChange={(e) => set('observed_request', e.target.value)} placeholder="Descripción breve y objetiva" />
          </Field>
          <Field label="Respuesta del facilitador">
            <Textarea value={f.staff_response} onChange={(e) => set('staff_response', e.target.value)} />
          </Field>
        </>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Resultado">
          <Input value={f.outcome} onChange={(e) => set('outcome', e.target.value)} />
        </Field>
        <Field label="Estado de resolución">
          <Select value={f.resolution_status} onChange={(e) => set('resolution_status', e.target.value)} placeholder="—" options={Object.entries(RESOLUTION_STATUS).map(([value, label]) => ({ value, label }))} />
        </Field>
      </div>

      <button type="button" onClick={() => setMore((m) => !m)} className="flex w-full items-center justify-between rounded-lg bg-neutral-50 px-3 py-2.5 text-sm font-medium text-neutral-700">
        Más campos de la bitácora {isB ? '(D1-BB)' : '(D1-BA)'} {more ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>

      {more && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Hora del evento" hint="Vacío = hora actual al guardar (America/Monterrey)">
              <Input type="datetime-local" value={f.occurred_at} onChange={(e) => set('occurred_at', e.target.value)} />
            </Field>
            <Field label="Bloque de la sesión">
              <Select value={f.session_block} onChange={(e) => set('session_block', e.target.value)} placeholder="—" options={SESSION_BLOCKS.map((b) => ({ value: b, label: b }))} />
            </Field>
            <Field label="Tema">
              <Input value={f.topic} onChange={(e) => set('topic', e.target.value)} />
            </Field>
            <Field label="Grado" hint="Si hay un solo participante, se toma su grado">
              <Select value={f.grade} onChange={(e) => set('grade', e.target.value)} placeholder="—" options={[{ value: 1, label: 'Primero' }, { value: 2, label: 'Segundo' }, { value: 3, label: 'Tercero' }]} />
            </Field>
            <Field label="Lección o actividad">
              <Input value={f.lesson_activity} onChange={(e) => set('lesson_activity', e.target.value)} />
            </Field>
            <Field label="Duración (segundos)">
              <Input inputMode="numeric" value={f.duration_seconds} onChange={(e) => set('duration_seconds', e.target.value.replace(/\D/g, ''))} />
              <div className="mt-1 flex flex-wrap gap-1">
                {quickDurations.map((s) => (
                  <button key={s} type="button" onClick={() => set('duration_seconds', String(s))} className="rounded-md border border-neutral-200 px-2 py-0.5 text-xs text-neutral-600 hover:bg-neutral-50">
                    {s < 60 ? `${s}s` : `${s / 60}min`}
                  </button>
                ))}
              </div>
            </Field>
          </div>
          {isB && (
            <>
              <Field label="Solicitud o conducta observada">
                <Textarea value={f.observed_request} onChange={(e) => set('observed_request', e.target.value)} />
              </Field>
              <Field label="Respuesta del instructor">
                <Textarea value={f.staff_response} onChange={(e) => set('staff_response', e.target.value)} />
              </Field>
              <Field label="Objetivo de la cápsula (cuando corresponda)">
                <Input value={f.capsule_objective} onChange={(e) => set('capsule_objective', e.target.value)} />
              </Field>
              <Field label="¿La cápsula contenía la información necesaria?">
                <Segmented value={f.capsule_had_info} onChange={(v) => set('capsule_had_info', v === f.capsule_had_info ? '' : v)} options={Object.entries(CAPSULE_INFO).map(([value, label]) => ({ value, label }))} />
              </Field>
              <Field label="¿Fue necesaria una explicación adicional?">
                <Segmented value={f.extra_explanation_needed} onChange={(v) => set('extra_explanation_needed', v === f.extra_explanation_needed ? '' : v)} options={[{ value: 'si', label: 'Sí' }, { value: 'no', label: 'No' }]} />
              </Field>
              {f.extra_explanation_needed === 'si' && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Duración de la explicación (segundos)">
                    <Input inputMode="numeric" value={f.extra_explanation_seconds} onChange={(e) => set('extra_explanation_seconds', e.target.value.replace(/\D/g, ''))} />
                  </Field>
                  <Field label="Descripción del contenido adicional">
                    <Textarea value={f.extra_content_description} onChange={(e) => set('extra_content_description', e.target.value)} />
                  </Field>
                </div>
              )}
            </>
          )}
          <Field label="Reacción observable">
            <Input value={f.observable_reaction} onChange={(e) => set('observable_reaction', e.target.value)} />
          </Field>
          <Field label="Observaciones">
            <Textarea value={f.observations} onChange={(e) => set('observations', e.target.value)} />
          </Field>
        </div>
      )}

      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 bg-white px-4 py-3">
        <SaveState state={state} error={err} />
        <div className="ml-auto flex gap-2">
          {onCancel && <Button variant="secondary" onClick={onCancel}>Cancelar</Button>}
          <Button size="lg" variant={group === 'A' ? 'groupA' : 'groupB'} onClick={save} loading={state === 'saving'} disabled={!canEditThis}>
            {editing ? 'Guardar cambios' : 'Guardar interacción'}
          </Button>
        </div>
      </div>
      <p className="text-xs text-neutral-400">Se registran automáticamente: fecha, hora, grupo {group}, dinámica {dynamic?.number ?? '—'} y responsable ({profile?.full_name || profile?.email}).</p>
    </div>
  );
}

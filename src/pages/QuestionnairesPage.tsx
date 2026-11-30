import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ExternalLink, KeyRound, PenLine, XCircle } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { useAuth } from '../hooks/useAuth';
import { useAsync } from '../hooks/useAsync';
import { useRealtime } from '../hooks/useRealtime';
import { Badge, Button, Field, GroupBadge, Input, Modal, Notice, PageHeader, Segmented, Select, Spinner, Textarea, useFeedback } from '../components/ui';
import { errorMessage, supabase } from '../lib/supabase';
import { GENDER_OPTIONS, LIKERT, gradeLabel } from '../lib/constants';
import { fetchRoster, type RosterEntry } from '../services/roster';
import type { AccessToken, DemographicResponse, QuestionnaireSubmission, QuestionnaireTemplate } from '../types/db';
import { dateAndTimeToISO, fmtDateTime, fmtTime, isoToZonedTime } from '../utils/time';

const PURPOSES = [
  { value: 'demografico', label: 'Datos demográficos' },
  { value: 'cuestionario', label: 'Cuestionario de salida' },
  { value: 'resumen', label: 'Resumen de comprensión' },
];

export function portalLink(code: string) {
  return `${window.location.origin}${window.location.pathname}#/p/${code}`;
}

export default function QuestionnairesPage() {
  const { sessionId, dynamicId, session } = useApp();
  const { isAdmin, canTakeAttendance, canGroup } = useAuth();
  const { toast, confirm } = useFeedback();
  const [issued, setIssued] = useState<{ entry: RosterEntry; code: string; expires: string } | null>(null);
  const [issueFor, setIssueFor] = useState<RosterEntry | null>(null);
  const [transcribe, setTranscribe] = useState<RosterEntry | null>(null);
  const [demoFor, setDemoFor] = useState<RosterEntry | null>(null);

  const { data, loading, error, reload } = useAsync(async () => {
    const [roster, subs, dems, sums, toks, tpls] = await Promise.all([
      fetchRoster(sessionId, dynamicId),
      supabase.from('questionnaire_submissions').select('*').eq('session_id', sessionId!),
      supabase.from('demographic_responses').select('*').eq('session_id', sessionId!),
      supabase.from('comprehension_summaries').select('participant_id, status').eq('session_id', sessionId!).eq('dynamic_id', dynamicId!),
      supabase.from('participant_access_tokens').select('*').eq('session_id', sessionId!).eq('dynamic_id', dynamicId!).is('revoked_at', null).order('created_at', { ascending: false }),
      supabase.from('questionnaire_templates').select('*, questionnaire_questions(*)').eq('dynamic_id', dynamicId!),
    ]);
    return {
      roster: roster.filter((r) => r.group && canGroup(r.group)),
      subs: (subs.data ?? []) as QuestionnaireSubmission[],
      dems: (dems.data ?? []) as DemographicResponse[],
      sums: (sums.data ?? []) as { participant_id: string; status: string }[],
      tokens: ((toks.data ?? []) as AccessToken[]).filter((t) => new Date(t.expires_at) > new Date()),
      templates: (tpls.data ?? []) as QuestionnaireTemplate[],
    };
  }, [sessionId, dynamicId]);
  useRealtime(['group_assignments'], () => reload(true), 15000);

  const revoke = async (t: AccessToken, code: string) => {
    const ok = await confirm({ title: 'Revocar acceso', message: `El código de ${code} dejará de funcionar de inmediato.`, danger: true, confirmText: 'Revocar' });
    if (!ok) return;
    const { error: e } = await supabase.rpc('revoke_participant_token', { p_token: t.id });
    if (e) toast(errorMessage(e), 'error');
    else { toast('Acceso revocado'); reload(true); }
  };

  if (loading && !data) return <Spinner />;
  if (error) return <Notice tone="error">{error}</Notice>;

  const statusBadge = (s: string | undefined) => s === 'entregado' ? <Badge tone="green">Entregado</Badge> : s === 'borrador' ? <Badge tone="amber">Borrador</Badge> : <Badge>Pendiente</Badge>;

  return (
    <div>
      <PageHeader title="Cuestionarios y accesos de participantes" subtitle="D1-EA / D1-EB, datos demográficos y resumen de comprensión" />
      <Notice tone="info" className="mb-4">
        Genera un <b>código temporal</b> para cada participante (válido 4 horas, revocable). El participante lo abre por QR o enlace; la URL no contiene su nombre y solo da acceso a sus propios formularios.
        El grupo se toma de la asignación vigente de {session?.label}.
      </Notice>
      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
            <tr><th className="px-3 py-2">Participante</th><th className="px-3 py-2">Grupo</th><th className="px-3 py-2">Demográficos</th><th className="px-3 py-2">Cuestionario</th><th className="px-3 py-2">Resumen</th><th className="px-3 py-2">Acceso vigente</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {data!.roster.map((r) => {
              const tpl = data!.templates.find((t) => t.group_code === r.group);
              const sub = data!.subs.find((s) => s.participant_id === r.p.id && s.template_id === tpl?.id);
              const dem = data!.dems.find((d) => d.participant_id === r.p.id);
              const sum = data!.sums.find((s) => s.participant_id === r.p.id);
              const tok = data!.tokens.find((t) => t.participant_id === r.p.id);
              return (
                <tr key={r.p.id}>
                  <td className="px-3 py-2"><span className="font-mono text-xs">{r.p.code}</span> {r.name}</td>
                  <td className="px-3 py-2"><GroupBadge group={r.group} /></td>
                  <td className="px-3 py-2">{dem ? <Badge tone="green">Recopilado</Badge> : <Badge>Pendiente</Badge>}</td>
                  <td className="px-3 py-2">{statusBadge(sub?.status)} {sub?.capture_mode === 'transcripcion_papel' && <Badge>papel</Badge>}</td>
                  <td className="px-3 py-2">{statusBadge(sum?.status)}</td>
                  <td className="px-3 py-2 text-xs">
                    {tok ? <span className="flex items-center gap-1">hasta {fmtTime(tok.expires_at)}{tok.last_used_at && ' · usado'}
                      <button type="button" onClick={() => revoke(tok, r.p.code)} className="text-red-600" aria-label="Revocar"><XCircle className="h-4 w-4" /></button></span> : <span className="text-neutral-400">—</span>}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      {(isAdmin || canTakeAttendance) && <Button size="sm" variant="secondary" icon={<KeyRound className="h-4 w-4" />} onClick={() => setIssueFor(r)}>Acceso</Button>}
                      {isAdmin && <Button size="sm" variant="ghost" icon={<PenLine className="h-4 w-4" />} onClick={() => setTranscribe(r)} disabled={sub?.status === 'entregado'}>Papel</Button>}
                      {isAdmin && !dem && <Button size="sm" variant="ghost" onClick={() => setDemoFor(r)}>Demog.</Button>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!data!.roster.length && <p className="px-3 py-6 text-center text-sm text-neutral-500">No hay participantes con grupo asignado en esta sesión/dinámica.</p>}
      </div>

      {issueFor && <IssueModal entry={issueFor} onClose={() => setIssueFor(null)} onIssued={(code, expires) => { setIssued({ entry: issueFor, code, expires }); setIssueFor(null); reload(true); }} />}
      {issued && <IssuedModal {...issued} onClose={() => setIssued(null)} />}
      {transcribe && <TranscribeQuestionnaire entry={transcribe} template={data!.templates.find((t) => t.group_code === transcribe.group) ?? null} onClose={() => setTranscribe(null)} onSaved={() => { setTranscribe(null); reload(true); }} />}
      {demoFor && <TranscribeDemographic entry={demoFor} onClose={() => setDemoFor(null)} onSaved={() => { setDemoFor(null); reload(true); }} />}
    </div>
  );
}

function IssueModal({ entry, onClose, onIssued }: { entry: RosterEntry; onClose: () => void; onIssued: (code: string, expires: string) => void }) {
  const { sessionId, dynamicId } = useApp();
  const { toast } = useFeedback();
  const [purposes, setPurposes] = useState<string[]>(PURPOSES.map((p) => p.value));
  const [hours, setHours] = useState('4');
  const [busy, setBusy] = useState(false);
  const issue = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc('issue_participant_token', { p_participant: entry.p.id, p_session: sessionId, p_dynamic: dynamicId, p_purposes: purposes, p_hours: Number(hours) });
    setBusy(false);
    if (error) return toast(errorMessage(error), 'error');
    const row = (data as { access_code: string; expires_at: string }[])[0];
    onIssued(row.access_code, row.expires_at);
  };
  return (
    <Modal open onClose={onClose} title={`Acceso para ${entry.p.code}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={busy} disabled={!purposes.length} onClick={issue}>Generar código</Button></>}>
      <div className="space-y-4">
        <Field label="Formularios habilitados">
          <div className="space-y-1.5">
            {PURPOSES.map((p) => (
              <label key={p.value} className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4" checked={purposes.includes(p.value)} onChange={(e) => setPurposes((cur) => e.target.checked ? [...cur, p.value] : cur.filter((x) => x !== p.value))} /> {p.label}
              </label>
            ))}
          </div>
        </Field>
        <Field label="Vigencia"><Select value={hours} onChange={(e) => setHours(e.target.value)} options={[1, 2, 4, 8].map((h) => ({ value: h, label: `${h} hora(s)` }))} /></Field>
        <p className="text-xs text-neutral-500">Generar un código nuevo revoca el anterior de este participante. El código solo se muestra una vez.</p>
      </div>
    </Modal>
  );
}

function IssuedModal({ entry, code, expires, onClose }: { entry: RosterEntry; code: string; expires: string; onClose: () => void }) {
  const [qr, setQr] = useState<string | null>(null);
  const link = portalLink(code);
  useEffect(() => {
    QRCode.toDataURL(link, { margin: 1, width: 320, errorCorrectionLevel: 'M' }).then(setQr);
  }, [link]);
  return (
    <Modal open onClose={onClose} title={`Código de ${entry.p.code}`} footer={<>
      <Button variant="secondary" icon={<ExternalLink className="h-4 w-4" />} onClick={() => window.open(link, '_blank', 'noopener')}>Abrir en este dispositivo</Button>
      <Button onClick={onClose}>Listo</Button>
    </>}>
      <div className="flex flex-col items-center gap-3 text-center">
        {qr ? <img src={qr} alt="Código QR de acceso" className="h-64 w-64" /> : <Spinner />}
        <p className="font-mono text-3xl font-semibold tracking-widest">{code}</p>
        <p className="text-sm text-neutral-600">Válido hasta {fmtDateTime(expires)}. El participante puede escanear el QR o entrar a <b>Acceso de participantes</b> y escribir el código.</p>
        <Notice tone="warn">Este código no se volverá a mostrar. No lo compartas con otros participantes.</Notice>
      </div>
    </Modal>
  );
}

function TranscribeQuestionnaire({ entry, template, onClose, onSaved }: { entry: RosterEntry; template: QuestionnaireTemplate | null; onClose: () => void; onSaved: () => void }) {
  const { sessionId, session } = useApp();
  const { toast, confirm } = useFeedback();
  const [ans, setAns] = useState<Record<string, { n: number | null; t: string }>>({});
  const [time, setTime] = useState(isoToZonedTime(new Date().toISOString()));
  const [busy, setBusy] = useState(false);
  if (!template) return <Modal open onClose={onClose} title="Sin cuestionario"><Notice tone="warn">No hay cuestionario para el grupo de este participante.</Notice></Modal>;
  const qs = [...(template.questionnaire_questions ?? [])].sort((a, b) => a.number - b.number);
  const save = async () => {
    const ok = await confirm({ title: 'Guardar transcripción', message: 'Se registrará como entregado y transcrito de papel. Las preguntas sin respuesta se guardan como nulas (nunca como cero). No podrá modificarse después.' });
    if (!ok) return;
    setBusy(true);
    try {
      const submitted = dateAndTimeToISO(session!.session_date, time);
      // upsert: si un intento previo falló a medias, reintentar no duplica
      const { data: sub, error } = await supabase.from('questionnaire_submissions').upsert({
        template_id: template.id, participant_id: entry.p.id, session_id: sessionId, group_code: entry.group,
        status: 'borrador', capture_mode: 'transcripcion_papel', started_at: submitted,
      }, { onConflict: 'template_id,participant_id,session_id' }).select('id').single();
      if (error) throw error;
      const { error: e2 } = await supabase.from('questionnaire_answers').upsert(qs.map((q) => ({
        submission_id: sub.id, question_id: q.id,
        value_numeric: q.qtype === 'likert4' ? ans[q.id]?.n ?? null : null,
        value_text: q.qtype === 'abierta' ? (ans[q.id]?.t?.trim() || null) : null,
      })), { onConflict: 'submission_id,question_id' });
      if (e2) throw e2;
      const { error: e3 } = await supabase.from('questionnaire_submissions').update({ status: 'entregado', submitted_at: submitted }).eq('id', sub.id);
      if (e3) throw e3;
      toast('Cuestionario transcrito');
      onSaved();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open wide onClose={onClose} title={`Transcribir ${template.code} · ${entry.p.code}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={busy} onClick={save}>Guardar transcripción</Button></>}>
      <div className="space-y-4">
        <Field label="Hora de entrega (papel)" className="w-40"><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
        {qs.map((q) => (
          <Field key={q.id} label={`${q.number}. ${q.text}`}>
            {q.qtype === 'likert4' ? (
              <Segmented value={ans[q.id]?.n ?? null} onChange={(v) => setAns((a) => ({ ...a, [q.id]: { n: a[q.id]?.n === v ? null : v, t: '' } }))} options={LIKERT.map((l) => ({ value: l.value, label: `${l.value} · ${l.label}` }))} />
            ) : <Textarea value={ans[q.id]?.t ?? ''} onChange={(e) => setAns((a) => ({ ...a, [q.id]: { n: null, t: e.target.value } }))} />}
          </Field>
        ))}
        <p className="text-xs text-neutral-500">Transcribe literalmente. Deja sin marcar las preguntas que el participante omitió.</p>
      </div>
    </Modal>
  );
}

function TranscribeDemographic({ entry, onClose, onSaved }: { entry: RosterEntry; onClose: () => void; onSaved: () => void }) {
  const { sessionId, dynamicId } = useApp();
  const { toast } = useFeedback();
  const [age, setAge] = useState(entry.p.age?.toString() ?? '');
  const [grade, setGrade] = useState(entry.p.grade?.toString() ?? '');
  const [gender, setGender] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { error } = await supabase.from('demographic_responses').insert({
      participant_id: entry.p.id, session_id: sessionId, dynamic_id: dynamicId, age: age ? Number(age) : null, grade: grade ? Number(grade) : null,
      gender: gender || null, group_code: entry.group, source: 'personal',
    });
    setBusy(false);
    if (error) return toast(errorMessage(error), 'error');
    toast('Datos demográficos guardados');
    onSaved();
  };
  return (
    <Modal open onClose={onClose} title={`Datos demográficos · ${entry.p.code}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={busy} onClick={save}>Guardar</Button></>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Edad"><Input inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, ''))} /></Field>
          <Field label="Grado"><Select value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="—" options={[1, 2, 3].map((g) => ({ value: g, label: gradeLabel(g) }))} /></Field>
        </div>
        <Field label="Género con el que se identifica (opcional)"><Select value={gender} onChange={(e) => setGender(e.target.value)} placeholder="Sin respuesta" options={GENDER_OPTIONS} /></Field>
        <p className="text-xs text-neutral-500">Captura administrativa (fuente: personal). No se infiere el género: déjalo vacío si el participante no lo indicó.</p>
      </div>
    </Modal>
  );
}

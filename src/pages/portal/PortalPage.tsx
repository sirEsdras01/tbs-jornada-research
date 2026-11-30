import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ClipboardList, Loader2, PenSquare, UserRound } from 'lucide-react';
import { Button, Notice, cx } from '../../components/ui';
import { isConfigured } from '../../lib/supabase';
import { GENDER_OPTIONS, GRADE_OPTIONS, LIKERT, QUESTIONNAIRE_INTRO, SUMMARY_INSTRUCTIONS, SUMMARY_MINUTES } from '../../lib/constants';
import { PortalError, portalCall, type PortalState } from '../../services/portal';
import { fmtDuration } from '../../utils/time';

const CODE_KEY = 'tbs-portal-code';
type View = 'home' | 'demografico' | 'cuestionario' | 'resumen' | 'gracias';

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-neutral-50">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-4 py-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-neutral-900 text-[10px] font-bold text-white">TBS</div>
          <p className="text-sm font-semibold">The Big Science · Jornada de Exploración Científica</p>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-6 pb-24">{children}</main>
    </div>
  );
}

export default function PortalPage() {
  const params = useParams();
  const navigate = useNavigate();
  const [code, setCode] = useState<string | null>(() => sessionStorage.getItem(CODE_KEY));
  const [input, setInput] = useState('');
  const [state, setState] = useState<PortalState | null>(null);
  const [view, setView] = useState<View>('home');
  const [thanks, setThanks] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // El código llega en el fragmento (#/p/CODIGO): se guarda solo en esta pestaña y se retira de la URL.
  useEffect(() => {
    if (params.code) {
      sessionStorage.setItem(CODE_KEY, params.code);
      setCode(params.code);
      navigate('/p', { replace: true });
    }
  }, [params.code, navigate]);

  const open = useCallback(async (c: string) => {
    setLoading(true);
    setError(null);
    try {
      const s = await portalCall<PortalState>({ action: 'open', code: c });
      setState(s);
      sessionStorage.setItem(CODE_KEY, c);
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof PortalError && e.status === 401) {
        sessionStorage.removeItem(CODE_KEY);
        setCode(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (code && !state) open(code);
  }, [code, state, open]);

  const finish = () => {
    sessionStorage.removeItem(CODE_KEY);
    Object.keys(sessionStorage).filter((k) => k.startsWith('tbs-portal-draft')).forEach((k) => sessionStorage.removeItem(k));
    setCode(null);
    setState(null);
    setView('home');
  };

  const done = async (msg: string) => {
    setThanks(msg);
    setView('gracias');
    if (code) {
      try { setState(await portalCall<PortalState>({ action: 'open', code })); } catch { /* el código pudo vencer */ }
    }
  };

  if (!isConfigured) return <Shell><Notice tone="error">La aplicación no está configurada.</Notice></Shell>;

  if (!code || !state) {
    const submit = (e: FormEvent) => {
      e.preventDefault();
      const c = input.trim().toUpperCase();
      if (c) { setCode(c); open(c); }
    };
    return (
      <Shell>
        <h1 className="text-2xl font-semibold">¡Hola!</h1>
        <p className="mt-1 text-neutral-600">Escribe el código que te dio el equipo, o escanea el código QR.</p>
        {loading ? <p className="mt-6 flex items-center gap-2 text-neutral-500"><Loader2 className="h-4 w-4 animate-spin" /> Abriendo…</p> : (
          <form onSubmit={submit} className="mt-6 space-y-3">
            <input value={input} onChange={(e) => setInput(e.target.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX" autoCapitalize="characters" autoComplete="off" spellCheck={false}
              className="h-16 w-full rounded-xl border border-neutral-300 bg-white px-4 text-center font-mono text-2xl tracking-widest focus:border-neutral-900 focus:outline-none" />
            <Button type="submit" size="lg" className="w-full">Entrar</Button>
          </form>
        )}
        {error && <Notice tone="error" className="mt-4">{error}</Notice>}
        {error && code && !loading && <Button variant="secondary" size="lg" className="mt-3 w-full" onClick={() => open(code)}>Reintentar</Button>}
      </Shell>
    );
  }

  const avail = (p: string) => state.purposes.includes(p);
  return (
    <Shell>
      {view !== 'home' && view !== 'gracias' && (
        <button type="button" onClick={() => setView('home')} className="mb-4 inline-flex items-center gap-1 text-sm text-neutral-600"><ArrowLeft className="h-4 w-4" /> Volver</button>
      )}
      {view === 'home' && (
        <div>
          <p className="text-sm text-neutral-500">Tu identificador</p>
          <h1 className="font-mono text-3xl font-semibold">{state.participant_code}</h1>
          <p className="mt-1 text-sm text-neutral-500">Dinámica {state.dynamic.number}{state.dynamic.topic ? ` · ${state.dynamic.topic}` : ''}</p>
          <div className="mt-6 space-y-3">
            {avail('demografico') && <Tile icon={<UserRound className="h-6 w-6" />} title="Datos generales" done={state.demographic.submitted} onClick={() => setView('demografico')} />}
            {avail('resumen') && <Tile icon={<PenSquare className="h-6 w-6" />} title="Resumen de lo que aprendiste" done={state.summary.status === 'entregado'} onClick={() => setView('resumen')} />}
            {avail('cuestionario') && state.questionnaire && <Tile icon={<ClipboardList className="h-6 w-6" />} title="Cuestionario de experiencia" done={state.questionnaire.status === 'entregado'} onClick={() => setView('cuestionario')} />}
            {avail('cuestionario') && !state.questionnaire && <Notice tone="warn">El cuestionario aún no está disponible para ti. Avisa al equipo.</Notice>}
          </div>
          <Button variant="secondary" size="lg" className="mt-8 w-full" onClick={finish}>Terminar y salir</Button>
        </div>
      )}
      {view === 'demografico' && code && <DemographicForm code={code} state={state} onDone={() => done('Gracias. Tus datos quedaron guardados.')} />}
      {view === 'cuestionario' && code && state.questionnaire && <QuestionnaireForm code={code} q={state.questionnaire} onDone={() => done('¡Gracias por compartir tu experiencia! Tus respuestas quedaron guardadas.')} />}
      {view === 'resumen' && code && <SummaryForm code={code} s={state.summary} onDone={() => done('¡Gracias! Tu resumen quedó entregado.')} />}
      {view === 'gracias' && (
        <div className="py-10 text-center">
          <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" />
          <p className="mt-4 text-xl font-semibold">{thanks}</p>
          <div className="mt-8 flex flex-col gap-2">
            <Button size="lg" onClick={() => setView('home')}>Volver al inicio</Button>
            <Button size="lg" variant="secondary" onClick={finish}>Terminar y salir</Button>
          </div>
        </div>
      )}
    </Shell>
  );
}

function Tile({ icon, title, done, onClick }: { icon: ReactNode; title: string; done: boolean; onClick: () => void }) {
  return (
    <button type="button" disabled={done} onClick={onClick} className={cx('flex w-full items-center gap-4 rounded-2xl border p-5 text-left', done ? 'border-emerald-200 bg-emerald-50' : 'border-neutral-200 bg-white hover:bg-neutral-50')}>
      <span className={done ? 'text-emerald-600' : 'text-neutral-900'}>{done ? <CheckCircle2 className="h-6 w-6" /> : icon}</span>
      <span className="flex-1 text-lg font-medium">{title}</span>
      <span className="text-sm text-neutral-500">{done ? 'Entregado' : 'Abrir'}</span>
    </button>
  );
}

function Choice<T extends string | number>({ value, onChange, options, columns = 1 }: { value: T | null; onChange: (v: T | null) => void; options: { value: T; label: string }[]; columns?: number }) {
  return (
    <div className={cx('grid gap-2', columns === 2 && 'sm:grid-cols-2', columns === 4 && 'grid-cols-2 sm:grid-cols-4')}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" onClick={() => onChange(value === o.value ? null : o.value)}
          className={cx('min-h-14 rounded-xl border-2 px-3 py-2 text-base font-medium', value === o.value ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 bg-white text-neutral-800')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function DemographicForm({ code, state, onDone }: { code: string; state: PortalState; onDone: () => void }) {
  const [firstName, setFirstName] = useState(state.demographic.first_name ?? '');
  const [age, setAge] = useState(state.demographic.prefill.age?.toString() ?? '');
  const [grade, setGrade] = useState<number | null>(state.demographic.prefill.grade);
  const [gender, setGender] = useState<string | null>(state.demographic.gender);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    const a = age ? Number(age) : null;
    if (a != null && (a < 8 || a > 20)) return setErr('Revisa tu edad.');
    setBusy(true);
    setErr(null);
    try {
      await portalCall({ action: 'save_demographic', code, data: { first_name: firstName, age: a, grade, gender } });
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Datos generales</h1>
      <div><p className="mb-1 font-medium">Identificador</p><p className="font-mono text-xl">{state.participant_code}</p></div>
      <label className="block"><span className="mb-1 block font-medium">Nombre de pila <span className="font-normal text-neutral-500">(opcional)</span></span>
        <input value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={60} className="h-14 w-full rounded-xl border border-neutral-300 px-4 text-lg" /></label>
      <label className="block"><span className="mb-1 block font-medium">Edad</span>
        <input inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, '').slice(0, 2))} className="h-14 w-32 rounded-xl border border-neutral-300 px-4 text-lg" /></label>
      <div><p className="mb-2 font-medium">Grado de secundaria</p><Choice value={grade} onChange={setGrade} options={GRADE_OPTIONS} columns={4} /></div>
      <div><p className="mb-2 font-medium">Género con el que te identificas <span className="font-normal text-neutral-500">(opcional)</span></p><Choice value={gender} onChange={setGender} options={GENDER_OPTIONS} columns={2} /></div>
      <div><p className="mb-1 font-medium">Grupo</p><p className="text-lg">{state.group_code ? `Grupo ${state.group_code}` : 'Sin asignar'}</p></div>
      {err && <Notice tone="error">{err}</Notice>}
      <Button size="lg" className="w-full" loading={busy} onClick={submit}>Enviar</Button>
    </div>
  );
}

function useDraft<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try { const s = sessionStorage.getItem(key); return s ? JSON.parse(s) : initial; } catch { return initial; }
  });
  const set = (nv: T) => { setV(nv); sessionStorage.setItem(key, JSON.stringify(nv)); };
  return [v, set];
}

function QuestionnaireForm({ code, q, onDone }: { code: string; q: NonNullable<PortalState['questionnaire']>; onDone: () => void }) {
  const [answers, setAnswers] = useDraft<Record<string, { n: number | null; t: string | null }>>(`tbs-portal-draft-q-${code}`, q.answers ?? {});
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const autosave = (next: typeof answers) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setSaveState('saving');
      try { await portalCall({ action: 'save_questionnaire', code, answers: next, submit: false }); setSaveState('saved'); }
      catch { setSaveState('error'); }
    }, 1500);
  };
  const setA = (id: string, val: { n: number | null; t: string | null }) => {
    const next = { ...answers, [id]: val };
    setAnswers(next);
    autosave(next);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const unanswered = q.questions.filter((x) => { const a = answers[x.id]; return !a || (a.n == null && !a.t?.trim()); }).length;
  const submit = async () => {
    clearTimeout(timer.current);
    setBusy(true);
    setErr(null);
    try {
      await portalCall({ action: 'save_questionnaire', code, answers, submit: true });
      sessionStorage.removeItem(`tbs-portal-draft-q-${code}`);
      onDone();
    } catch (e) {
      setErr((e as Error).message);
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">¿Cómo te fue?</h1>
        <p className="mt-2 rounded-xl bg-blue-50 p-4 text-base text-blue-900">{q.intro || QUESTIONNAIRE_INTRO}</p>
      </div>
      {q.questions.map((x) => (
        <div key={x.id}>
          <p className="mb-3 text-lg font-medium"><span className="text-neutral-400">{x.number}.</span> {x.text}</p>
          {x.qtype === 'likert4' ? (
            <Choice value={answers[x.id]?.n ?? null} onChange={(v) => setA(x.id, { n: v, t: null })} options={LIKERT.map((l) => ({ value: l.value, label: l.label }))} />
          ) : (
            <textarea rows={4} value={answers[x.id]?.t ?? ''} onChange={(e) => setA(x.id, { n: null, t: e.target.value })} maxLength={4000}
              className="w-full rounded-xl border border-neutral-300 p-3 text-base focus:border-neutral-900 focus:outline-none" placeholder="Escribe aquí (opcional)" />
          )}
          {x.qtype === 'likert4' && <p className="mt-1 text-xs text-neutral-400">Toca de nuevo para quitar tu respuesta.</p>}
        </div>
      ))}
      <p className="text-xs text-neutral-500">{saveState === 'saving' ? 'Guardando borrador…' : saveState === 'saved' ? 'Borrador guardado' : saveState === 'error' ? 'No se pudo guardar el borrador; se intentará al enviar.' : ''}</p>
      {err && <Notice tone="error">{err}</Notice>}
      {!confirming ? (
        <Button size="lg" className="w-full" onClick={() => setConfirming(true)}>Enviar respuestas</Button>
      ) : (
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="font-medium">¿Enviar ahora?</p>
          {unanswered > 0 && <p className="mt-1 text-sm text-neutral-600">Dejaste {unanswered} pregunta(s) sin responder. Está bien si así lo decidiste.</p>}
          <p className="mt-1 text-sm text-neutral-600">Después de enviar ya no podrás cambiar tus respuestas.</p>
          <div className="mt-3 flex gap-2"><Button variant="secondary" size="lg" className="flex-1" onClick={() => setConfirming(false)}>Revisar</Button><Button size="lg" className="flex-1" loading={busy} onClick={submit}>Enviar</Button></div>
        </div>
      )}
    </div>
  );
}

function SummaryForm({ code, s, onDone }: { code: string; s: PortalState['summary']; onDone: () => void }) {
  const [text, setText] = useDraft<string>(`tbs-portal-draft-s-${code}`, s.text ?? '');
  const [startedAt] = useState(() => s.started_at ?? sessionStorage.getItem(`tbs-portal-draft-start-${code}`) ?? new Date().toISOString());
  const [now, setNow] = useState(Date.now());
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    sessionStorage.setItem(`tbs-portal-draft-start-${code}`, startedAt);
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(id); clearTimeout(timer.current); };
  }, [code, startedAt]);

  const change = (v: string) => {
    setText(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setSaveState('saving');
      try { await portalCall({ action: 'save_summary', code, text: v, submit: false, started_at: startedAt }); setSaveState('saved'); }
      catch { setSaveState('error'); }
    }, 2000);
  };
  const submit = async () => {
    clearTimeout(timer.current);
    setBusy(true);
    setErr(null);
    try {
      await portalCall({ action: 'save_summary', code, text, submit: true, started_at: startedAt });
      ['s', 'start'].forEach((k) => sessionStorage.removeItem(`tbs-portal-draft-${k}-${code}`));
      onDone();
    } catch (e) {
      setErr((e as Error).message);
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };
  const elapsed = (now - new Date(startedAt).getTime()) / 1000;
  const remaining = SUMMARY_MINUTES * 60 - elapsed;

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <h1 className="text-2xl font-semibold">Resumen de lo que aprendiste</h1>
        <span className={cx('rounded-lg px-3 py-1 font-mono text-lg tabular-nums', remaining > 0 ? 'bg-neutral-100' : 'bg-amber-100 text-amber-900')}>{remaining > 0 ? fmtDuration(remaining) : '0:00'}</span>
      </div>
      <p className="rounded-xl bg-blue-50 p-4 text-base text-blue-900">{SUMMARY_INSTRUCTIONS}</p>
      {s.topic && <p className="text-sm text-neutral-500">Tema: {s.topic}</p>}
      <textarea rows={12} value={text} onChange={(e) => change(e.target.value)} maxLength={20000} autoFocus
        className="w-full rounded-xl border border-neutral-300 p-4 text-base leading-relaxed focus:border-neutral-900 focus:outline-none" placeholder="Escribe con tus propias palabras…" />
      <p className="text-xs text-neutral-500">Tiempo sugerido: {SUMMARY_MINUTES} minutos. {saveState === 'saving' ? 'Guardando borrador…' : saveState === 'saved' ? 'Borrador guardado.' : saveState === 'error' ? 'No se pudo guardar el borrador; tu texto sigue aquí.' : ''}</p>
      {err && <Notice tone="error">{err}</Notice>}
      {!confirming ? (
        <Button size="lg" className="w-full" disabled={!text.trim()} onClick={() => setConfirming(true)}>Entregar resumen</Button>
      ) : (
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="font-medium">¿Entregar tu resumen?</p>
          <p className="mt-1 text-sm text-neutral-600">Después de entregarlo ya no podrás modificarlo.</p>
          <div className="mt-3 flex gap-2"><Button variant="secondary" size="lg" className="flex-1" onClick={() => setConfirming(false)}>Seguir escribiendo</Button><Button size="lg" className="flex-1" loading={busy} onClick={submit}>Entregar</Button></div>
        </div>
      )}
    </div>
  );
}

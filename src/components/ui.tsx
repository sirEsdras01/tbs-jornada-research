import { createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { AlertTriangle, CheckCircle2, CloudOff, Info, Loader2, X, XCircle } from 'lucide-react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ---------- Botones ----------
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'groupA' | 'groupB';
const variants: Record<Variant, string> = {
  primary: 'bg-neutral-900 text-white hover:bg-neutral-800 disabled:bg-neutral-300',
  secondary: 'bg-white text-neutral-900 border border-neutral-300 hover:bg-neutral-50 disabled:text-neutral-400',
  ghost: 'text-neutral-700 hover:bg-neutral-100 disabled:text-neutral-300',
  danger: 'bg-red-600 text-white hover:bg-red-700 disabled:bg-red-300',
  groupA: 'bg-blue-600 text-white hover:bg-blue-700 disabled:bg-blue-300',
  groupB: 'bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-emerald-300',
};

export function Button({
  variant = 'primary', size = 'md', loading, icon, children, className, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; loading?: boolean; icon?: ReactNode }) {
  const sizes = { sm: 'h-9 px-3 text-sm', md: 'h-11 px-4 text-sm', lg: 'h-14 px-5 text-base' };
  return (
    <button
      type="button"
      className={cx('inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed', variants[variant], sizes[size], className)}
      disabled={loading || rest.disabled}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}

// ---------- Contenedores ----------
export function Card({ children, className, title, actions }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode }) {
  return (
    <section className={cx('rounded-xl border border-neutral-200 bg-white', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-neutral-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-neutral-900">{title}</h2>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-neutral-900 sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-neutral-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'blue' | 'green' | 'amber' | 'red' | 'dark'; className?: string }) {
  const tones = {
    neutral: 'bg-neutral-100 text-neutral-700',
    blue: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
    green: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
    amber: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
    red: 'bg-red-50 text-red-700 ring-1 ring-red-200',
    dark: 'bg-neutral-900 text-white',
  };
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium', tones[tone], className)}>{children}</span>;
}

export function GroupBadge({ group }: { group: 'A' | 'B' | 'AB' | null | undefined }) {
  if (!group) return <Badge>Sin grupo</Badge>;
  if (group === 'AB') return <Badge tone="neutral">A + B</Badge>;
  return <Badge tone={group === 'A' ? 'blue' : 'green'}>Grupo {group}</Badge>;
}

export function Notice({ tone = 'info', children, className }: { tone?: 'info' | 'warn' | 'error' | 'success'; children: ReactNode; className?: string }) {
  const map = {
    info: ['bg-blue-50 text-blue-900 border-blue-200', Info],
    warn: ['bg-amber-50 text-amber-900 border-amber-200', AlertTriangle],
    error: ['bg-red-50 text-red-900 border-red-200', XCircle],
    success: ['bg-emerald-50 text-emerald-900 border-emerald-200', CheckCircle2],
  } as const;
  const [cls, Icon] = map[tone];
  return (
    <div className={cx('flex gap-2 rounded-lg border px-3 py-2.5 text-sm', cls, className)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Spinner({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-neutral-500">
      <Loader2 className="h-4 w-4 animate-spin" /> {label}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-neutral-300 px-6 py-10 text-center">
      <p className="text-sm font-medium text-neutral-800">{title}</p>
      {children && <div className="mt-1 text-sm text-neutral-500">{children}</div>}
    </div>
  );
}

export function Stat({ label, value, tone, hint }: { label: string; value: ReactNode; tone?: 'blue' | 'green' | 'amber' | 'red'; hint?: string }) {
  const tones = { blue: 'text-blue-700', green: 'text-emerald-700', amber: 'text-amber-700', red: 'text-red-700' };
  return (
    <div className="rounded-xl border border-neutral-200 bg-white px-4 py-3">
      <p className="text-xs font-medium text-neutral-500">{label}</p>
      <p className={cx('mt-1 text-2xl font-semibold tabular-nums', tone ? tones[tone] : 'text-neutral-900')}>{value}</p>
      {hint && <p className="text-xs text-neutral-400">{hint}</p>}
    </div>
  );
}

// ---------- Formularios ----------
export function Field({ label, hint, error, children, required, className }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; required?: boolean; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1 block text-sm font-medium text-neutral-800">
        {label} {required && <span className="text-red-600">*</span>}
      </span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-neutral-500">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  );
}

const inputCls = 'block w-full rounded-lg border border-neutral-300 bg-white px-3 text-base sm:text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900 disabled:bg-neutral-50';
export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(inputCls, 'h-11', props.className)} />;
}
export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} {...props} className={cx(inputCls, 'py-2', props.className)} />;
}
export function Select({ options, placeholder, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string | number; label: string }[]; placeholder?: string }) {
  return (
    <select {...props} className={cx(inputCls, 'h-11 pr-8', props.className)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/** Botones segmentados grandes (más rápidos que un select en el teléfono). */
export function Segmented<T extends string | number>({ value, onChange, options, className }: { value: T | null; onChange: (v: T) => void; options: { value: T; label: ReactNode; tone?: string }[]; className?: string }) {
  return (
    <div className={cx('flex flex-wrap gap-1.5', className)}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            'min-h-10 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors',
            value === o.value ? (o.tone ?? 'border-neutral-900 bg-neutral-900 text-white') : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Modal ----------
export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className={cx('flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl', wide ? 'sm:max-w-4xl' : 'sm:max-w-xl')}>
        <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
          <h2 className="text-base font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-4 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-neutral-100 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}

// ---------- Toasts y confirmaciones ----------
type Toast = { id: number; tone: 'success' | 'error' | 'warn' | 'info'; text: string };
interface FeedbackCtx {
  toast: (text: string, tone?: Toast['tone']) => void;
  confirm: (opts: { title: string; message: ReactNode; confirmText?: string; danger?: boolean }) => Promise<boolean>;
}
const Feedback = createContext<FeedbackCtx | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<null | { title: string; message: ReactNode; confirmText?: string; danger?: boolean }>(null);
  const resolver = useRef<(v: boolean) => void>(() => {});
  const nextId = useRef(1);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'success') => {
    const id = nextId.current++;
    setToasts((t) => [...t, { id, tone, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 7000 : 3500);
  }, []);

  const confirm = useCallback<FeedbackCtx['confirm']>((opts) => {
    setDialog(opts);
    return new Promise<boolean>((res) => { resolver.current = res; });
  }, []);

  const close = (v: boolean) => {
    resolver.current(v);
    setDialog(null);
  };

  const icon = { success: <CheckCircle2 className="h-4 w-4 text-emerald-600" />, error: <XCircle className="h-4 w-4 text-red-600" />, warn: <CloudOff className="h-4 w-4 text-amber-600" />, info: <Info className="h-4 w-4 text-blue-600" /> };

  return (
    <Feedback.Provider value={{ toast, confirm }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-3" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto flex max-w-md items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm shadow-lg">
            {icon[t.tone]} <span>{t.text}</span>
          </div>
        ))}
      </div>
      <Modal
        open={!!dialog}
        onClose={() => close(false)}
        title={dialog?.title ?? ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => close(false)}>Cancelar</Button>
            <Button variant={dialog?.danger ? 'danger' : 'primary'} onClick={() => close(true)}>{dialog?.confirmText ?? 'Confirmar'}</Button>
          </>
        }
      >
        <div className="text-sm text-neutral-700">{dialog?.message}</div>
      </Modal>
    </Feedback.Provider>
  );
}

export function useFeedback() {
  const c = useContext(Feedback);
  if (!c) throw new Error('useFeedback fuera de FeedbackProvider');
  return c;
}

/** Indicador de guardado: solo dice "Guardado" cuando el servidor lo confirmó. */
export function SaveState({ state, error }: { state: 'idle' | 'saving' | 'saved' | 'queued' | 'error'; error?: string | null }) {
  if (state === 'idle') return null;
  if (state === 'saving') return <span className="inline-flex items-center gap-1 text-xs text-neutral-500"><Loader2 className="h-3 w-3 animate-spin" /> Guardando…</span>;
  if (state === 'saved') return <span className="inline-flex items-center gap-1 text-xs text-emerald-700"><CheckCircle2 className="h-3 w-3" /> Guardado en el servidor</span>;
  if (state === 'queued') return <span className="inline-flex items-center gap-1 text-xs text-amber-700"><CloudOff className="h-3 w-3" /> Pendiente de sincronización</span>;
  return <span className="inline-flex items-center gap-1 text-xs text-red-700"><XCircle className="h-3 w-3" /> {error ?? 'Error al guardar'}</span>;
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: ReactNode }[] }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto border-b border-neutral-200">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          onClick={() => onChange(t.value)}
          className={cx('-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium', value === t.value ? 'border-neutral-900 text-neutral-900' : 'border-transparent text-neutral-500 hover:text-neutral-800')}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

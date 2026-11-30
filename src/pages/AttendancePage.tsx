import { useMemo, useState } from 'react';
import { CheckCheck, Download, LogOut as ExitIcon, Search, StickyNote } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { useAuth } from '../hooks/useAuth';
import { useAsync } from '../hooks/useAsync';
import { useRealtime } from '../hooks/useRealtime';
import { Badge, Button, Card, Field, GroupBadge, Input, Modal, Notice, PageHeader, Select, Spinner, Stat, Tabs, Textarea, cx, useFeedback } from '../components/ui';
import { saveOrQueue } from '../lib/outbox';
import { errorMessage, supabase } from '../lib/supabase';
import { ABSENT_STATUSES, ATTENDANCE_STATUS, PRESENT_STATUSES, gradeLabel } from '../lib/constants';
import { fetchRoster, type RosterEntry } from '../services/roster';
import type { Attendance, AttendanceStatus } from '../types/db';
import { dateAndTimeToISO, fmtDate, fmtTime, isoToZonedTime } from '../utils/time';
import { downloadBlob, toCSV } from '../utils/csv';

const QUICK: { status: AttendanceStatus; label: string; cls: string }[] = [
  { status: 'presente', label: 'Presente', cls: 'border-emerald-600 bg-emerald-600 text-white' },
  { status: 'llegada_tardia', label: 'Tarde', cls: 'border-amber-500 bg-amber-500 text-white' },
  { status: 'ausente', label: 'Ausente', cls: 'border-red-600 bg-red-600 text-white' },
  { status: 'retiro_anticipado', label: 'Retiro', cls: 'border-neutral-700 bg-neutral-700 text-white' },
  { status: 'cancelada', label: 'Cancelada', cls: 'border-neutral-400 bg-neutral-400 text-white' },
];

export default function AttendancePage() {
  const { sessionId, dynamicId, session, sessions } = useApp();
  const { canTakeAttendance } = useAuth();
  const { toast, confirm } = useFeedback();
  const [tab, setTab] = useState<'hoy' | 'historial'>('hoy');
  const [q, setQ] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fGroup, setFGroup] = useState('');
  const [fGrade, setFGrade] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<RosterEntry | null>(null);

  const { data: roster, setData, loading, error, reload } = useAsync(() => fetchRoster(sessionId, dynamicId), [sessionId, dynamicId]);
  useRealtime(['attendance', 'group_assignments'], () => reload(true), 20000);

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (roster ?? []).filter((r) =>
      (!term || r.p.code.toLowerCase().includes(term) || r.name.toLowerCase().includes(term)) &&
      (!fStatus || (r.attendance?.status ?? 'pendiente') === fStatus) &&
      (!fGroup || (fGroup === 'none' ? !r.group : r.group === fGroup)) &&
      (!fGrade || String(r.p.grade) === fGrade));
  }, [roster, q, fStatus, fGroup, fGrade]);

  const patchLocal = (pid: string, patch: Partial<Attendance>) =>
    setData((rows) => rows?.map((r) => (r.p.id === pid ? { ...r, attendance: { ...(r.attendance ?? { id: '', participant_id: pid, session_id: sessionId!, status: 'pendiente', arrival_at: null, departure_at: null, notes: null, updated_at: '' }), ...patch } } : r)) ?? rows);

  const save = async (r: RosterEntry, patch: Partial<Attendance>, label: string) => {
    if (!sessionId) return;
    setBusyId(r.p.id);
    const prev = r.attendance;
    patchLocal(r.p.id, patch);
    try {
      const result = await saveOrQueue(`att-${r.p.id}-${sessionId}`, 'attendance', `Asistencia ${r.p.code}: ${label}`, {
        participant_id: r.p.id,
        session_id: sessionId,
        ...patch,
      });
      if (result === 'queued') toast(`${r.p.code}: pendiente de sincronización`, 'warn');
    } catch (e) {
      patchLocal(r.p.id, prev ?? { status: 'pendiente', arrival_at: null, departure_at: null });
      toast(errorMessage(e), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const setStatus = (r: RosterEntry, status: AttendanceStatus) => {
    const now = new Date().toISOString();
    const patch: Partial<Attendance> = { status };
    // Llegada: registra la hora solo si no existía (se puede corregir después).
    if ((status === 'presente' || status === 'llegada_tardia') && !r.attendance?.arrival_at) patch.arrival_at = now;
    // Retiro: registra la salida y conserva la llegada original.
    if (status === 'retiro_anticipado' && !r.attendance?.departure_at) patch.departure_at = now;
    save(r, patch, ATTENDANCE_STATUS[status]);
  };

  const markExit = (r: RosterEntry) => save(r, { departure_at: new Date().toISOString() }, 'salida');

  const bulkPresent = async () => {
    const pending = list.filter((r) => !r.attendance || r.attendance.status === 'pendiente');
    if (!pending.length) return toast('No hay participantes pendientes en la vista actual', 'info');
    const ok = await confirm({
      title: 'Registrar asistencia masiva',
      message: <>Se marcarán como <b>Presente</b> con la hora actual {pending.length} participante(s) pendientes de la vista filtrada: {pending.map((r) => r.p.code).join(', ')}.</>,
      confirmText: `Marcar ${pending.length} presentes`,
    });
    if (!ok || !sessionId) return;
    const now = new Date().toISOString();
    const { error: e } = await supabase.from('attendance').upsert(
      pending.map((r) => ({ participant_id: r.p.id, session_id: sessionId, status: 'presente', arrival_at: r.attendance?.arrival_at ?? now })),
      { onConflict: 'participant_id,session_id' },
    );
    if (e) toast(errorMessage(e), 'error');
    else toast(`${pending.length} participantes marcados como presentes`);
    reload(true);
  };

  const exportCSV = () => {
    const rows = (roster ?? []).map((r) => ({
      fecha: session?.session_date ?? '', participant_code: r.p.code, nombre_completo: r.name, edad: r.p.age, grado: r.p.grade,
      grupo: r.group, estado: ATTENDANCE_STATUS[r.attendance?.status ?? 'pendiente'],
      hora_llegada: isoToZonedTime(r.attendance?.arrival_at) || null, hora_salida: isoToZonedTime(r.attendance?.departure_at) || null,
      observaciones: r.attendance?.notes ?? null,
    }));
    downloadBlob(toCSV(rows), `asistencia_${session?.session_date ?? 'sesion'}.csv`, 'text/csv;charset=utf-8');
  };

  if (loading && !roster) return <Spinner />;
  if (error) return <Notice tone="error">{error}</Notice>;
  const all = roster ?? [];
  const cnt = (s: AttendanceStatus[]) => all.filter((r) => r.attendance && s.includes(r.attendance.status)).length;

  return (
    <div>
      <PageHeader
        title="Asistencia"
        subtitle={session ? fmtDate(session.session_date) : ''}
        actions={<>
          <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={exportCSV}>CSV</Button>
          {canTakeAttendance && <Button icon={<CheckCheck className="h-4 w-4" />} onClick={bulkPresent}>Asistencia masiva</Button>}
        </>}
      />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'hoy', label: 'Registro de la sesión' }, { value: 'historial', label: 'Historial por fecha' }]} />

      {tab === 'historial' ? <AttendanceHistory sessions={sessions} roster={all} /> : (
        <>
          <div className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
            <Stat label="Presentes" value={cnt(PRESENT_STATUSES)} tone="green" />
            <Stat label="Ausentes" value={cnt(ABSENT_STATUSES)} tone="red" />
            <Stat label="Pendientes" value={all.length - cnt(PRESENT_STATUSES) - cnt(ABSENT_STATUSES)} tone="amber" />
            <Stat label="Tardías" value={cnt(['llegada_tardia'])} />
            <Stat label="Retiros" value={cnt(['retiro_anticipado'])} />
          </div>
          <Notice tone="info" className="mb-4">La asistencia administrativa no implica autorización para participar en la investigación. Revisa las alertas de autorización.</Notice>

          <div className="mb-3 grid gap-2 sm:grid-cols-4">
            <div className="relative sm:col-span-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <Input className="pl-9" placeholder="Buscar nombre o código" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <Select value={fStatus} onChange={(e) => setFStatus(e.target.value)} placeholder="Todos los estados" options={Object.entries(ATTENDANCE_STATUS).map(([value, label]) => ({ value, label }))} />
            <Select value={fGroup} onChange={(e) => setFGroup(e.target.value)} placeholder="Todos los grupos" options={[{ value: 'A', label: 'Grupo A' }, { value: 'B', label: 'Grupo B' }, { value: 'none', label: 'Sin grupo' }]} />
            <Select value={fGrade} onChange={(e) => setFGrade(e.target.value)} placeholder="Todos los grados" options={[1, 2, 3].map((g) => ({ value: g, label: gradeLabel(g) }))} />
          </div>

          <div className="space-y-2">
            {list.map((r) => {
              const status = r.attendance?.status ?? 'pendiente';
              return (
                <div key={r.p.id} className={cx('rounded-xl border bg-white p-3', r.consentWarnings.length ? 'border-amber-300' : 'border-neutral-200')}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-mono text-sm font-semibold">{r.p.code}</span>
                    <span className="min-w-0 flex-1 font-medium">{r.name}</span>
                    <span className="text-xs text-neutral-500">{r.p.age ?? '—'} años · {gradeLabel(r.p.grade)}</span>
                    <GroupBadge group={r.group} />
                    <Badge tone={PRESENT_STATUSES.includes(status) ? 'green' : ABSENT_STATUSES.includes(status) ? 'red' : 'neutral'}>{ATTENDANCE_STATUS[status]}</Badge>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-neutral-500">
                    <span>Llegada: <b className="text-neutral-800">{fmtTime(r.attendance?.arrival_at)}</b></span>
                    <span>Salida: <b className="text-neutral-800">{fmtTime(r.attendance?.departure_at)}</b></span>
                    {r.attendance?.notes && <span className="truncate">Obs.: {r.attendance.notes}</span>}
                    {r.consentWarnings.length > 0 && <span className="text-amber-700">⚠ {r.consentWarnings.join(' · ')}</span>}
                  </div>
                  {canTakeAttendance && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {QUICK.map((b) => (
                        <button
                          key={b.status}
                          type="button"
                          disabled={busyId === r.p.id}
                          onClick={() => setStatus(r, b.status)}
                          className={cx('min-h-10 rounded-lg border px-3 text-sm font-medium disabled:opacity-50', status === b.status ? b.cls : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50')}
                        >
                          {b.label}
                        </button>
                      ))}
                      <button type="button" disabled={busyId === r.p.id || !r.attendance?.arrival_at} onClick={() => markExit(r)} className="flex min-h-10 items-center gap-1 rounded-lg border border-neutral-300 px-3 text-sm text-neutral-700 hover:bg-neutral-50 disabled:opacity-40">
                        <ExitIcon className="h-4 w-4" /> Salida
                      </button>
                      <button type="button" onClick={() => setEditing(r)} className="flex min-h-10 items-center gap-1 rounded-lg border border-neutral-300 px-3 text-sm text-neutral-700 hover:bg-neutral-50">
                        <StickyNote className="h-4 w-4" /> Horas / obs.
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {!list.length && <p className="py-6 text-center text-sm text-neutral-500">Sin resultados.</p>}
          </div>
        </>
      )}

      {editing && session && (
        <EditAttendance entry={editing} date={session.session_date} onClose={() => setEditing(null)} onSave={async (patch) => {
          await save(editing, patch, 'corrección');
          setEditing(null);
        }} />
      )}
    </div>
  );
}

function EditAttendance({ entry, date, onClose, onSave }: { entry: RosterEntry; date: string; onClose: () => void; onSave: (p: Partial<Attendance>) => Promise<void> }) {
  const [arr, setArr] = useState(isoToZonedTime(entry.attendance?.arrival_at));
  const [dep, setDep] = useState(isoToZonedTime(entry.attendance?.departure_at));
  const [notes, setNotes] = useState(entry.attendance?.notes ?? '');
  const [status, setStatus] = useState<AttendanceStatus>(entry.attendance?.status ?? 'pendiente');
  const [busy, setBusy] = useState(false);
  const err = arr && dep && dep < arr ? 'La salida no puede ser anterior a la llegada.' : null;
  return (
    <Modal open onClose={onClose} title={`${entry.p.code} · ${entry.name}`} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancelar</Button>
      <Button loading={busy} disabled={!!err} onClick={async () => {
        setBusy(true);
        await onSave({ status, arrival_at: arr ? dateAndTimeToISO(date, arr) : null, departure_at: dep ? dateAndTimeToISO(date, dep) : null, notes: notes || null });
        setBusy(false);
      }}>Guardar</Button>
    </>}>
      <div className="space-y-4">
        <Field label="Estado">
          <Select value={status} onChange={(e) => setStatus(e.target.value as AttendanceStatus)} options={Object.entries(ATTENDANCE_STATUS).map(([value, label]) => ({ value, label }))} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Hora de llegada"><Input type="time" value={arr} onChange={(e) => setArr(e.target.value)} /></Field>
          <Field label="Hora de salida" error={err}><Input type="time" value={dep} onChange={(e) => setDep(e.target.value)} /></Field>
        </div>
        <Field label="Observaciones"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} /></Field>
        <p className="text-xs text-neutral-500">Horas en America/Monterrey. Cada cambio queda en la auditoría.</p>
      </div>
    </Modal>
  );
}

function AttendanceHistory({ sessions, roster }: { sessions: { id: string; session_date: string }[]; roster: RosterEntry[] }) {
  const { data, loading, error } = useAsync(async () => {
    const { data: rows, error: e } = await supabase.from('attendance').select('participant_id, session_id, status, arrival_at, departure_at');
    if (e) throw e;
    return rows as Attendance[];
  }, []);
  if (loading) return <Spinner />;
  if (error) return <Notice tone="error">{error}</Notice>;
  const map = new Map((data ?? []).map((a) => [`${a.participant_id}|${a.session_id}`, a]));
  const short: Record<string, string> = { presente: 'P', llegada_tardia: 'T', ausente: 'A', retiro_anticipado: 'R', cancelada: 'C', pendiente: '·' };
  return (
    <Card>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-xs text-neutral-500">
              <th className="py-2 pr-3">Código</th>
              <th className="py-2 pr-3">Nombre</th>
              {sessions.map((s) => <th key={s.id} className="px-2 py-2 text-center">{fmtDate(s.session_date)}</th>)}
            </tr>
          </thead>
          <tbody>
            {roster.map((r) => (
              <tr key={r.p.id} className="border-b border-neutral-100">
                <td className="py-1.5 pr-3 font-mono text-xs">{r.p.code}</td>
                <td className="py-1.5 pr-3">{r.name}</td>
                {sessions.map((s) => {
                  const a = map.get(`${r.p.id}|${s.id}`);
                  return (
                    <td key={s.id} className="px-2 py-1.5 text-center" title={a ? `${ATTENDANCE_STATUS[a.status]} · ${fmtTime(a.arrival_at)}–${fmtTime(a.departure_at)}` : 'Sin registro'}>
                      <span className={cx('inline-block w-6 rounded font-mono text-xs', a && PRESENT_STATUSES.includes(a.status) ? 'bg-emerald-100 text-emerald-800' : a && ABSENT_STATUSES.includes(a.status) ? 'bg-red-100 text-red-800' : 'text-neutral-400')}>
                        {a ? short[a.status] : '—'}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-neutral-500">P presente · T llegada tardía · R retiro anticipado · A ausente · C cancelada · — sin registro</p>
    </Card>
  );
}

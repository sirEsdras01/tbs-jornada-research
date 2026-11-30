import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, FileUp, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { useAuth } from '../hooks/useAuth';
import { useAsync } from '../hooks/useAsync';
import { Badge, Button, Field, GroupBadge, Input, Modal, Notice, PageHeader, Select, Spinner, Textarea, cx, useFeedback } from '../components/ui';
import { errorMessage, supabase } from '../lib/supabase';
import { ATTENDANCE_STATUS, CONSENT_STATUS, CONSENT_TYPES, gradeLabel } from '../lib/constants';
import { fetchRoster, type RosterEntry } from '../services/roster';
import type { ConsentStatus, ConsentType } from '../types/db';
import { nextCodes, parsePastedTable, rowsFromMatrix, type ImportRow } from '../utils/importParse';

export default function ParticipantsPage() {
  const { sessionId, dynamicId } = useApp();
  const { isAdmin } = useAuth();
  const [params] = useSearchParams();
  const [q, setQ] = useState('');
  const [fGrade, setFGrade] = useState('');
  const [fAge, setFAge] = useState('');
  const [fGroup, setFGroup] = useState('');
  const [fAtt, setFAtt] = useState('');
  const [fConsent, setFConsent] = useState(params.get('f') === 'consent');
  const [editing, setEditing] = useState<RosterEntry | 'new' | null>(null);
  const [importing, setImporting] = useState(false);
  const { data, loading, error, reload } = useAsync(() => fetchRoster(sessionId, dynamicId), [sessionId, dynamicId]);

  const ages = useMemo(() => [...new Set((data ?? []).map((r) => r.p.age).filter((a): a is number => a != null))].sort((a, b) => a - b), [data]);
  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data ?? []).filter((r) =>
      (!term || r.p.code.toLowerCase().includes(term) || r.name.toLowerCase().includes(term)) &&
      (!fGrade || String(r.p.grade) === fGrade) &&
      (!fAge || String(r.p.age) === fAge) &&
      (!fGroup || (fGroup === 'none' ? !r.group : r.group === fGroup)) &&
      (!fAtt || (r.attendance?.status ?? 'pendiente') === fAtt) &&
      (!fConsent || r.consentWarnings.length > 0));
  }, [data, q, fGrade, fAge, fGroup, fAtt, fConsent]);

  if (loading && !data) return <Spinner />;
  if (error) return <Notice tone="error">{error}</Notice>;

  return (
    <div>
      <PageHeader
        title="Participantes"
        subtitle={`${data?.length ?? 0} registrados · grupo y asistencia según la sesión y dinámica seleccionadas`}
        actions={isAdmin && <>
          <Button variant="secondary" icon={<FileUp className="h-4 w-4" />} onClick={() => setImporting(true)}>Importar</Button>
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>Agregar</Button>
        </>}
      />
      {!data?.length && isAdmin && (
        <Notice tone="info" className="mb-4">
          Aún no hay participantes. Usa <b>Importar</b> para pegar la lista desde Excel/Sheets, o cargar un CSV/XLSX (plantilla en <a className="underline" href="./plantilla_participantes.csv" download>plantilla_participantes.csv</a>). Los nombres se guardan solo en Supabase, nunca en el repositorio.
        </Notice>
      )}
      <div className="mb-3 grid gap-2 sm:grid-cols-6">
        <div className="relative sm:col-span-2">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <Input className="pl-9" placeholder="Nombre o identificador" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select value={fGrade} onChange={(e) => setFGrade(e.target.value)} placeholder="Grado" options={[1, 2, 3].map((g) => ({ value: g, label: gradeLabel(g) }))} />
        <Select value={fAge} onChange={(e) => setFAge(e.target.value)} placeholder="Edad" options={ages.map((a) => ({ value: a, label: `${a} años` }))} />
        <Select value={fGroup} onChange={(e) => setFGroup(e.target.value)} placeholder="Grupo" options={[{ value: 'A', label: 'Grupo A' }, { value: 'B', label: 'Grupo B' }, { value: 'none', label: 'Sin grupo' }]} />
        <Select value={fAtt} onChange={(e) => setFAtt(e.target.value)} placeholder="Asistencia" options={Object.entries(ATTENDANCE_STATUS).map(([value, label]) => ({ value, label }))} />
      </div>
      <label className="mb-3 flex items-center gap-2 text-sm text-neutral-700">
        <input type="checkbox" checked={fConsent} onChange={(e) => setFConsent(e.target.checked)} className="h-4 w-4" /> Solo con autorizaciones pendientes
      </label>

      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
        <table className="w-full text-sm">
          <thead className="hidden bg-neutral-50 text-left text-xs text-neutral-500 sm:table-header-group">
            <tr>
              <th className="px-3 py-2">Código</th><th className="px-3 py-2">Nombre</th><th className="px-3 py-2">Edad</th>
              <th className="px-3 py-2">Grado</th><th className="px-3 py-2">Grupo</th><th className="px-3 py-2">Asistencia</th>
              <th className="px-3 py-2">Autorizaciones</th><th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {list.map((r) => (
              <tr key={r.p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 sm:table-row sm:px-0">
                <td className="font-mono text-xs font-semibold sm:px-3">{r.p.code}</td>
                <td className="flex-1 sm:px-3"><Link to={`/participantes/${r.p.id}`} className="font-medium hover:underline">{r.name}</Link>{r.p.status !== 'activo' && <Badge className="ml-2">{r.p.status}</Badge>}</td>
                <td className="text-neutral-600 sm:px-3">{r.p.age ?? '—'}<span className="sm:hidden"> años</span></td>
                <td className="text-neutral-600 sm:px-3">{gradeLabel(r.p.grade)}</td>
                <td className="sm:px-3"><GroupBadge group={r.group} /></td>
                <td className="sm:px-3"><Badge>{ATTENDANCE_STATUS[r.attendance?.status ?? 'pendiente']}</Badge></td>
                <td className="w-full sm:w-auto sm:px-3">
                  {r.consentWarnings.length ? (
                    <span className="inline-flex items-center gap-1 text-xs text-amber-700" title={r.consentWarnings.join('\n')}><AlertTriangle className="h-3.5 w-3.5" /> {r.consentWarnings.length} pendiente(s)</span>
                  ) : <Badge tone="green">Completas</Badge>}
                </td>
                <td className="sm:px-3 sm:text-right">
                  {isAdmin && <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>Editar</Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <p className="px-3 py-6 text-center text-sm text-neutral-500">Sin resultados.</p>}
      </div>

      {editing && <ParticipantEditor entry={editing === 'new' ? null : editing} existingCodes={(data ?? []).map((r) => r.p.code)} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(true); }} />}
      {importing && <ImportWizard existingCodes={(data ?? []).map((r) => r.p.code)} existingCount={data?.length ?? 0} onClose={() => setImporting(false)} onDone={() => { setImporting(false); reload(true); }} />}
    </div>
  );
}

function ParticipantEditor({ entry, existingCodes, onClose, onSaved }: { entry: RosterEntry | null; existingCodes: string[]; onClose: () => void; onSaved: () => void }) {
  const { toast } = useFeedback();
  const [name, setName] = useState(entry?.name ?? '');
  const [age, setAge] = useState(entry?.p.age?.toString() ?? '');
  const [grade, setGrade] = useState(entry?.p.grade?.toString() ?? '');
  const [status, setStatus] = useState(entry?.p.status ?? 'activo');
  const [notes, setNotes] = useState(entry?.p.notes ?? '');
  const [consents, setConsents] = useState<Record<ConsentType, { status: ConsentStatus; notes: string }>>(() => {
    const base = { participacion: { status: 'pendiente', notes: '' }, uso_imagen: { status: 'pendiente', notes: '' }, diadema: { status: 'pendiente', notes: '' } } as Record<ConsentType, { status: ConsentStatus; notes: string }>;
    for (const c of entry?.p.consent_records ?? []) base[c.consent_type] = { status: c.status, notes: c.notes ?? '' };
    return base;
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const code = entry?.p.code ?? nextCodes(existingCodes, 1)[0];

  const save = async () => {
    if (name.trim().length < 2) return setErr('Escribe el nombre completo.');
    const ageN = age ? Number(age) : null;
    if (ageN != null && (ageN < 8 || ageN > 20)) return setErr('Edad fuera de rango (8–20).');
    setBusy(true);
    setErr(null);
    try {
      let pid = entry?.p.id;
      const fields = { age: ageN, grade: grade ? Number(grade) : null, status, notes: notes || null };
      if (!pid) {
        const { data, error } = await supabase.from('participants').insert({ code, registration_order: existingCodes.length + 1, ...fields }).select('id').single();
        if (error) throw error;
        pid = data.id as string;
        const { error: e2 } = await supabase.from('participant_identities').insert({ participant_id: pid, full_name: name.trim() });
        if (e2) throw e2;
      } else {
        const { error } = await supabase.from('participants').update(fields).eq('id', pid);
        if (error) throw error;
        if (name.trim() !== entry?.name) {
          const { error: e2 } = await supabase.from('participant_identities').upsert({ participant_id: pid, full_name: name.trim() });
          if (e2) throw e2;
        }
      }
      for (const [type, c] of Object.entries(consents) as [ConsentType, { status: ConsentStatus; notes: string }][]) {
        const prev = entry?.p.consent_records?.find((x) => x.consent_type === type);
        if (prev && prev.status === c.status && (prev.notes ?? '') === c.notes) continue;
        if (!prev && c.status === 'pendiente' && !c.notes) continue;
        const { data: me } = await supabase.auth.getUser();
        const { error } = await supabase.from('consent_records').upsert({
          participant_id: pid, consent_type: type, status: c.status, notes: c.notes || null,
          verified_by: c.status === 'pendiente' ? null : me.user?.id, verified_at: c.status === 'pendiente' ? null : new Date().toISOString(),
        }, { onConflict: 'participant_id,consent_type' });
        if (error) throw error;
      }
      toast('Participante guardado');
      onSaved();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={entry ? `Editar ${code}` : `Nuevo participante (${code})`} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancelar</Button>
      <Button loading={busy} onClick={save}>Guardar</Button>
    </>}>
      <div className="space-y-4">
        <Field label="Nombre completo" required><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Edad"><Input inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, ''))} /></Field>
          <Field label="Grado"><Select value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="—" options={[1, 2, 3].map((g) => ({ value: g, label: gradeLabel(g) }))} /></Field>
          <Field label="Estado"><Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} options={[{ value: 'activo', label: 'Activo' }, { value: 'retirado', label: 'Retirado' }, { value: 'inactivo', label: 'Inactivo' }]} /></Field>
        </div>
        <Field label="Notas administrativas" hint="No registres datos médicos ni información personal innecesaria."><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} /></Field>
        <div>
          <p className="mb-2 text-sm font-medium">Autorizaciones</p>
          <div className="space-y-2">
            {(Object.keys(CONSENT_TYPES) as ConsentType[]).map((t) => (
              <div key={t} className="grid gap-2 rounded-lg border border-neutral-200 p-2 sm:grid-cols-[140px_1fr_1fr] sm:items-center">
                <span className="text-sm">{CONSENT_TYPES[t]}</span>
                <Select value={consents[t].status} onChange={(e) => setConsents((c) => ({ ...c, [t]: { ...c[t], status: e.target.value as ConsentStatus } }))}
                  options={Object.entries(CONSENT_STATUS).filter(([v]) => t === 'diadema' || v !== 'no_aplica').map(([value, label]) => ({ value, label }))} />
                <Input placeholder="Nota (opcional)" value={consents[t].notes} onChange={(e) => setConsents((c) => ({ ...c, [t]: { ...c[t], notes: e.target.value } }))} />
              </div>
            ))}
          </div>
          <p className="mt-1 text-xs text-neutral-500">Todas comienzan como “pendiente de verificar”. Marca “autorizado” solo con el documento firmado a la vista.</p>
        </div>
        {err && <Notice tone="error">{err}</Notice>}
      </div>
    </Modal>
  );
}

function ImportWizard({ existingCodes, existingCount, onClose, onDone }: { existingCodes: string[]; existingCount: number; onClose: () => void; onDone: () => void }) {
  const { toast, confirm } = useFeedback();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const codes = rows ? nextCodes(existingCodes, rows.length) : [];

  const onFile = async (file: File) => {
    try {
      const XLSX = await import('xlsx');
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellFormula: false, cellHTML: false });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, defval: '' });
      setRows(rowsFromMatrix(matrix));
    } catch {
      setErr('No se pudo leer el archivo. Usa CSV o XLSX.');
    }
  };

  const updateRow = (i: number, patch: Partial<ImportRow>) =>
    setRows((rs) => rs!.map((r, j) => (j === i ? { ...r, ...patch, issues: [] } : r)));

  const commit = async () => {
    if (!rows?.length) return;
    const bad = rows.filter((r) => r.full_name.trim().length < 2);
    if (bad.length) return setErr('Hay filas sin nombre. Corrígelas o elimínalas.');
    const ok = await confirm({ title: 'Confirmar importación', message: <>Se crearán <b>{rows.length}</b> participantes ({codes[0]}–{codes[codes.length - 1]}) con autorizaciones en “pendiente”.</>, confirmText: 'Importar' });
    if (!ok) return;
    setBusy(true);
    setErr(null);
    let created = 0;
    try {
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const { data, error } = await supabase.from('participants').insert({ code: codes[i], registration_order: existingCount + i + 1, age: r.age, grade: r.grade }).select('id').single();
        if (error) throw error;
        const { error: e2 } = await supabase.from('participant_identities').insert({ participant_id: data.id, full_name: r.full_name.trim() });
        if (e2) throw e2;
        created++;
      }
      toast(`${created} participantes importados`);
      onDone();
    } catch (e) {
      setErr(`Se importaron ${created} de ${rows.length}. Error: ${errorMessage(e)}. Revisa la lista antes de reintentar para no duplicar.`);
      if (created) setRows(rows.slice(created));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open wide onClose={onClose} title="Importar participantes" footer={rows ? <>
      <Button variant="secondary" onClick={() => setRows(null)}>Volver</Button>
      <Button loading={busy} onClick={commit}>Guardar {rows.length} participantes</Button>
    </> : undefined}>
      {!rows ? (
        <div className="space-y-4">
          <Notice tone="info">
            Importa exclusivamente: <b>nombre completo, edad y grado</b>, en el orden original del registro. Los identificadores P001… se asignan automáticamente. No se infiere el género ni se agregan datos que no estén en la lista.
          </Notice>
          <Field label="Opción 1 · Pega la tabla (desde Excel, Google Sheets o escrita a mano)" hint="Columnas: Nombre, Edad, Grado. Una fila por participante; acepta tabuladores, comas o punto y coma.">
            <Textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Nombre\tEdad\tGrado\n…'} className="font-mono" />
          </Field>
          <Button disabled={!text.trim()} onClick={() => setRows(parsePastedTable(text))}>Previsualizar</Button>
          <div className="border-t border-neutral-100 pt-4">
            <Field label="Opción 2 · Carga un archivo CSV o Excel (XLSX)">
              <input type="file" accept=".csv,.xlsx,.xls" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} className="block text-sm" />
            </Field>
            <p className="mt-2 text-xs text-neutral-500">Para la lista en imagen: transcribe los 14 nombres en la tabla de arriba (o en la plantilla CSV) y verifica cada fila en la previsualización.</p>
          </div>
          {err && <Notice tone="error">{err}</Notice>}
        </div>
      ) : (
        <div>
          <p className="mb-3 text-sm text-neutral-600">Verifica nombres, edades y grados. Puedes corregir cualquier celda antes de guardar.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-neutral-500">
                <tr><th className="py-1 pr-2">Código</th><th className="py-1 pr-2">Nombre completo</th><th className="py-1 pr-2">Edad</th><th className="py-1 pr-2">Grado</th><th /></tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className={cx('border-t border-neutral-100', r.issues.length > 0 && 'bg-amber-50')}>
                    <td className="py-1 pr-2 font-mono text-xs">{codes[i]}</td>
                    <td className="py-1 pr-2"><Input value={r.full_name} onChange={(e) => updateRow(i, { full_name: e.target.value })} /></td>
                    <td className="w-20 py-1 pr-2"><Input inputMode="numeric" value={r.age ?? ''} onChange={(e) => updateRow(i, { age: e.target.value ? Number(e.target.value.replace(/\D/g, '')) : null })} /></td>
                    <td className="w-32 py-1 pr-2"><Select value={r.grade ?? ''} onChange={(e) => updateRow(i, { grade: e.target.value ? Number(e.target.value) : null })} placeholder="—" options={[1, 2, 3].map((g) => ({ value: g, label: gradeLabel(g) }))} /></td>
                    <td className="py-1">
                      <button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="rounded p-2 text-neutral-400 hover:text-red-600" aria-label="Quitar fila"><Trash2 className="h-4 w-4" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.some((r) => r.issues.length) && <Notice tone="warn" className="mt-3">Filas resaltadas: {rows.filter((r) => r.issues.length).map((r) => r.issues.join(', ')).join(' · ')}</Notice>}
          {err && <Notice tone="error" className="mt-3">{err}</Notice>}
        </div>
      )}
    </Modal>
  );
}

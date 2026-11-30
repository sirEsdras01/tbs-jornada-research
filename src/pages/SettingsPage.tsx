import { useState } from 'react';
import { BookOpen, Plus, UserPlus } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { useAuth } from '../hooks/useAuth';
import { useAsync } from '../hooks/useAsync';
import { DocumentModal } from '../components/DocumentModal';
import { Badge, Button, Card, Field, Input, Modal, Notice, PageHeader, Select, Spinner, Tabs, Textarea, useFeedback } from '../components/ui';
import { errorMessage, supabase } from '../lib/supabase';
import { ROLE_LABELS } from '../lib/constants';
import type { Dynamic, GroupCode, InstrumentDocument, Profile, Role } from '../types/db';
import { fmtDate, fmtDateTime } from '../utils/time';

type Tab = 'jornada' | 'dinamicas' | 'usuarios' | 'instrumentos';

export default function SettingsPage() {
  const { isAdmin, profile } = useAuth();
  const [tab, setTab] = useState<Tab>('jornada');
  if (!isAdmin) {
    return (
      <div>
        <PageHeader title="Configuración" />
        <Card title="Mi cuenta">
          <p className="text-sm">{profile?.full_name} · {profile?.email}</p>
          <p className="text-sm text-neutral-500">{profile?.role ? ROLE_LABELS[profile.role] : ''}{profile?.role === 'observador' && ` · grupos ${profile.allowed_groups.join(', ') || 'ninguno'}`}</p>
        </Card>
        <Notice tone="info" className="mt-4">La configuración general solo está disponible para la administración.</Notice>
      </div>
    );
  }
  return (
    <div>
      <PageHeader title="Configuración" />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'jornada', label: 'Jornada y fechas' }, { value: 'dinamicas', label: 'Dinámicas' }, { value: 'usuarios', label: 'Usuarios' }, { value: 'instrumentos', label: 'Instrumentos oficiales' }]} />
      {tab === 'jornada' && <SessionsTab />}
      {tab === 'dinamicas' && <DynamicsTab />}
      {tab === 'usuarios' && <UsersTab />}
      {tab === 'instrumentos' && <InstrumentsTab />}
    </div>
  );
}

function SessionsTab() {
  const { sessions, dynamics, settings, reload } = useApp();
  const { toast } = useFeedback();
  const [date, setDate] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const setActive = async (patch: { active_session_id?: string; active_dynamic_id?: string }) => {
    const { error } = await supabase.from('app_settings').update(patch).eq('id', true);
    if (error) return toast(errorMessage(error), 'error');
    toast('Configuración activa actualizada para todos los dispositivos');
    reload();
  };
  const add = async () => {
    if (!date) return;
    setBusy(true);
    const { error } = await supabase.from('research_sessions').insert({ session_date: date, label: label || `Jornada · ${date}` });
    setBusy(false);
    if (error) return toast(errorMessage(error), 'error');
    setDate('');
    setLabel('');
    toast('Fecha agregada');
    reload();
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Sesión y dinámica activas (predeterminadas para todos)">
        <div className="space-y-3">
          <Field label="Sesión activa"><Select value={settings?.active_session_id ?? ''} onChange={(e) => setActive({ active_session_id: e.target.value })} options={sessions.map((s) => ({ value: s.id, label: `${fmtDate(s.session_date)} · ${s.label}` }))} /></Field>
          <Field label="Dinámica activa"><Select value={settings?.active_dynamic_id ?? ''} onChange={(e) => setActive({ active_dynamic_id: e.target.value })} options={dynamics.map((d) => ({ value: d.id, label: `Dinámica ${d.number} · ${d.name}` }))} /></Field>
          <p className="text-xs text-neutral-500">Cada usuario puede consultar otra fecha desde la barra superior sin afectar a los demás.</p>
        </div>
      </Card>
      <Card title="Fechas de la jornada">
        <ul className="mb-4 space-y-1 text-sm">
          {sessions.map((s) => <li key={s.id} className="flex justify-between"><span>{fmtDate(s.session_date)}</span><span className="text-neutral-500">{s.label}</span></li>)}
        </ul>
        <div className="grid gap-2 sm:grid-cols-[auto_1fr_auto] sm:items-end">
          <Field label="Nueva fecha"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Etiqueta"><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Jornada · día 4" /></Field>
          <Button icon={<Plus className="h-4 w-4" />} loading={busy} disabled={!date} onClick={add}>Agregar</Button>
        </div>
      </Card>
    </div>
  );
}

function DynamicsTab() {
  const { dynamics, reload } = useApp();
  const { toast } = useFeedback();
  const [editing, setEditing] = useState<Dynamic | null>(null);
  const [f, setF] = useState<Partial<Dynamic>>({});
  const save = async () => {
    if (!editing) return;
    const { error } = await supabase.from('dynamics').update({
      name: f.name, topic: f.topic || null, description: f.description || null, group_a_condition: f.group_a_condition || null,
      group_b_condition: f.group_b_condition || null, status: f.status,
    }).eq('id', editing.id);
    if (error) return toast(errorMessage(error), 'error');
    toast('Dinámica actualizada');
    setEditing(null);
    reload();
  };
  return (
    <div className="space-y-2">
      <Notice tone="info">Las dinámicas 2 y 3 quedan pendientes de configuración: su contenido y protocolos se definen aquí y en Guiones/Protocolos cuando estén disponibles. La app no inventa su contenido.</Notice>
      {dynamics.map((d) => (
        <Card key={d.id} title={<>Dinámica {d.number} · {d.name} <Badge tone={d.status === 'configurada' ? 'green' : 'amber'}>{d.status === 'configurada' ? 'Configurada' : 'Pendiente de configuración'}</Badge></>} actions={<Button size="sm" variant="secondary" onClick={() => { setEditing(d); setF(d); }}>Editar</Button>}>
          <dl className="grid gap-2 text-sm sm:grid-cols-3">
            <div><dt className="text-xs text-neutral-500">Tema</dt><dd>{d.topic ?? '—'}</dd></div>
            <div><dt className="text-xs text-blue-700">Grupo A</dt><dd>{d.group_a_condition ?? '—'}</dd></div>
            <div><dt className="text-xs text-emerald-700">Grupo B</dt><dd>{d.group_b_condition ?? '—'}</dd></div>
          </dl>
        </Card>
      ))}
      {editing && (
        <Modal open onClose={() => setEditing(null)} title={`Dinámica ${editing.number}`} footer={<><Button variant="secondary" onClick={() => setEditing(null)}>Cancelar</Button><Button onClick={save}>Guardar</Button></>}>
          <div className="space-y-3">
            <Field label="Nombre"><Input value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Tema (aparece en bitácoras y resúmenes)"><Input value={f.topic ?? ''} onChange={(e) => setF({ ...f, topic: e.target.value })} /></Field>
            <Field label="Condición Grupo A"><Input value={f.group_a_condition ?? ''} onChange={(e) => setF({ ...f, group_a_condition: e.target.value })} /></Field>
            <Field label="Condición Grupo B"><Input value={f.group_b_condition ?? ''} onChange={(e) => setF({ ...f, group_b_condition: e.target.value })} /></Field>
            <Field label="Descripción"><Textarea value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            <Field label="Estado"><Select value={f.status ?? 'pendiente_configuracion'} onChange={(e) => setF({ ...f, status: e.target.value as Dynamic['status'] })} options={[{ value: 'configurada', label: 'Configurada' }, { value: 'pendiente_configuracion', label: 'Pendiente de configuración' }]} /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

function UsersTab() {
  const { toast } = useFeedback();
  const { profile: me } = useAuth();
  const [creating, setCreating] = useState(false);
  const { data, loading, error, reload } = useAsync(async () => {
    const { data: rows, error: e } = await supabase.from('profiles').select('*').order('created_at');
    if (e) throw e;
    return rows as Profile[];
  }, []);
  const update = async (p: Profile, patch: Partial<Profile>) => {
    if (p.id === me?.id && (patch.role !== undefined && patch.role !== 'admin' || patch.active === false)) return toast('No puedes quitarte tu propio rol de administración', 'error');
    const { error: e } = await supabase.from('profiles').update(patch).eq('id', p.id);
    if (e) return toast(errorMessage(e), 'error');
    toast('Usuario actualizado');
    reload(true);
  };
  if (loading) return <Spinner />;
  if (error) return <Notice tone="error">{error}</Notice>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-neutral-600">El registro público está desactivado. Crea cuentas aquí (Edge Function <code>staff-admin</code>) o en Supabase → Authentication → Add user; después asigna el rol.</p>
        <Button icon={<UserPlus className="h-4 w-4" />} onClick={() => setCreating(true)}>Crear usuario</Button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-neutral-50 text-left text-xs text-neutral-500"><tr><th className="px-3 py-2">Usuario</th><th className="px-3 py-2">Rol</th><th className="px-3 py-2">Grupos (observador)</th><th className="px-3 py-2">Activo</th></tr></thead>
          <tbody className="divide-y divide-neutral-100">
            {(data ?? []).map((p) => (
              <tr key={p.id}>
                <td className="px-3 py-2"><p className="font-medium">{p.full_name || '—'}</p><p className="text-xs text-neutral-500">{p.email}</p></td>
                <td className="px-3 py-2"><Select value={p.role ?? ''} onChange={(e) => update(p, { role: (e.target.value || null) as Role | null })} placeholder="Sin acceso" options={Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }))} /></td>
                <td className="px-3 py-2">
                  {p.role === 'observador' ? (['A', 'B'] as GroupCode[]).map((g) => (
                    <label key={g} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" checked={p.allowed_groups.includes(g)} onChange={(e) => update(p, { allowed_groups: e.target.checked ? [...p.allowed_groups, g] : p.allowed_groups.filter((x) => x !== g) })} /> {g}</label>
                  )) : <span className="text-xs text-neutral-400">según rol</span>}
                </td>
                <td className="px-3 py-2"><input type="checkbox" className="h-4 w-4" checked={p.active} onChange={(e) => update(p, { active: e.target.checked })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {creating && <CreateUser onClose={() => setCreating(false)} onDone={() => { setCreating(false); reload(true); }} />}
    </div>
  );
}

function CreateUser({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { toast } = useFeedback();
  const [f, setF] = useState({ email: '', full_name: '', role: 'facilitador_a', password: '', allowed_groups: [] as GroupCode[] });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setErr(null);
    const { data, error } = await supabase.functions.invoke('staff-admin', { body: { action: 'create_user', ...f } });
    setBusy(false);
    if (error || data?.error) {
      let msg = data?.error ?? error?.message;
      try { msg = (await (error as { context?: Response }).context?.json())?.error ?? msg; } catch { /* sin cuerpo */ }
      return setErr(msg ?? 'No se pudo crear. ¿Desplegaste la función staff-admin?');
    }
    toast('Usuario creado. Comparte la contraseña inicial por un canal seguro.');
    onDone();
  };
  return (
    <Modal open onClose={onClose} title="Crear usuario del personal" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={busy} onClick={save}>Crear</Button></>}>
      <div className="space-y-3">
        <Field label="Nombre completo"><Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
        <Field label="Correo"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Rol"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} options={Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }))} /></Field>
        {f.role === 'observador' && (
          <Field label="Grupos autorizados">
            {(['A', 'B'] as GroupCode[]).map((g) => (
              <label key={g} className="mr-4 inline-flex items-center gap-1 text-sm"><input type="checkbox" checked={f.allowed_groups.includes(g)} onChange={(e) => setF({ ...f, allowed_groups: e.target.checked ? [...f.allowed_groups, g] : f.allowed_groups.filter((x) => x !== g) })} /> Grupo {g}</label>
            ))}
          </Field>
        )}
        <Field label="Contraseña inicial" hint="Mínimo 10 caracteres. Compártela por un canal seguro."><Input type="text" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        {err && <Notice tone="error">{err}</Notice>}
      </div>
    </Modal>
  );
}

function InstrumentsTab() {
  const [open, setOpen] = useState<string | null>(null);
  const { data, loading, reload } = useAsync(async () => {
    const { data: rows } = await supabase.from('instrument_documents').select('*').order('code');
    return (rows ?? []) as InstrumentDocument[];
  }, []);
  if (loading) return <Spinner />;
  return (
    <div className="space-y-3">
      <Notice tone="warn">Transcribe aquí el texto íntegro de cada instrumento oficial del PDF (guiones, protocolos, formatos). Los momentos del guion se editan desde Guiones y las tarjetas desde Protocolos.</Notice>
      <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white">
        {(data ?? []).map((d) => (
          <li key={d.code} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm">
            <span className="w-14 font-mono text-xs font-semibold">{d.code}</span>
            <span className="flex-1">{d.title}</span>
            <Badge tone={d.status === 'transcrito' ? 'green' : 'amber'}>{d.status === 'transcrito' ? `Transcrito · ${fmtDateTime(d.updated_at)}` : 'Pendiente de transcribir'}</Badge>
            <Button size="sm" variant="secondary" icon={<BookOpen className="h-4 w-4" />} onClick={() => setOpen(d.code)}>Abrir</Button>
          </li>
        ))}
      </ul>
      {open && <DocumentModal code={open} onClose={() => { setOpen(null); reload(true); }} />}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { History, Plus } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { useAuth } from '../hooks/useAuth';
import { useAsync } from '../hooks/useAsync';
import { useRealtime } from '../hooks/useRealtime';
import { ParticipantPicker } from '../components/ParticipantPicker';
import { Badge, Button, Field, GroupBadge, Input, Modal, Notice, PageHeader, SaveState, Segmented, Spinner, Tabs, Textarea, useFeedback } from '../components/ui';
import { saveOrQueue } from '../lib/outbox';
import { errorMessage, newId, supabase } from '../lib/supabase';
import { ALTERED_CONDITION, INCIDENT_STATUS, INCIDENT_TYPES } from '../lib/constants';
import { fetchRoster, type RosterEntry } from '../services/roster';
import type { AuditLog, GroupScope, Incident } from '../types/db';
import { dateAndTimeToISO, fmtDateTime, fmtTime, isoToZonedLocal, isoToZonedTime, todayInTZ } from '../utils/time';

export default function IncidentsPage() {
  const { sessionId, dynamicId, staffName } = useApp();
  const { groups } = useAuth();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<'abiertas' | 'todas'>('abiertas');
  const [editing, setEditing] = useState<Incident | 'new' | null>(params.get('nueva') ? 'new' : null);
  const [history, setHistory] = useState<Incident | null>(null);

  useEffect(() => {
    if (params.get('nueva')) setParams({}, { replace: true });
  }, [params, setParams]);

  const { data, loading, error, reload } = useAsync(async () => {
    const [roster, res] = await Promise.all([
      fetchRoster(sessionId, dynamicId),
      supabase.from('incidents').select('*, incident_participants(participant_id)').eq('session_id', sessionId!).order('started_at', { ascending: false }),
    ]);
    if (res.error) throw res.error;
    return { roster, incidents: (res.data ?? []) as Incident[] };
  }, [sessionId, dynamicId]);
  useRealtime(['incidents'], () => reload(true));

  if (loading && !data) return <Spinner />;
  if (error) return <Notice tone="error">{error}</Notice>;
  const list = (data?.incidents ?? []).filter((i) => !i.voided_at && (tab === 'todas' || i.status !== 'resuelto'));
  const code = (pid: string) => data?.roster.find((r) => r.p.id === pid)?.p.code ?? '?';

  return (
    <div>
      <PageHeader title="Incidencias" subtitle="D1-I · Registro de incidencias" actions={groups.length > 0 && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>Nueva incidencia</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'abiertas', label: `Abiertas (${(data?.incidents ?? []).filter((i) => !i.voided_at && i.status !== 'resuelto').length})` }, { value: 'todas', label: 'Todas' }]} />
      <ul className="space-y-2">
        {list.map((i) => (
          <li key={i.id} className="rounded-xl border border-neutral-200 bg-white p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="tabular-nums text-neutral-500">{fmtTime(i.started_at)}{i.ended_at ? `–${fmtTime(i.ended_at)}` : ''}</span>
              <Badge tone="dark">{INCIDENT_TYPES[i.incident_type]}{i.incident_type_other ? `: ${i.incident_type_other}` : ''}</Badge>
              <GroupBadge group={i.group_scope} />
              <Badge tone={i.status === 'resuelto' ? 'green' : i.status === 'escalado' ? 'amber' : 'red'}>{INCIDENT_STATUS[i.status]}</Badge>
              {i.altered_condition === 'si' && <Badge tone="amber">alteró condición experimental</Badge>}
              <span className="ml-auto flex gap-1">
                <Button size="sm" variant="ghost" icon={<History className="h-4 w-4" />} onClick={() => setHistory(i)}>Historial</Button>
                <Button size="sm" variant="secondary" onClick={() => setEditing(i)}>{i.status === 'resuelto' ? 'Ver / editar' : 'Actualizar'}</Button>
              </span>
            </div>
            <p className="mt-1">{i.description}</p>
            <p className="mt-1 text-xs text-neutral-500">
              {[i.affected_activity && `Actividad: ${i.affected_activity}`, (i.incident_participants?.length ?? 0) > 0 && `Afectados: ${i.incident_participants!.map((p) => code(p.participant_id)).join(' ')}`,
                i.affected_count != null && `${i.affected_count} participante(s)`, i.time_lost_minutes != null && `${i.time_lost_minutes} min perdidos`, `Registró ${staffName(i.created_by)}`].filter(Boolean).join(' · ')}
            </p>
          </li>
        ))}
        {!list.length && <li className="py-6 text-center text-sm text-neutral-500">Sin incidencias {tab === 'abiertas' ? 'abiertas' : ''}.</li>}
      </ul>
      {editing && <IncidentForm incident={editing === 'new' ? null : editing} roster={data?.roster ?? []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(true); }} />}
      {history && <IncidentHistory incident={history} onClose={() => setHistory(null)} />}
    </div>
  );
}

function IncidentForm({ incident, roster, onClose, onSaved }: { incident: Incident | null; roster: RosterEntry[]; onClose: () => void; onSaved: () => void }) {
  const { sessionId, dynamicId, session } = useApp();
  const { groups, isAdmin } = useAuth();
  const { toast } = useFeedback();
  const date = incident ? isoToZonedLocal(incident.started_at).slice(0, 10) : session?.session_date ?? todayInTZ();
  const [clientId] = useState(() => incident?.client_id ?? newId());
  const [f, setF] = useState({
    start: incident ? isoToZonedTime(incident.started_at) : isoToZonedTime(new Date().toISOString()),
    end: incident ? isoToZonedTime(incident.ended_at) : '',
    group_scope: (incident?.group_scope ?? (groups.length === 1 ? groups[0] : 'AB')) as GroupScope,
    incident_type: incident?.incident_type ?? '',
    incident_type_other: incident?.incident_type_other ?? '',
    affected_activity: incident?.affected_activity ?? '',
    description: incident?.description ?? '',
    actions_taken: incident?.actions_taken ?? '',
    actions_responsible: incident?.actions_responsible ?? '',
    time_lost_minutes: incident?.time_lost_minutes?.toString() ?? '',
    affected_count: incident?.affected_count?.toString() ?? '',
    altered_condition: incident?.altered_condition ?? '',
    status: incident?.status ?? 'pendiente',
    followup: incident?.followup ?? '',
    resolution: incident?.resolution ?? '',
    participant_ids: (incident?.incident_participants ?? []).map((p) => p.participant_id),
  });
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'queued' | 'error'>('idle');
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const scopes: GroupScope[] = isAdmin || groups.length > 1 ? ['A', 'B', 'AB'] : [...groups, 'AB'];
  const pickRoster = roster.filter((r) => f.group_scope === 'AB' ? r.group != null : r.group === f.group_scope);

  const save = async () => {
    if (!f.incident_type) return setErr('Selecciona el tipo de incidencia.');
    if (f.description.trim().length < 3) return setErr('Describe objetivamente el evento.');
    if (f.end && f.end < f.start) return setErr('La hora de finalización no puede ser anterior al inicio.');
    if (f.status === 'resuelto' && !f.resolution.trim() && !f.actions_taken.trim()) return setErr('Para marcar como resuelta registra las acciones o la resolución.');
    setErr(null);
    setState('saving');
    const payload = {
      id: incident?.id ?? null, client_id: clientId, session_id: sessionId, dynamic_id: dynamicId,
      started_at: dateAndTimeToISO(date, f.start), ended_at: f.end ? dateAndTimeToISO(date, f.end) : null,
      group_scope: f.group_scope, incident_type: f.incident_type, incident_type_other: f.incident_type === 'otro' ? f.incident_type_other : null,
      affected_activity: f.affected_activity, description: f.description.trim(), actions_taken: f.actions_taken, actions_responsible: f.actions_responsible,
      time_lost_minutes: f.time_lost_minutes ? Number(f.time_lost_minutes) : null,
      affected_count: f.affected_count ? Number(f.affected_count) : f.participant_ids.length || null,
      altered_condition: f.altered_condition, status: f.status, followup: f.followup, resolution: f.resolution, participant_ids: f.participant_ids,
    };
    try {
      if (incident) {
        const { error } = await supabase.rpc('save_incident', { p: payload });
        if (error) throw error;
        setState('saved');
      } else {
        const r = await saveOrQueue(clientId, 'incident', `Incidencia ${INCIDENT_TYPES[f.incident_type]}`, payload);
        setState(r);
        if (r === 'queued') toast('Sin conexión: la incidencia quedó pendiente de sincronización', 'warn');
      }
      toast('Incidencia guardada');
      onSaved();
    } catch (e) {
      setErr(errorMessage(e));
      setState('error');
    }
  };

  return (
    <Modal open wide onClose={onClose} title={incident ? 'Actualizar incidencia' : 'Nueva incidencia'} footer={<>
      <SaveState state={state} error={err} />
      <Button variant="secondary" onClick={onClose}>Cancelar</Button>
      <Button loading={state === 'saving'} onClick={save}>Guardar</Button>
    </>}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Fecha"><Input value={date} disabled /></Field>
          <Field label="Hora de inicio" required><Input type="time" value={f.start} onChange={(e) => set('start', e.target.value)} /></Field>
          <Field label="Hora de finalización"><Input type="time" value={f.end} onChange={(e) => set('end', e.target.value)} /></Field>
          <Field label="Grupo" required><Segmented value={f.group_scope} onChange={(v) => set('group_scope', v)} options={scopes.map((s) => ({ value: s, label: s === 'AB' ? 'Ambos' : s }))} /></Field>
        </div>
        <Field label="Tipo de incidencia" required>
          <Segmented value={f.incident_type} onChange={(v) => set('incident_type', v)} options={Object.entries(INCIDENT_TYPES).map(([value, label]) => ({ value, label }))} />
        </Field>
        {f.incident_type === 'otro' && <Field label="Especifica el tipo"><Input value={f.incident_type_other} onChange={(e) => set('incident_type_other', e.target.value)} /></Field>}
        {f.incident_type === 'retiro_voluntario' && <Notice tone="info">Respeta el retiro voluntario. Registra solo lo necesario; no anotes motivos médicos o personales.</Notice>}
        <Field label="Actividad afectada"><Input value={f.affected_activity} onChange={(e) => set('affected_activity', e.target.value)} /></Field>
        <Field label="Descripción objetiva del evento" required hint="Hechos observables. No incluyas detalles médicos o personales innecesarios."><Textarea value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
        <Field label="Participantes afectados">
          <ParticipantPicker roster={pickRoster} selected={f.participant_ids} onChange={(ids) => set('participant_ids', ids)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Número de participantes afectados" hint="Si se deja vacío, se usa el número seleccionado"><Input inputMode="numeric" value={f.affected_count} onChange={(e) => set('affected_count', e.target.value.replace(/\D/g, ''))} /></Field>
          <Field label="Tiempo perdido (min)"><Input inputMode="decimal" value={f.time_lost_minutes} onChange={(e) => set('time_lost_minutes', e.target.value.replace(/[^\d.]/g, ''))} /></Field>
          <Field label="¿Se alteró la condición experimental?"><Segmented value={f.altered_condition} onChange={(v) => set('altered_condition', v)} options={Object.entries(ALTERED_CONDITION).map(([value, label]) => ({ value, label }))} /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Acciones realizadas"><Textarea value={f.actions_taken} onChange={(e) => set('actions_taken', e.target.value)} /></Field>
          <Field label="Responsable de las acciones"><Input value={f.actions_responsible} onChange={(e) => set('actions_responsible', e.target.value)} /></Field>
        </div>
        <Field label="Estado"><Segmented value={f.status} onChange={(v) => set('status', v as typeof f.status)} options={Object.entries(INCIDENT_STATUS).map(([value, label]) => ({ value, label }))} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Seguimiento"><Textarea value={f.followup} onChange={(e) => set('followup', e.target.value)} /></Field>
          <Field label="Resolución"><Textarea value={f.resolution} onChange={(e) => set('resolution', e.target.value)} /></Field>
        </div>
        <p className="text-xs text-neutral-500">La identidad del usuario autenticado sustituye las iniciales del formato físico.</p>
        {err && <Notice tone="error">{err}</Notice>}
      </div>
    </Modal>
  );
}

function IncidentHistory({ incident, onClose }: { incident: Incident; onClose: () => void }) {
  const { isAdmin } = useAuth();
  const { staffName } = useApp();
  const { data, loading } = useAsync(async () => {
    if (!isAdmin) return [] as AuditLog[];
    const { data: rows } = await supabase.from('audit_logs').select('*').eq('table_name', 'incidents').eq('record_id', incident.id).order('created_at');
    return (rows ?? []) as AuditLog[];
  }, [incident.id, isAdmin]);
  const fields = ['status', 'description', 'actions_taken', 'followup', 'resolution', 'ended_at', 'altered_condition', 'time_lost_minutes', 'affected_count'];
  return (
    <Modal open onClose={onClose} title="Historial de la incidencia">
      <p className="mb-3 text-sm text-neutral-600">Creada {fmtDateTime(incident.created_at)} por {staffName(incident.created_by)} · última actualización {fmtDateTime(incident.updated_at)}{incident.resolved_at ? ` · resuelta ${fmtDateTime(incident.resolved_at)}` : ''}</p>
      {!isAdmin ? <Notice tone="info">El detalle de cambios (auditoría) solo es visible para la administración.</Notice> : loading ? <Spinner /> : (
        <ol className="space-y-2 text-sm">
          {(data ?? []).map((l) => {
            const changed = l.action === 'UPDATE' ? fields.filter((k) => JSON.stringify(l.old_data?.[k]) !== JSON.stringify(l.new_data?.[k])) : [];
            return (
              <li key={l.id} className="rounded-lg border border-neutral-200 p-2">
                <p className="text-xs text-neutral-500">{fmtDateTime(l.created_at)} · {staffName(l.actor_id)} · {l.action === 'INSERT' ? 'creación' : 'actualización'}</p>
                {changed.map((k) => <p key={k}><span className="font-mono text-xs">{k}</span>: <span className="text-neutral-500 line-through">{String(l.old_data?.[k] ?? '—')}</span> → {String(l.new_data?.[k] ?? '—')}</p>)}
              </li>
            );
          })}
        </ol>
      )}
    </Modal>
  );
}

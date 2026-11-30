import { useState } from 'react';
import { BookOpen, Check, ClipboardList, Pencil, Plus, Scale, X } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { useAuth } from '../hooks/useAuth';
import { useAsync } from '../hooks/useAsync';
import { DocumentModal } from '../components/DocumentModal';
import { Button, Field, Input, Modal, Notice, PageHeader, Select, Spinner, Textarea, cx, useFeedback } from '../components/ui';
import { errorMessage, supabase } from '../lib/supabase';
import { PROTOCOL_KIND } from '../lib/constants';
import type { InterventionProtocol } from '../types/db';

const KIND_STYLE: Record<string, { cls: string; icon: typeof Check }> = {
  permitido: { cls: 'border-emerald-200 bg-emerald-50/50', icon: Check },
  prohibido: { cls: 'border-red-200 bg-red-50/50', icon: X },
  registro: { cls: 'border-amber-200 bg-amber-50/50', icon: ClipboardList },
  regla: { cls: 'border-neutral-200 bg-white', icon: Scale },
};

export default function ProtocolsPage() {
  const { dynamicId, dynamic } = useApp();
  const { groups, isAdmin } = useAuth();
  const [doc, setDoc] = useState<string | null>(null);
  const [editing, setEditing] = useState<Partial<InterventionProtocol> | null>(null);

  const { data, loading, error, reload } = useAsync(async () => {
    const { data: rows, error: e } = await supabase.from('intervention_protocols').select('*').eq('dynamic_id', dynamicId!).order('sort');
    if (e) throw e;
    return (rows ?? []) as InterventionProtocol[];
  }, [dynamicId]);

  if (loading && !data) return <Spinner />;
  if (error) return <Notice tone="error">{error}</Notice>;

  const sections = [
    ...groups.map((g) => ({ key: g, title: `Grupo ${g} · ${g === 'A' ? dynamic?.group_a_condition ?? '' : dynamic?.group_b_condition ?? ''}`, doc: g === 'A' ? 'D1-PA' : 'D1-PB' })),
    { key: 'COMUN', title: 'Reglas comunes', doc: null },
  ];

  return (
    <div>
      <PageHeader title="Protocolos de intervención" subtitle={`Dinámica ${dynamic?.number ?? '—'} · tarjetas de consulta rápida`} />
      {!data?.length && <Notice tone="warn">No hay protocolos configurados para esta dinámica.</Notice>}
      <div className="space-y-6">
        {sections.map((s) => (
          <section key={s.key}>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h2 className={cx('text-sm font-semibold', s.key === 'A' ? 'text-blue-700' : s.key === 'B' ? 'text-emerald-700' : 'text-neutral-900')}>{s.title}</h2>
              {s.doc && <Button size="sm" variant="ghost" icon={<BookOpen className="h-4 w-4" />} onClick={() => setDoc(s.doc)}>Protocolo completo {s.doc}</Button>}
              {isAdmin && <Button size="sm" variant="ghost" icon={<Plus className="h-4 w-4" />} onClick={() => setEditing({ group_code: s.key as InterventionProtocol['group_code'], kind: 'regla', sort: (data ?? []).filter((x) => x.group_code === s.key).length + 1 })}>Tarjeta</Button>}
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {(data ?? []).filter((p) => p.group_code === s.key).map((p) => {
                const k = KIND_STYLE[p.kind];
                const Icon = k.icon;
                return (
                  <div key={p.id} className={cx('rounded-xl border p-3', k.cls)}>
                    <div className="flex items-start gap-2">
                      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-neutral-500">{PROTOCOL_KIND[p.kind]}</p>
                        <p className="font-medium">{p.title}</p>
                        {p.body && <p className="mt-1 whitespace-pre-wrap text-sm text-neutral-700">{p.body}</p>}
                      </div>
                      {isAdmin && <button type="button" onClick={() => setEditing(p)} className="rounded p-1 text-neutral-400 hover:bg-white" aria-label="Editar"><Pencil className="h-4 w-4" /></button>}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      {doc && <DocumentModal code={doc} onClose={() => setDoc(null)} />}
      {editing && <ProtocolEditor p={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(true); }} />}
    </div>
  );
}

function ProtocolEditor({ p, onClose, onSaved }: { p: Partial<InterventionProtocol>; onClose: () => void; onSaved: () => void }) {
  const { dynamicId } = useApp();
  const { toast } = useFeedback();
  const [title, setTitle] = useState(p.title ?? '');
  const [body, setBody] = useState(p.body ?? '');
  const [kind, setKind] = useState(p.kind ?? 'regla');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!title.trim()) return;
    setBusy(true);
    const row = { title: title.trim(), body: body || null, kind };
    const { error } = p.id
      ? await supabase.from('intervention_protocols').update(row).eq('id', p.id)
      : await supabase.from('intervention_protocols').insert({ ...row, dynamic_id: dynamicId, group_code: p.group_code, sort: p.sort });
    setBusy(false);
    if (error) return toast(errorMessage(error), 'error');
    toast('Tarjeta guardada');
    onSaved();
  };
  return (
    <Modal open onClose={onClose} title={p.id ? 'Editar tarjeta' : 'Nueva tarjeta'} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={busy} onClick={save}>Guardar</Button></>}>
      <div className="space-y-3">
        <Field label="Tipo"><Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} options={Object.entries(PROTOCOL_KIND).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label="Enunciado" required><Input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Detalle (texto del protocolo oficial)"><Textarea rows={5} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

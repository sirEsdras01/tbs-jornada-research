import { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { errorMessage, supabase } from '../lib/supabase';
import type { InstrumentDocument } from '../types/db';
import { fmtDateTime } from '../utils/time';
import { Badge, Button, Modal, Notice, Spinner, Textarea, useFeedback } from './ui';

/** Documento oficial completo (texto transcrito del PDF). La administración puede editarlo. */
export function DocumentModal({ code, onClose }: { code: string; onClose: () => void }) {
  const { isAdmin } = useAuth();
  const { toast } = useFeedback();
  const [doc, setDoc] = useState<InstrumentDocument | null>(null);
  const [edit, setEdit] = useState(false);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.from('instrument_documents').select('*').eq('code', code).maybeSingle().then(({ data }) => {
      setDoc(data as InstrumentDocument);
      setBody((data as InstrumentDocument | null)?.body ?? '');
    });
  }, [code]);

  const save = async () => {
    setBusy(true);
    const { data, error } = await supabase.from('instrument_documents')
      .update({ body, status: body.trim() ? 'transcrito' : 'pendiente_transcripcion' }).eq('code', code).select().single();
    setBusy(false);
    if (error) return toast(errorMessage(error), 'error');
    setDoc(data as InstrumentDocument);
    setEdit(false);
    toast('Documento guardado');
  };

  return (
    <Modal open wide onClose={onClose} title={doc ? `${doc.code} · ${doc.title}` : code} footer={isAdmin ? (edit ? <>
      <Button variant="secondary" onClick={() => setEdit(false)}>Cancelar</Button>
      <Button loading={busy} onClick={save}>Guardar documento</Button>
    </> : <Button variant="secondary" onClick={() => setEdit(true)}>Editar texto oficial</Button>) : undefined}>
      {!doc ? <Spinner /> : edit ? (
        <div>
          <Notice tone="warn" className="mb-3">Transcribe el texto <b>íntegro y literal</b> del PDF oficial. No resumas ni modifiques el protocolo.</Notice>
          <Textarea rows={22} value={body} onChange={(e) => setBody(e.target.value)} className="font-mono text-sm" />
        </div>
      ) : doc.body ? (
        <div>
          <p className="mb-3 text-xs text-neutral-500"><Badge tone="green">Transcrito</Badge> Actualizado {fmtDateTime(doc.updated_at)}</p>
          <div className="whitespace-pre-wrap text-sm leading-relaxed">{doc.body}</div>
        </div>
      ) : (
        <Notice tone="warn">
          El texto oficial de <b>{doc.code}</b> aún no se ha transcrito en la aplicación. Consulta el PDF impreso. {isAdmin && 'Usa “Editar texto oficial” para pegarlo.'}
        </Notice>
      )}
    </Modal>
  );
}

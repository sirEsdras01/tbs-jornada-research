import { useState } from 'react';
import { Download, EyeOff, FileJson, FileSpreadsheet, FileText } from 'lucide-react';
import { useApp } from '../hooks/useApp';
import { useAuth } from '../hooks/useAuth';
import { useAsync } from '../hooks/useAsync';
import { Button, Card, Field, Notice, PageHeader, Select, useFeedback } from '../components/ui';
import { errorMessage } from '../lib/supabase';
import { fetchExportData, writeWorkbook, type ExportFilters } from '../services/exports';
import { fetchParticipants } from '../services/roster';
import { SHEET_NAMES, buildBlindSummaries, buildSheets, type SheetName } from '../utils/exportBuild';
import { downloadBlob, sanitizeRows, toCSV } from '../utils/csv';
import { cryptoRandom } from '../utils/assign';
import { fmtDate, todayInTZ } from '../utils/time';

const INSTRUMENTS: { value: string; label: string; sheets: SheetName[] }[] = [
  { value: '', label: 'Todos (13 pestañas)', sheets: [...SHEET_NAMES] },
  { value: 'asistencia', label: 'Asistencia', sheets: ['Asistencia', 'Diccionario_variables'] },
  { value: 'participantes', label: 'Participantes y grupos', sheets: ['Participantes', 'Asignaciones_grupos', 'Diccionario_variables'] },
  { value: 'demograficos', label: 'Datos demográficos', sheets: ['Datos_demograficos', 'Diccionario_variables'] },
  { value: 'bitacoras', label: 'Bitácoras e interacciones', sheets: ['Bitacora_Grupo_A', 'Bitacora_Grupo_B', 'Interacciones_generales', 'Diccionario_variables'] },
  { value: 'seguimiento', label: 'Seguimiento individual', sheets: ['Seguimiento_individual', 'Diccionario_variables'] },
  { value: 'incidencias', label: 'Incidencias', sheets: ['Incidencias', 'Diccionario_variables'] },
  { value: 'cuestionarios', label: 'Cuestionarios de salida', sheets: ['Cuestionarios_Grupo_A', 'Cuestionarios_Grupo_B', 'Diccionario_variables'] },
  { value: 'resumenes', label: 'Resúmenes de comprensión', sheets: ['Resumenes_comprension', 'Diccionario_variables'] },
];

export default function ExportsPage() {
  const { sessions, dynamics, staff } = useApp();
  const { isAdmin, groups } = useAuth();
  const { toast, confirm } = useFeedback();
  const [sessionId, setSessionId] = useState('');
  const [dynamicId, setDynamicId] = useState('');
  const [group, setGroup] = useState('');
  const [participantId, setParticipantId] = useState('');
  const [instrument, setInstrument] = useState('');
  const [pseudo, setPseudo] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const { data: participants } = useAsync(fetchParticipants, []);

  const filters = (): ExportFilters => ({ sessionId: sessionId || null, dynamicId: dynamicId || null, group: (group || null) as 'A' | 'B' | null, participantId: participantId || null });
  const stamp = () => `${sessionId ? sessions.find((s) => s.id === sessionId)?.session_date : 'todas'}_${todayInTZ()}${pseudo ? '_seudonimizado' : '_IDENTIFICADO'}`;

  const run = async (kind: 'xlsx' | 'csv' | 'json' | 'blind') => {
    if (!pseudo) {
      const ok = await confirm({ title: 'Exportación con datos identificativos', message: 'El archivo incluirá nombres de menores. Guárdalo solo en ubicaciones autorizadas, no lo envíes por canales abiertos y no lo subas al repositorio.', confirmText: 'Entiendo, exportar', danger: true });
      if (!ok) return;
    }
    setBusy(kind);
    try {
      const data = await fetchExportData(filters(), { sessions, dynamics, staff });
      if (kind === 'blind') {
        const { blind, key } = buildBlindSummaries(data.summaries, data.participants, cryptoRandom);
        await writeWorkbook({ Resumenes_ciegos: blind }, `resumenes_evaluacion_ciega_${todayInTZ()}.xlsx`);
        if (isAdmin) {
          const ok = await confirm({ title: 'Llave de correspondencia', message: 'La llave relaciona cada código ciego con P00x y su grupo. Descárgala por separado y no la compartas con evaluadores.', confirmText: 'Descargar llave' });
          if (ok) await writeWorkbook({ Llave: key }, `LLAVE_resumenes_ciegos_${todayInTZ()}.xlsx`);
        }
        toast(`${blind.length} resúmenes exportados para evaluación ciega`);
        return;
      }
      const all = buildSheets(data, { pseudonymize: pseudo });
      const chosen = INSTRUMENTS.find((i) => i.value === instrument)!.sheets;
      const sheets = Object.fromEntries(chosen.map((n) => [n, all[n]]));
      if (kind === 'xlsx') await writeWorkbook(sheets, `tbs_jornada_${stamp()}.xlsx`);
      if (kind === 'csv') {
        for (const [name, rows] of Object.entries(sheets)) {
          if (!rows.length && name !== 'Diccionario_variables') continue;
          downloadBlob(toCSV(rows), `${name}_${stamp()}.csv`, 'text/csv;charset=utf-8');
        }
      }
      if (kind === 'json') {
        const payload = { generated_at: new Date().toISOString(), pseudonymized: pseudo, filters: filters(), sheets: Object.fromEntries(Object.entries(sheets).map(([k, v]) => [k, sanitizeRows(v)])) };
        downloadBlob(JSON.stringify(payload, null, 2), `respaldo_${stamp()}.json`, 'application/json');
      }
      toast('Exportación generada');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Exportaciones" subtitle="Excel (XLSX), CSV y JSON · solo se exporta lo que tu usuario puede consultar" />
      <Card title="Filtros">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Fecha"><Select value={sessionId} onChange={(e) => setSessionId(e.target.value)} placeholder="Todas" options={sessions.map((s) => ({ value: s.id, label: fmtDate(s.session_date) }))} /></Field>
          <Field label="Dinámica"><Select value={dynamicId} onChange={(e) => setDynamicId(e.target.value)} placeholder="Todas" options={dynamics.map((d) => ({ value: d.id, label: `Dinámica ${d.number}` }))} /></Field>
          <Field label="Grupo"><Select value={group} onChange={(e) => setGroup(e.target.value)} placeholder={groups.length > 1 ? 'Ambos' : `Grupo ${groups[0] ?? ''}`} options={groups.map((g) => ({ value: g, label: `Grupo ${g}` }))} /></Field>
          <Field label="Instrumento"><Select value={instrument} onChange={(e) => setInstrument(e.target.value)} options={INSTRUMENTS.map((i) => ({ value: i.value, label: i.label }))} /></Field>
          <Field label="Participante"><Select value={participantId} onChange={(e) => setParticipantId(e.target.value)} placeholder="Todos" options={(participants ?? []).map((p) => ({ value: p.id, label: p.code }))} /></Field>
        </div>
        <div className="mt-4 space-y-2">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={pseudo} disabled={!isAdmin} onChange={(e) => setPseudo(e.target.checked)} />
            <span><b>Exportación seudonimizada</b> (predeterminada para investigación): sin nombres ni identificadores personales; solo códigos P001…; el personal aparece como E01, E02…
              {!isAdmin && <span className="block text-xs text-neutral-500">Solo la administración puede exportar datos identificados.</span>}</span>
          </label>
          {!pseudo && <Notice tone="error">Exportación IDENTIFICADA: contiene nombres de menores. Manejo restringido.</Notice>}
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-3">
        <Button size="lg" icon={<FileSpreadsheet className="h-5 w-5" />} loading={busy === 'xlsx'} onClick={() => run('xlsx')}>Excel (XLSX)</Button>
        <Button size="lg" variant="secondary" icon={<FileText className="h-5 w-5" />} loading={busy === 'csv'} onClick={() => run('csv')}>CSV (un archivo por pestaña)</Button>
        <Button size="lg" variant="secondary" icon={<FileJson className="h-5 w-5" />} loading={busy === 'json'} onClick={() => run('json')} disabled={!isAdmin}>Respaldo JSON {isAdmin ? '' : '(admin)'}</Button>
      </div>

      <Card title="Resúmenes para evaluación ciega">
        <p className="mb-3 text-sm text-neutral-600">Genera un archivo con códigos aleatorios R001… sin nombres, sin códigos P, sin grupo ni tiempos que revelen la condición experimental. La llave de correspondencia se descarga por separado (solo administración).</p>
        <Button variant="secondary" icon={<EyeOff className="h-4 w-4" />} loading={busy === 'blind'} onClick={() => run('blind')}>Exportar resúmenes ciegos</Button>
      </Card>

      <Notice tone="info">
        <Download className="mr-1 inline h-4 w-4" />Valores originales y nulos se conservan (celda vacía = sin dato; nunca se sustituye por cero ni por estimaciones). Las celdas de texto que empiezan con = + - @ se protegen contra inyección de fórmulas. Horas en America/Monterrey. Incluye pestaña “Diccionario_variables”.
      </Notice>
    </div>
  );
}

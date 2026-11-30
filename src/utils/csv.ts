export type Cell = string | number | boolean | null | undefined;
export type Row = Record<string, Cell>;

/**
 * Protección contra inyección de fórmulas (CSV/Excel): cualquier texto que empiece
 * con = + - @ tabulador o retorno se antepone con un apóstrofo.
 * Los números se conservan como números; null/undefined se conservan vacíos.
 */
export function sanitizeCell(v: Cell): Cell {
  if (typeof v !== 'string') return v;
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

export function sanitizeRows(rows: Row[]): Row[] {
  return rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sanitizeCell(v)])));
}

function csvEscape(v: Cell): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'string' ? v : String(v);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV UTF-8 con BOM (Excel lo abre con acentos correctos). Valores nulos → celda vacía. */
export function toCSV(rows: Row[], columns?: string[]): string {
  const cols = columns ?? Array.from(rows.reduce((set, r) => { Object.keys(r).forEach((k) => set.add(k)); return set; }, new Set<string>()));
  const safe = sanitizeRows(rows);
  const lines = [cols.map(csvEscape).join(','), ...safe.map((r) => cols.map((c) => csvEscape(r[c])).join(','))];
  return '﻿' + lines.join('\r\n');
}

export function downloadBlob(content: BlobPart, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

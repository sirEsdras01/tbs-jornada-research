export interface ImportRow {
  full_name: string;
  age: number | null;
  grade: number | null;
  issues: string[];
}

const GRADE_WORDS: Record<string, number> = {
  primero: 1, primer: 1, '1ro': 1, '1o': 1, '1er': 1,
  segundo: 2, '2do': 2, '2o': 2,
  tercero: 3, tercer: 3, '3ro': 3, '3o': 3, '3er': 3,
};

/** Normaliza un grado escrito como "1", "1°", "2do", "Tercero", "3° de secundaria"… → 1..3 o null. */
export function normalizeGrade(raw: unknown): number | null {
  if (raw == null) return null;
  const s = String(raw).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  if (!s) return null;
  for (const [w, n] of Object.entries(GRADE_WORDS)) if (s.startsWith(w)) return n;
  const m = s.match(/^([1-3])(?!\d)/);
  return m ? Number(m[1]) : null;
}

export function normalizeAge(raw: unknown): number | null {
  if (raw == null || raw === '') return null;
  const m = String(raw).match(/\d{1,2}/);
  if (!m) return null;
  const n = Number(m[0]);
  return n >= 8 && n <= 20 ? n : null;
}

function splitLine(line: string, sep: string): string[] {
  if (sep !== ',') return line.split(sep).map((c) => c.trim());
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cur += '"'; i++; } else quoted = !quoted;
    } else if (ch === ',' && !quoted) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const HEADER_NAME = /^(nombre|nombre completo|nombre_completo|alumno|participante|estudiante)$/;
const HEADER_AGE = /^(edad|anos|años)$/;
const HEADER_GRADE = /^(grado|grado escolar|grado_escolar|ano|año)$/;

/** Convierte una matriz (de CSV, Excel o texto pegado) en filas a importar. */
export function rowsFromMatrix(matrix: unknown[][]): ImportRow[] {
  const clean = matrix.map((r) => r.map((c) => (c == null ? '' : String(c).trim()))).filter((r) => r.some((c) => c));
  if (!clean.length) return [];
  const header = clean[0].map((h) => h.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
  let iName = header.findIndex((h) => HEADER_NAME.test(h));
  let iAge = header.findIndex((h) => HEADER_AGE.test(h));
  let iGrade = header.findIndex((h) => HEADER_GRADE.test(h));
  let body = clean;
  if (iName >= 0) body = clean.slice(1);
  else {
    // Sin encabezados: se asume nombre, edad, grado (o identificador, nombre, edad, grado).
    const firstLooksLikeId = /^P\d{3,4}$/i.test(clean[0][0] ?? '');
    iName = firstLooksLikeId ? 1 : 0;
    iAge = iName + 1;
    iGrade = iName + 2;
  }
  return body.map((r) => {
    const full_name = (r[iName] ?? '').replace(/\s+/g, ' ').trim();
    const rawAge = iAge >= 0 ? r[iAge] : '';
    const rawGrade = iGrade >= 0 ? r[iGrade] : '';
    const age = normalizeAge(rawAge);
    const grade = normalizeGrade(rawGrade);
    const issues: string[] = [];
    if (full_name.length < 2) issues.push('Falta el nombre');
    if (rawAge && age == null) issues.push(`Edad no reconocida: "${rawAge}"`);
    if (!rawAge) issues.push('Sin edad');
    if (rawGrade && grade == null) issues.push(`Grado no reconocido: "${rawGrade}"`);
    if (!rawGrade) issues.push('Sin grado');
    return { full_name, age, grade, issues };
  });
}

/** Texto pegado desde Excel/Sheets (tabuladores), CSV (comas) o punto y coma. */
export function parsePastedTable(text: string): ImportRow[] {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (!lines.length) return [];
  const sep = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
  return rowsFromMatrix(lines.map((l) => splitLine(l, sep)));
}

/** Siguiente código neutral P001, P002… respetando los existentes. */
export function nextCodes(existing: string[], count: number): string[] {
  const max = existing.reduce((m, c) => {
    const n = Number(c.replace(/^P/, ''));
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 0);
  return Array.from({ length: count }, (_, i) => `P${String(max + i + 1).padStart(3, '0')}`);
}

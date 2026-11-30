import { describe, expect, it } from 'vitest';
import { sanitizeCell, toCSV } from './csv';
import { stratifiedProposal } from './assign';
import { normalizeAge, normalizeGrade, nextCodes, parsePastedTable } from './importParse';
import { capsulePhase, currentMoment, isoToZonedLocal, zonedLocalToISO } from './time';
import { buildBlindSummaries, buildSheets, type ExportData } from './exportBuild';
import { CAPSULE_PHASES } from '../lib/constants';
import type { ComprehensionSummary, Participant } from '../types/db';

// Datos 100% ficticios
const fakeParticipant = (i: number, grade: number | null): Participant => ({
  id: `id-${i}`, code: `P${String(i).padStart(3, '0')}`, registration_order: i, age: 12, grade, status: 'activo',
  notes: null, created_at: '2026-11-30T15:00:00Z', participant_identities: { full_name: `Persona Ficticia ${i}` }, consent_records: [],
});

describe('CSV / Excel', () => {
  it('neutraliza fórmulas', () => {
    expect(sanitizeCell('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`);
    expect(sanitizeCell('+1')).toBe(`'+1`);
    expect(sanitizeCell('-2')).toBe(`'-2`);
    expect(sanitizeCell('@SUM(A1)')).toBe(`'@SUM(A1)`);
    expect(sanitizeCell('\tx')).toBe(`'\tx`);
    expect(sanitizeCell('Texto normal')).toBe('Texto normal');
    expect(sanitizeCell(-3)).toBe(-3);
    expect(sanitizeCell(null)).toBe(null);
  });
  it('conserva nulos como vacío y escapa comillas', () => {
    const csv = toCSV([{ a: null, b: 'x,"y"', c: 0 }], ['a', 'b', 'c']);
    expect(csv).toBe('﻿a,b,c\r\n,"x,""y""",0');
  });
});

describe('Asignación estratificada', () => {
  const people = [
    ...Array.from({ length: 5 }, (_, i) => ({ id: `g1-${i}`, grade: 1 })),
    ...Array.from({ length: 4 }, (_, i) => ({ id: `g2-${i}`, grade: 2 })),
    ...Array.from({ length: 5 }, (_, i) => ({ id: `g3-${i}`, grade: 3 })),
  ];
  it('equilibra totales y por grado en 200 ejecuciones', () => {
    for (let run = 0; run < 200; run++) {
      const r = stratifiedProposal(people);
      expect(r.size).toBe(14);
      const count = (g: string, pre?: string) => [...r.entries()].filter(([id, v]) => v === g && (!pre || id.startsWith(pre))).length;
      expect(Math.abs(count('A') - count('B'))).toBeLessThanOrEqual(1);
      for (const pre of ['g1', 'g2', 'g3']) expect(Math.abs(count('A', pre) - count('B', pre))).toBeLessThanOrEqual(1);
    }
  });
});

describe('Importación', () => {
  it('normaliza grados y edades', () => {
    expect(normalizeGrade('1°')).toBe(1);
    expect(normalizeGrade('2do')).toBe(2);
    expect(normalizeGrade('Tercero')).toBe(3);
    expect(normalizeGrade('3° de secundaria')).toBe(3);
    expect(normalizeGrade('12')).toBe(null);
    expect(normalizeAge('13 años')).toBe(13);
    expect(normalizeAge('abc')).toBe(null);
  });
  it('lee texto pegado de Excel con encabezados', () => {
    const rows = parsePastedTable('Nombre\tEdad\tGrado\nPersona Ficticia Uno\t12\t1°\nPersona Ficticia Dos\t14\tTercero\n');
    expect(rows).toEqual([
      { full_name: 'Persona Ficticia Uno', age: 12, grade: 1, issues: [] },
      { full_name: 'Persona Ficticia Dos', age: 14, grade: 3, issues: [] },
    ]);
  });
  it('lee CSV sin encabezados con identificador', () => {
    const rows = parsePastedTable('P001,"Ficticia, Persona",13,2');
    expect(rows[0]).toMatchObject({ full_name: 'Ficticia, Persona', age: 13, grade: 2 });
  });
  it('señala datos faltantes', () => {
    expect(parsePastedTable('Nombre,Edad,Grado\nX Y,,')[0].issues).toEqual(['Sin edad', 'Sin grado']);
  });
  it('genera códigos consecutivos', () => {
    expect(nextCodes([], 3)).toEqual(['P001', 'P002', 'P003']);
    expect(nextCodes(['P001', 'P014'], 2)).toEqual(['P015', 'P016']);
  });
});

describe('Zona horaria America/Monterrey', () => {
  it('convierte ida y vuelta', () => {
    const iso = zonedLocalToISO('2026-11-30T09:15');
    expect(iso).toBe('2026-11-30T15:15:00.000Z'); // UTC-6
    expect(isoToZonedLocal(iso)).toBe('2026-11-30T09:15');
  });
});

describe('Cronograma', () => {
  const moments = [
    { start_minute: 0, end_minute: 5 }, { start_minute: 5, end_minute: 10 }, { start_minute: 10, end_minute: 20 },
  ];
  it('ubica el momento vigente y el tiempo restante', () => {
    const r = currentMoment(moments, 12 * 60);
    expect(r.index).toBe(2);
    expect(r.remainingInMoment).toBe(8 * 60);
    expect(currentMoment(moments, 30 * 60).index).toBe(-1);
  });
  it('fases de cápsula 1+4+3+2', () => {
    expect(capsulePhase(CAPSULE_PHASES, 30).label).toBe('Presentación del objetivo');
    expect(capsulePhase(CAPSULE_PHASES, 60).label).toBe('Revisión');
    expect(capsulePhase(CAPSULE_PHASES, 5 * 60).label).toBe('Actividad');
    expect(capsulePhase(CAPSULE_PHASES, 8 * 60 + 1).label).toBe('Aclaración de dudas');
  });
});

describe('Exportación', () => {
  const participants = [fakeParticipant(1, 1), fakeParticipant(2, 2)];
  const base: ExportData = {
    participants, sessions: [{ id: 's1', session_date: '2026-11-30', label: 'd1', notes: null, timer_started_at: null, timer_dynamic_id: null }],
    dynamics: [], profiles: [], attendance: [], assignments: [], demographics: [], interactions: [], followups: [],
    followupCounts: [], incidents: [], submissions: [], summaries: [],
    templates: [],
  };
  it('seudonimizada no contiene nombres', () => {
    const sheets = buildSheets(base, { pseudonymize: true });
    expect(JSON.stringify(sheets)).not.toContain('Persona Ficticia');
    expect(sheets.Participantes[0].participant_code).toBe('P001');
    expect(Object.keys(sheets)).toHaveLength(13);
  });
  it('identificada incluye nombre', () => {
    expect(buildSheets(base, { pseudonymize: false }).Participantes[0].nombre_completo).toBe('Persona Ficticia 1');
  });
  it('conserva nulos en cuestionarios (omitida ≠ 0)', () => {
    const sheets = buildSheets({
      ...base,
      templates: [{ id: 't', code: 'D1-EA', dynamic_id: 'd', group_code: 'A', title: '', intro: '', questionnaire_questions: [
        { id: 'q1', template_id: 't', number: 1, text: 'x', qtype: 'likert4', variable: 'q1' },
        { id: 'q2', template_id: 't', number: 2, text: 'y', qtype: 'likert4', variable: 'q2' }] }],
      submissions: [{ id: 'sub', template_id: 't', participant_id: 'id-1', session_id: 's1', group_code: 'A', status: 'entregado', capture_mode: 'digital', started_at: '2026-11-30T15:00:00Z', submitted_at: '2026-11-30T15:05:00Z',
        questionnaire_answers: [{ question_id: 'q1', value_numeric: 2, value_text: null, answered_at: '2026-11-30T15:04:00Z' },
                                { question_id: 'q2', value_numeric: null, value_text: null, answered_at: '2026-11-30T15:04:00Z' }] }],
    }, { pseudonymize: true });
    expect(sheets.Cuestionarios_Grupo_A[0].valor_numerico).toBe(2);
    expect(sheets.Cuestionarios_Grupo_A[1].valor_numerico).toBe(null);
    expect(sheets.Cuestionarios_Grupo_A[1].omitida).toBe('si');
  });
  it('evaluación ciega sin código P ni grupo', () => {
    const s: ComprehensionSummary = { id: 'x', participant_id: 'id-1', session_id: 's1', dynamic_id: 'd', group_code: 'A', topic: 'T', grade: 1,
      original_text: 'texto', started_at: null, submitted_at: '2026-11-30T15:00:00Z', time_spent_seconds: 200, status: 'entregado',
      capture_mode: 'digital', admin_revised_text: null, admin_revision_note: null, revised_at: null };
    const { blind, key } = buildBlindSummaries([s], participants, () => 0.5);
    expect(JSON.stringify(blind)).not.toMatch(/P001|"A"|grupo|Persona/);
    expect(key[0]).toMatchObject({ codigo_ciego: 'R001', participant_code: 'P001', grupo: 'A' });
  });
});

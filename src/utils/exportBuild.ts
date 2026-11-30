import type {
  Attendance, ComprehensionSummary, DemographicResponse, Dynamic, Followup, FollowupCounts, GroupAssignment,
  Incident, Interaction, Participant, Profile, QuestionnaireSubmission, QuestionnaireTemplate, ResearchSession,
} from '../types/db';
import type { Row } from './csv';
import {
  ALTERED_CONDITION, ATTENDANCE_STATUS, CAPSULE_INFO, CONSENT_STATUS, FOLLOWUP_QUALITY, GENDER_OPTIONS,
  INCIDENT_STATUS, INCIDENT_TYPES, LIKERT, PROGRESS_SOURCE, RESOLUTION_STATUS,
} from '../lib/constants';
import { isoToZonedLocal } from './time';

export interface ExportData {
  participants: Participant[];
  sessions: ResearchSession[];
  dynamics: Dynamic[];
  profiles: Profile[];
  attendance: Attendance[];
  assignments: GroupAssignment[];
  demographics: DemographicResponse[];
  interactions: Interaction[];
  followups: Followup[];
  followupCounts: FollowupCounts[];
  incidents: Incident[];
  templates: QuestionnaireTemplate[];
  submissions: QuestionnaireSubmission[];
  summaries: ComprehensionSummary[];
}

export interface ExportOptions {
  /** true (predeterminado): excluye nombres y otros identificadores personales. */
  pseudonymize: boolean;
}

export const SHEET_NAMES = [
  'Participantes', 'Asistencia', 'Asignaciones_grupos', 'Datos_demograficos', 'Bitacora_Grupo_A',
  'Bitacora_Grupo_B', 'Interacciones_generales', 'Seguimiento_individual', 'Incidencias',
  'Cuestionarios_Grupo_A', 'Cuestionarios_Grupo_B', 'Resumenes_comprension', 'Diccionario_variables',
] as const;
export type SheetName = (typeof SHEET_NAMES)[number];

const dt = (iso: string | null | undefined) => (iso ? isoToZonedLocal(iso).replace('T', ' ') : null);
const d = (iso: string | null | undefined) => (iso ? isoToZonedLocal(iso).slice(0, 10) : null);
const t = (iso: string | null | undefined) => (iso ? isoToZonedLocal(iso).slice(11, 16) : null);
const yn = (b: boolean | null | undefined) => (b == null ? null : b ? 'si' : 'no');

export function buildSheets(data: ExportData, opts: ExportOptions): Record<SheetName, Row[]> {
  const P = new Map(data.participants.map((p) => [p.id, p]));
  const S = new Map(data.sessions.map((s) => [s.id, s]));
  const D = new Map(data.dynamics.map((x) => [x.id, x]));
  const code = (id: string) => P.get(id)?.code ?? null;
  const name = (id: string) => P.get(id)?.participant_identities?.full_name ?? null;
  const sDate = (id: string | null) => (id ? S.get(id)?.session_date ?? null : null);
  const dyn = (id: string | null) => (id ? D.get(id)?.number ?? null : null);

  // Personal: en modo seudonimizado se sustituye por E01, E02… (estable dentro de la exportación)
  const staffAlias = new Map<string, string>();
  const staff = (id: string | null) => {
    if (!id) return null;
    if (!opts.pseudonymize) {
      const p = data.profiles.find((x) => x.id === id);
      return p?.full_name || p?.email || id;
    }
    if (!staffAlias.has(id)) staffAlias.set(id, `E${String(staffAlias.size + 1).padStart(2, '0')}`);
    return staffAlias.get(id)!;
  };
  const withName = (row: Row, pid: string): Row => (opts.pseudonymize ? row : { ...row, nombre_completo: name(pid) });

  const consent = (p: Participant, type: string) => {
    const c = p.consent_records?.find((r) => r.consent_type === type);
    return c ? CONSENT_STATUS[c.status] : null;
  };

  const participants: Row[] = [...data.participants]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((p) => withName({
      participant_code: p.code,
      orden_registro: p.registration_order,
      edad: p.age,
      grado: p.grade,
      estado: p.status,
      autorizacion_participacion: consent(p, 'participacion'),
      autorizacion_uso_imagen: consent(p, 'uso_imagen'),
      autorizacion_diadema: consent(p, 'diadema'),
    }, p.id));

  const attendance: Row[] = data.attendance.map((a) => withName({
    fecha_sesion: sDate(a.session_id),
    participant_code: code(a.participant_id),
    estado: ATTENDANCE_STATUS[a.status],
    hora_llegada: t(a.arrival_at),
    hora_salida: t(a.departure_at),
    observaciones: a.notes,
    actualizado: dt(a.updated_at),
  }, a.participant_id));

  const assignments: Row[] = data.assignments.map((g) => ({
    fecha_sesion: sDate(g.session_id),
    dinamica: dyn(g.dynamic_id),
    participant_code: code(g.participant_id),
    grupo: g.group_code,
    vigente: yn(g.is_current),
    metodo: g.method,
    motivo: g.reason,
    asignado_en: dt(g.created_at),
    reemplazado_en: dt(g.replaced_at),
    registrado_por: staff(g.created_by),
  }));

  const demographics: Row[] = data.demographics.map((r) => {
    const row: Row = {
      fecha_sesion: sDate(r.session_id),
      participant_code: code(r.participant_id),
      edad: r.age,
      grado: r.grade,
      genero: r.gender ? GENDER_OPTIONS.find((g) => g.value === r.gender)?.label ?? r.gender : null,
      grupo: r.group_code,
      fuente: r.source,
      recopilado_en: dt(r.collected_at),
    };
    return opts.pseudonymize ? row : { ...row, nombre_de_pila: r.first_name };
  });

  const interactionBase = (i: Interaction): Row => {
    const pids = (i.interaction_participants ?? []).map((x) => x.participant_id);
    return {
      id_evento: i.id,
      fecha: d(i.occurred_at),
      hora_evento: t(i.occurred_at),
      fecha_sesion: sDate(i.session_id),
      dinamica: dyn(i.dynamic_id),
      grupo: i.group_code,
      participantes: pids.map(code).filter(Boolean).sort().join(' '),
      n_participantes: pids.length,
      colectiva: yn(i.is_collective),
      responsable: staff(i.created_by),
      bloque_sesion: i.session_block,
      tema: i.topic,
      grado: i.grade,
      leccion_actividad: i.lesson_activity,
      codigo_interaccion: i.interaction_code,
      solicitud_conducta_observada: i.observed_request,
      respuesta_personal: i.staff_response,
      resultado: i.outcome,
      duracion_segundos: i.duration_seconds,
      reaccion_observable: i.observable_reaction,
      estado_resolucion: i.resolution_status ? RESOLUTION_STATUS[i.resolution_status] : null,
      observaciones: i.observations,
      posible_desviacion_protocolo: yn(i.possible_protocol_deviation),
      anulado: yn(!!i.voided_at),
      motivo_anulacion: i.void_reason,
      registrado_en: dt(i.created_at),
    };
  };
  const logA: Row[] = data.interactions.filter((i) => i.group_code === 'A').map(interactionBase);
  const logB: Row[] = data.interactions.filter((i) => i.group_code === 'B').map((i) => ({
    ...interactionBase(i),
    numero_capsula: i.capsule_number,
    objetivo_capsula: i.capsule_objective,
    duda_planteada: i.question_raised,
    explicacion_proporcionada: i.explanation_given,
    capsula_contenia_informacion: i.capsule_had_info ? CAPSULE_INFO[i.capsule_had_info] : null,
    explicacion_adicional_necesaria: yn(i.extra_explanation_needed),
    duracion_explicacion_segundos: i.extra_explanation_seconds,
    contenido_adicional: i.extra_content_description,
  }));
  const general: Row[] = data.interactions.flatMap((i) =>
    (i.interaction_participants ?? []).map((ip) => ({
      id_evento: i.id,
      participant_code: code(ip.participant_id),
      fecha: d(i.occurred_at),
      hora_evento: t(i.occurred_at),
      dinamica: dyn(i.dynamic_id),
      grupo: i.group_code,
      codigo_interaccion: i.interaction_code,
      colectiva: yn(i.is_collective),
      n_participantes_evento: i.interaction_participants?.length ?? 0,
      numero_capsula: i.capsule_number,
      estado_resolucion: i.resolution_status,
      anulado: yn(!!i.voided_at),
    })),
  );

  // Seguimiento: unión de conteos automáticos y registros manuales
  const keyOf = (pid: string, sid: string, did: string) => `${pid}|${sid}|${did}`;
  const keys = new Map<string, { pid: string; sid: string; did: string; group: string }>();
  data.followupCounts.forEach((c) => keys.set(keyOf(c.participant_id, c.session_id, c.dynamic_id), { pid: c.participant_id, sid: c.session_id, did: c.dynamic_id, group: c.group_code }));
  data.followups.forEach((f) => keys.set(keyOf(f.participant_id, f.session_id, f.dynamic_id), { pid: f.participant_id, sid: f.session_id, did: f.dynamic_id, group: f.group_code }));
  const followups: Row[] = [...keys.entries()].map(([k, v]) => {
    const c = data.followupCounts.find((x) => keyOf(x.participant_id, x.session_id, x.dynamic_id) === k);
    const f = data.followups.find((x) => keyOf(x.participant_id, x.session_id, x.dynamic_id) === k);
    return {
      fecha_sesion: sDate(v.sid),
      dinamica: dyn(v.did),
      grupo: v.group,
      participant_code: code(v.pid),
      eventos_registrados: c?.total_events ?? 0,
      dudas_conceptuales_CON: c?.con_count ?? 0,
      problemas_tecnicos_TEC: c?.tec_count ?? 0,
      problemas_navegacion_NAV: c?.nav_count ?? 0,
      dudas_instrucciones_INS: c?.ins_count ?? 0,
      bloqueos_BLO: c?.blo_count ?? 0,
      abandonos_RET: c?.ret_count ?? 0,
      resoluciones_autonomas_AUT: c?.aut_count ?? 0,
      explicaciones_adicionales_EXT: c?.ext_count ?? 0,
      ultima_capsula_registrada: c?.last_capsule ?? null,
      ultima_actividad_registrada: c?.last_activity_logged ?? null,
      ultima_actividad_manual: f?.last_activity ?? null,
      avance: f?.progress_text ?? null,
      fuente_avance: f ? PROGRESS_SOURCE[f.progress_source] : null,
      calidad_dato: f?.data_quality ? FOLLOWUP_QUALITY[f.data_quality] : null,
      observaciones: f?.observations ?? null,
    };
  });

  const incidents: Row[] = data.incidents.map((x) => ({
    id_incidencia: x.id,
    fecha: d(x.started_at),
    hora_inicio: t(x.started_at),
    hora_fin: t(x.ended_at),
    fecha_sesion: sDate(x.session_id),
    dinamica: dyn(x.dynamic_id),
    grupo: x.group_scope === 'AB' ? 'A y B' : x.group_scope,
    tipo: INCIDENT_TYPES[x.incident_type] ?? x.incident_type,
    tipo_otro: x.incident_type_other,
    participantes_afectados: (x.incident_participants ?? []).map((p) => code(p.participant_id)).filter(Boolean).sort().join(' '),
    n_participantes_afectados: x.affected_count,
    actividad_afectada: x.affected_activity,
    descripcion: x.description,
    acciones_realizadas: x.actions_taken,
    responsable_acciones: opts.pseudonymize ? null : x.actions_responsible,
    tiempo_perdido_min: x.time_lost_minutes,
    altero_condicion_experimental: x.altered_condition ? ALTERED_CONDITION[x.altered_condition] : null,
    estado: INCIDENT_STATUS[x.status],
    seguimiento: x.followup,
    resolucion: x.resolution,
    resuelto_en: dt(x.resolved_at),
    registrado_por: staff(x.created_by),
    registrado_en: dt(x.created_at),
    anulado: yn(!!x.voided_at),
  }));

  const qRows = (group: 'A' | 'B'): Row[] => {
    const tpl = data.templates.filter((x) => x.group_code === group);
    return data.submissions
      .filter((s) => s.group_code === group)
      .flatMap((s) => {
        const template = tpl.find((x) => x.id === s.template_id);
        const questions = [...(template?.questionnaire_questions ?? [])].sort((a, b) => a.number - b.number);
        return questions.map((q) => {
          const a = s.questionnaire_answers?.find((x) => x.question_id === q.id);
          return {
            participant_code: code(s.participant_id),
            fecha_sesion: sDate(s.session_id),
            dinamica: dyn(template?.dynamic_id ?? null),
            grupo: s.group_code,
            instrumento: template?.code ?? null,
            numero_pregunta: q.number,
            variable: q.variable,
            pregunta: q.text,
            tipo: q.qtype,
            valor_numerico: q.qtype === 'likert4' ? a?.value_numeric ?? null : null,
            respuesta: q.qtype === 'likert4'
              ? (a?.value_numeric != null ? LIKERT.find((l) => l.value === a.value_numeric)?.label ?? null : null)
              : a?.value_text ?? null,
            omitida: yn(!a || (a.value_numeric == null && (a.value_text == null || a.value_text === ''))),
            fecha_respuesta: d(a?.answered_at ?? s.submitted_at),
            hora_respuesta: t(a?.answered_at ?? s.submitted_at),
            estado_entrega: s.status,
            modalidad: s.capture_mode,
            entregado_en: dt(s.submitted_at),
          };
        });
      });
  };

  const summaries: Row[] = data.summaries.map((s) => ({
    participant_code: code(s.participant_id),
    fecha_sesion: sDate(s.session_id),
    dinamica: dyn(s.dynamic_id),
    grupo: s.group_code,
    tema: s.topic,
    grado: s.grade,
    resumen_original: s.original_text,
    revision_administrativa: s.admin_revised_text,
    nota_revision: s.admin_revision_note,
    revisado_en: dt(s.revised_at),
    hora_inicio: dt(s.started_at),
    hora_entrega: dt(s.submitted_at),
    tiempo_empleado_segundos: s.time_spent_seconds,
    estado_entrega: s.status,
    modalidad_captura: s.capture_mode,
  }));

  return {
    Participantes: participants,
    Asistencia: attendance,
    Asignaciones_grupos: assignments,
    Datos_demograficos: demographics,
    Bitacora_Grupo_A: logA,
    Bitacora_Grupo_B: logB,
    Interacciones_generales: general,
    Seguimiento_individual: followups,
    Incidencias: incidents,
    Cuestionarios_Grupo_A: qRows('A'),
    Cuestionarios_Grupo_B: qRows('B'),
    Resumenes_comprension: summaries,
    Diccionario_variables: dictionary(opts.pseudonymize),
  };
}

/** Resúmenes para evaluación ciega: sin nombre, sin código P, sin grupo ni tiempos. */
export function buildBlindSummaries(summaries: ComprehensionSummary[], participants: Participant[], rng: () => number) {
  const delivered = summaries.filter((s) => s.status === 'entregado');
  const order = delivered.map((s) => ({ s, k: rng() })).sort((a, b) => a.k - b.k).map((x) => x.s);
  const P = new Map(participants.map((p) => [p.id, p.code]));
  const blind: Row[] = [];
  const key: Row[] = [];
  order.forEach((s, i) => {
    const id = `R${String(i + 1).padStart(3, '0')}`;
    blind.push({ codigo_ciego: id, tema: s.topic, grado: s.grade, resumen: s.admin_revised_text ?? s.original_text, es_revision_administrativa: s.admin_revised_text ? 'si' : 'no' });
    key.push({ codigo_ciego: id, participant_code: P.get(s.participant_id) ?? null, grupo: s.group_code, id_resumen: s.id });
  });
  return { blind, key };
}

export function dictionary(pseudonymized: boolean): Row[] {
  const v = (hoja: string, variable: string, descripcion: string, tipo: string, valores = ''): Row => ({ hoja, variable, descripcion, tipo, valores });
  return [
    v('General', '(celda vacía)', 'Dato faltante u omitido. Nunca se sustituye por cero ni por estimaciones.', '—'),
    v('General', 'participant_code', 'Identificador neutral del participante (P001…).', 'texto'),
    v('General', 'Horas', 'Todas las horas están en zona America/Monterrey.', '—'),
    v('General', 'Seudonimización', pseudonymized ? 'Exportación seudonimizada: sin nombres; el personal aparece como E01, E02…' : 'Exportación IDENTIFICADA: contiene nombres. Manejo restringido.', '—'),
    v('Participantes', 'edad', 'Edad declarada en el registro.', 'entero', '8–20'),
    v('Participantes', 'grado', 'Grado de secundaria.', 'entero', '1=Primero, 2=Segundo, 3=Tercero'),
    v('Participantes', 'autorizacion_*', 'Estado de autorización verificado por el equipo.', 'texto', Object.values(CONSENT_STATUS).join(' | ')),
    v('Asistencia', 'estado', 'Estado de asistencia por sesión.', 'texto', Object.values(ATTENDANCE_STATUS).join(' | ')),
    v('Asignaciones_grupos', 'vigente', 'si = asignación vigente para esa sesión/dinámica; no = histórica reemplazada.', 'texto', 'si | no'),
    v('Datos_demograficos', 'genero', 'Género con el que se identifica (opcional).', 'texto', GENDER_OPTIONS.map((g) => g.label).join(' | ')),
    v('Bitacora_*', 'codigo_interaccion', 'Código oficial de interacción.', 'texto', 'CON duda conceptual | TEC problema técnico | NAV navegación | INS instrucciones | BLO bloqueo | RET abandono | AUT resolución autónoma | EXT explicación adicional'),
    v('Bitacora_*', 'n_participantes', 'Participantes involucrados en el evento. Un evento colectivo cuenta como 1 evento con N participantes.', 'entero'),
    v('Bitacora_*', 'posible_desviacion_protocolo', 'EXT registrada en Grupo A (posible desviación del protocolo).', 'texto', 'si | no'),
    v('Bitacora_*', 'estado_resolucion', 'Estado de resolución.', 'texto', Object.values(RESOLUTION_STATUS).join(' | ')),
    v('Bitacora_Grupo_B', 'capsula_contenia_informacion', '¿La cápsula contenía la información necesaria?', 'texto', Object.values(CAPSULE_INFO).join(' | ')),
    v('Interacciones_generales', '(fila)', 'Formato largo: una fila por participante involucrado en cada evento.', '—'),
    v('Seguimiento_individual', '*_count', 'Conteos calculados automáticamente desde las bitácoras (eventos no anulados). 0 = cero eventos registrados, no implica ausencia de dificultades.', 'entero'),
    v('Seguimiento_individual', 'calidad_dato', 'Distingue dato no disponible / observación insuficiente.', 'texto', Object.values(FOLLOWUP_QUALITY).join(' | ')),
    v('Seguimiento_individual', 'fuente_avance', 'Origen del dato de avance (no hay integración con la plataforma).', 'texto', Object.values(PROGRESS_SOURCE).join(' | ')),
    v('Incidencias', 'tipo', 'Tipo de incidencia.', 'texto', Object.values(INCIDENT_TYPES).join(' | ')),
    v('Incidencias', 'estado', 'Estado de la incidencia.', 'texto', Object.values(INCIDENT_STATUS).join(' | ')),
    v('Cuestionarios_*', 'valor_numerico', 'Escala de 4 puntos. Vacío = pregunta omitida.', 'entero', LIKERT.map((l) => `${l.value}=${l.label}`).join(' | ')),
    v('Cuestionarios_*', 'variable', 'q1_contenido_claro, q2_actividades_comprension, q3_plataforma_intuitiva, q4_ritmo_propio, q5a_sin_instructor (A), q5b_acompanamiento_instructor (B), q6_mas_dificil, q7_necesidad_ayuda', 'texto'),
    v('Cuestionarios_*', 'modalidad', 'digital = respondido por el participante; transcripcion_papel = capturado por administración.', 'texto'),
    v('Resumenes_comprension', 'resumen_original', 'Texto original del participante (inmutable tras la entrega).', 'texto'),
    v('Resumenes_comprension', 'revision_administrativa', 'Modificación administrativa posterior, separada del original.', 'texto'),
    v('Resumenes_comprension', 'tiempo_empleado_segundos', 'hora_entrega − hora_inicio.', 'entero'),
  ];
}

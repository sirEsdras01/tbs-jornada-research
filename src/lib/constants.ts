import type { AttendanceStatus, ConsentStatus, ConsentType, Role } from '../types/db';

export const TIMEZONE = 'America/Monterrey';

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrador',
  facilitador_a: 'Facilitador — Grupo A',
  instructor_b: 'Instructor — Grupo B',
  observador: 'Observador',
};

export const GROUP_LABELS = { A: 'Grupo A', B: 'Grupo B', AB: 'Ambos grupos' } as const;

export const ATTENDANCE_STATUS: Record<AttendanceStatus, string> = {
  pendiente: 'Pendiente',
  presente: 'Presente',
  ausente: 'Ausente',
  llegada_tardia: 'Llegada tardía',
  retiro_anticipado: 'Retiro anticipado',
  cancelada: 'Participación cancelada',
};
export const PRESENT_STATUSES: AttendanceStatus[] = ['presente', 'llegada_tardia', 'retiro_anticipado'];
export const ABSENT_STATUSES: AttendanceStatus[] = ['ausente', 'cancelada'];

export const CONSENT_TYPES: Record<ConsentType, string> = {
  participacion: 'Participación',
  uso_imagen: 'Uso de imagen',
  diadema: 'Uso de diadema',
};
export const CONSENT_STATUS: Record<ConsentStatus, string> = {
  pendiente: 'Pendiente de verificar',
  autorizado: 'Autorizado',
  no_autorizado: 'No autorizado',
  no_aplica: 'No aplica',
};

export const RESOLUTION_STATUS: Record<string, string> = {
  resuelto: 'Resuelto',
  parcialmente_resuelto: 'Parcialmente resuelto',
  no_resuelto: 'No resuelto',
  pendiente: 'Pendiente',
};

export const CAPSULE_INFO: Record<string, string> = {
  si: 'Sí',
  parcialmente: 'Parcialmente',
  no: 'No',
  no_determinado: 'No determinado',
};

export const INCIDENT_TYPES: Record<string, string> = {
  conectividad: 'Conectividad',
  dispositivo: 'Dispositivo',
  plataforma: 'Plataforma',
  interrupcion: 'Interrupción',
  desviacion_protocolo: 'Desviación del protocolo',
  retiro_voluntario: 'Retiro voluntario',
  otro: 'Otro',
};
export const INCIDENT_STATUS: Record<string, string> = {
  pendiente: 'Pendiente',
  resuelto: 'Resuelto',
  escalado: 'Escalado a coordinación',
};
export const ALTERED_CONDITION: Record<string, string> = { si: 'Sí', no: 'No', no_determinado: 'No determinado' };

export const GRADE_OPTIONS = [
  { value: 1, label: 'Primero' },
  { value: 2, label: 'Segundo' },
  { value: 3, label: 'Tercero' },
];
export const gradeLabel = (g: number | null | undefined) =>
  g ? GRADE_OPTIONS.find((o) => o.value === g)?.label ?? String(g) : '—';

export const GENDER_OPTIONS = [
  { value: 'masculino', label: 'Masculino' },
  { value: 'femenino', label: 'Femenino' },
  { value: 'no_binario', label: 'No binario' },
  { value: 'otra', label: 'Otra identidad' },
  { value: 'prefiero_no_responder', label: 'Prefiero no responder' },
];

export const LIKERT = [
  { value: 1, label: 'Completamente en desacuerdo' },
  { value: 2, label: 'En desacuerdo' },
  { value: 3, label: 'De acuerdo' },
  { value: 4, label: 'Completamente de acuerdo' },
];

export const QUESTIONNAIRE_INTRO =
  'Queremos conocer tu experiencia. No es un examen. No hay respuestas correctas o incorrectas. Puedes dejar sin responder cualquier pregunta.';

export const SUMMARY_INSTRUCTIONS =
  'Explica con tus propias palabras lo que aprendiste durante esta sesión. Describe los conceptos que comprendiste, cómo se relacionan entre sí y algún ejemplo de cómo pueden aplicarse en una situación real.';
export const SUMMARY_MINUTES = 5;

export const GROUP_A_REMINDER =
  'Grupo A: no expliques contenido científico ni proporciones respuestas. La intervención es exclusivamente técnica y la respuesta ante dudas conceptuales es neutral.';
export const GROUP_B_REMINDER =
  'Grupo B: puedes resolver dudas conceptuales y acompañar académicamente, pero no completes actividades por el estudiante. Registra toda explicación adicional.';

export const CAPSULE_PHASES = [
  { label: 'Presentación del objetivo', minutes: 1 },
  { label: 'Revisión', minutes: 4 },
  { label: 'Actividad', minutes: 3 },
  { label: 'Aclaración de dudas', minutes: 2 },
];

export const FOLLOWUP_QUALITY: Record<string, string> = {
  suficiente: 'Observación suficiente',
  dato_no_disponible: 'Dato no disponible',
  observacion_insuficiente: 'Observación insuficiente',
};
export const PROGRESS_SOURCE: Record<string, string> = {
  observacion_manual: 'Observación manual',
  pendiente_importacion: 'Pendiente de importación (plataforma)',
  no_disponible: 'No disponible',
};

export const PROTOCOL_KIND: Record<string, string> = {
  permitido: 'Permitido',
  prohibido: 'No permitido',
  registro: 'Registrar',
  regla: 'Regla',
};

export const SESSION_BLOCKS = [
  'Bienvenida',
  'Inicio / introducción',
  'Primer bloque de aprendizaje',
  'Descanso',
  'Segundo bloque de aprendizaje',
  'Resumen de comprensión',
  'Discusión de experiencia',
  'Encuesta de salida',
];

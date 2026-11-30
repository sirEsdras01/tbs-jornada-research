-- =====================================================================
-- 0003 · Datos iniciales NO personales: catálogos, cronograma, protocolos
-- y preguntas oficiales. No contiene datos de participantes.
--
-- IMPORTANTE: los textos completos de los guiones (D1-GA, D1-GB) y de los
-- protocolos (D1-PA, D1-PB) deben transcribirse desde el PDF oficial en
-- Configuración → Instrumentos. Aquí solo se precarga la estructura que
-- está definida en la especificación del proyecto; no se inventa contenido.
-- =====================================================================

insert into public.dynamics (number, name, description, group_a_condition, group_b_condition, status) values
  (1, 'Dinámica 1', null, 'Módulo PBL autónomo sin instructor', 'Microaprendizaje con instructor de acompañamiento', 'configurada'),
  (2, 'Dinámica 2', null, null, null, 'pendiente_configuracion'),
  (3, 'Dinámica 3', null, null, null, 'pendiente_configuracion')
on conflict (number) do nothing;

insert into public.research_sessions (session_date, label) values
  ('2026-11-30', 'Jornada · día 1'),
  ('2026-12-01', 'Jornada · día 2'),
  ('2026-12-02', 'Jornada · día 3')
on conflict (session_date) do nothing;

insert into public.app_settings (id, active_session_id, active_dynamic_id)
select true,
       (select id from public.research_sessions where session_date = '2026-11-30'),
       (select id from public.dynamics where number = 1)
on conflict (id) do nothing;

insert into public.interaction_types (code, label, sort, deviation_in_group_a) values
  ('CON', 'Duda conceptual', 1, false),
  ('TEC', 'Problema técnico', 2, false),
  ('NAV', 'Problema de navegación', 3, false),
  ('INS', 'Duda sobre instrucciones', 4, false),
  ('BLO', 'Bloqueo', 5, false),
  ('RET', 'Abandono de actividad', 6, false),
  ('AUT', 'Resolución autónoma', 7, false),
  ('EXT', 'Explicación adicional', 8, true)
on conflict (code) do nothing;

insert into public.instrument_documents (code, title, group_code) values
  ('D1-BA', 'Bitácora del facilitador — Grupo A', 'A'),
  ('D1-BB', 'Bitácora del instructor — Grupo B', 'B'),
  ('D1-SA', 'Seguimiento individual — Grupo A', 'A'),
  ('D1-SB', 'Seguimiento individual — Grupo B', 'B'),
  ('D1-GA', 'Guion operativo — Grupo A', 'A'),
  ('D1-GB', 'Guion operativo — Grupo B', 'B'),
  ('D1-PA', 'Protocolo de intervención — Grupo A', 'A'),
  ('D1-PB', 'Protocolo de intervención — Grupo B', 'B'),
  ('D1-I',  'Registro de incidencias', null),
  ('D1-EA', 'Cuestionario de salida — Grupo A', 'A'),
  ('D1-EB', 'Cuestionario de salida — Grupo B', 'B')
on conflict (code) do nothing;

-- Cronograma de 120 minutos (estructura definida en la especificación)
with d as (select id from public.dynamics where number = 1)
insert into public.operational_scripts (dynamic_id, group_code, sort, start_minute, end_minute, moment, capsule_number, protocol_ref)
select d.id, v.g, v.sort, v.s, v.e, v.moment, v.cap, v.proto
from d, (values
  ('A', 1,   0,   5, 'Bienvenida',                      null::smallint, 'D1-PA'),
  ('A', 2,   5,  10, 'Inicio del módulo',               null, 'D1-PA'),
  ('A', 3,  10,  50, 'Primer bloque de aprendizaje',    null, 'D1-PA'),
  ('A', 4,  50,  60, 'Descanso',                        null, 'D1-PA'),
  ('A', 5,  60,  95, 'Segundo bloque de aprendizaje',   null, 'D1-PA'),
  ('A', 6,  95, 100, 'Resumen de comprensión',          null, 'D1-PA'),
  ('A', 7, 100, 110, 'Discusión de experiencia',        null, 'D1-PA'),
  ('A', 8, 110, 120, 'Encuesta de salida',              null, 'D1-PA'),
  ('B', 1,   0,   5, 'Bienvenida',                      null, 'D1-PB'),
  ('B', 2,   5,  10, 'Introducción',                    null, 'D1-PB'),
  ('B', 3,  10,  20, 'Primer bloque · Cápsula 1',       1,    'D1-PB'),
  ('B', 4,  20,  30, 'Primer bloque · Cápsula 2',       2,    'D1-PB'),
  ('B', 5,  30,  40, 'Primer bloque · Cápsula 3',       3,    'D1-PB'),
  ('B', 6,  40,  50, 'Primer bloque · Cápsula 4',       4,    'D1-PB'),
  ('B', 7,  50,  60, 'Descanso',                        null, 'D1-PB'),
  ('B', 8,  60,  70, 'Segundo bloque · Cápsula 5',      5,    'D1-PB'),
  ('B', 9,  70,  80, 'Segundo bloque · Cápsula 6',      6,    'D1-PB'),
  ('B',10,  80,  90, 'Segundo bloque · Cápsula 7',      7,    'D1-PB'),
  ('B',11,  90,  95, 'Cierre de actividades',           null, 'D1-PB'),
  ('B',12,  95, 100, 'Resumen de comprensión',          null, 'D1-PB'),
  ('B',13, 100, 110, 'Discusión de experiencia',        null, 'D1-PB'),
  ('B',14, 110, 120, 'Encuesta de salida',              null, 'D1-PB')
) as v(g, sort, s, e, moment, cap, proto)
on conflict (dynamic_id, group_code, sort) do nothing;

-- Tarjetas de consulta rápida (enunciados de la especificación; el texto completo va en D1-PA / D1-PB)
with d as (select id from public.dynamics where number = 1)
insert into public.intervention_protocols (dynamic_id, group_code, sort, kind, title)
select d.id, v.g, v.sort, v.kind, v.title
from d, (values
  ('A', 1, 'permitido', 'Intervención exclusivamente técnica'),
  ('A', 2, 'regla',     'Respuesta neutral ante dudas conceptuales'),
  ('A', 3, 'registro',  'Registro de bloqueos'),
  ('A', 4, 'registro',  'Registro de abandono'),
  ('A', 5, 'prohibido', 'Prohibición de dar pistas científicas'),
  ('B', 1, 'regla',     'Presentación de objetivos'),
  ('B', 2, 'permitido', 'Resolución de dudas conceptuales'),
  ('B', 3, 'permitido', 'Acompañamiento académico'),
  ('B', 4, 'registro',  'Registro de explicaciones adicionales'),
  ('B', 5, 'prohibido', 'Prohibición de completar actividades por el estudiante'),
  ('COMUN', 1, 'prohibido', 'No utilizar recursos externos'),
  ('COMUN', 2, 'prohibido', 'No emitir juicios sobre el desempeño'),
  ('COMUN', 3, 'prohibido', 'No compartir respuestas entre grupos'),
  ('COMUN', 4, 'regla',     'Mantener tiempos equivalentes'),
  ('COMUN', 5, 'regla',     'Priorizar el bienestar del participante'),
  ('COMUN', 6, 'regla',     'Respetar los retiros voluntarios'),
  ('COMUN', 7, 'prohibido', 'No realizar grabaciones sin autorización')
) as v(g, sort, kind, title)
on conflict (dynamic_id, group_code, sort) do nothing;

-- Cuestionarios de salida D1-EA / D1-EB (preguntas oficiales, sin cambios)
with d as (select id from public.dynamics where number = 1)
insert into public.questionnaire_templates (code, dynamic_id, group_code, title, intro)
select v.code, d.id, v.g, v.title,
       'Queremos conocer tu experiencia. No es un examen. No hay respuestas correctas o incorrectas. Puedes dejar sin responder cualquier pregunta.'
from d, (values ('D1-EA','A','Cuestionario de salida — Grupo A'),
                ('D1-EB','B','Cuestionario de salida — Grupo B')) as v(code, g, title)
on conflict (code) do nothing;

insert into public.questionnaire_questions (template_id, number, text, qtype, variable)
select t.id, q.number, q.text, q.qtype, q.variable
from public.questionnaire_templates t
join (values
  (1, 'El contenido de la lección fue claro y fácil de entender.', 'likert4', 'q1_contenido_claro'),
  (2, 'Las actividades o el proyecto de la plataforma me ayudaron a comprender el tema.', 'likert4', 'q2_actividades_comprension'),
  (3, 'La plataforma me resultó intuitiva y fácil de utilizar.', 'likert4', 'q3_plataforma_intuitiva'),
  (4, 'Sentí que podía avanzar a mi propio ritmo.', 'likert4', 'q4_ritmo_propio'),
  (6, '¿Qué fue lo más difícil de entender del tema y por qué?', 'abierta', 'q6_mas_dificil'),
  (7, '¿En qué momento sentiste que necesitabas más ayuda de la que tenías disponible?', 'abierta', 'q7_necesidad_ayuda')
) as q(number, text, qtype, variable) on true
where t.code in ('D1-EA','D1-EB')
on conflict (template_id, number) do nothing;

insert into public.questionnaire_questions (template_id, number, text, qtype, variable)
select t.id, 5, v.text, 'likert4', v.variable
from public.questionnaire_templates t
join (values ('D1-EA', 'Pude resolver el módulo sin la ayuda de un instructor.', 'q5a_sin_instructor'),
             ('D1-EB', 'El acompañamiento del instructor me ayudó a comprender el tema.', 'q5b_acompanamiento_instructor')
     ) as v(code, text, variable) on v.code = t.code
on conflict (template_id, number) do nothing;

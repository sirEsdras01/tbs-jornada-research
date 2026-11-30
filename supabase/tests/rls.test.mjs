// Pruebas de base de datos: aplica las migraciones en un PostgreSQL embebido (PGlite)
// con un "stub" mínimo del esquema auth de Supabase y verifica RLS, RPC y restricciones.
// Usa EXCLUSIVAMENTE participantes ficticios.
// Ejecutar: npm run test:db
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const migDir = join(here, '..', 'migrations');

const db = new PGlite();
let passed = 0;
let failed = 0;
const results = [];

function ok(name, cond, detail = '') {
  if (cond) { passed++; results.push(`  ✔ ${name}`); }
  else { failed++; results.push(`  ✘ ${name} ${detail}`); }
}
async function q(sql, params = []) { return (await db.query(sql, params)).rows; }
async function expectError(name, fn, match) {
  try { await fn(); ok(name, false, '(no lanzó error)'); }
  catch (e) { ok(name, !match || new RegExp(match, 'i').test(e.message), `(${e.message})`); }
}
async function as(role, uid) {
  await db.exec('reset role');
  await q(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  if (role !== 'postgres') await db.exec(`set role ${role}`);
}

// ---------- stub de Supabase ----------
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`);

for (const f of readdirSync(migDir).filter((x) => x.endsWith('.sql')).sort()) {
  try { await db.exec(readFileSync(join(migDir, f), 'utf8')); results.push(`  · migración ${f} aplicada`); }
  catch (e) { console.error(`Error en ${f}: ${e.message}`); process.exit(1); }
}
await db.exec('grant all on all tables in schema public to service_role;');

// La migración 0004 debe dejar las funciones del portal fuera del alcance de authenticated
// (Supabase concede EXECUTE a authenticated por defecto; el stub lo replica con default privileges).
const portalExec = await q(`select has_function_privilege('authenticated', 'public.portal_open(text)', 'execute') a,
  has_function_privilege('service_role', 'public.portal_open(text)', 'execute') s,
  has_function_privilege('authenticated', 'public.log_interaction(jsonb)', 'execute') l`);
ok('portal_* no ejecutable por authenticated', portalExec[0].a === false && portalExec[0].s === true && portalExec[0].l === true, JSON.stringify(portalExec));

// ---------- usuarios ficticios ----------
const U = {
  admin: '00000000-0000-4000-8000-000000000001',
  facA: '00000000-0000-4000-8000-000000000002',
  insB: '00000000-0000-4000-8000-000000000003',
  obsA: '00000000-0000-4000-8000-000000000004',
  nobody: '00000000-0000-4000-8000-000000000005',
};
for (const [k, id] of Object.entries(U)) {
  await q(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [id, `${k}@example.test`, { full_name: `Usuario ${k}` }]);
}
ok('trigger crea perfiles sin rol', (await q(`select count(*)::int n from profiles where role is null`))[0].n === 5);
await q(`update profiles set role='admin' where id=$1`, [U.admin]);
await q(`update profiles set role='facilitador_a' where id=$1`, [U.facA]);
await q(`update profiles set role='instructor_b' where id=$1`, [U.insB]);
await q(`update profiles set role='observador', allowed_groups='{A}' where id=$1`, [U.obsA]);

const [{ sid, did }] = await q(`select (select id from research_sessions where session_date='2026-11-30') sid, (select id from dynamics where number=1) did`);
const [{ sid2 }] = await q(`select id sid2 from research_sessions where session_date='2026-12-01'`);

// ---------- seed de catálogos ----------
ok('8 códigos de interacción', (await q(`select count(*)::int n from interaction_types`))[0].n === 8);
ok('3 sesiones iniciales', (await q(`select count(*)::int n from research_sessions`))[0].n === 3);
ok('cuestionario A con 7 preguntas', (await q(`select count(*)::int n from questionnaire_questions q join questionnaire_templates t on t.id=q.template_id where t.code='D1-EA'`))[0].n === 7);
ok('pregunta 5 de B es la exclusiva', (await q(`select q.text from questionnaire_questions q join questionnaire_templates t on t.id=q.template_id where t.code='D1-EB' and number=5`))[0].text.startsWith('El acompañamiento'));

// ---------- administración: participantes ficticios ----------
await as('authenticated', U.admin);
const pids = [];
for (let i = 1; i <= 4; i++) {
  const [{ id }] = await q(`insert into participants (code, registration_order, age, grade) values ($1,$2,$3,$4) returning id`, [`P90${i}`, i, 12 + (i % 3), (i % 3) + 1]);
  await q(`insert into participant_identities (participant_id, full_name) values ($1,$2)`, [id, `Participante Ficticio ${i}`]);
  pids.push(id);
}
ok('consentimientos pendientes por defecto', (await q(`select count(*)::int n from consent_records where status='pendiente'`))[0].n === 12);
await expectError('código duplicado rechazado', () => q(`insert into participants (code) values ('P901')`), 'duplicate|unique');
await expectError('código con formato inválido rechazado', () => q(`insert into participants (code) values ('Juan')`), 'check');

const items = [
  { participant_id: pids[0], group_code: 'A' }, { participant_id: pids[1], group_code: 'A' },
  { participant_id: pids[2], group_code: 'B' }, { participant_id: pids[3], group_code: 'B' },
];
ok('assign_groups asigna 4', (await q(`select assign_groups($1,$2,$3::jsonb) n`, [sid, did, JSON.stringify(items)]))[0].n === 4);
ok('reasignar igual no cambia nada', (await q(`select assign_groups($1,$2,$3::jsonb) n`, [sid, did, JSON.stringify(items)]))[0].n === 0);
// Día 2: P902 cambia a B
await q(`select assign_groups($1,$2,$3::jsonb)`, [sid2, did, JSON.stringify(items)]);
await q(`select assign_groups($1,$2,$3::jsonb)`, [sid2, did, JSON.stringify([{ participant_id: pids[1], group_code: 'B' }])]);
const hist = await q(`select group_code, is_current from group_assignments where participant_id=$1 and session_id=$2 order by created_at`, [pids[1], sid2]);
ok('historial de grupos conservado', hist.length === 2 && hist[0].is_current === false && hist[1].group_code === 'B' && hist[1].is_current);
ok('día 1 no se altera al cambiar día 2', (await q(`select group_code from group_assignments where participant_id=$1 and session_id=$2 and is_current`, [pids[1], sid]))[0].group_code === 'A');

await q(`insert into attendance (participant_id, session_id, status, arrival_at) values ($1,$2,'presente',now())`, [pids[0], sid]);
await expectError('asistencia duplicada por sesión rechazada', () => q(`insert into attendance (participant_id, session_id, status) values ($1,$2,'presente')`, [pids[0], sid]), 'duplicate|unique');
const [{ arrival_at: arr }] = await q(`select arrival_at from attendance where participant_id=$1 and session_id=$2`, [pids[0], sid]);
await q(`insert into attendance (participant_id, session_id, departure_at) values ($1,$2,now()) on conflict (participant_id, session_id) do update set departure_at=excluded.departure_at`, [pids[0], sid]);
const [att] = await q(`select arrival_at, departure_at from attendance where participant_id=$1 and session_id=$2`, [pids[0], sid]);
ok('registrar salida conserva hora de llegada', att.arrival_at.getTime() === arr.getTime() && att.departure_at);

// ---------- facilitador A ----------
await as('authenticated', U.facA);
const visA = await q(`select code from participants order by code`);
ok('facilitador A ve solo participantes de A (incluye historial)', visA.map((r) => r.code).join() === 'P901,P902', JSON.stringify(visA));
ok('facilitador A ve nombres solo de su grupo', (await q(`select count(*)::int n from participant_identities`))[0].n === 2);
ok('facilitador A no ve auditoría', (await q(`select count(*)::int n from audit_logs`))[0].n === 0);
const cid = '11111111-1111-4111-8111-111111111111';
const payloadA = { client_id: cid, session_id: sid, dynamic_id: did, group_code: 'A', interaction_code: 'CON', participant_ids: [pids[0]], observed_request: 'Pregunta qué significa un término', staff_response: 'Respuesta neutral' };
const [{ log_interaction: iid }] = await q(`select log_interaction($1::jsonb)`, [JSON.stringify(payloadA)]);
const [{ log_interaction: iid2 }] = await q(`select log_interaction($1::jsonb)`, [JSON.stringify(payloadA)]);
ok('interacción idempotente (reintento no duplica)', iid === iid2 && (await q(`select count(*)::int n from interactions where client_id=$1`, [cid]))[0].n === 1);
ok('responsable fijado por sesión', (await q(`select created_by from interactions where id=$1`, [iid]))[0].created_by === U.facA);
await q(`select log_interaction($1::jsonb)`, [JSON.stringify({ ...payloadA, client_id: '11111111-1111-4111-8111-111111111112', interaction_code: 'EXT' })]);
ok('EXT en grupo A marcada como posible desviación', (await q(`select possible_protocol_deviation d from interactions where client_id='11111111-1111-4111-8111-111111111112'`))[0].d === true);
await expectError('facilitador A no registra en grupo B', () => q(`select log_interaction($1::jsonb)`, [JSON.stringify({ ...payloadA, client_id: '11111111-1111-4111-8111-111111111113', group_code: 'B', participant_ids: [pids[2]] })]), 'row-level security|policy');
const upd = await q(`update group_assignments set group_code='B' where participant_id=$1 returning id`, [pids[0]]);
ok('facilitador A no puede modificar asignaciones', upd.length === 0);
await expectError('facilitador A no puede asignar grupos por RPC', () => q(`select assign_groups($1,$2,$3::jsonb)`, [sid, did, JSON.stringify([{ participant_id: pids[0], group_code: 'B' }])]), 'administración');
await expectError('facilitador A no toma asistencia de grupo B', () => q(`insert into attendance (participant_id, session_id, status) values ($1,$2,'presente')`, [pids[2], sid]), 'row-level security|policy');
await q(`insert into attendance (participant_id, session_id, status) values ($1,$2,'presente')`, [pids[1], sid]);
ok('facilitador A toma asistencia de su grupo', true);
await expectError('facilitador A no puede borrar interacciones', () => q(`delete from interactions where id=$1`, [iid]), 'permission denied');
const fc = await q(`select con_count::int, ext_count::int from v_followup_counts where participant_id=$1 and session_id=$2`, [pids[0], sid]);
ok('seguimiento: conteos automáticos', fc[0]?.con_count === 1 && fc[0]?.ext_count === 1, JSON.stringify(fc));
const [{ access_code: codeA }] = await q(`select * from issue_participant_token($1,$2,$3)`, [pids[0], sid, did]);
ok('código de acceso con formato XXXX-XXXX-XXXX', /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(codeA), codeA);
ok('el código no se almacena en claro', (await q(`select count(*)::int n from participant_access_tokens where token_hash=$1`, [codeA]))[0].n === 0);
await expectError('facilitador A no emite acceso para grupo B', () => q(`select * from issue_participant_token($1,$2,$3)`, [pids[2], sid, did]), 'autorización');

// ---------- instructor B: explicación colectiva ----------
await as('authenticated', U.insB);
ok('instructor B no ve interacciones de A', (await q(`select count(*)::int n from interactions`))[0].n === 0);
const collective = { client_id: '22222222-2222-4222-8222-222222222222', session_id: sid, dynamic_id: did, group_code: 'B', interaction_code: 'EXT', participant_ids: [pids[2], pids[3]], capsule_number: 2, extra_explanation_needed: true, extra_explanation_seconds: 90 };
await q(`select log_interaction($1::jsonb)`, [JSON.stringify(collective)]);
ok('colectiva = 1 evento', (await q(`select count(*)::int n from interactions where group_code='B'`))[0].n === 1);
ok('colectiva = 2 participantes', (await q(`select count(*)::int n from interaction_participants`))[0].n === 2);
ok('colectiva marcada is_collective', (await q(`select is_collective from interactions where group_code='B'`))[0].is_collective === true);
ok('EXT en grupo B no es desviación', (await q(`select possible_protocol_deviation d from interactions where group_code='B'`))[0].d === false);

// ---------- observador A ----------
await as('authenticated', U.obsA);
ok('observador A ve interacciones de A', (await q(`select count(*)::int n from interactions`))[0].n === 2);
await expectError('observador no toma asistencia', () => q(`insert into attendance (participant_id, session_id, status) values ($1,$2,'presente')`, [pids[0], sid2]), 'row-level security|policy');
const incId = (await q(`select save_incident($1::jsonb) id`, [JSON.stringify({ client_id: '33333333-3333-4333-8333-333333333333', session_id: sid, dynamic_id: did, started_at: new Date().toISOString(), group_scope: 'A', incident_type: 'conectividad', description: 'Se cayó la red del aula', participant_ids: [pids[0]] })]))[0].id;
ok('observador registra incidencia', !!incId);
await expectError('observador A no registra incidencia de B', () => q(`select save_incident($1::jsonb)`, [JSON.stringify({ client_id: '33333333-3333-4333-8333-333333333334', session_id: sid, started_at: new Date().toISOString(), group_scope: 'B', incident_type: 'otro', description: 'Prueba' })]), 'row-level security|policy');

// ---------- usuario sin rol ----------
await as('authenticated', U.nobody);
ok('usuario sin rol no ve participantes', (await q(`select count(*)::int n from participants`))[0].n === 0);
ok('usuario sin rol no ve sesiones', (await q(`select count(*)::int n from research_sessions`))[0].n === 0);

// ---------- anónimo ----------
await as('anon', '');
await expectError('anon sin acceso a tablas', () => q(`select * from participants`), 'permission denied');
await expectError('anon sin acceso a funciones del portal', () => q(`select portal_open($1)`, [codeA]), 'permission denied');
await expectError('anon no puede emitir tokens', () => q(`select * from issue_participant_token($1,$2,$3)`, [pids[0], sid, did]), 'permission denied');

// ---------- portal (vía service_role, como lo hace la Edge Function) ----------
await as('service_role', '');
const open = (await q(`select portal_open($1) j`, [codeA.toLowerCase()]))[0].j;
ok('portal: código válido (insensible a mayúsculas)', open.participant_code === 'P901' && open.group_code === 'A');
ok('portal: no expone nombre', !JSON.stringify(open).includes('Ficticio'));
ok('portal: cuestionario D1-EA', open.questionnaire.code === 'D1-EA' && open.questionnaire.questions.length === 7);
await expectError('portal: código inválido', () => q(`select portal_open('AAAA-BBBB-CCCC')`), 'no válido');
const qs = open.questionnaire.questions;
const draft = { [qs[0].id]: { n: 3 } };
await q(`select portal_save_questionnaire($1,$2::jsonb,false)`, [codeA, JSON.stringify(draft)]);
await q(`select portal_save_questionnaire($1,$2::jsonb,true)`, [codeA, JSON.stringify({ ...draft, [qs[5].id]: { t: 'Lo más difícil fue...' } })]);
const ans = await q(`select q.number, a.value_numeric, a.value_text from questionnaire_answers a join questionnaire_questions q on q.id=a.question_id order by q.number`);
ok('portal: 7 respuestas guardadas', ans.length === 7);
ok('portal: omitidas = NULL (no cero)', ans.filter((a) => a.number !== 1 && a.number !== 6).every((a) => a.value_numeric === null && a.value_text === null));
ok('portal: valor numérico conservado', ans[0].value_numeric === 3);
await expectError('portal: no se puede reenviar', () => q(`select portal_save_questionnaire($1,'{}'::jsonb,true)`, [codeA]), 'ya fue entregado');
await q(`select portal_save_demographic($1,$2::jsonb)`, [codeA, JSON.stringify({ age: 13, grade: 2, gender: null })]);
const dem = (await q(`select gender, group_code, age from demographic_responses`))[0];
ok('demográficos: género opcional NULL y grupo desde asignación', dem.gender === null && dem.group_code === 'A' && dem.age === 13);
await expectError('demográficos: sin duplicados', () => q(`select portal_save_demographic($1,$2::jsonb)`, [codeA, '{}']), 'ya registraste');
await q(`select portal_save_summary($1,'borrador inicial',false)`, [codeA]);
await q(`select portal_save_summary($1,'texto final del estudiante',true)`, [codeA]);
const sum = (await q(`select status, original_text, time_spent_seconds from comprehension_summaries`))[0];
ok('resumen entregado con tiempo calculado', sum.status === 'entregado' && sum.original_text === 'texto final del estudiante' && sum.time_spent_seconds >= 0);
await expectError('resumen: no se puede reenviar', () => q(`select portal_save_summary($1,'cambio',true)`, [codeA]), 'ya fue entregado');

// ---------- admin: original inmutable / revisión separada ----------
await as('authenticated', U.admin);
await expectError('admin no puede alterar el original entregado', () => q(`update comprehension_summaries set original_text='otro'`), 'no puede modificarse');
await q(`update comprehension_summaries set admin_revised_text='transcripción corregida', admin_revision_note='ortografía'`);
const rev = (await q(`select original_text, admin_revised_text, revised_by from comprehension_summaries`))[0];
ok('revisión administrativa separada del original', rev.original_text === 'texto final del estudiante' && rev.revised_by === U.admin);
await expectError('respuestas entregadas inmutables', () => q(`update questionnaire_answers set value_numeric=4`), 'ya fue entregado');
ok('auditoría registra cambios', (await q(`select count(*)::int n from audit_logs`))[0].n > 20);

// revocación
const [{ token_id: tid }] = await q(`select token_id from participant_access_tokens t, lateral (select t.id token_id) x where participant_id=$1 limit 1`, [pids[0]]);
await q(`select revoke_participant_token($1)`, [tid]);
await as('service_role', '');
await expectError('token revocado ya no funciona', () => q(`select portal_open($1)`, [codeA]), 'no válido');

await db.exec('reset role');
console.log(results.join('\n'));
console.log(`\n${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed ? 1 : 0);

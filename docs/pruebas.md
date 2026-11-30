# Lista de pruebas

Todas las pruebas automatizadas usan **participantes ficticios** ("Participante Ficticio N", "Persona Ficticia N").

## A. Ejecutadas localmente (30‑nov‑2026) — ✅ aprobadas

### Base de datos — `npm run test:db` (62/62)
Migraciones reales aplicadas en PostgreSQL embebido (PGlite) con un stub mínimo de `auth` de Supabase (roles `anon`, `authenticated`, `service_role`; `auth.uid()`).
- Migraciones 0001–0004 y `install.sql` (en una transacción) se aplican sin errores.
- Funciones `portal_*` no ejecutables por `authenticated` (solo `service_role`).
- Catálogos: 8 códigos, 3 fechas, D1‑EA con 7 preguntas, pregunta 5 exclusiva por grupo.
- Perfiles creados sin rol por trigger; usuario sin rol no ve participantes ni sesiones.
- Consentimientos inician “pendiente” (3 por participante).
- Código P único y con formato válido.
- Asignación por sesión/dinámica; reasignar igual no duplica; cambio en día 2 conserva historial y no altera día 1.
- Asistencia única por participante y sesión; registrar salida conserva la llegada.
- Facilitador A: ve solo participantes/nombres de A; no ve auditoría; no registra en B; no modifica asignaciones (ni por RPC); no toma asistencia de B; sí de A; no puede borrar interacciones.
- Interacción idempotente por `client_id` (reintento = 1 registro); responsable fijado por la sesión; EXT en A marcada como posible desviación (en B no).
- Explicación colectiva = 1 evento, 2 participantes, `is_collective`.
- Seguimiento: conteos automáticos (CON, EXT) desde la vista.
- Tokens: formato, solo hash almacenado; facilitador A no emite para B; revocado deja de funcionar.
- Instructor B no ve interacciones de A; observador A ve A, registra incidencias de A, no de B, no toma asistencia.
- Rol anónimo: sin acceso a tablas, a funciones del portal ni a emisión de tokens.
- Portal: código insensible a mayúsculas, no expone el nombre, cuestionario según grupo, código inválido rechazado; omitidas = NULL (no 0); valor numérico conservado; no se puede reenviar; demográficos con género NULL y grupo desde asignación; sin duplicados; resumen con tiempo calculado; no reenviable.
- Admin no puede alterar el original de un resumen entregado; revisión separada con autor; respuestas entregadas inmutables; auditoría registra cambios.

### Unitarias — `npm test` (15/15)
Inyección de fórmulas CSV/Excel; nulos y comillas en CSV; asignación estratificada equilibrada (200 corridas, total y por grado ±1); normalización de grado/edad; lectura de texto pegado y CSV; filas con datos faltantes; códigos consecutivos; zona America/Monterrey ida y vuelta; momento vigente del cronograma; fases de cápsula 1+4+3+2; exportación seudonimizada sin nombres y 13 pestañas; identificada con nombre; nulos en cuestionarios; resúmenes ciegos sin P‑código ni grupo.

### Compilación
- `tsc -b` sin errores (TypeScript estricto).
- `vite build` con `VITE_BASE_PATH=/tbs-jornada-research/` → rutas de assets correctas; SheetJS en un chunk diferido.

### Interfaz (navegador, sin backend)
- Pantalla de inicio de sesión y portal de participantes renderizan en 375×812 (móvil) sin desbordamiento horizontal.
- El código en `#/p/CODIGO` se retira de la URL al abrir; sin conexión se muestra “Sin conexión…” y opción de reintento.

## A2. Ejecutadas contra el proyecto Supabase real (`snxdgmezgsnnsbigdrun`, 30‑nov‑2026) — ✅
- Las 4 migraciones aplicadas; 26 tablas con RLS (0 sin RLS); 6 tablas en Realtime; 0 permisos de `anon` sobre tablas.
- Catálogos: 8 códigos, 3 fechas, 22 momentos de guion, 17 tarjetas de protocolo, 14 preguntas, 11 documentos.
- Visitante anónimo con la clave publicable: `GET /rest/v1/participants` → 401 *permission denied*; `POST /rest/v1/rpc/portal_open` → 401 *permission denied*.
- Edge Function `staff-admin` sin sesión → 401 “Sesión no válida”.
- Edge Function `participant-portal` con participante ficticio P999 (grupo A): abrir (sin nombre, D1‑EA, 7 preguntas, edad/grado prellenados) → demográficos → cuestionario entregado (7 respuestas, 5 omitidas guardadas como NULL) → reenvío rechazado (409) → resumen entregado. Datos de prueba y su auditoría eliminados después.
- Security Advisor: corregidos `search_path` mutable y ejecución de `portal_*` por `authenticated` (migración 0004). Avisos restantes intencionales: helpers de RLS (`is_admin`, `can_access_group`, …) e `issue/revoke_participant_token`, que validan permisos internamente; `rls_auto_enable` es función de la plantilla de Supabase.

## B. Requieren el proyecto Supabase real y/o el despliegue — ⏳ NO ejecutadas aún
Marcar al completar, con un usuario por rol y 2–3 participantes ficticios (borrarlos o anularlos antes de importar a los reales, o usar un proyecto de prueba):

- [ ] Inicio de sesión real (admin, facilitador A, instructor B, observador) y “cuenta sin rol”.
- [ ] Creación de usuarios desde Configuración (Edge Function `staff-admin`).
- [ ] Importación de participantes (pegar tabla y CSV/XLSX) y previsualización.
- [ ] Asistencia: Presente/Tarde/Salida/Retiro, corrección de horas, asistencia masiva, historial por fecha, CSV.
- [ ] Asignación de grupos y propuesta estratificada en la UI.
- [ ] Registro rápido de interacción desde el teléfono; explicación colectiva en B.
- [ ] Seguimiento automático refleja las bitácoras; completar seguimiento.
- [ ] Guiones: cronómetro iniciado por admin visible y sincronizado en dos dispositivos (Realtime).
- [ ] Incidencias: alta, actualización, resolución, historial.
- [ ] Portal desde la interfaz: QR/enlace en un teléfono, cuestionario del Grupo B y borradores automáticos (la API ya se probó, ver A2).
- [ ] Persistencia al recargar.
- [ ] Acceso simultáneo desde dos dispositivos (conteo de asistencia en tiempo real).
- [ ] Manejo de errores de red (modo avión: registro queda “pendiente de sincronización” y se envía al reconectar, sin duplicar).
- [ ] Exportación Excel (13 pestañas), CSV, JSON, seudonimizada y ciega.
- [ ] Workflow de GitHub Actions y funcionamiento en GitHub Pages.

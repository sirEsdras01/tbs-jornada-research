# Seguridad y privacidad

## Modelo de acceso
| Rol | Participantes | Asistencia | Bitácoras / seguimiento | Incidencias | Grupos | Cuestionarios / resúmenes | Exportar | Configuración |
|---|---|---|---|---|---|---|---|---|
| `admin` | todos (lectura/escritura) | sí | A y B | A, B, ambos | asigna | lee; transcribe papel; revisión separada | identificada o seudonimizada | sí |
| `facilitador_a` | solo con asignación a A (lectura) | su grupo | solo A | A / ambos | lectura A | lee A; emite códigos de acceso para A | solo seudonimizada, solo A | no |
| `instructor_b` | solo con asignación a B (lectura) | su grupo | solo B | B / ambos | lectura B | lee B; emite códigos para B | solo seudonimizada, solo B | no |
| `observador` | según `allowed_groups` | no | sus grupos | sus grupos | lectura | lectura | seudonimizada | no |
| sin rol / inactivo | nada | — | — | — | — | — | — | — |
| `anon` | **sin permisos sobre tablas ni funciones** | | | | | | | |

Todo se aplica con **Row Level Security** en PostgreSQL (`supabase/migrations/20261130000002_security.sql`); la interfaz solo refleja esos permisos.

## Puntos clave
- Funciones auxiliares `is_admin()`, `can_access_group(g)`, `participant_visible(pid)` (`SECURITY DEFINER`, `search_path` fijo) evitan recursión en RLS.
- `created_by` de interacciones e incidencias se fija con `auth.uid()` en un trigger (no se puede suplantar al responsable).
- Sin `DELETE` para el personal en tablas de investigación: los errores se **anulan** (`voided_at`, `void_reason`). La tabla `audit_logs` registra cada INSERT/UPDATE/DELETE con valores anteriores/nuevos y el actor; solo administración la lee y nadie puede modificarla desde el cliente.
- **Separación de identidad:** el nombre vive en `participant_identities`; los registros de investigación solo usan UUID y el código P00x.
- Resumen: el texto original entregado es inmutable (trigger); las revisiones administrativas van a `admin_revised_text`. Respuestas de cuestionarios entregados: inmutables.
- Restricciones: asistencia única por participante y sesión; una entrega por cuestionario/participante/sesión; una asignación vigente por participante/sesión/dinámica; `client_id` único (idempotencia) en interacciones e incidencias.

## Acceso de participantes
- Código de 12 caracteres (alfabeto sin ambigüedades, ~59 bits) generado con el CSPRNG de PostgreSQL. En BD solo se guarda su **SHA‑256**. Caduca (1–48 h, por defecto 4 h), se revoca manualmente o al emitir uno nuevo.
- La Edge Function `participant-portal` valida el código y llama a funciones `portal_*` ejecutables **solo por `service_role`**. Cada función opera exclusivamente sobre el participante/sesión/dinámica del código y nunca devuelve el nombre.
- El código va en el fragmento de la URL (`#/p/…`), que el navegador no envía a ningún servidor, y la app lo retira de la barra de direcciones al abrirlo.

## Claves
- Frontend: solo `VITE_SUPABASE_URL` y la clave **publicable** (pública por diseño).
- `service_role` / secret key: solo dentro de las Edge Functions (variable de entorno que Supabase inyecta). Nunca en GitHub ni en el navegador.
- Registro público desactivado; cuentas creadas por administración (`staff-admin` verifica JWT y rol admin).

## Datos en el dispositivo
- Sesión del personal y cola de pendientes en `sessionStorage` (se borra al cerrar la pestaña). No se usa almacenamiento persistente para datos de menores.
- Sin grabación audiovisual ni señales neurofisiológicas: solo se registra el estado de autorización (imagen, diadema).

## Exportaciones
- Seudonimizada por defecto; identificada solo para admin con confirmación.
- Protección contra inyección de fórmulas (`= + - @` tab/CR → prefijo `'`). Nulos conservados.

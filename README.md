# The Big Science — Jornada Research Manager

Aplicación administrativa y de investigación para la Jornada de Exploración Científica (Living Lab, Expedition FEMSA · Tec de Monterrey · IFE). Sustituye los formatos impresos de la Dinámica 1 (D1‑BA, D1‑BB, D1‑SA, D1‑SB, D1‑GA, D1‑GB, D1‑PA, D1‑PB, D1‑I, D1‑EA, D1‑EB), toma asistencia, gestiona participantes y grupos, y exporta todo a Excel/CSV.

**No modifica la plataforma educativa.** Usa un proyecto Supabase **independiente**.

| Capa | Tecnología |
|---|---|
| Frontend (SPA estática) | React 18 + Vite 6 + TypeScript + Tailwind CSS 4 + React Router (HashRouter) + Lucide |
| Backend | Supabase: PostgreSQL + Auth + Row Level Security + Realtime + 2 Edge Functions |
| Exportaciones | SheetJS (XLSX), CSV, JSON |
| Despliegue | GitHub Actions → GitHub Pages |

> ⚠️ **Antes de la jornada:** el texto íntegro de los guiones y protocolos oficiales (PDF) **no está incluido en el código**. La app trae la estructura (cronograma de 120 min, cápsulas 1+4+3+2, códigos, preguntas oficiales, tarjetas de reglas) y la administración debe pegar el texto literal en **Configuración → Instrumentos oficiales** y en cada momento de **Guiones**. Ver `docs/manual_administradores.md`.

---

## Despliegue en 9 pasos

### 1. Crear el proyecto Supabase
1. https://supabase.com → **New project** (nuevo; no uses el de la plataforma educativa). Región cercana (p. ej. `us-east-1`/`us-west-1`).
2. Guarda la contraseña de la base de datos en un gestor de contraseñas.

### 2. Ejecutar las migraciones SQL
- **Opción A (más fácil):** Dashboard → **SQL Editor** → New query → pega el contenido completo de `supabase/install.sql` → **Run**. Debe terminar sin errores.

> Proyecto actual de la jornada: `snxdgmezgsnnsbigdrun` (us‑east‑2). Pasos 1, 2 y 4 **ya están hechos** en él (4 migraciones + 2 Edge Functions).
- **Opción B (CLI):** `npx supabase link --project-ref TU_REF` y `npx supabase db push` (aplica `supabase/migrations/`).

### 3. Autenticación y administrador
1. **Authentication → Sign In / Providers → Email**: deja Email habilitado y **desactiva “Allow new users to sign up”** (registro público apagado).
2. **Authentication → URL Configuration**:
   - *Site URL*: `https://USUARIO.github.io/tbs-jornada-research/`
   - *Redirect URLs*: la misma URL y `http://localhost:5173/` (desarrollo).
3. Crear el primer administrador: **Authentication → Users → Add user → Create new user** (correo + contraseña, marca *Auto Confirm User*). Luego en **SQL Editor**:
   ```sql
   update public.profiles set role = 'admin', full_name = 'Nombre Apellido'
   where email = 'correo-del-admin@dominio.com';
   ```
   Las demás cuentas se crean desde la app (Configuración → Usuarios). Una cuenta sin rol no ve ningún dato.

### 4. Desplegar las Edge Functions
Con la CLI (requiere Node; no requiere Docker):
```bash
npx supabase login
npx supabase link --project-ref TU_REF
npx supabase functions deploy participant-portal --no-verify-jwt
npx supabase functions deploy staff-admin --no-verify-jwt
# Opcional: restringir CORS al dominio de GitHub Pages
npx supabase secrets set ALLOWED_ORIGIN=https://USUARIO.github.io
```
Sin CLI: Dashboard → **Edge Functions → Deploy a new function → Via Editor**, nombre exacto `participant-portal`, pega `supabase/functions/participant-portal/index.ts`, y en *Details* desactiva **Enforce JWT verification**. Repite con `staff-admin`.
`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los inyecta Supabase automáticamente en las funciones; **nunca** se colocan en el frontend ni en GitHub.

### 5. Crear el repositorio GitHub
Crea `tbs-jornada-research` (puede ser público: el código no contiene datos de participantes; GitHub Pages desde repositorio privado requiere plan de pago).

### 6. Subir el proyecto
```bash
git init -b main
git add .
git commit -m "Jornada Research Manager"
git remote add origin https://github.com/USUARIO/tbs-jornada-research.git
git push -u origin main
```

### 7. Configurar las variables
GitHub → **Settings → Secrets and variables → Actions → Variables** → *New repository variable*:

| Variable | Valor (Supabase → Project Settings → API Keys / Data API) |
|---|---|
| `VITE_SUPABASE_URL` | `https://TU_REF.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` (o la *anon key* heredada) |

Son valores **públicos**: Vite los incrusta en el JavaScript que descarga cualquier visitante. La seguridad la dan las políticas RLS. **Nunca** uses la `service_role`/`secret` key aquí.

### 8. Activar GitHub Pages
**Settings → Pages → Build and deployment → Source: GitHub Actions**. Luego **Actions → Desplegar en GitHub Pages → Run workflow** (o haz cualquier push a `main`). El workflow ejecuta las pruebas, compila y publica.

### 9. Abrir la URL
`https://USUARIO.github.io/tbs-jornada-research/` → inicia sesión con el administrador → **Participantes → Importar**.

---

## Desarrollo local
```bash
cp .env.example .env      # completa URL y clave publicable
npm install
npm run dev               # http://localhost:5173
npm test                  # pruebas unitarias (datos ficticios)
npm run test:db           # migraciones + RLS en PostgreSQL embebido (PGlite)
npm run build
npm run build:install-sql # regenera supabase/install.sql desde las migraciones
```

## Estructura
```
src/
  components/  UI, formulario de interacción, registro rápido, selector de participantes
  layouts/     barra lateral (escritorio) y barra inferior (móvil)
  pages/       Inicio, Asistencia, Participantes, Grupos, Bitácoras, Seguimiento, Guiones,
               Protocolos, Incidencias, Cuestionarios, Resúmenes, Exportaciones, Configuración,
               portal/ (formularios de participantes)
  hooks/ services/ lib/ types/ utils/
supabase/
  migrations/  0001 esquema · 0002 seguridad/RLS/RPC · 0003 catálogos no personales
  functions/   participant-portal · staff-admin
  install.sql  script único de instalación
  tests/       pruebas de base de datos (participantes ficticios)
docs/          manuales, seguridad, diccionario de variables, pruebas
public/        plantilla_participantes.csv (vacía)
```

## Privacidad (resumen)
- Ningún nombre de participante en código, seeds, commits ni fixtures. Se capturan en la app y viven solo en Supabase (`participant_identities`, separada de los registros de investigación).
- RLS en todas las tablas; el rol anónimo no tiene permisos. Participantes entran con códigos temporales (hash SHA‑256 en BD, revocables, 1–48 h) validados por la Edge Function.
- Exportación seudonimizada por defecto; las identificadas son solo para administración.
- Sesión del personal en `sessionStorage` (se cierra al cerrar la pestaña). La cola de registros sin conexión también es temporal (pestaña).
- Detalles: `docs/seguridad.md`.

Documentación: `docs/manual_administradores.md`, `docs/manual_facilitadores.md`, `docs/diccionario_variables.md`, `docs/seguridad.md`, `docs/pruebas.md`.

import { useState, type FormEvent, type ReactNode } from 'react';
import { LogIn } from 'lucide-react';
import { Button, Field, Input, Notice } from '../components/ui';
import { useAuth } from '../hooks/useAuth';

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-neutral-50 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-neutral-900 text-xs font-bold text-white">TBS</div>
          <div>
            <p className="font-semibold">The Big Science</p>
            <p className="text-sm text-neutral-500">Jornada Research Manager</p>
          </div>
        </div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-5">{children}</div>
        <p className="mt-4 text-center text-xs text-neutral-400">Acceso exclusivo para el equipo de investigación autorizado.</p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const err = await signIn(email.trim(), password);
    setBusy(false);
    if (err) setError(/invalid/i.test(err) ? 'Correo o contraseña incorrectos.' : err);
  };

  return (
    <Shell>
      <form onSubmit={submit} className="space-y-4">
        <h1 className="text-lg font-semibold">Iniciar sesión</h1>
        <Field label="Correo">
          <Input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Contraseña">
          <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" size="lg" className="w-full" loading={busy} icon={<LogIn className="h-4 w-4" />}>Entrar</Button>
        <p className="text-xs text-neutral-500">No hay registro público. Si necesitas acceso, solicítalo a la coordinación.</p>
        <p className="text-xs text-neutral-500">¿Eres participante? Usa el enlace o código QR que te dio el equipo, o entra a <a className="underline" href="#/p">Acceso de participantes</a>.</p>
      </form>
    </Shell>
  );
}

export function NoAccessPage() {
  const { signOut, profile } = useAuth();
  return (
    <Shell>
      <h1 className="text-lg font-semibold">Cuenta sin rol asignado</h1>
      <p className="mt-2 text-sm text-neutral-600">
        La cuenta <b>{profile?.email}</b> existe, pero la administración aún no le asigna un rol o está desactivada. Pide a la coordinación que te asigne un rol en Configuración → Usuarios.
      </p>
      <Button variant="secondary" className="mt-4 w-full" onClick={signOut}>Cerrar sesión</Button>
    </Shell>
  );
}

export function NotConfiguredPage() {
  return (
    <Shell>
      <h1 className="text-lg font-semibold">Falta configurar Supabase</h1>
      <p className="mt-2 text-sm text-neutral-600">
        Define <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> (archivo <code>.env</code> en local o variables del repositorio en GitHub Actions) y vuelve a compilar. Consulta el README.
      </p>
    </Shell>
  );
}

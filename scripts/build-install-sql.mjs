// Concatena las migraciones en un único script para pegar en el SQL Editor de Supabase.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'supabase', 'migrations');
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
const out = [
  '-- The Big Science — Jornada Research Manager · SCRIPT DE INSTALACIÓN',
  '-- Generado con `npm run build:install-sql`. Ejecutar UNA vez en un proyecto Supabase NUEVO.',
  '-- No contiene datos personales.',
  'begin;',
  ...files.map((f) => `\n-- >>>>>>>>>> ${f}\n${readFileSync(join(dir, f), 'utf8')}`),
  'commit;',
].join('\n');
writeFileSync(join(root, 'supabase', 'install.sql'), out);
console.log(`supabase/install.sql (${files.length} migraciones)`);

import type { GroupCode } from '../types/db';

export interface Assignable {
  id: string;
  grade: number | null;
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** RNG criptográfico en [0,1). */
export function cryptoRandom(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 2 ** 32;
}

/**
 * Propuesta de asignación aleatoria estratificada por grado escolar.
 * Dentro de cada grado se reparte mitad y mitad; el sobrante impar se asigna
 * al grupo con menos integrantes en ese momento (empate: al azar), de modo que
 * |A - B| <= 1 en total y en cada grado.
 * Es solo una PROPUESTA: debe revisarse y confirmarse antes de guardar.
 */
export function stratifiedProposal(people: Assignable[], rng: () => number = cryptoRandom): Map<string, GroupCode> {
  const strata = new Map<string, Assignable[]>();
  for (const p of people) {
    const key = p.grade == null ? 'sin_grado' : String(p.grade);
    if (!strata.has(key)) strata.set(key, []);
    strata.get(key)!.push(p);
  }
  const result = new Map<string, GroupCode>();
  const totals = { A: 0, B: 0 };
  for (const key of shuffle([...strata.keys()], rng)) {
    const members = shuffle(strata.get(key)!, rng);
    const half = Math.floor(members.length / 2);
    const first: GroupCode = rng() < 0.5 ? 'A' : 'B';
    const second: GroupCode = first === 'A' ? 'B' : 'A';
    members.slice(0, half).forEach((m) => result.set(m.id, first));
    members.slice(half, half * 2).forEach((m) => result.set(m.id, second));
    totals.A += half;
    totals.B += half;
    if (members.length % 2 === 1) {
      const last = members[members.length - 1];
      const g: GroupCode = totals.A < totals.B ? 'A' : totals.B < totals.A ? 'B' : rng() < 0.5 ? 'A' : 'B';
      result.set(last.id, g);
      totals[g]++;
    }
  }
  return result;
}

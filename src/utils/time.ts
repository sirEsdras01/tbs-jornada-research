import { TIMEZONE } from '../lib/constants';

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TIMEZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function zonedParts(date: Date) {
  const m: Record<string, string> = {};
  for (const p of partsFmt.formatToParts(date)) m[p.type] = p.value;
  return m;
}

/** Diferencia en minutos entre la hora local de Monterrey y UTC para un instante. */
export function tzOffsetMinutes(date: Date): number {
  const m = zonedParts(date);
  const asUTC = Date.UTC(+m.year, +m.month - 1, +m.day, +m.hour % 24, +m.minute, +m.second);
  return Math.round((asUTC - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/** "YYYY-MM-DDTHH:mm" en hora de Monterrey → ISO UTC. */
export function zonedLocalToISO(local: string): string {
  const [d, t = '00:00'] = local.split('T');
  const [y, mo, da] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, da, h, mi);
  const off = tzOffsetMinutes(new Date(guess));
  const first = guess - off * 60000;
  const off2 = tzOffsetMinutes(new Date(first));
  return new Date(guess - off2 * 60000).toISOString();
}

/** ISO → "YYYY-MM-DDTHH:mm" en hora de Monterrey (para <input type="datetime-local">). */
export function isoToZonedLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = zonedParts(new Date(iso));
  return `${m.year}-${m.month}-${m.day}T${String(+m.hour % 24).padStart(2, '0')}:${m.minute}`;
}

/** Combina una fecha "YYYY-MM-DD" y "HH:mm" en Monterrey → ISO. */
export function dateAndTimeToISO(date: string, time: string): string {
  return zonedLocalToISO(`${date}T${time}`);
}

export function isoToZonedTime(iso: string | null | undefined): string {
  if (!iso) return '';
  return isoToZonedLocal(iso).slice(11, 16);
}

export function todayInTZ(): string {
  const m = zonedParts(new Date());
  return `${m.year}-${m.month}-${m.day}`;
}

export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('es-MX', { timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: TIMEZONE,
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

/** Fecha de calendario "YYYY-MM-DD" (sin zona) → texto legible. */
export function fmtDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

export function fmtDuration(totalSeconds: number | null | undefined): string {
  if (totalSeconds == null || Number.isNaN(totalSeconds)) return '—';
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

export interface TimelineMoment {
  start_minute: number;
  end_minute: number;
}

/** Calcula el momento vigente del cronograma a partir de los segundos transcurridos. */
export function currentMoment<T extends TimelineMoment>(moments: T[], elapsedSeconds: number) {
  const min = elapsedSeconds / 60;
  const idx = moments.findIndex((m) => min >= m.start_minute && min < m.end_minute);
  if (idx === -1) return { index: -1, moment: null as T | null, elapsedInMoment: 0, remainingInMoment: 0 };
  const m = moments[idx];
  return {
    index: idx,
    moment: m,
    elapsedInMoment: elapsedSeconds - m.start_minute * 60,
    remainingInMoment: m.end_minute * 60 - elapsedSeconds,
  };
}

/** Fase interna de una cápsula de 10 minutos (1 + 4 + 3 + 2). */
export function capsulePhase(phases: { label: string; minutes: number }[], secondsIntoCapsule: number) {
  let acc = 0;
  for (let i = 0; i < phases.length; i++) {
    const end = acc + phases[i].minutes * 60;
    if (secondsIntoCapsule < end) return { index: i, label: phases[i].label, remaining: end - secondsIntoCapsule };
    acc = end;
  }
  return { index: -1, label: '', remaining: 0 };
}

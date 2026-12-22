// Tonight's real moon: its phase from the date alone, and the lit part of its disc.
import type { PathPhase } from './content.ts';

const MONTH_DAYS = 29.530588;
/** A new moon, 2000-01-06 18:14 UTC, in days since 1970. */
const NEW_MOON = 10962.7597;
const DAY_MS = 86_400_000;

/** 0 at the new moon, 0.5 at the full one, to 1. */
export function moonPhase(now: number): number {
  const age = (now / DAY_MS - NEW_MOON) % MONTH_DAYS;
  return (age < 0 ? age + MONTH_DAYS : age) / MONTH_DAYS;
}

/** How the phase is spoken of: within a day or so of full or new it is that. */
export function phaseName(phase: number): PathPhase {
  const lit = (1 - Math.cos(2 * Math.PI * phase)) / 2;
  if (lit > 0.97) return 'full';
  if (lit < 0.03) return 'new';
  return phase < 0.5 ? 'waxing' : 'waning';
}

/** The lit part of a disc of radius `r` around (`c`, `c`), as a path's data: a half circle and
 *  the half ellipse the shadow's edge draws. Lit on the right while it grows, as seen from the north. */
export function litPath(phase: number, c: number, r: number): string {
  const side = phase < 0.5 ? 1 : 0;
  const bulge = Math.cos(2 * Math.PI * phase);
  const back = bulge > 0 ? 1 - side : side;
  const n = (value: number) => value.toFixed(2);
  return `M${n(c)} ${n(c - r)}A${n(r)} ${n(r)} 0 0 ${String(side)} ${n(c)} ${n(c + r)}A${n(Math.abs(bulge) * r)} ${n(r)} 0 0 ${String(back)} ${n(c)} ${n(c - r)}Z`;
}

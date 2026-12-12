import type { Units } from '@/db/settings';

/** Pace needs some distance to mean anything; below this it shows a dash. */
export const MIN_PACE_DISTANCE_M = 100;

const METERS_PER_MILE = 1609.344;
const FEET_PER_METER = 3.28084;

const pad = (n: number) => String(n).padStart(2, '0');

/** 1234567 → "1,234,567", like formatCount (which can't be imported here: it imports this file). */
const group = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** The unit long distances are shown in. */
export function distanceUnit(units: Units): 'km' | 'mi' {
  return units === 'imperial' ? 'mi' : 'km';
}

/** The unit climbs and heights are shown in. */
export function climbUnit(units: Units): 'm' | 'ft' {
  return units === 'imperial' ? 'ft' : 'm';
}

/** The unit pace is shown in. */
export function paceUnit(units: Units): '/km' | '/mi' {
  return units === 'imperial' ? '/mi' : '/km';
}

/** The units' names in words, for screen readers: "kilometers" reads better than "km". */
export function unitNames(units: Units): { distance: string; climb: string } {
  return units === 'imperial'
    ? { distance: 'miles', climb: 'feet' }
    : { distance: 'kilometers', climb: 'meters' };
}

/** Meters as km or miles (not rounded). Everything is stored in meters; only the display changes. */
export function toDistance(meters: number, units: Units): number {
  return meters / (units === 'imperial' ? METERS_PER_MILE : 1000);
}

/** Meters as meters or feet (not rounded). */
export function toClimb(meters: number, units: Units): number {
  return units === 'imperial' ? meters * FEET_PER_METER : meters;
}

/** 59 s → "0:59", 754 s → "12:34", 4530 s → "1:15:30". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

/** A distance with two decimals, without its unit: 1234.5 m → "1.23" (km) or "0.77" (mi). */
export function formatDistance(meters: number, units: Units): string {
  return toDistance(Math.max(0, meters), units).toFixed(2);
}

/** A climb or height, whole and grouped, without its unit: 1020 m → "1,020" (m) or "3,346" (ft). */
export function formatClimb(meters: number, units: Units): string {
  return group(Math.round(toClimb(Math.max(0, meters), units)));
}

/** A short length with its unit, e.g. GPS accuracy or a zone's radius: "200 m" or "656 ft". */
export function formatLength(meters: number, units: Units): string {
  return `${formatClimb(meters, units)} ${climbUnit(units)}`;
}

/**
 * The Record screen's clock, always with hours like a stopwatch:
 * 0 s → "0:00:00", 4530 s → "1:15:30".
 */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** What pace shows until it can be measured, as in the design. */
export const NO_PACE = '–:––';

/**
 * Average moving pace as minutes per km (or per mile), e.g. "12:30". A dash
 * until there's enough distance and moving time for the number to be meaningful.
 */
export function formatPace(movingTimeS: number, distanceM: number, units: Units): string {
  if (distanceM < MIN_PACE_DISTANCE_M || movingTimeS <= 0) return NO_PACE;
  return formatDuration(movingTimeS / toDistance(distanceM, units));
}

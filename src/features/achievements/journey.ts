import type { Units } from '@/db/settings';

import { formatMetric, type Metric, stepName, trackSentence } from './progress-format';

/** A stop on a "how far you've come" line. */
export type Stop = {
  step: number;
  name: string;
  /** Its number, under the line; empty when the name is already the number. */
  amount: string;
  reached: boolean;
  /** Where it sits along the line, 0 to 1. */
  x: number;
};

export type Journey = {
  value: string;
  stops: Stop[];
  /** How much of the line is walked, 0 to 1. */
  fill: number;
  sentence: string;
};

type Step = { step: number; title: string | null; threshold: number };

// Evenly spread, the last at the end of the line: names as long as "Where
// shooting stars burn" would run into each other if placed to scale.
const PLACES: Record<number, number[]> = { 1: [1], 2: [1 / 4, 1], 3: [1 / 6, 1 / 2, 1] };

/**
 * One track as a road: the last stop reached, the next, and the one after
 * when the ladder has loaded and has it. The walked part runs evenly between
 * stops, so it reaches a dot exactly when that stop is reached.
 */
export function journey(
  track: {
    metric: Metric;
    value: number;
    current: Step | null;
    next: Step;
  },
  ladder: readonly Step[] | undefined,
  units: Units,
): Journey {
  const { metric, value, current, next } = track;
  const after = ladder?.find((step) => step.step === next.step + 1);
  const steps = [current, next, after].filter((step): step is Step => !!step);
  const places = PLACES[steps.length];
  const stops = steps.map((step, i) => ({
    step: step.step,
    name: stepName(metric, step, units),
    amount: step.title ? formatMetric(metric, step.threshold, units) : '',
    reached: current !== null && step.step <= current.step,
    x: places[i],
  }));

  let fill = 0;
  let from = { value: 0, x: 0 };
  for (let i = 0; i < steps.length; i++) {
    const to = { value: steps[i].threshold, x: places[i] };
    if (value >= to.value) {
      fill = to.x;
      from = to;
      continue;
    }
    const share = (value - from.value) / (to.value - from.value);
    fill = from.x + Math.max(0, share) * (to.x - from.x);
    break;
  }

  return {
    value: formatMetric(metric, value, units),
    stops,
    fill,
    sentence: trackSentence(track, units),
  };
}

const COUNTS: [metric: Metric, one: string, many: string][] = [
  ['hikes', 'hike', 'hikes'],
  ['active_weeks', 'week out', 'weeks out'],
  ['summits', 'peak', 'peaks'],
  ['cells', 'new place', 'new places'],
];

/** The four numbers under the lines: hikes, weeks out, peaks, new places. */
export function fourNumbers(
  tracks: readonly { code: string; metric: Metric; value: number }[],
): { code: string; value: string; label: string }[] {
  return COUNTS.flatMap(([metric, one, many]) => {
    const track = tracks.find((t) => t.metric === metric);
    if (!track) return [];
    const whole = Math.floor(track.value);
    return [
      {
        code: track.code,
        // Grouped by hand, as the other counts are.
        value: String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ','),
        label: whole === 1 ? one : many,
      },
    ];
  });
}

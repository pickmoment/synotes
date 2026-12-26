import type { graphOf } from '../data/index.ts';

export type SpreadSettings = {
  enabled: boolean;
  depth: number;
  decay: number;
  weighted: boolean;
  percentages: boolean;
};
export const defaultSpread: SpreadSettings = {
  enabled: false,
  depth: 3,
  decay: 30,
  weighted: false,
  percentages: true,
};
export function parseSpread(raw: string | null): SpreadSettings {
  try {
    const value = JSON.parse(raw ?? 'null');
    if (
      value &&
      typeof value.enabled === 'boolean' &&
      typeof value.weighted === 'boolean' &&
      typeof value.percentages === 'boolean' &&
      Number.isInteger(value.depth) &&
      value.depth >= 1 &&
      value.depth <= 5 &&
      Number.isInteger(value.decay) &&
      value.decay >= 10 &&
      value.decay <= 80 &&
      value.decay % 10 === 0
    ) {
      const { enabled, depth, decay, weighted, percentages } = value;
      return { enabled, depth, decay, weighted, percentages };
    }
  } catch {
    // Ignore stale or incomplete preferences.
  }
  return defaultSpread;
}

export function percentage(strength: number) {
  if (strength > 0 && strength < 0.01) return '<1%';
  return Math.round(strength * 100) + '%';
}

export function spread(
  links: ReturnType<typeof graphOf>['links'],
  sources: string[],
  settings: SpreadSettings,
) {
  const best = new Map<string, number>();
  if (!settings.enabled || !sources.length) return best;
  for (const source of sources) best.set(source, 1);
  let frontier = best;
  // Each pass uses only the previous frontier. Cycles and parallel routes cannot inflate a score.
  for (let step = 0; step < settings.depth && frontier.size; step++) {
    const next = new Map<string, number>();
    function propagate(source: string, target: string, factor: number) {
      const score = (frontier.get(source) ?? 0) * factor;
      if (score > (next.get(target) ?? best.get(target) ?? 0)) next.set(target, score);
    }
    for (const { source, target, weight } of links) {
      const factor = 1 - settings.decay / 100 / (settings.weighted ? Math.sqrt(weight) : 1);
      propagate(source, target, factor);
      propagate(target, source, factor);
    }
    for (const [word, score] of next) best.set(word, score);
    frontier = next;
  }
  return best;
}

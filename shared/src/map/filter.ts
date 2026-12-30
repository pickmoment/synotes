import { graphOf } from '../graph.ts';
import type { Polarity } from '../index.ts';
import type { Entry } from './types.ts';
import { filterRecords, entryTime, type Period } from './sessions.ts';

export type Scope = { kind: 'entries' | 'words'; values: string[]; label: string };
export type MapFilter = {
  period: Period;
  mode: 'all' | 'newWords' | 'newLinks' | 'bridges';
  polarity?: Polarity;
  scope?: Scope;
};
export const fullMap: MapFilter = { period: 'all', mode: 'all' };

type Graph = ReturnType<typeof graphOf>;
function induced(graph: Graph, words: Set<string>): Graph {
  return {
    ...graph,
    nodes: graph.nodes.filter((n) => words.has(n.word)),
    links: graph.links.filter((l) => words.has(l.source) && words.has(l.target)),
  };
}

export function mapSlice(source: Entry[], filter: MapFilter, now = new Date()) {
  const { period, mode, scope, polarity } = filter;
  const selected = new Set(scope?.values);
  const pool = scope?.kind === 'entries' ? source.filter((e) => selected.has(e.id)) : source;
  const group = scope?.kind === 'words' ? selected : null;
  const periodEntries = filterRecords(pool, period, '', now).filter(
    (e) => !group || e.words.some((w) => group.has(w)),
  );
  // Choose the session and its comparison boundary before restricting signs.
  const matches = (e: Entry) => !polarity || e.polarity === polarity;
  const entries = polarity ? periodEntries.filter(matches) : periodEntries;
  const active = graphOf(entries, polarity);
  const graph = group ? induced(active, group) : active;
  const shared = new Set<string>();
  if (mode === 'all' || !entries.length) return { graph, entries, shared };

  // Compare with strictly earlier records. A later session must never leak into this view.
  const cutoff = entryTime(periodEntries[periodEntries.length - 1]);
  const previous = source.filter((e) => entryTime(e) < cutoff && matches(e));
  const past = graphOf(previous, polarity);
  const prior = new Set(past.nodes.map((n) => n.word));
  if (mode === 'newWords') {
    const fresh = new Set(graph.nodes.filter((n) => !prior.has(n.word)).map((n) => n.word));
    return { graph: induced(graph, fresh), entries, shared };
  }
  if (mode === 'newLinks') {
    const oldPairs = new Set(past.links.map((l) => JSON.stringify([l.source, l.target])));
    const links = graph.links.filter((l) => !oldPairs.has(JSON.stringify([l.source, l.target])));
    const words = new Set(links.flatMap((l) => [l.source, l.target]));
    return {
      graph: { ...graph, nodes: graph.nodes.filter((n) => words.has(n.word)), links },
      entries,
      shared,
    };
  }
  for (const n of graph.nodes) if (prior.has(n.word)) shared.add(n.word);
  const related = previous.filter((e) => e.words.some((w) => shared.has(w)));
  const combined = graphOf([...entries, ...related], polarity);
  const links = combined.links.filter((l) => shared.has(l.source) || shared.has(l.target));
  const words = new Set([...shared, ...links.flatMap((l) => [l.source, l.target])]);
  return {
    graph: { ...combined, nodes: combined.nodes.filter((n) => words.has(n.word)), links },
    entries: [...entries, ...related],
    shared,
  };
}

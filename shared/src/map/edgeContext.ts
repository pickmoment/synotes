import { graphOf, hasLink } from '../graph.ts';
import type { Entry } from './types.ts';

export function edgeKey(a: string, b: string) {
  return JSON.stringify(a < b ? [a, b] : [b, a]);
}

export function edgeContext(
  graph: ReturnType<typeof graphOf>,
  entries: Entry[],
  words: string[],
  entryId?: string,
) {
  if (words.length !== 2) return null;
  const [a, b] = words;
  const key = edgeKey(a, b);
  if (!graph.links.some((l) => edgeKey(l.source, l.target) === key)) return null;
  const matches = entries.filter(
    (e) =>
      hasLink(e, a, b) &&
      (!graph.polarity || (e.polarity === graph.polarity && (e.words[0] === a || e.words[0] === b))),
  );
  if (!matches.length) return null;
  const selected = matches.find((e) => e.id === entryId);
  const shown = selected ? [selected] : matches;
  // Aggregate actual pairs, never infer a link between words from separate records.
  const subgraph = graphOf(shown, graph.polarity);
  const pairs = new Map(subgraph.links.map((l) => [edgeKey(l.source, l.target), l]));
  const keywords = new Set(subgraph.nodes.filter((n) => n.keywordCount).map((n) => n.word));
  const related = new Set<string>();
  const members = new Set([a, b]);
  for (const { source, target } of graph.links) {
    const id = edgeKey(source, target);
    if (id !== key && pairs.has(id)) {
      related.add(id);
      members.add(source);
      members.add(target);
    }
  }
  return { key, entries: matches, shown, related, members, pairs, keywords };
}
export type EdgeContext = ReturnType<typeof edgeContext>;

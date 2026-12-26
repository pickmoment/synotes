import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY } from 'd3-force';
import type { graphOf } from './graph.ts';

type Graph = ReturnType<typeof graphOf>;

export function forcePositions(graph: Graph) {
  // A common hub can have dozens of links. Keep its spokes from pulling
  // otherwise separate neighborhoods into the same spot.
  const degree = new Map<string, number>();
  for (const link of graph.links) {
    for (const word of [link.source, link.target]) degree.set(word, (degree.get(word) ?? 0) + 1);
  }
  const links = graph.links.map((link) => {
    const neighbors = Math.max(degree.get(link.source)!, degree.get(link.target)!);
    return {
      ...link,
      pull: graph.nodes.length < 18 ? 0.35 : Math.min(0.35, (1.6 * Math.sqrt(link.weight)) / neighbors),
    };
  });
  const initial = graph.nodes.map(({ word }) => ({ word, x: NaN, y: NaN, degree: degree.get(word) ?? 0 }));
  const sim = forceSimulation(initial)
    .force(
      'links',
      forceLink<(typeof initial)[number], (typeof links)[number]>(links)
        .id((n) => n.word)
        .distance(125)
        .strength((link) => link.pull),
    )
    .force('space', forceManyBody().strength(-550))
    .force('collision', forceCollide(44))
    .force('x', forceX().strength(0.065))
    .force('y', forceY().strength(0.1))
    .stop();
  sim.tick(110);

  return initial;
}

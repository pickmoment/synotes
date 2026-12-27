import { formatText, memoWithSource, parseText, validateEntry, type TextEntry } from '@synotes/shared';
import { resolveAliases } from '../concepts/actions.ts';
import { graphOf, type Entry, type Library } from '../data/index.ts';
import { edgeKey } from '@synotes/shared/map/edgeContext.ts';
import { remapLinks } from '@synotes/shared/graph';

function signature({ words, memo, polarity }: TextEntry) {
  return JSON.stringify([
    polarity,
    polarity && words[0],
    [...words].sort(),
    memo.trim().replace(/\r\n?/g, '\n'),
  ]);
}

export function libraryIndex(library: Library) {
  const graph = graphOf(library.entries);
  return {
    words: new Set(graph.nodes.map((node) => node.word)),
    links: new Set(graph.links.map(({ source, target }) => edgeKey(source, target))),
    records: new Set(library.entries.map(signature)),
    library,
  };
}

export type LibraryIndex = ReturnType<typeof libraryIndex>;

export function previewText(text: string, index: LibraryIndex) {
  const { entries, errors } = parseText(text);
  return { rows: previewEntries(entries, index), errors };
}

export function previewEntries(
  entries: (TextEntry & { line: number; sentence?: number })[],
  index: LibraryIndex,
) {
  const seen = new Set<string>();
  return entries.map((entry) => {
    const words = resolveAliases(entry.words, index.library);
    const excludedLinks = remapLinks(entry, (word) => resolveAliases([word], index.library)[0]);
    const memo = memoWithSource(entry);
    const key = signature({ words, memo, polarity: entry.polarity });
    const duplicate = index.records.has(key) ? '기존 기록과 중복' : seen.has(key) ? '입력 안에서 중복' : '';
    seen.add(key);
    const aliases = entry.words.filter((w) => !words.includes(w));
    return { ...entry, words, memo, aliases, duplicate, excludedLinks };
  });
}

export type Row = ReturnType<typeof previewText>['rows'][number];

export function previewGraph(rows: Row[], index: LibraryIndex) {
  const graph = graphOf(rows);
  const oldWords = graph.nodes.filter(({ word }) => index.words.has(word)).length;
  const oldLinks = graph.links.filter(({ source, target }) =>
    index.links.has(edgeKey(source, target)),
  ).length;
  return { graph, oldWords, oldLinks };
}

export function appendText(library: Library, rows: Row[], destination: string): Library {
  const createdAt = new Date().toISOString();
  let previous: Row | undefined;
  let sessionId = '';
  const added = rows.map((row): Entry => {
    const id = crypto.randomUUID();
    if (!previous || previous.title !== row.title || previous.source !== row.source) sessionId = id;
    previous = row;
    return {
      id,
      createdAt,
      sessionId,
      bookId: destination || library.books[0].id,
      inbox: !destination,
      words: row.words,
      ...(row.polarity && { polarity: row.polarity }),
      ...(row.excludedLinks?.length && { excludedLinks: row.excludedLinks }),
      memo: row.memo,
      ...(row.title && { sessionName: row.title }),
      ...(row.group && { group: row.group }),
    };
  });
  return { ...library, version: 2, entries: [...added, ...library.entries] };
}

export function exportText(entries: Entry[]) {
  return formatText(
    entries.map(({ words, memo, group, sessionName, excludedLinks, polarity }): TextEntry => {
      const suffix = /(?:^|\n)출처: (https?:\/\/\S+)$/iu.exec(memo);
      const row = { words, memo, group, title: sessionName, excludedLinks, polarity };
      if (!suffix) return row;
      const withSource = { ...row, memo: memo.slice(0, suffix.index), source: suffix[1] };
      return validateEntry(withSource) ? row : withSource;
    }),
  );
}

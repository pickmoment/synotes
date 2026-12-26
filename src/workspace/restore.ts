import { validateLibrary, type Library } from '../data/library.ts';
import { cleanupConcepts, renameEntry } from '../concepts/actions.ts';
import { currentVersion } from './version.ts';

export type RestoreMode = 'merge' | 'select' | 'replace';
function availableName(name: string, used: Set<string>) {
  let result = name;
  for (let n = 2; used.has(result); n++) {
    const suffix = ' (' + n + ')';
    result = name.slice(0, 50 - suffix.length).replace(/[\uD800-\uDBFF]$/, '') + suffix;
  }
  used.add(result);
  return result;
}

export function planRestore(device: Library, backup: Library, mode: RestoreMode, selected: string[] = []) {
  const local = validateLibrary(currentVersion(device));
  const source = validateLibrary(currentVersion(backup));
  const counts = { duplicates: 0, conflicts: 0, aliasConflicts: 0, resolved: 0 };
  function result(next: Library) {
    const checked = validateLibrary(next);
    return { ...counts, next: checked, changed: JSON.stringify(checked) !== JSON.stringify(local) };
  }
  if (mode === 'replace') return result(source);
  const ids = new Set(selected);
  const scope = source.books.filter((b) => mode === 'merge' || ids.has(b.id));
  if (!scope.length) return null;
  const allowed = new Set(scope.map((b) => b.id));
  const bookIds = new Set(local.books.map((b) => b.id));
  const names = new Set(local.books.map((b) => b.name));
  const books = [
    ...local.books,
    ...scope.filter((b) => !bookIds.has(b.id)).map((b) => ({ ...b, name: availableName(b.name, names) })),
  ];

  const aliases = new Map(local.aliases?.map((a) => [a.alias, a.word]));
  const canonical = (w: string) => aliases.get(w) ?? w;
  const existing = new Map(local.entries.map((e) => [e.id, e]));
  const entries = [...local.entries];
  const imported = new Set<string>();
  for (const entry of source.entries) {
    if (!allowed.has(entry.bookId)) continue;
    let candidate = entry;
    for (const word of entry.words) {
      const target = aliases.get(word);
      if (target) candidate = renameEntry(candidate, word, target);
    }
    const current = existing.get(entry.id);
    if (current && JSON.stringify(current) !== JSON.stringify(candidate)) {
      counts.conflicts++;
      continue;
    }
    // Scope metadata by the selected source words before resolving local aliases.
    for (const word of entry.words) imported.add(word);
    if (current) counts.duplicates++;
    else {
      if (candidate !== entry) counts.resolved++;
      entries.push(candidate);
    }
  }
  const words = new Set(entries.flatMap((e) => e.words));
  for (const { alias, word } of source.aliases ?? []) {
    const target = canonical(word);
    if (!imported.has(word) || aliases.get(alias) === target) continue;
    if (aliases.has(alias) || words.has(alias)) counts.aliasConflicts++;
    else aliases.set(alias, target);
  }
  const groups = new Map(local.clusters?.map((c) => [c.name, new Set(c.words)]));
  for (const { name, words } of source.clusters ?? []) {
    const members = words.filter((w) => imported.has(w)).map(canonical);
    if (!members.length) continue;
    const group = groups.get(name) ?? new Set<string>();
    for (const word of members) group.add(word);
    groups.set(name, group);
  }
  const next: Library = { ...local, books, entries };
  if (aliases.size) next.aliases = Array.from(aliases, ([alias, word]) => ({ alias, word }));
  if (groups.size) next.clusters = Array.from(groups, ([name, words]) => ({ name, words: [...words] }));
  return result(cleanupConcepts(next));
}

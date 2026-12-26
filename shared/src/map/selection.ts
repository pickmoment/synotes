export type NodeSelection = {
  many: boolean;
  words: string[];
  focus?: string;
  entryId?: string;
  fromEdge?: boolean;
};
export const idle: NodeSelection = { many: false, words: [] };
export function toggleNode(words: string[], word: string) {
  return words.includes(word) ? words.filter((w) => w !== word) : [...words, word];
}

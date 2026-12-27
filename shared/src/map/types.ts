import type { Polarity } from '../index.ts';

export type Notebook = { id: string; name: string; color: string };
export type Entry = {
  polarity?: Polarity;
  id: string;
  bookId: string;
  words: string[];
  memo: string;
  createdAt: string;
  sessionId?: string;
  sessionName?: string;
  group?: string;
  excludedLinks?: [string, string][];
};

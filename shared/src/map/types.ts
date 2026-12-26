export type Notebook = { id: string; name: string; color: string };
export type Entry = {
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

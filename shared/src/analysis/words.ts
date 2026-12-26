export function spelling(word: string) {
  // Keep the first spelling, including case and optional Korean spacing.
  word = word.normalize('NFC').trim().replace(/\s+/gu, ' ');
  return /^[가-힣 ]+$/u.test(word) ? word.replaceAll(' ', '') : word.toLowerCase();
}

export function parseWordList(input: string, compound = false) {
  const words = new Map<string, string>();
  for (const raw of input.split(/[,，、\r\n]+/u)) {
    const name = raw.trim().normalize('NFC').replace(/\s+/gu, ' ');
    if (!name) continue;
    if (
      compound &&
      (!/^[\p{L}\p{M}\p{N}+# ]+$/u.test(name) ||
        !/\p{L}/u.test(name) ||
        [...name.replaceAll(' ', '')].length < 2)
    )
      throw Error('합성 단어는 문자, 숫자, 공백, +, #을 사용해 두 글자 이상 입력해 주세요.');
    if (name.length > 60 || /\p{Cc}/u.test(name)) throw Error('각 단어를 60자 이내로 입력해 주세요.');
    const key = spelling(name);
    if (!words.has(key)) words.set(key, name);
  }
  if (!words.size) throw Error('등록할 단어를 입력해 주세요.');
  return [...words.values()];
}

export function harmonize(words: string[], vocabulary: Map<string, string>, minimum = 1) {
  const result = new Map<string, string>();
  for (const word of words) {
    const key = spelling(word);
    if (!result.has(key)) result.set(key, vocabulary.get(key) ?? word);
  }
  const names = [...result.values()];
  if (names.length < minimum) return;
  for (const name of names) vocabulary.set(spelling(name), name);
  return names;
}

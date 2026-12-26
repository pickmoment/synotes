const hangulInitials = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';

export function matchesWord(word: string, query: string) {
  const match = query
    .trim()
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\u1100-\u1112]/gu, (letter) => hangulInitials[letter.charCodeAt(0) - 0x1100]);
  const lower = word.toLowerCase();
  if (lower.includes(match)) return true;
  const initials = lower.replace(
    /[가-힣]/gu,
    (letter) => hangulInitials[Math.floor((letter.charCodeAt(0) - 0xac00) / 588)],
  );
  return initials.includes(match);
}

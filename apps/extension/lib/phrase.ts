/** 두 문구에서 달라진 부분. 앞뒤로 같은 글자는 head, tail 이고 mid 만 다르다 */
export interface PhrasePart {
  head: string;
  mid: string;
  tail: string;
}

export function phraseDiff(before: string, after: string): [PhrasePart, PhrasePart] {
  const [a, b] = [Array.from(before), Array.from(after)];
  const max = Math.min(a.length, b.length);
  let head = 0;
  while (head < max && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < max - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const part = (chars: string[]): PhrasePart => ({
    head: chars.slice(0, head).join(''),
    mid: chars.slice(head, chars.length - tail).join(''),
    tail: chars.slice(chars.length - tail).join(''),
  });
  return [part(a), part(b)];
}

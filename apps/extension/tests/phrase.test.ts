import { describe, expect, it } from 'vitest';
import { phraseDiff } from '../lib/phrase';

describe('phraseDiff', () => {
  it('marks only the part that changed', () => {
    expect(phraseDiff('무료로 시작 하기', '무료로 시작하기')).toEqual([
      { head: '무료로 시작', mid: ' ', tail: '하기' },
      { head: '무료로 시작', mid: '', tail: '하기' },
    ]);
  });
  it('does not count the same characters twice when a repeated part is removed', () => {
    const [before, after] = phraseDiff('aaa', 'aa');
    expect(before.head + before.mid + before.tail).toBe('aaa');
    expect(after.head + after.mid + after.tail).toBe('aa');
  });
  it('has no changed part for the same phrase, and keeps emoji whole', () => {
    expect(phraseDiff('저장', '저장')[0].mid).toBe('');
    expect(phraseDiff('👍 좋음', '👎 좋음').map((part) => part.mid)).toEqual(['👍', '👎']);
  });
});

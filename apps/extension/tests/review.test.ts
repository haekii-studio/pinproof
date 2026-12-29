import { describe, expect, it } from 'vitest';
import { appendResult } from '../lib/markdown';
import {
  approvedText,
  fixPlaceOf,
  latestOf,
  placeLabel,
  recordLines,
  rejectedText,
} from '../lib/review';

const record = (...lines: string[]) =>
  `---\nstatus: 완료\nsent: 2026-12-14T10:00\n---\n본문\n\n## 처리 기록\n\n${lines.join('\n')}\n`;

describe('고친 코드의 자리', () => {
  it('마지막 처리 기록의 수정 위치를 읽는다', () => {
    const text = record(
      '### 1',
      '- 수정 위치: old · 1111111 · 메인 워크트리',
      '### 2 (재처리)',
      '- 수정 위치: fix/card · 커밋 전 · /w/.claude/worktrees/card',
    );
    expect(fixPlaceOf(text)).toEqual({
      branch: 'fix/card',
      commit: '커밋 전',
      folder: '/w/.claude/worktrees/card',
    });
  });

  it('적지 않았거나 고치지 않았으면 없다', () => {
    expect(fixPlaceOf(record('- 원인: x'))).toBeNull();
    expect(fixPlaceOf(record('- 수정 위치: 없음'))).toBeNull();
    expect(fixPlaceOf('- 수정 위치: main · 1 · 메인 워크트리')).toBeNull();
  });

  it('메인 워크트리면 브랜치만, 아니면 워크트리 폴더 이름까지 보인다', () => {
    expect(
      placeLabel({ branch: 'main', commit: '1', folder: '메인 워크트리' }),
    ).toBe('main');
    expect(
      placeLabel({
        branch: 'fix/card',
        commit: '1',
        folder: '/w/.claude/worktrees/card-gap/',
      }),
    ).toBe('fix/card · card-gap');
    expect(placeLabel({ branch: 'card', commit: '1', folder: '/w/card' })).toBe(
      'card',
    );
  });
});

describe('처리 기록 보이기', () => {
  it('반려된 적이 있으면 그 뒤에 새로 적힌 기록만 보인다', () => {
    const lines = recordLines(
      record(
        '### 1',
        '- 원인: 여백',
        '### 반려 2026-12-14T11:00',
        '- 반려 유형: 그대로임',
        '### 2',
        '- 원인: 토큰',
      ),
    );
    expect(latestOf(lines)).toEqual(['- 원인: 토큰']);
  });

  it('반려 뒤에 새 기록이 없으면 전부 보인다', () => {
    const lines = recordLines(
      record(
        '- 원인: 여백',
        '### 반려 2026-12-14T11:00',
        '- 반려 유형: 그대로임',
      ),
    );
    expect(latestOf(lines)).toEqual(['- 원인: 여백', '- 반려 유형: 그대로임']);
  });

  it('처리 기록이 없으면 비어 있다', () => {
    expect(recordLines('---\nstatus: 완료\n---\n본문\n')).toEqual([]);
  });
});

describe('판정을 파일에 쓰기', () => {
  const text = record('- 원인: 여백');

  it('승인하면 검수한 시각을 적는다', () => {
    expect(approvedText(text, '2026-12-14T12:00')).toMatch(
      /^reviewed: 2026-12-14T12:00$/m,
    );
  });

  it('반려하면 대기로 돌리고 넘김 시각을 지운 뒤 이유를 처리 기록에 남긴다', () => {
    const next = rejectedText(text, '기타', '버튼 색', '2026-12-14T12:00');
    expect(next).toMatch(/^status: 대기$/m);
    expect(next).not.toMatch(/^sent:/m);
    expect(
      next.endsWith(
        appendResult(
          '',
          '### 반려 2026-12-14T12:00\n\n- 반려 유형: 기타\n- 반려 메모: 버튼 색',
        )
          .trimStart()
          .split('## 처리 기록\n\n')[1],
      ),
    ).toBe(true);
    expect(
      rejectedText(text, '그대로임', '', '2026-12-14T12:00'),
    ).not.toContain('반려 메모');
  });
});

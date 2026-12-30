import { describe, expect, it } from 'vitest';
import { appendResult, recordLines } from '../lib/markdown';
import {
  approvedText,
  causeOf,
  fixPlaceOf,
  latestOf,
  placeLabel,
  rejectedText,
  sentRulesOf,
  MAX_CAUSE,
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

describe('원인 요약', () => {
  const cause = '삭제한 행을 합계에서 빼는 조건이 빠짐';

  it('원인 요약 줄만 읽고, 자세한 원인은 읽지 않는다', () => {
    expect(
      causeOf(record('- 원인: src/Total.tsx 의 조건', `- 원인 요약: ${cause}`)),
    ).toBe(cause);
    expect(causeOf(record('- 원인: 여백'))).toBeUndefined();
    expect(causeOf(record('- 원인 요약: 없음'))).toBeUndefined();
    expect(causeOf(`- 원인 요약: ${cause}`)).toBeUndefined();
  });

  it('재처리면 마지막 것을, 반려 뒤 새로 적지 않았으면 읽지 않는다', () => {
    const rejected = rejectedText(
      record('### 1', '- 원인 요약: 틀린 원인'),
      '그대로임',
      '',
    );
    expect(causeOf(rejected)).toBeUndefined();
    expect(
      causeOf(`${rejected}\n### 2 (재처리)\n- 원인 요약: ${cause}\n`),
    ).toBe(cause);
  });

  it('경로 · 주소 · 파일 이름이 있거나 너무 길면 보내지 않는다', () => {
    for (const bad of [
      'src/cart 의 조건 누락',
      'C:\\work 의 설정',
      'Total.tsx 에서 조건 누락',
      'intra.example.com 응답이 다름',
      'feature/card-gap 에서 빠짐',
      '가'.repeat(MAX_CAUSE + 1),
    ])
      expect(causeOf(record(`- 원인 요약: ${bad}`)), bad).toBeUndefined();
    expect(causeOf(record('- 원인 요약: 여백이 1.5rem 으로 고정됨'))).toBe(
      '여백이 1.5rem 으로 고정됨',
    );
  });
});

describe('적용한 규칙', () => {
  const sent = (value: string) =>
    sentRulesOf(record(`- 적용한 규칙: ${value}`));

  it('이름과 버전만 고르고, 쓰지 않은 것과 적지 않은 것을 나눈다', () => {
    expect(sent('fit-width v2 · ui-copy v1')).toEqual([
      { name: 'fit-width', version: 2 },
      { name: 'ui-copy', version: 1 },
    ]);
    expect(sent('없음')).toEqual([]);
    expect(sentRulesOf(record('- 원인: 여백'))).toBeUndefined();
  });

  it('버전이나 이름이 형식에 맞지 않는 규칙은 보내지 않고, 쓰지 않은 것으로도 보지 않는다', () => {
    for (const bad of [
      'fit-width',
      'fit-width v0',
      '.claude/skills/fit v2',
      '폭 규칙 v1',
    ])
      expect(sent(bad), bad).toBeUndefined();
    expect(sent('사내 규칙 · fit-width v2')).toEqual([
      { name: 'fit-width', version: 2 },
    ]);
  });

  it('반려 뒤에 새로 적지 않았으면 앞 처리의 규칙을 보내지 않는다', () => {
    const rejected = rejectedText(
      record('### 1', '- 적용한 규칙: fit-width v1'),
      '그대로임',
      '',
    );
    expect(sentRulesOf(rejected)).toBeUndefined();
    expect(
      sentRulesOf(`${rejected}\n### 2 (재처리)\n- 적용한 규칙: 없음\n`),
    ).toEqual([]);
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

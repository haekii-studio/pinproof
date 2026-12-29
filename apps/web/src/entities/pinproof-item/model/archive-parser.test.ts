import { describe, expect, it } from 'vitest';
import {
  clusterItemsByIssue,
  hasIssue,
  parseItemDetail,
} from '@pinproof/shared';

describe('archive item parser & issue clustering', () => {
  it('parses frontmatter, screenshot path, touched files, and issue reason from markdown', () => {
    const md = `---
id: 42
category: "데이터 정합성"
status: 완료
created: 2026-11-20T09:00:00Z
app: http://localhost:5173
env: local
kind: 요소
page: "/billing"
note: "합계 금액 불일치"
issue: "ISSUE-900 · 합계 반올림 통일"
issue_reason: "카드와 테이블이 서로 다른 반올림 함수를 호출"
---

# #042 · 데이터 정합성

## 요소 — /billing
- URL: http://localhost:5173/billing
- 참조: \`<strong> in SummaryCard (src/SummaryCard.tsx:12)\`
- selector: \`main > strong\`
- 스크린샷: ![042](assets/042.png)

## 처리 기록
- 요약: \`src/calc.ts\` 공통 함수로 통일`;

    const parsed = parseItemDetail(md, '042.md', true, 'proj-1', 'demo-app');
    expect(parsed).not.toBeNull();
    expect(parsed?.id).toBe(42);
    expect(parsed?.archived).toBe(true);
    expect(parsed?.screenshotRelPath).toBe('assets/042.png');
    expect(parsed?.issueKey).toBe('ISSUE-900 · 합계 반올림 통일');
    expect(parsed?.issueReason).toContain('반올림');
    expect(parsed?.touchedFiles).toContain('src/calc.ts');
  });

  it('reads every element of an item that holds several, and nothing after the result heading', () => {
    const parse = (extra: string) =>
      parseItemDetail(
        `---\nid: 7\ncategory: "UI·UX 개선"\nstatus: 대기\ncreated: 2026-12-20\n---\n- selector: \`.a\`\n${extra}\n## 처리 기록\n### 요소 9\n- selector: \`.no\`\n`,
        '007.md',
        false,
        'proj-1',
        'demo-app',
      )!;
    const several = parse(
      '### 요소 2\n- 참조: `<p> in Card (src/Card.tsx:3)`\n- selector: `.b`\n',
    );
    expect(several.selector).toBe('.a');
    expect(several.others).toEqual([
      { reference: '<p> in Card (src/Card.tsx:3)', selector: '.b' },
    ]);
    expect(parse('').others).toEqual([]);
  });

  it('clusters items across human categories under a single AI issue', () => {
    const issue = 'ISSUE-104 · 합계 반올림 통일';
    const parse = (id: number, category: string) =>
      parseItemDetail(
        `---\nid: ${id}\ncategory: "${category}"\nstatus: 완료\ncreated: 2026-11-20\nissue: "${issue}"\n---\n`,
        `0${id}.md`,
        true,
        'proj-1',
        'demo-app',
      )!;
    const clusters = clusterItemsByIssue([
      parse(24, '데이터 정합성'),
      parse(25, 'UI·UX 개선'),
      parse(26, '데이터 정합성'),
    ]);

    expect(clusters).toHaveLength(1);
    expect(clusters[0].title).toBe(issue);
    expect(clusters[0].items.map((i) => i.id)).toEqual([26, 25, 24]);
    expect(clusters[0].humanCategories).toEqual([
      '데이터 정합성',
      'UI·UX 개선',
    ]);
    expect(clusters[0].completionRate).toBe(100);
  });

  it('counts only items whose issue was written, not inferred from the file or page', () => {
    const parse = (extra: string, body = '') =>
      parseItemDetail(
        `---\nid: 1\ncategory: "버그"\nstatus: 완료\ncreated: 2026-11-20\n${extra}---\n${body}`,
        '001.md',
        true,
        'proj-1',
        'demo-app',
      )!;
    const route = parse('page: "/billing"\n');
    const file = parse('', '\n## 처리 기록\n- 요약: `src/calc.ts` 를 고침\n');
    expect(route.issueKey).toBe('ROUTE:/billing');
    expect(file.issueKey).toBe('FILE:src/calc.ts');
    expect([route, file, parse('')].some(hasIssue)).toBe(false);
    expect(
      hasIssue(
        parse('page: "/billing"\nissue: "ISSUE-900 · 합계 반올림 통일"\n'),
      ),
    ).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { ITEM_TABLES_SQL, itemTargetOf, parseItemEvents, renderItem, statusOf, toItemRows, type Evidence, type Item, type ItemRows } from '@pinproof/shared';
import { rejectedText } from '../lib/review';

const evidence: Evidence = {
  uid: 'mxvr6cns-b3lmlx',
  kind: 'element',
  url: 'http://localhost:5173/billing?month=11',
  route: '/billing',
  pageTitle: '정산',
  capturedAt: 0,
  viewportWidth: 1440,
  note: '총합이 표와 다름\n기대: 같은 값',
  selector: 'main > strong',
  tag: 'strong',
  text: '₩48,187,600',
  html: '<strong>₩48,187,600</strong>',
  component: { framework: 'React', chain: ['SummaryCard', 'BillingPage'], source: 'src/SummaryCard.tsx:48' },
  style: { width: 120, height: 24, css: { color: 'rgb(0, 0, 0)' }, gaps: [{ side: 'top', px: 8, to: '부모' }] },
  screenshot: 'data:image/png;base64,AAAA',
};
const item: Item = { id: 24, category: '버그: 데이터', status: '대기', created: '2026-11-18T09:05', app: 'http://localhost:5173', evidence };
const v1 = renderItem(item).replace('---\n', `---\nuid: "${evidence.uid}"\n`);
const processed = `
## 처리 기록

### 2026-11-18 10:40
- 원인: VAT 반올림 순서가 다름
- 수정한 파일: \`src/calcTotal.ts:12\`, \`src/SummaryCard.tsx\`
- 수정 위치: main · a1b2c3d · 메인 워크트리
- 화면에서 확인할 방법: 합계를 본다
`;
const where = { archived: false, projectId: 'p1' };

describe('v1 항목을 행으로', () => {
  it('지금 확장프로그램이 쓰는 파일에서 되돌릴 수 있는 값을 모두 채운다', () => {
    const { item: row, assets, events } = toItemRows(v1, '024.md', where)!;
    expect(row).toMatchObject({
      uid: evidence.uid, project_id: 'p1', no: 24, category: '버그: 데이터', status: 'pending', kind: 'element', note: evidence.note,
      env: 'local', url: evidence.url, page: '/billing?month=11', page_title: '정산', viewport_width: 1440, created_at: '2026-11-18T09:05',
      sent_at: null, done_at: null, schema_version: 1,
    });
    expect(JSON.parse(row.target!)).toEqual({ selector: 'main > strong', tag: 'strong', text: '₩48,187,600' });
    expect(row.body_md).toContain('<strong>₩48,187,600</strong>');
    expect(assets).toEqual([{ item_uid: evidence.uid, role: 'before', path: 'items/assets/024.png' }]);
    expect(events).toEqual([]);
  });

  it('보관 여부는 파일 위치를 따르고, 보관한 시각은 지어내지 않는다', () => {
    const { item: row, assets } = toItemRows(v1, '024.md', { ...where, archived: true, hasAfter: true })!;
    expect(row).toMatchObject({ status: 'archived', archived_at: null });
    expect(assets.map((a) => a.path)).toEqual(['items/archive/assets/024.png', 'items/archive/assets/024-after.png']);
  });

  it('uid 가 없던 때의 항목은 프로젝트와 번호로 늘 같은 키를 갖는다', () => {
    expect(toItemRows(renderItem(item), '024.md', where)!.item.uid).toBe('p1:24');
  });

  it('항목 md 가 아니면 null', () => {
    expect(toItemRows('# 메모', '024.md', where)).toBeNull();
  });
});

describe('v2 항목을 행으로', () => {
  const v2 = v1
    .replace('status: 대기', 'status: done\ndone: 2026-11-18T10:40:00+09:00\nissue: "ISSUE-104"')
    .replace('---\n', `---\nschema_version: 2\nurl: "${evidence.url}"\nviewport_width: 1280\ntarget: ${JSON.stringify(itemTargetOf(evidence))}\n`);

  it('대상을 원래 값 그대로 되돌리고, html 은 본문에만 둔다', () => {
    const { item: row } = toItemRows(v2, '024.md', where)!;
    const { selector, tag, text, component, style } = evidence;
    expect(JSON.parse(row.target!)).toEqual({ selector, tag, text, component, style });
    expect(row).toMatchObject({ status: 'done', done_at: '2026-11-18T10:40:00+09:00', issue_key: 'ISSUE-104', viewport_width: 1280, schema_version: 2 });
  });

  it('상태 코드값을 패널과 Archive 도 완료로 읽는다', () => {
    expect(statusOf(v2)).toBe('완료');
    expect(statusOf(v2.replace('status: done', 'status: pending'))).toBe('대기');
  });

  it('깨진 target 은 본문에서 되살린다', () => {
    expect(JSON.parse(toItemRows(v2.replace(/^target: .*$/m, 'target: {"sel'), '024.md', where)!.item.target!)).toMatchObject({ selector: 'main > strong' });
  });
});

describe('처리 기록', () => {
  it('v1 의 처리 · 반려 · 재처리를 읽는다', () => {
    const text = `${rejectedText(v1 + processed, '다르게 바뀜', '아직 12원 다름', '2026-11-18T11:05')}\n### 2026-11-18 11:30 (재처리)\n- 원인: 환불 건 누락\n- 수정한 파일: 없음\n`;
    expect(parseItemEvents(text)).toMatchObject([
      { type: 'processed', at: '2026-11-18T10:40', cause: 'VAT 반올림 순서가 다름', files: ['src/calcTotal.ts', 'src/SummaryCard.tsx'], place: 'main · a1b2c3d · 메인 워크트리', verify: '합계를 본다' },
      { type: 'rejected', at: '2026-11-18T11:05', rejectType: '다르게 바뀜', rejectNote: '아직 12원 다름' },
      { type: 'reprocessed', at: '2026-11-18T11:30', files: [] },
    ]);
  });

  it('v2 의 제목 줄과 여러 줄 값을 읽는다', () => {
    const [event] = parseItemEvents('## 처리 기록\n\n### 2026-11-18T10:40+09:00 · 처리\n- 원인: 첫 줄\n  둘째 줄\n- 요약: 순서를 맞춤\n- 참고: 모르는 글머리\n  이어진 줄\n');
    expect(event).toMatchObject({ type: 'processed', at: '2026-11-18T10:40+09:00', cause: '첫 줄\n둘째 줄', summary: '순서를 맞춤' });
    expect(event.body).toContain('모르는 글머리');
  });

  it('형식에 맞지 않는 제목과 코드 블록 안의 제목은 사건으로 세지 않는다', () => {
    const text = '## 처리 기록\n- 원인: 제목 없이 쓴 옛 기록\n\n### 어제 고침\n- 원인: x\n\n### 2026-11-18 10:40\n- 원인: y\n```\n### 2026-11-18 11:00\n```\n';
    expect(parseItemEvents(text)).toMatchObject([{ cause: 'y' }]);
    expect(parseItemEvents(text)).toHaveLength(1);
  });
});

describe('SQLite 표', () => {
  it('v1 과 v2 의 행이 그대로 들어간다', () => {
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
    const db = new DatabaseSync(':memory:');
    db.exec(ITEM_TABLES_SQL);
    const insert = (table: string, row: object) => {
      const keys = Object.keys(row);
      db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...(Object.values(row) as (string | number | null)[]));
    };
    const add = (rows: ItemRows) => {
      insert('items', rows.item);
      rows.assets.forEach((r) => insert('item_assets', r));
      rows.events.forEach((r) => insert('item_events', r));
    };
    add(toItemRows(v1 + processed, '024.md', where)!);
    add(toItemRows(renderItem({ ...item, id: 25 }), '025.md', { ...where, archived: true, hasAfter: true })!);
    expect(db.prepare("SELECT no, status, json_extract(target, '$.tag') AS tag FROM items ORDER BY no").all().map((r: object) => ({ ...r }))).toEqual([
      { no: 24, status: 'pending', tag: 'strong' },
      { no: 25, status: 'archived', tag: 'strong' },
    ]);
    expect(db.prepare("SELECT value FROM item_events, json_each(files)").all()).toHaveLength(2);
    expect(db.prepare('SELECT * FROM item_assets').all()).toHaveLength(3);
    db.close();
  });
});

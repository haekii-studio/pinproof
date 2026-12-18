// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { pixelDifference } from '../lib/compare';
import { findOnly, locateQuote } from '../lib/dom';
import { appendResult, renderItem } from '../lib/markdown';
import { capturedWidthOf, fixElsewhere, fixPlaceOf, recaptureTargetOf, reviewKeyOf, shotOrigin, withOrigin } from '../lib/review';
import type { Item } from '../lib/types';

const TOLERANCE = 12;
/** 흰 바탕에 검은 사각형(x, y, w, h)을 그린 그림 */
function image(width: number, height: number, ...boxes: [number, number, number, number][]) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const [x, y, w, h] of boxes) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) data.fill(0, (j * width + i) * 4, (j * width + i) * 4 + 3);
  }
  return { data, width, height };
}

describe('수정 전후 화면 비교', () => {
  it('한 화소 밀린 것은 같은 화면으로 본다', () => {
    expect(pixelDifference(image(40, 40, [10, 10, 8, 8]), image(40, 40, [11, 10, 8, 8]), TOLERANCE)).toBe(0);
  });
  it('여러 화소 옮겨진 것은 다른 화면으로 본다', () => {
    expect(pixelDifference(image(40, 40, [10, 10, 8, 8]), image(40, 40, [14, 10, 8, 8]), TOLERANCE)).toBeGreaterThan(4);
  });
  it('없던 것이 생긴 쪽과 사라진 쪽을 모두 센다', () => {
    const [empty, dot] = [image(40, 40), image(40, 40, [10, 10, 5, 5])];
    expect(pixelDifference(empty, dot, TOLERANCE)).toBe(25);
    expect(pixelDifference(dot, empty, TOLERANCE)).toBe(25);
  });
  it('크기가 다른 것과 배율만 다른 것을 구분한다', () => {
    expect(pixelDifference(image(100, 50), image(100, 80), TOLERANCE)).toBe('size');
    expect(pixelDifference(image(100, 50), image(200, 100), TOLERANCE)).toBe('scale');
    expect(pixelDifference(image(100, 50), image(101, 50), TOLERANCE)).toBe(0);
  });
  it('담은 자리만 볼 수 있다', () => {
    const inner = { left: 10, top: 10, width: 20, height: 10 };
    const [before, after] = [image(40, 40), image(40, 40, [10, 30, 20, 8])];
    expect(pixelDifference(before, after, TOLERANCE)).toBeGreaterThan(4);
    expect(pixelDifference(before, after, TOLERANCE, inner)).toBe(0);
  });
});

describe('담은 글자 다시 찾기', () => {
  const find = (html: string, quote: { exact: string; prefix?: string; suffix?: string }) => {
    document.body.innerHTML = html;
    return locateQuote(document.querySelector('#t')!, quote)?.toString() ?? null;
  };
  it('앞뒤 글자가 그대로면 고친 글자를 찾는다', () => {
    expect(find('<p id="t">지금 무료로 시작하기를 누르세요.</p>', { exact: '무료로 시작 하기', prefix: '지금 ', suffix: '를 누르세요.' })).toBe('무료로 시작하기');
  });
  it('문단 전체를 담았으면 지금 문단 전체를 돌려준다', () => {
    expect(find('<p id="t">새 문구</p>', { exact: '옛 문구', prefix: '', suffix: '' })).toBe('새 문구');
  });
  it('앞뒤도 바뀌었으면 하나뿐인 같은 글자만 찾는다', () => {
    expect(find('<p id="t">다른 앞 저장 다른 뒤</p>', { exact: '저장', prefix: '앞 ', suffix: ' 뒤쪽' })).toBe('저장');
    expect(find('<p id="t">저장하고 또 저장</p>', { exact: '저장' })).toBeNull();
  });
  it('글자를 지웠으면 찾지 못한다', () => {
    expect(find('<p id="t">앞뒤</p>', { exact: '가운데', prefix: '앞', suffix: '뒤' })).toBeNull();
  });
  it('selector 에 맞는 요소가 여럿이면 고르지 않는다', () => {
    document.body.innerHTML = '<i class="a"></i><i class="a"></i><b></b>';
    expect(findOnly(document, '.a')).toBeNull();
    expect(findOnly(document, 'b')).not.toBeNull();
    expect(findOnly(document, ':::')).toBeNull();
  });
});

describe('검수할 항목 읽기', () => {
  const item = {
    id: 3, category: '문구', status: '완료', createdAt: '2026-12-14T10:00', updatedAt: '2026-12-14T10:00',
    evidence: {
      uid: 'uid-3', kind: 'text', url: 'http://localhost:3000/pricing', title: '', note: '띄어쓰기', viewportWidth: 1280,
      selector: '#cta', tag: 'button', quote: { exact: '시작 하기', prefix: '무료로 ', suffix: '' }, viewTop: 120,
    },
  } as unknown as Item;
  // 저장할 때처럼 머리말 첫 줄에 uid 를 넣는다(lib/fs.ts writeItem)
  const text = renderItem(item).replace(/^---\n/, '---\nuid: "uid-3"\n');

  it('편집용 원본이 있으면 원본의 자리를 쓴다', () => {
    expect(recaptureTargetOf(text, item)).toMatchObject({ selector: '#cta', tag: 'button', viewTop: 120, quote: { prefix: '무료로 ' } });
  });
  it('원본이 없거나 다른 항목의 것이면 md 에 적힌 자리를 쓴다', () => {
    const fromMd = { url: 'http://localhost:3000/pricing', selector: '#cta', quote: { exact: '시작 하기' } };
    expect(recaptureTargetOf(text, undefined)).toEqual(fromMd);
    expect(recaptureTargetOf(text, { ...item, evidence: { ...item.evidence, uid: 'other' } })).toEqual(fromMd);
    expect(capturedWidthOf(text)).toBe(1280);
  });
  it('다시 처리되면 회차가 달라지고 메모만 고치면 그대로다', () => {
    const done = appendResult(text, '- 원인: 줄바꿈');
    expect(reviewKeyOf(done.replace('띄어쓰기', '띄어쓰기 확인'))).toBe(reviewKeyOf(done));
    expect(reviewKeyOf(appendResult(done, '- 원인: 다른 이유'))).not.toBe(reviewKeyOf(done));
  });
});

describe('고친 코드의 자리', () => {
  const record = (...lines: string[]) => `---\nstatus: 완료\n---\n본문\n\n## 처리 기록\n\n${lines.join('\n')}\n`;
  const main = { branch: 'main', commit: 'a'.repeat(40) };

  it('마지막 처리 기록의 수정 위치를 읽는다', () => {
    const text = record('### 1', '- 수정 위치: old · 1111111 · 메인 워크트리', '### 2 (재처리)', '- 수정 위치: fix/card · 커밋 전 · /w/.claude/worktrees/card');
    expect(fixPlaceOf(text)).toEqual({ branch: 'fix/card', commit: '커밋 전', folder: '/w/.claude/worktrees/card' });
  });

  it('적지 않았거나 고치지 않았으면 없다', () => {
    expect(fixPlaceOf(record('- 원인: x'))).toBeNull();
    expect(fixPlaceOf(record('- 수정 위치: 없음'))).toBeNull();
    expect(fixPlaceOf('- 수정 위치: main · 1 · 메인 워크트리')).toBeNull();
  });

  it('다른 브랜치나 다른 워크트리면 그 자리를 알린다', () => {
    expect(fixElsewhere({ branch: 'main', commit: '1234567', folder: '메인 워크트리' }, main)).toBeNull();
    expect(fixElsewhere({ branch: 'fix/card', commit: '1234567', folder: '메인 워크트리' }, main)).toBe('fix/card');
    expect(fixElsewhere({ branch: 'main', commit: '커밋 전', folder: '/w/wt' }, main)).toBe('main · /w/wt');
    // 연결한 폴더의 git 을 읽지 못하면 폴더만 본다
    expect(fixElsewhere({ branch: 'fix/card', commit: '', folder: '메인 워크트리' }, null)).toBeNull();
    expect(fixElsewhere(null, main)).toBeNull();
  });
});

describe('찍을 주소', () => {
  const card = { branch: 'fix/card', commit: '커밋 전', folder: '/w/app/.claude/worktrees/card' };
  const worktrees = [
    { folder: '/w/app', branch: 'main', main: true, servers: [{ port: 5173, dir: 'apps/web' }, { port: 3000, dir: 'apps/api' }] },
    { folder: '/w/app/.claude/worktrees/card', branch: 'fix/card', main: false, servers: [{ port: 3001, dir: 'apps/api' }, { port: 5174, dir: 'apps/web' }] },
    { folder: '/w/app/.claude/worktrees/off', branch: 'fix/off', main: false, servers: [] },
  ];
  const url = 'http://localhost:5173/orders?x=1#a';

  it('고친 워크트리에서 같은 앱 폴더의 서버 주소로 찍는다', () => {
    expect(shotOrigin(url, card, worktrees)).toEqual({ origin: 'http://localhost:5174', place: 'fix/card · card' });
    expect(withOrigin(url, 'http://localhost:5174')).toBe('http://localhost:5174/orders?x=1#a');
  });

  it('메인 워크트리에서 고쳤거나 정보가 없으면 담은 주소 그대로', () => {
    expect(shotOrigin(url, { branch: 'main', commit: '1', folder: '메인 워크트리' }, worktrees)).toEqual({ origin: 'http://localhost:5173', place: 'main' });
    expect(shotOrigin(url, null, worktrees)).toEqual({ origin: 'http://localhost:5173' });
    expect(shotOrigin(url, card, null)).toEqual({ origin: 'http://localhost:5173' });
    expect(shotOrigin('https://app.example.com/orders', card, worktrees)).toEqual({ origin: 'https://app.example.com' });
  });

  it('고친 워크트리에 켜진 서버가 없으면 찍지 않는다', () => {
    expect(shotOrigin(url, { branch: 'fix/off', commit: '', folder: '/w/app/.claude/worktrees/off/' }, worktrees)).toEqual({ missing: true, place: 'fix/off · off' });
  });

  it('워크트리가 사라졌으면 담은 주소 그대로', () => {
    expect(shotOrigin(url, { branch: 'fix/gone', commit: '', folder: '/w/gone' }, worktrees)).toEqual({ origin: 'http://localhost:5173', place: 'fix/gone · gone' });
  });
});

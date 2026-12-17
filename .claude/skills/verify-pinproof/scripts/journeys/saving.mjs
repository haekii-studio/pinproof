/**
 * 여정: 저장하는 동안의 패널 (docs/features/saving.md)
 * 담기 · 메모 수정 · 옮기기 · 복사 · 삭제가 정상으로 저장되면 "저장 대기" 상자가 한 번도 나타나지 않고, 저장 중인 항목과 카테고리의 버튼만 꺼져 스피너가 돈다.
 * 저장에 실패했거나 패널을 닫아 끝나지 못한 자료는 상자에 남는다.
 * 대역: 항목 md 쓰기를 붙잡거나(hold) 실패시킨다(fail). 나머지는 실제 저장이다.
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/saving.mjs
 */
import { launch, checker } from '../harness.mjs';

const h = await launch({ name: 'saving' });
const c = checker(h.log);
const { app, panel } = h;

/** 패널에 대역과 관찰자를 심는다. 새로고침하면 사라지므로 다시 부른다 */
const instrument = () =>
  panel.evaluate(() => {
    const save = (window.__save = { mode: 'pass', waiting: [], boxes: 0, changes: [] });
    const original = FileSystemFileHandle.prototype.createWritable;
    FileSystemFileHandle.prototype.createWritable = async function (...args) {
      const writable = await original.apply(this, args);
      if (!/^\d+\.md$/.test(this.name) || save.mode === 'pass') return writable;
      if (save.mode === 'fail') {
        await writable.abort();
        throw new DOMException('여정이 일부러 낸 저장 실패', 'QuotaExceededError');
      }
      await new Promise((release) => save.waiting.push(release));
      return writable;
    };
    const boxes = (node) => node.nodeType === 1 && (node.matches('.pending-saves') || node.querySelector('.pending-saves'));
    new MutationObserver((records) => {
      for (const r of records) {
        for (const n of r.addedNodes) if (boxes(n)) save.boxes++;
        if (r.type === 'attributes') save.changes.push(`${r.target.className.split(' ').slice(0, 2).join('.')}:${r.target.disabled ? '꺼짐' : '켜짐'}`);
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] });
  });
const mode = (m) => panel.evaluate((m) => void (window.__save.mode = m), m);
const held = () => panel.waitForFunction(() => window.__save.waiting.length > 0);
const release = () =>
  panel.evaluate(() => {
    window.__save.mode = 'pass';
    for (const go of window.__save.waiting.splice(0)) go();
  });
/** 앞선 확인 뒤로 상자가 나타난 횟수 */
const boxes = () =>
  panel.evaluate(() => {
    const n = window.__save.boxes;
    window.__save.boxes = 0;
    return n;
  });
const noBox = async (label) => {
  const n = await boxes();
  c.check(n === 0, `${label}: 저장 대기 상자가 나타난 횟수 ${n}`);
};

const item = (id) => `.pinproof/items/${String(id).padStart(3, '0')}.md`;
const row = (id) => panel.locator('.cat .ev').filter({ has: panel.locator('.num', { hasText: new RegExp(`^${id}$`) }) });
const cat = (name) => panel.locator('.cat').filter({ has: panel.locator('.cat-name', { hasText: new RegExp(`^${name}$`) }) });
const openRow = async (id) => {
  if ((await row(id).locator('.ev-head').getAttribute('aria-expanded')) !== 'true') await row(id).locator('.ev-head').click();
  await row(id).locator('.ev-body').waitFor();
};
const copyOf = (id) => row(id).locator('.ev-actions button', { hasText: '프롬프트 복사' });
const del = (id) => row(id).locator('.ev-del');
/** 꺼졌고 스피너가 보이는지(나타나는 동안은 기다린다) */
const spinning = async (button) => {
  await button.page().waitForTimeout(350);
  return button.evaluate((b) => {
    const s = getComputedStyle(b, '::after');
    return b.disabled && b.getAttribute('aria-busy') === 'true' && s.content !== 'none' && s.opacity === '1' && s.animationName.includes('spin');
  });
};
const free = (button) => button.evaluate((b) => !b.disabled && !b.hasAttribute('aria-busy') && getComputedStyle(b, '::after').content === 'none');
const settled = () => panel.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 8000 });
const size = (button) => button.evaluate((b) => [b.offsetWidth, b.offsetHeight, b.getBoundingClientRect().left, b.getBoundingClientRect().top].map(Math.round).join('×'));
const capture = async (target, note) => {
  await h.toolbar.element.click();
  await app.click(target);
  await h.confirmPopover(note);
  await app.keyboard.press('Escape');
  await panel.locator('.cat.current .ev', { hasText: note }).waitFor({ timeout: 8000 });
};

try {
  await h.connect();
  await instrument();

  // ---------- 담기(새 항목 저장) ----------
  await capture('#help', '첫째 항목');
  await capture('h1', '둘째 항목');
  await noBox('새 항목 담기');
  await panel.locator('.cat-trigger').click();
  await panel.locator('.cat-menu').getByRole('button', { name: '새 카테고리' }).click();
  await panel.getByLabel('새 카테고리 이름').fill('버그');
  await panel.locator('.cat-menu').getByRole('button', { name: '만들기', exact: true }).click();
  await capture('#to-nodes', '셋째 항목');
  await settled();
  await h.snap('start');

  // ---------- 메모 수정: 빠른 저장 ----------
  await openRow(1);
  const note = row(1).locator('.ev-note');
  const before = { item: await size(copyOf(1)), cat: await size(cat('카테고리 없음').locator('.cat-copy')), move: await size(row(1).locator('.move-go')), del: await size(del(1)) };
  const busy = { item: copyOf(1), cat: cat('카테고리 없음').locator('.cat-copy'), move: row(1).locator('.move-go'), del: del(1) };
  await boxes();
  await note.click();
  await note.evaluate((t) => t.setSelectionRange(2, 2));
  await panel.keyboard.type('가');
  c.check((await busy.item.isDisabled()) && (await busy.cat.isDisabled()), '첫 글자를 친 직후(파일 쓰기 전) 항목과 카테고리의 [프롬프트 복사] 가 꺼짐');
  await panel.keyboard.type('나다', { delay: 80 });
  c.check((await note.inputValue()) === '첫째가나다 항목', `가운데에 이어서 입력: ${await note.inputValue()}`);
  c.check((await note.evaluate((t) => t.selectionStart === 5 && document.activeElement === t)), '저장 중에도 입력 위치와 포커스 유지');
  c.check((await h.waitOpfs(item(1), (t) => t.includes('첫째가나다 항목'))) !== null, '메모가 파일에 저장됨');
  await settled();
  c.check((await note.evaluate((t) => t.selectionStart === 5 && document.activeElement === t)), '저장이 끝나도 입력 위치와 포커스 유지');
  await noBox('메모 수정(빠른 저장)');

  // ---------- 메모 수정: 쓰기를 5초 넘게 붙잡아 주기 갱신과 겹치게 하고, 그동안 이어서 입력 ----------
  await mode('hold');
  await panel.keyboard.type('라');
  for (const [name, b] of Object.entries(busy)) c.check(await spinning(b), `입력 중 ${name} 버튼이 꺼지고 스피너가 돎`);
  c.check(await row(1).locator('.move-to').isDisabled(), '입력 중 옮길 카테고리 선택 꺼짐');
  c.check(await note.isEnabled(), '메모 칸은 켜져 있음');
  for (const [name, b] of Object.entries(busy)) c.check((await size(b)) === before[name], `${name} 버튼 크기와 자리 그대로: ${before[name]} → ${await size(b)}`);
  await held();
  for (const colorScheme of ['light', 'dark']) {
    await panel.emulateMedia({ colorScheme });
    await panel.waitForTimeout(300);
    await h.snap(`saving-${colorScheme}`);
  }
  await panel.emulateMedia({ reducedMotion: 'reduce' });
  const still = await busy.item.evaluate((b) => [getComputedStyle(b, '::after').animationName, getComputedStyle(b, '::after').content]);
  c.check(still[0] === 'none' && still[1].includes('···'), `움직임 줄이기에서는 돌지 않는 표시: ${still.join(' ')}`);
  await h.snap('saving-reduced-motion');
  await panel.emulateMedia({ reducedMotion: null, colorScheme: null });

  c.check((await free(del(2))) && (await free(cat('버그').locator('.cat-copy'))) && (await free(del(3))), '저장과 관계없는 항목과 카테고리의 버튼은 켜져 있음');
  await openRow(2);
  c.check((await free(copyOf(2))) && (await free(row(2).locator('.move-go'))), '같은 카테고리의 다른 항목은 [프롬프트 복사] 와 [이동] 이 켜져 있음');
  await openRow(1);
  await note.click();
  await note.press('End');
  await panel.keyboard.type(' 이어서', { delay: 30 });
  await release(); // 앞선 저장이 끝나도 새 입력의 저장이 남아 있다
  await panel.waitForTimeout(150);
  c.check(await busy.item.isDisabled(), '앞선 저장이 끝나도 이어서 쓴 메모가 남아 있으면 계속 꺼짐');
  await mode('hold');
  await held();
  await panel.waitForTimeout(5500);
  c.check(await spinning(busy.item), '5초 주기 갱신을 지나도 저장이 끝날 때까지 꺼짐');
  await release();
  c.check((await h.waitOpfs(item(1), (t) => t.includes('첫째가나다라 항목 이어서'))) !== null, '이어서 쓴 메모까지 파일에 저장됨');
  await settled();
  for (const [name, b] of Object.entries(busy)) c.check(await free(b), `저장이 끝나면 ${name} 버튼이 다시 켜짐`);
  c.check(await row(1).locator('.move-to').isEnabled(), '저장이 끝나면 옮길 카테고리 선택이 다시 켜짐');
  await noBox('메모 수정(느린 저장 · 이어 쓰기 · 주기 갱신)');

  // ---------- 복사(넘긴 시각 저장) ----------
  await panel.evaluate(() => void (window.__save.changes = []));
  await busy.item.click();
  c.check((await h.waitOpfs(item(1), (t) => /^sent: \d{4}-/m.test(t))) !== null, '복사하면 넘긴 시각이 파일에 남음');
  await row(1).locator('.tag.sent').waitFor();
  const flicker = await panel.evaluate(() => window.__save.changes);
  c.check(flicker.length === 0, `복사 직후 버튼이 깜빡이지 않음${flicker.length ? `: ${flicker.join(' ')}` : ''}`);
  await noBox('프롬프트 복사');

  // ---------- 옮기기 ----------
  await row(1).locator('.move-to').selectOption('버그');
  await mode('hold');
  await row(1).locator('.move-go').click();
  await held();
  c.check((await spinning(cat('카테고리 없음').locator('.cat-copy'))) && (await spinning(cat('버그').locator('.cat-copy'))), '옮기는 동안 원래 카테고리와 옮길 카테고리의 복사가 꺼짐');
  await release();
  await cat('버그').locator('.ev', { hasText: '이어서' }).waitFor();
  await settled();
  c.check((await h.readOpfs(item(1)))?.includes('category: "버그"'), '옮긴 카테고리가 파일에 저장됨');
  await openRow(1);
  await row(1).locator('.move-to').selectOption('카테고리 없음');
  await row(1).locator('.move-go').click();
  await cat('카테고리 없음').locator('.ev', { hasText: '이어서' }).waitFor();
  await settled();
  await noBox('카테고리 옮기기');

  // ---------- 담는 중인 카테고리(채운 버튼)의 저장 중 모습 ----------
  await openRow(3);
  const primary = cat('버그').locator('.cat-copy');
  const primarySize = await size(primary);
  await mode('hold');
  await row(3).locator('.ev-note').fill('담는 중인 카테고리의 메모');
  await held();
  c.check((await spinning(primary)) && (await size(primary)) === primarySize, '담는 중인 카테고리의 [프롬프트 복사] 도 크기 그대로 스피너가 돎');
  for (const colorScheme of ['light', 'dark']) {
    await panel.emulateMedia({ colorScheme });
    await panel.waitForTimeout(300);
    await h.snap(`saving-current-${colorScheme}`);
  }
  await panel.emulateMedia({ colorScheme: null });
  await release();
  await settled();
  await noBox('담는 중인 카테고리의 메모 수정');

  // ---------- 메모를 고치고 파일에 쓰기 전에 그 카테고리의 이름 바꾸기 ----------
  await openRow(3);
  await panel.locator('.cat-trigger').click();
  await row(3).locator('.ev-note').fill('이름 바꾸기 직전 메모');
  if ((await panel.locator('.cat-trigger').getAttribute('aria-expanded')) !== 'true') await panel.locator('.cat-trigger').click();
  await panel.getByRole('button', { name: '"버그" 이름 바꾸기' }).click();
  await panel.getByLabel('바꿀 이름').fill('UI 버그');
  c.check((await panel.evaluate(() => window.__save.waiting.length)) === 0 && (await del(3).isDisabled()) && !(await h.readOpfs(item(3))).includes('이름 바꾸기 직전 메모'), '메모가 아직 파일에 쓰이지 않은 때에 이름을 바꿈');
  await panel.locator('.cat-menu').getByRole('button', { name: '바꾸기', exact: true }).click();
  c.check((await h.waitOpfs(item(3), (t) => t.includes('이름 바꾸기 직전 메모') && t.includes('category: "UI 버그"'))) !== null, '메모와 바꾼 카테고리 이름이 함께 저장됨');
  await settled();
  await noBox('저장 중 카테고리 이름 바꾸기');

  // ---------- 앱 탭의 편집 팝오버 ----------
  await app.locator('pinproof-overlay .pin', { hasText: '2' }).click();
  await h.popover.waitFor();
  await h.popover.locator('textarea').fill('팝오버에서 고침');
  await mode('hold');
  await h.popover.locator('textarea').press('Enter');
  await held();
  c.check(await del(2).isDisabled(), '앱 탭에서 고친 항목도 패널에서 꺼짐');
  await release();
  c.check((await h.waitOpfs(item(2), (t) => t.includes('팝오버에서 고침'))) !== null, '앱 탭에서 고친 메모가 파일에 저장됨');
  await settled();
  await noBox('앱 탭의 편집 팝오버');

  // ---------- 저장 실패: 상자에 남고, 다시 고쳐도 성공할 때까지 남는다 ----------
  await openRow(1);
  await mode('fail');
  await row(1).locator('.ev-note').fill('실패할 메모');
  const failed = panel.locator('.pending-save', { hasText: '실패할 메모' });
  await failed.waitFor({ timeout: 5000 });
  c.check((await failed.locator('[role="alert"]').textContent()).includes('일부러 낸 저장 실패'), '저장에 실패하면 상자에 이유가 보임');
  c.check(await failed.getByRole('button', { name: '저장 다시 시도', exact: true }).isEnabled(), '[저장 다시 시도] 를 누를 수 있음');
  await settled();
  c.check((await free(copyOf(1))) && (await free(cat('카테고리 없음').locator('.cat-copy'))) && (await free(del(1))), '저장에 실패하면 관련 버튼의 스피너가 사라짐');
  await h.snap('save-failed');
  await boxes();
  await row(1).locator('.ev-note').fill('실패한 뒤 고친 메모');
  await panel.locator('.pending-save', { hasText: '실패한 뒤 고친 메모' }).waitFor();
  await panel.waitForTimeout(1000);
  c.check((await panel.locator('.pending-save').count()) === 1 && (await boxes()) === 0, '실패한 항목을 다시 고치는 동안 상자가 사라졌다 나타나지 않음');
  await settled();
  await mode('pass');
  await panel.getByRole('button', { name: '저장 다시 시도', exact: true }).click();
  await panel.locator('.pending-saves').waitFor({ state: 'detached' });
  c.check((await h.readOpfs(item(1)))?.includes('실패한 뒤 고친 메모'), '다시 시도하면 마지막 메모가 파일에 저장되고 상자가 사라짐');
  await settled();

  // ---------- 고친 직후 삭제 ----------
  await boxes();
  await app.locator('pinproof-overlay .pin', { hasText: '2' }).click();
  await h.popover.waitFor();
  await h.popover.locator('textarea').fill('지울 메모');
  await h.popover.locator('textarea').press('Enter');
  await h.popover.waitFor({ state: 'detached' });
  await app.locator('pinproof-overlay .pin', { hasText: '2' }).click();
  await h.popover.waitFor();
  await h.popover.getByRole('button', { name: '삭제' }).click();
  await row(2).waitFor({ state: 'detached' });
  await settled();
  c.check((await h.readOpfs(item(2))) === null, '고친 직후 지운 항목의 파일이 다시 생기지 않음');
  await noBox('고친 직후 삭제');

  // ---------- 저장이 끝나기 전에 패널을 닫았다 열기 ----------
  await openRow(1);
  await row(1).locator('.ev-note').fill('닫기 직전 메모');
  await panel.waitForTimeout(200); // 파일에 쓰기(600ms) 전
  c.check((await panel.locator('.pending-saves').count()) === 0, '닫기 전에는 상자가 없음');
  await panel.reload();
  const left = panel.locator('.pending-save', { hasText: '닫기 직전 메모' });
  await left.waitFor({ timeout: 8000 });
  c.check(!(await h.readOpfs(item(1))).includes('닫기 직전 메모'), '다시 열었을 때 파일에는 아직 없고 상자에 남아 있음');
  await h.snap('reopened');
  await left.getByRole('button', { name: '저장 다시 시도', exact: true }).click();
  await left.waitFor({ state: 'detached' });
  c.check((await h.readOpfs(item(1))).includes('닫기 직전 메모'), '상자에서 다시 시도하면 파일에 저장됨');
  await settled();

  // ---------- 새 항목 저장 실패: 다시 열어도 남고, 다시 시도하면 파일이 생긴다 ----------
  await instrument();
  await mode('fail');
  await h.toolbar.element.click();
  await app.click('[data-testid="summary-total"]');
  await h.confirmPopover('담지 못한 항목');
  await app.keyboard.press('Escape');
  const lost = panel.locator('.pending-save', { hasText: '담지 못한 항목' });
  await lost.waitFor({ timeout: 8000 });
  c.check((await lost.locator('[role="alert"]').textContent()).includes('일부러 낸 저장 실패'), '새 항목 저장에 실패하면 상자에 이유가 보임');
  await settled();
  const lostId = Number((await lost.locator('strong').textContent()).match(/#(\d+)/)[1]);
  await panel.reload();
  await lost.waitFor({ timeout: 8000 });
  await lost.getByRole('button', { name: '저장 다시 시도', exact: true }).click();
  await lost.waitFor({ state: 'detached' });
  c.check((await h.readOpfs(item(lostId)))?.includes('담지 못한 항목'), `패널을 다시 열어 시도하면 #${lostId} 파일이 생김`);
  await settled();
  await h.snap('end');
} catch (e) {
  c.fail(`예외: ${e.message}`);
  await h.snap('error').catch(() => {});
} finally {
  await h.close();
}
h.log(c.failures ? `${c.failures}개 실패` : '모두 통과');
process.exitCode = c.failures ? 1 : 0;

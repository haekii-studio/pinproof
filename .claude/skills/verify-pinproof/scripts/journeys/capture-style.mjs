/**
 * 적용된 스타일 여정: 담은 항목 md 의 크기 · 스타일 · 부모 배치가 페이지의 실제 값과 같은지, 메모를 고쳐 다시 써도 남는지 본다.
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/capture-style.mjs
 */
import { launch, checker } from '../harness.mjs';

const h = await launch({ name: 'capture-style' });
const c = checker(h.log);
const { app, panel } = h;
const item = (n) => `.pinproof/items/00${n}.md`;
const line = (md, label) => md?.split('\n').find((l) => l.startsWith(`- ${label}: `))?.slice(label.length + 4) ?? '';
/** 페이지에서 직접 읽은 값 */
const real = (selector, props) =>
  app.locator(selector).first().evaluate((el, names) => {
    const css = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const px = (n) => Math.round(n * 10) / 10;
    return { size: `${px(r.width)}×${px(r.height)}px`, css: names.map((p) => `${p}: ${css.getPropertyValue(p)}`) };
  }, props);
const hasAll = (text, parts) => parts.every((p) => text.includes(p));

try {
  await h.connect();
  // 부모가 상자를 만들지 않는 경우와 hover 색을 함께 본다
  await app.evaluate(() => {
    const box = document.createElement('div');
    box.innerHTML = '<style>#hover-me:hover { background: rgb(1, 2, 3); }</style><section style="display:grid;grid-template-columns:200px 100px;gap:6px 10px"><div style="display:contents"><button id="hover-me">감싼 버튼</button></div></section>';
    document.body.append(box);
  });

  const card = '.x9z8y7w';
  await h.toolbar.element.click();
  await app.hover(card, { position: { x: 4, y: 4 } });
  await app.click(card, { position: { x: 4, y: 4 } });
  await h.confirmPopover('카드 간격');
  const first = await h.waitOpfs(item(1), (t) => t.includes('카드 간격'));
  const cardReal = await real(card, ['display', 'padding', 'font-size', 'line-height', 'color', 'border-radius', 'border']);
  h.log(`${line(first, '크기')} / ${line(first, '스타일')} / ${line(first, '부모 배치')}`);
  c.check(line(first, '크기') === cardReal.size, '크기가 화면의 크기와 같음');
  c.check(hasAll(line(first, '스타일'), cardReal.css), '스타일이 getComputedStyle 과 같음');
  c.check(!/margin|background-color|gap/.test(line(first, '스타일')), '기본값과 배치와 무관한 값은 빠짐');
  c.check(line(first, '부모 배치') === '<div> `display: flex; gap: 12px`', '부모는 배치 값만');

  await app.click('#hover-me');
  await h.confirmPopover('감싼 버튼');
  const second = await h.waitOpfs(item(2), (t) => t.includes('감싼 버튼'));
  c.check(line(second, '부모 배치') === '<section> `display: grid; grid-template-columns: 200px 100px; gap: 6px 10px`', 'display: contents 는 건너뛰고 실제로 배치하는 조상을 담음');
  c.check(line(second, '스타일').includes('background-color: rgb(1, 2, 3)'), '마우스를 올린 상태의 값이 남음(문서에 적은 한계)');
  await app.keyboard.press('Escape');

  await h.toolbar.text.click();
  await app.evaluate(() => {
    const text = document.querySelector('#help').firstChild;
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, 20);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    document.querySelector('#help').dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 60, clientY: 200 }));
  });
  await h.confirmPopover('글자색');
  const third = await h.waitOpfs(item(3), (t) => t.includes('글자색'));
  c.check(hasAll(line(third, '스타일'), (await real('#help', ['margin', 'color'])).css), '텍스트 담기도 감싸는 요소의 스타일을 담음');
  await app.keyboard.press('Escape');

  await h.toolbar.region.click();
  await app.mouse.move(20, 60);
  await app.mouse.down();
  await app.mouse.move(400, 200, { steps: 5 });
  await app.mouse.up();
  await h.confirmPopover('영역');
  const fourth = await h.waitOpfs(item(4), (t) => t.includes('영역'));
  c.check(!!fourth && !line(fourth, '스타일'), '영역에는 스타일 줄이 없음');
  await app.keyboard.press('Escape');

  const row = panel.locator('.ev').filter({ hasText: '카드 간격' });
  if (!(await row.locator('.ev-note').isVisible())) await row.locator('.memo').click();
  await row.locator('.ev-note').fill('카드 간격 고침');
  const edited = await h.waitOpfs(item(1), (t) => t.includes('카드 간격 고침'));
  c.check(!!edited && line(edited, '스타일') === line(first, '스타일') && line(edited, '부모 배치') === line(first, '부모 배치'), '메모를 고쳐 다시 써도 스타일이 남음');
  await h.snap('end');
} catch (e) {
  c.fail(`예외: ${e.stack}`);
  await h.snap('error').catch(() => {});
} finally {
  await h.close();
}
h.log(c.failures ? `${c.failures}개 실패` : '모두 통과');
process.exitCode = c.failures ? 1 : 0;

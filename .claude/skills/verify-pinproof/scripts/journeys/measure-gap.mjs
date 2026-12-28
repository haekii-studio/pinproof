/**
 * 간격 재기 여정: 요소를 가리키면 이웃 · 부모까지의 px 가 보이고, 메모에 넣어 담으면 md 에 남는지 본다.
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/measure-gap.mjs
 */
import { checker, launch } from '../harness.mjs';

const h = await launch({ name: 'measure-gap' });
const c = checker(h.log);
const { app } = h;
const lines = () => app.locator('pinproof-overlay .gap').evaluateAll((els) => Object.fromEntries(els.map((e) => [e.dataset.side, e.textContent])));
const point = async (id, want) => {
  await app.hover(`#${id}`);
  await app.waitForTimeout(150);
  const got = await lines();
  h.log(`${id} ${JSON.stringify(got)}`);
  c.check(JSON.stringify(got) === JSON.stringify(want), `${id}: 화면의 간격이 ${JSON.stringify(want)}`);
};

try {
  await h.connect();
  await app.evaluate(() => {
    document.body.innerHTML = `<style>*{box-sizing:border-box}body{margin:0}
      #p{position:absolute;left:100px;top:80px;width:500px;height:200px;border:3px solid #999;padding:20px 30px}
      #a,#b{position:absolute;width:100px;height:60px;background:#dde} #a{left:30px;top:20px} #b{left:154px;top:20px}
      #i{position:absolute;left:30px;top:120px;display:flex;gap:7px;padding:5px;font:14px/20px monospace;margin:0} #dot{width:20px;height:20px;background:#99a}</style>
      <div id="p"><div id="a"></div><div style="display:contents"><div id="b"></div></div><div id="i"><span id="dot"></span>글자</div></div>`;
  });
  await h.toolbar.element.click();
  await point('a', { top: '20', right: '24', bottom: '40', left: '30' });
  await h.snap('lines');
  const covered = await app.locator('pinproof-overlay').evaluate((host) => {
    const l = host.shadowRoot.querySelector('.label').getBoundingClientRect();
    return [...host.shadowRoot.querySelectorAll('.gap span')].some((n) => {
      const r = n.getBoundingClientRect();
      return r.left < l.right && r.right > l.left && r.top < l.bottom && r.bottom > l.top;
    });
  });
  c.check(!covered, '이름표가 간격 숫자를 가리지 않음');
  await point('b', { top: '20', right: '240', bottom: '114', left: '24' });
  await point('dot', { top: '5', right: '7', bottom: '5', left: '5' });

  await app.click('#a');
  await h.popover.waitFor();
  c.check(Object.keys(await lines()).length === 0, '팝오버가 뜨면 선은 거둠');
  const buttons = h.popover.locator('.p-gap');
  c.check((await buttons.allInnerTexts()).join() === '위 20,오른쪽 24,아래 40,왼쪽 30', '팝오버에 잰 값이 보임');
  await h.popover.locator('textarea').fill('카드 사이');
  await buttons.nth(1).click();
  await app.keyboard.type('16px');
  await h.snap('popover');
  c.check((await h.popover.locator('textarea').inputValue()) === '카드 사이 오른쪽 간격 24px 기대: 16px', '누르면 메모에 들어가고 기대값을 바로 이어 씀');
  await app.keyboard.press('Enter');
  const md = await h.waitOpfs('.pinproof/items/001.md', (t) => t.includes('기대: 16px'));
  const line = md?.split('\n').find((l) => l.startsWith('- 간격: '));
  h.log(line);
  c.check(line === '- 간격: `위 20px 부모; 오른쪽 24px <div>; 아래 40px <div>; 왼쪽 30px 부모`', 'md 에 상대와 함께 남음');
  await app.keyboard.press('Escape');
  c.check((await app.locator('pinproof-overlay .gap').count()) === 0, '모드를 끝내면 선이 없음');
} catch (e) {
  c.fail(`예외: ${e.stack}`);
  await h.snap('error').catch(() => {});
} finally {
  await h.close();
}
h.log(c.failures ? `${c.failures}개 실패` : '모두 통과');
process.exitCode = c.failures ? 1 : 0;

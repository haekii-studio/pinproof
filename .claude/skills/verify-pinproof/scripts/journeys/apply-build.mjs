/**
 * 업데이트 여정: 폴더에 새 빌드가 있거나 처리 절차가 옛 버전이면 패널에 [업데이트] 하나가 뜨고, 누르면 확장프로그램이 그 빌드로 다시 켜지는지 본다.
 * 빌드하는 중 · 쓰다 만 메모 · 끝나지 않은 저장이 있을 때는 켜지지 않고, 켠 뒤에는 폴더 연결과 항목이 남고 개발 화면 탭이 새로고침된다.
 * 다시 켠 뒤 패널을 열면 처리 절차까지 최신이 된다. 직접 고친 처리 절차는 물어보고 바꾼다.
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/apply-build.mjs
 */
import fs from 'node:fs';
import { checker, launch } from '../harness.mjs';

const h = await launch({ name: 'apply-build' });
const c = checker(h.log);
const { app, ctx, extId } = h;
let panel = h.panel;
const apply = () => panel.getByRole('button', { name: '업데이트', exact: true });
const shown = (ms = 8000) => apply().waitFor({ timeout: ms }).then(() => true, () => false);
const gone = (ms = 8000) => apply().waitFor({ state: 'detached', timeout: ms }).then(() => true, () => false);
const blocked = () => panel.locator('.version-blocked').textContent({ timeout: 3000 }).catch(() => null);
/** 패널이 실행 중인 빌드가 폴더의 빌드와 같은지는 버튼이 없는 것으로, 어느 빌드인지는 build.json 으로 본다 */
const diskBuild = () => panel.evaluate(async () => (await (await fetch('/build.json', { cache: 'no-store' })).json()).id);
const until = async (fn, ms = 10000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 150))) if (await fn().catch(() => false)) return true;
  return false;
};

try {
  await h.enableDevMode();
  await h.connect();
  await h.toolbar.element.click();
  await app.locator('h1').first().click();
  await h.confirmPopover('적용 전에 담은 메모');
  c.check((await h.waitOpfs('.pinproof/items/001.md', (t) => t.includes('적용 전에 담은 메모'))) !== null, '적용 전: 항목 저장됨');
  const first = await diskBuild();
  c.check((await apply().count()) === 0, '같은 빌드면 버튼이 없음');
  await h.snap('same-build');

  // 처리 절차만 옛 버전: 같은 버튼이 뜨고, 써 준 그대로면 묻지 않고 바꾼다
  const WORKFLOW = '.pinproof/WORKFLOW.md';
  const latest = await h.readOpfs(WORKFLOW);
  const old = fs.readFileSync(new URL('../../../../../apps/extension/tests/fixtures/workflow-v5.md', import.meta.url), 'utf8');
  const asked = () => h.dialogs.messages.length;
  const before = asked();
  await h.writeOpfs(WORKFLOW, old);
  c.check((await shown()) && (await apply().count()) === 1, '처리 절차만 옛 버전이어도 [업데이트] 하나가 뜸');
  await h.snap('old-workflow');
  await apply().click();
  c.check((await h.waitOpfs(WORKFLOW, (t) => t === latest)) !== null && (await gone()) && asked() === before && !panel.isClosed(), '누르면 묻지 않고 최신이 되고 버튼이 사라짐');
  await h.snap('workflow-updated');
  // 직접 고친 처리 절차: 취소하면 그대로, 수락하면 바꾼다
  const edited = `${old}\n- 우리 팀 규칙\n`;
  await h.writeOpfs(WORKFLOW, edited);
  await shown();
  h.dialogs.answer = false;
  await apply().click();
  c.check((await until(async () => asked() === before + 1)) && (await h.readOpfs(WORKFLOW)) === edited, '직접 고친 처리 절차는 물어보고, 취소하면 그대로 둠');
  h.dialogs.answer = true;
  await apply().click();
  c.check((await h.waitOpfs(WORKFLOW, (t) => t === latest)) !== null && asked() === before + 2 && (await gone()), '수락하면 바꿈');

  await h.rebuild();
  c.check((await diskBuild()) !== first, '커밋이 같아도 다시 빌드하면 값이 달라짐');
  c.check(await shown(), '새 빌드가 생기면 [업데이트] 가 뜸');
  await h.snap('new-build');
  // 맨 아래 줄이 가장 붐빌 때(대역: 러너를 설치했을 때의 [에이전트 연결] 을 넣는다)에도 버튼 글자가 꺾이지 않는지
  const wrapped = [];
  await panel.evaluate(() => document.querySelector('.end-actions').insertAdjacentHTML('beforeend', '<button id="stand-in" class="btn ghost runner-link">에이전트 연결</button>'));
  for (const width of [300, 320, 360, 400]) {
    await panel.setViewportSize({ width, height: 900 });
    const bad = await panel.evaluate(() => {
      const tall = [...document.querySelectorAll('.panel-end button')].filter((b) => {
        const range = document.createRange();
        range.selectNodeContents(b);
        return range.getBoundingClientRect().height > 20;
      });
      return [...tall.map((b) => b.textContent.trim()), ...(document.documentElement.scrollWidth > innerWidth ? ['가로 넘침'] : [])];
    });
    if (bad.length) wrapped.push(`${width}px ${bad.join(' · ')}`);
    if (width === 320) await h.snap('narrow-foot');
  }
  await panel.evaluate(() => document.querySelector('#stand-in').remove());
  c.check(wrapped.length === 0, `버튼이 함께 나와도 글자가 한 줄임${wrapped.length ? `: ${wrapped.join(', ')}` : ''}`);

  // 앱 쪽이 새로고침됐는지, 막혔을 때 다시 켜지지 않았는지 보는 표시
  await app.evaluate(() => (window.__before = true));
  const untouched = () => app.evaluate(() => window.__before === true);

  // 쓰다 만 메모: 새로 담는 팝오버
  await app.keyboard.press('Escape');
  await h.toolbar.element.click();
  await app.locator('#help').click({ position: { x: 4, y: 4 } });
  await h.popover.waitFor();
  await h.popover.locator('textarea').fill('쓰다 만 메모');
  await apply().click();
  c.check((await blocked())?.includes('작성 중인 메모') === true, '팝오버에 쓰다 만 메모가 있으면 이유를 보여줌');
  await h.snap('blocked-draft');
  c.check(!panel.isClosed() && (await untouched()) && (await h.popover.locator('textarea').inputValue()) === '쓰다 만 메모', '다시 켜지 않고 메모가 그대로임');
  await h.popover.locator('textarea').press('Escape');
  await h.popover.waitFor({ state: 'detached' });

  // 끝나지 않은 저장(대역: 파일 쓰기를 실패시킨다)
  await panel.evaluate(() => {
    const real = FileSystemFileHandle.prototype.createWritable;
    window.__restore = () => (FileSystemFileHandle.prototype.createWritable = real);
    FileSystemFileHandle.prototype.createWritable = async function (...a) {
      if (this.name.endsWith('.md')) throw new Error('대역: 쓰기 실패');
      return real.apply(this, a);
    };
  });
  const note = panel.locator('.ev-note').first();
  if (!(await note.isVisible().catch(() => false))) await h.rows().first().click();
  await note.fill('고친 메모');
  await panel.locator('.pending-save').waitFor({ timeout: 8000 });
  await apply().click();
  c.check((await blocked())?.includes('저장이 끝나지 않은') === true, '저장 대기 항목이 있으면 이유를 보여줌');
  await h.snap('blocked-saving');
  c.check(!panel.isClosed() && (await untouched()), '다시 켜지 않음');
  await panel.evaluate(() => window.__restore());
  await panel.getByRole('button', { name: '저장 다시 시도' }).click();
  await panel.locator('.pending-saves').waitFor({ state: 'detached' });
  c.check((await h.waitOpfs('.pinproof/items/001.md', (t) => t.includes('고친 메모'))) !== null, '다시 저장하면 파일에 남음');

  // 버튼이 떠 있는 사이 다시 빌드가 시작됨
  await h.rebuild({ finish: false });
  if (await apply().count()) await apply().click().catch(() => {});
  c.check((await gone()) && !panel.isClosed() && (await untouched()), '빌드하는 중에는 누르더라도 켜지 않고 버튼이 사라짐');
  await h.rebuild();
  c.check(await shown(), '빌드가 끝나면 다시 뜸');

  // 적용. 처리 절차도 옛 버전이면 한 번 누른 것으로 둘 다 바뀌어야 한다
  await h.writeOpfs(WORKFLOW, old);
  await apply().click().catch(() => {});
  // 팝업 창으로 연 패널은 창의 하나뿐인 탭이라 닫히는 대신 새 탭 화면이 된다
  c.check(await until(async () => panel.isClosed() || !panel.url().startsWith('chrome-extension://')), '누르면 패널이 사라짐(확장프로그램이 다시 켜짐)');
  c.check(await until(async () => !(await untouched())), '열어 둔 개발 화면 탭이 새로고침됨');

  // 다시 연 패널. 확장 ID 와 저장소가 같으므로 폴더 연결과 항목이 남아 있어야 한다
  const sw = await (async () => {
    for (let i = 0; i < 50; i++) {
      for (const w of ctx.serviceWorkers()) {
        const id = await w.evaluate(async (b) => (await chrome.tabs.query({ url: `${b}/*` }))[0]?.id, h.base).catch(() => null);
        if (id != null) return id;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    return null;
  })();
  panel = await ctx.newPage();
  await panel.setViewportSize({ width: 400, height: 900 });
  await panel.goto(`chrome-extension://${extId}/sidepanel.html?tab=${sw}&opfs=1`);
  await panel.locator('.cat.current .ev').first().waitFor({ timeout: 10000 });
  c.check((await panel.locator('.cat.current .ev').count()) === 1 && (await panel.getByRole('button', { name: '프로젝트 폴더 연결' }).count()) === 0, '다시 열면 폴더 연결과 항목이 그대로임');
  const reopenedWorkflow = () => panel.evaluate(async () => (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('.pinproof')).getFileHandle('WORKFLOW.md')).getFile()).text());
  c.check(await until(async () => (await reopenedWorkflow()) === latest), '다시 열면 더 누르지 않아도 처리 절차까지 최신임');
  await panel.waitForTimeout(6000); // 확인 주기(5초)를 한 번 넘긴다
  c.check((await apply().count()) === 0, '둘 다 최신이라 버튼이 사라짐');
  c.check((await panel.evaluate(() => chrome.storage.local.get('pinproof.updateWorkflow')))['pinproof.updateWorkflow'] === undefined, '처리 절차 업데이트 표시가 남지 않음');
  c.check((await panel.evaluate(() => chrome.storage.local.get('pinproof.buildApplied')))['pinproof.buildApplied'] === undefined, '적용 표시가 남지 않음');
  await panel.screenshot({ path: `${h.evidence}/applied-panel.png` });

  // 새로고침된 앱 탭이 새 확장과 이어져 담기까지 되는지
  await app.bringToFront();
  await h.toolbar.element.click();
  await app.locator('#help').click({ position: { x: 4, y: 4 } });
  await h.confirmPopover('적용한 뒤 담은 메모');
  const stored = () =>
    panel.evaluate(async () => {
      const items = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('.pinproof')).getDirectoryHandle('items');
      return (await (await (await items.getFileHandle('002.md')).getFile()).text()).includes('적용한 뒤 담은 메모');
    });
  c.check(await until(stored), '적용한 뒤 바로 담을 수 있음');

  // 실제 사이드 패널에서 누른 뒤, 확장 아이콘으로 다시 연다
  await panel.close();
  await h.rebuild();
  // 서비스 워커는 쉬면 멈췄다가 다시 뜬다. 그 뒤에도 옛 빌드로 답해야 버튼이 뜬다
  await h.stopWorker();
  const button = `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '업데이트')`;
  let applied = false;
  let tabReloaded = false;
  const opened = await h.pressIcon({
    inPanel: async (run, isOpen) => {
      c.check(await until(() => run(`!!${button}`)), '빌드한 뒤에 연 실제 사이드 패널에도 버튼이 뜸');
      await app.evaluate(() => (window.__before = true));
      await run(`${button}.click()`).catch(() => {});
      applied = await until(async () => !(await isOpen()));
      tabReloaded = await until(async () => !(await untouched()));
    },
  });
  c.check(opened && applied, '실제 사이드 패널에서 누르면 패널이 닫힘');
  c.check(tabReloaded, '실제 사이드 패널에서 눌러도 개발 화면 탭이 새로고침됨');
  c.check(await h.pressIcon({ inPanel: async (run) => c.check(await until(() => run(`!!document.querySelector('.version') && !${button}`)), '새 빌드로 열림') }), '적용한 뒤 확장 아이콘을 누르면 사이드 패널이 다시 열림');
} catch (e) {
  c.fail(`예외: ${e.stack}`);
  if (!panel.isClosed()) await panel.screenshot({ path: `${h.evidence}/error-panel.png` }).catch(() => {});
  await app.screenshot({ path: `${h.evidence}/error-app.png` }).catch(() => {});
} finally {
  await h.close();
}
h.log(c.failures ? `${c.failures}개 실패` : '모두 통과');
process.exitCode = c.failures ? 1 : 0;

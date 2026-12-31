/**
 * 폴더 권한 유지 여정: 디스크의 실제 폴더를 연결한 뒤 실제 사이드 패널을 닫았다 열어도 [폴더 다시 연결] 없이 이어지는지 본다.
 * 대역: 폴더 선택 창은 자동화할 수 없어, 폴더를 패널에 끌어다 놓아 얻은 핸들을 연결한 것처럼 저장한다. OPFS 는 권한이 풀리지 않아 쓰지 않는다.
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/keep-folder.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { checker, launch } from '../harness.mjs';

const h = await launch({ name: 'keep-folder' });
const c = checker(h.log);
const { app } = h;
const project = path.join(h.evidence, 'project');
fs.mkdirSync(project);
const until = async (fn, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await fn()) return true;
  return false;
};
const RECONNECT = `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '폴더 다시 연결')`;
const connected = (run) => until(() => run(`!!document.querySelector('.cat.current')`));
const asks = (run) => until(() => run(`!!${RECONNECT}`));
const md = (n) => path.join(project, '.pinproof', 'items', `00${n}.md`);
const pick = async (selector, note) => {
  await h.toolbar.element.click();
  await app.locator(selector).click({ position: { x: 4, y: 4 } });
  await h.confirmPopover(note);
  await app.keyboard.press('Escape');
};

try {
  await h.enableDevMode();
  await h.panel.close(); // 팝업 창 패널은 탭이라, 나중에 닫으면 Chrome 이 권한을 거둔다

  await h.pressIcon({
    inPanel: async (run) => {
      await run(`(() => {
        document.addEventListener('dragover', (e) => e.preventDefault());
        document.addEventListener('drop', async (e) => {
          e.preventDefault();
          const handle = await e.dataTransfer.items[0].getAsFileSystemHandle();
          const open = indexedDB.open('pinproof');
          open.onsuccess = () => {
            const t = open.result.transaction('handles', 'readwrite');
            t.objectStore('handles').put(handle, ${JSON.stringify(h.base)});
            t.oncomplete = () => (window.__stored = true);
          };
        });
      })()`);
      const data = { items: [], files: [project], dragOperationsMask: 1 };
      for (const type of ['dragEnter', 'dragOver', 'drop']) await run.send('Input.dispatchDragEvent', { type, x: 200, y: 300, data });
      c.check(await until(() => run('!!window.__stored')), '디스크의 폴더 핸들을 저장함(폴더 선택 창 대역)');
    },
  });

  await h.pressIcon({
    inPanel: async (run) => {
      c.check(await asks(run), '권한이 없으면 [폴더 다시 연결] 이 나옴');
      await run(`${RECONNECT}.click()`);
      c.check(await connected(run), '누르면 이어짐');
      await until(() => run(`chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] }).then((l) => l.length === 1)`));
    },
  });

  for (const [n, wait, target] of [[1, 0, 'h1'], [2, 10000, '#help']]) {
    await new Promise((r) => setTimeout(r, wait));
    await h.pressIcon({
      inPanel: async (run) => {
        c.check((await connected(run)) && !(await run(`!!${RECONNECT}`)), `닫았다 다시 열어도 이어져 있음 (${n}번째)`);
        await pick(target, `다시 연 뒤 ${n}`);
        c.check(await until(() => fs.existsSync(md(n)) && fs.readFileSync(md(n), 'utf8').includes(`다시 연 뒤 ${n}`)), `누르지 않고 담은 항목이 디스크에 쓰임: 00${n}.md`);
      },
    });
  }

  await h.stopWorker();
  await h.pressIcon({ inPanel: async (run) => c.check((await connected(run)) && !(await run(`!!${RECONNECT}`)), '서비스 워커가 쉬었다 깨어나도 이어져 있음') });

  // 확장프로그램을 다시 켜면 숨은 문서도 꺼진다. 한 번 누르면 다시 이어진다
  await h.rebuild();
  const workflow = path.join(project, '.pinproof', 'WORKFLOW.md');
  fs.copyFileSync(new URL('../../../../../apps/extension/tests/fixtures/workflow-v5.md', import.meta.url), workflow);
  const isOld = () => fs.readFileSync(workflow, 'utf8').startsWith('<!-- pinproof-workflow v5 -->');
  await h.pressIcon({
    inPanel: async (run, isOpen) => {
      const apply = `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '업데이트')`;
      await until(() => run(`!!${apply}`));
      await run(`${apply}.click()`).catch(() => {});
      await until(async () => !(await isOpen()));
    },
  });
  await h.pressIcon({
    inPanel: async (run) => {
      c.check(await asks(run), '[업데이트] 뒤에는 [폴더 다시 연결] 이 나옴');
      await run(`${RECONNECT}.click()`);
      c.check((await connected(run)) && (await until(() => run(`document.querySelectorAll('.cat.current .ev').length === 2`))), '한 번 누르면 항목까지 그대로 이어짐');
      c.check(await until(() => !isOld()), '이어지면 디스크의 처리 절차까지 최신이 됨');
      await until(() => run(`chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] }).then((l) => l.length === 1)`));
    },
  });
  await h.pressIcon({ inPanel: async (run) => c.check((await connected(run)) && !(await run(`!!${RECONNECT}`)), '그 뒤로는 다시 누르지 않아도 됨') });
} catch (e) {
  c.fail(`예외: ${e.stack}`);
  await app.screenshot({ path: `${h.evidence}/error-app.png` }).catch(() => {});
} finally {
  await h.close();
}
h.log(c.failures ? `${c.failures}개 실패` : '모두 통과');
process.exitCode = c.failures ? 1 : 0;

/**
 * 화면 크기 여정: [담을 곳] 줄 오른쪽 끝의 너비 × 높이가 페이지의 뷰포트와 같고, 창 크기 · 새로고침 · 긴 이름에도 맞는지 본다.
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/page-size.mjs
 */
import { checker, launch } from '../harness.mjs';

const h = await launch({ name: 'page-size' });
const c = checker(h.log);
const { app, panel } = h;
const size = panel.locator('.page-size');
const matches = async (label) => {
  const want = await app.evaluate(() => `${innerWidth} × ${innerHeight}`);
  const ok = await size.filter({ hasText: want }).waitFor({ timeout: 5000 }).then(() => true, () => false);
  c.check(ok, `${label}: ${want}`);
};
const layout = () =>
  panel.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const [bar, trigger, text] = [r('.cat-bar'), r('.cat-trigger'), r('.page-size')];
    return { right: Math.abs(bar.right - text.right) < 1, apart: trigger.right <= text.left, oneLine: text.height < 24, fits: document.documentElement.scrollWidth <= innerWidth };
  });

try {
  await h.connect();
  await matches('연결 직후');
  await app.setViewportSize({ width: 768, height: 1024 });
  await matches('창 크기를 바꾼 뒤');
  await app.reload();
  await matches('새로고침한 뒤');
  await h.snap('default');

  await panel.locator('.cat-trigger').click();
  await panel.locator('.cat-menu').getByRole('button', { name: '새 카테고리' }).click();
  await panel.getByLabel('새 카테고리 이름').fill('아주 길어서 한 줄에 다 들어가지 않는 카테고리 이름을 적어 봅니다');
  await panel.locator('.cat-menu').getByRole('button', { name: '만들기', exact: true }).click();
  await panel.setViewportSize({ width: 320, height: 900 });
  const l = await layout();
  c.check(Object.values(l).every(Boolean), `좁은 패널과 긴 이름에서 오른쪽 끝 한 줄: ${JSON.stringify(l)}`);
  await h.snap('long-name');
} catch (e) {
  c.fail(`예외: ${e.message}`);
  await h.snap('error').catch(() => {});
} finally {
  await h.close();
}
h.log(c.failures ? `${c.failures}개 실패` : '모두 통과');
process.exitCode = c.failures ? 1 : 0;

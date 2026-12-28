/**
 * 화면 멈추기 여정: 애니메이션 · transition · Web Animations · 영상을 멈춰 담고, 풀면 멈춘 것만 그 자리에서 이어지는지 본다.
 * 사용: node .claude/skills/verify-pinproof/scripts/journeys/freeze.mjs
 */
import { checker, launch } from '../harness.mjs';

const h = await launch({ name: 'freeze' });
const c = checker(h.log);
const { app, panel } = h;
const MOVING = ['css', 'waapi', 'shadow', 'video'];
const state = () =>
  app.evaluate(() => {
    const x = (el) => Math.round(el.getBoundingClientRect().left * 10) / 10;
    const $ = (id) => document.getElementById(id);
    return { css: x($('css')), waapi: x($('waapi')), shadow: x($('shadow').shadowRoot.firstElementChild), video: !$('video').paused, still: $('still').paused, menu: Number(getComputedStyle($('menu')).opacity) };
  });
const pair = async (wait = 350) => {
  const a = await state();
  await app.waitForTimeout(wait);
  return [a, await state()];
};
const frozen = ([a, b]) => ['css', 'waapi', 'shadow'].every((k) => a[k] === b[k]) && !a.video && !b.video;
const playing = ([a, b]) => ['css', 'waapi', 'shadow'].every((k) => a[k] !== b[k]) && b.video;
const button = h.toolbar.root.locator('[data-act="freeze"]');
const key = async () => {
  for (let i = 0; i < 2; i++) {
    await app.keyboard.press('Control+Alt', { delay: 40 });
    await app.waitForTimeout(80);
  }
};
const pressed = async () => (await button.getAttribute('aria-pressed')) === 'true';

try {
  await h.connect();
  await app.evaluate(async () => {
    document.body.innerHTML = `<style>
      @keyframes go { to { transform: translateX(600px) } }
      .b { width:60px;height:30px;margin:10px;background:#99a }
      #css { animation: go 20s linear infinite } #css.hold { animation-play-state: paused }
      #menu { opacity:0; transition: opacity 1.5s linear; width:160px;height:60px;background:#dde } #trigger { width:160px;height:30px;background:#ccd } #trigger:hover + #menu { opacity:1 }
      </style><div class="b" id="css"></div><div class="b" id="waapi"></div><div id="shadow"></div>
      <div id="trigger">메뉴</div><div id="menu">항목</div><video id="video" muted width="80"></video><video id="still" muted width="80"></video>`;
    const $ = (id) => document.getElementById(id);
    $('waapi').animate([{ transform: 'none' }, { transform: 'translateX(600px)' }], { duration: 20000, iterations: Infinity });
    $('shadow').attachShadow({ mode: 'open' }).innerHTML = '<div style="width:60px;height:30px;background:#777;animation:go 20s linear infinite"></div><style>@keyframes go { to { transform: translateX(600px) } }</style>';
    const canvas = document.createElement('canvas');
    const pen = canvas.getContext('2d');
    setInterval(() => pen.fillRect(Math.random() * 100, 0, 9, 9), 40);
    for (const id of ['video', 'still']) $(id).srcObject = canvas.captureStream(25);
    await $('video').play();
  });
  c.check(playing(await pair()), '멈추기 전에는 모두 움직임');

  await button.click();
  await app.waitForTimeout(100);
  const stop = await pair();
  h.log(JSON.stringify(stop));
  c.check(frozen(stop), `버튼으로 멈춤: ${MOVING.join(' · ')}`);
  c.check((await button.getAttribute('aria-pressed')) === 'true', '버튼이 멈춘 상태를 보임');
  await h.snap('frozen');
  await button.click();
  const [first, later] = await pair();
  c.check(playing([first, later]) && Math.abs(first.css - stop[1].css) < 20, '다시 누르면 멈춘 자리에서 이어짐');
  c.check(later.still, '원래 멈춰 있던 영상은 재생하지 않음');
  c.check(await app.evaluate(async () => {
    const el = document.getElementById('css');
    const x = () => el.getBoundingClientRect().left;
    el.classList.add('hold');
    await new Promise((r) => setTimeout(r, 60));
    const a = x();
    await new Promise((r) => setTimeout(r, 200));
    const b = x();
    el.classList.remove('hold');
    return a === b;
  }), '푼 뒤에도 페이지의 animation-play-state 가 들음');

  await h.toolbar.element.click();
  await app.waitForTimeout(600);
  await app.hover('#trigger');
  await app.waitForTimeout(500);
  await key();
  await app.waitForTimeout(80);
  const half = (await state()).menu;
  await app.hover('#menu');
  await app.waitForTimeout(500);
  const kept = (await state()).menu;
  h.log(`menu ${half} → ${kept}`);
  const own = await app.locator('pinproof-overlay').evaluate((host) => host.shadowRoot.getAnimations().map((x) => x.playbackRate));
  c.check(own.length > 0 && own.every((rate) => rate !== 0), `PINProof 자신의 모션은 멈추지 않음(${own.length}개)`);
  c.check(half > 0.05 && half < 0.95 && Math.abs(half - kept) < 0.05, '열리는 중에 멈춘 메뉴는 마우스가 떠나도 그대로');
  await app.click('#menu');
  await h.confirmPopover('열리는 중');
  c.check((await h.waitOpfs('.pinproof/items/001.md', (t) => t.includes('열리는 중')))?.includes('#menu'), '멈춘 채 담김');
  c.check(frozen(await pair()), '담은 뒤에도 멈춰 있음');
  await app.keyboard.press('Alt+Shift+KeyR');
  c.check(frozen(await pair()), '모드를 바꿔도 멈춰 있음');
  await app.keyboard.press('Escape');
  await app.waitForTimeout(100);
  c.check(playing(await pair()) && (await button.getAttribute('aria-pressed')) === 'false', '모드를 끝내면 다시 재생');

  await key();
  await app.waitForTimeout(100);
  await app.evaluate(() => history.pushState(null, '', '/dashboard?moved=1'));
  await app.waitForTimeout(600);
  c.check(playing(await pair()), '주소가 바뀌면 다시 재생');

  await key();
  await app.waitForTimeout(100);
  c.check(frozen(await pair()), '모드 없이도 멈춤');
  await app.keyboard.press('Alt+Shift+KeyF');
  c.check(!(await pressed()), 'Alt+Shift+F 로도 풀림');
  await h.toolbar.element.click();
  await app.waitForTimeout(600);
  for (let i = 0; i < 2; i++) {
    await app.keyboard.down('Alt');
    await app.mouse.click(700, 300);
    await app.keyboard.up('Alt');
  }
  c.check(!(await pressed()), 'Alt 를 누른 채 페이지를 두 번 눌러도 멈추지 않음');
  for (let i = 0; i < 2; i++) await app.keyboard.press('Alt', { delay: 40 });
  c.check(!(await pressed()), 'Alt 만 두 번 누르면(페이지 조작) 멈추지 않음');
  await app.keyboard.down('Control');
  for (let i = 0; i < 2; i++) await app.keyboard.press('Alt', { delay: 40 });
  await app.keyboard.up('Control');
  await app.waitForTimeout(600);
  c.check(await pressed(), 'Ctrl 을 누른 채 Alt 만 두 번 눌러도 멈춤');
  await key();
  c.check(!(await pressed()), '요소 모드에서 Ctrl+Alt 두 번으로 풀림');
  await app.keyboard.press('Escape');
  await app.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<input id="typing">');
    document.getElementById('typing').focus();
  });
  await key();
  c.check(!(await pressed()), '입력란에서는 멈추지 않음');
  await app.evaluate(() => document.getElementById('typing').remove());
  await key();
  await app.waitForTimeout(100);
  c.check(await pressed(), '다시 Ctrl+Alt 두 번으로 멈춤');
  await panel.close();
  await app.waitForTimeout(400);
  c.check(playing(await pair()), '패널을 닫으면 다시 재생');
} catch (e) {
  c.fail(`예외: ${e.stack}`);
  await h.snap('error').catch(() => {});
} finally {
  await h.close();
}
h.log(c.failures ? `${c.failures}개 실패` : '모두 통과');
process.exitCode = c.failures ? 1 : 0;

// 公開版（または dev）で 各ワールドの 1 面目と 最終面を、320×568 の タッチ（CDP の touchStart / touchMove / touchEnd）だけで クリアする。
//   node scripts/touch-clear.mjs <url> [面,面,…]   既定: 1-1,1-5,2-1,2-5,…,8-1,8-5
// 正解の しかくを、左上の マスから 右下の マスまで なぞって 引く（数字 1 は タップ）。
import { readFileSync } from 'node:fs';
import { launch } from './pw.mjs';
const [url = 'http://localhost:5401', list] = process.argv.slice(2);
const worlds = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8'));
const levels = Object.fromEntries(worlds.flatMap((w) => w.levels.map((l) => [l.id, l])));
const ids = list ? list.split(',') : [1, 2, 3, 4, 5, 6, 7, 8].flatMap((w) => [`${w}-1`, `${w}-5`]);
const b = await launch();
const ctx = await b.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', (e) => errors.push(String(e)));
await pg.goto(`${url}/?mute#/`);
await pg.evaluate(() => { const d = {}; for (let w = 1; w <= 8; w++) for (let l = 1; l <= 5; l++) d[`${w}-${l}`] = { stars: 1 }; localStorage.setItem('shikaku:v1', JSON.stringify(d)); localStorage.removeItem('shikaku:save:v2'); });
const cdp = await ctx.newCDPSession(pg);
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
let pass = 0;
for (const id of ids) {
  const l = levels[id];
  await pg.goto(`${url}/?mute#/play/${id}`);
  await pg.reload();
  await pg.waitForSelector('.board');
  await pg.waitForTimeout(300);
  const g = await pg.evaluate(() => { const bd = document.querySelector('.board'), r = bd.getBoundingClientRect(); return { x: r.left, y: r.top, t: +bd.dataset.t }; });
  const cx = (c) => g.x + (c + 0.5) * g.t;
  const cy = (c) => g.y + (c + 0.5) * g.t;
  const t0 = Date.now();
  for (const r of l.sol) {
    const [x, y, w, h] = r;
    if (w * h === 1) {
      await touch('touchStart', cx(x), cy(y));
      await touch('touchEnd');
    } else {
      const n = 8;
      await touch('touchStart', cx(x), cy(y));
      for (let i = 1; i <= n; i++) await touch('touchMove', cx(x) + ((cx(x + w - 1) - cx(x)) * i) / n, cy(y) + ((cy(y + h - 1) - cy(y)) * i) / n);
      await touch('touchEnd');
    }
    await pg.waitForTimeout(30);
  }
  await pg.waitForSelector('.game-message:not([hidden])', { timeout: 6000 }).catch(() => {});
  const done = await pg.evaluate(() => !document.querySelector('.game-message').hidden);
  const stars = await pg.evaluate(() => document.querySelector('.message-stars')?.textContent ?? '');
  if (done) pass++;
  console.log(`${id} ${l.w}x${l.h} ${done ? 'クリア' : '×未クリア'} ${stars} ${Date.now() - t0}ms`);
}
console.log(`${pass}/${ids.length}`, errors.length ? `pageerror: ${errors.join(' / ')}` : 'pageerror なし');
await b.close();
process.exit(pass === ids.length && !errors.length ? 0 : 1);

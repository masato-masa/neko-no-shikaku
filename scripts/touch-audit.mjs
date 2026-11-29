// 320×568 の タッチで 「しかくを 引く」「しかくを タップで はずす」の 誤爆・不発を 測る（常設の 監査）。
//   node scripts/touch-audit.mjs <url> [面,面,…] [ドラッグ回数]   例: node scripts/touch-audit.mjs http://localhost:5401 1-1,3-3,5-3,7-5 300
// ぶれモデル（仮定。hitori-nyan / neko-miharashi と 同じ）: 狙いの ずれ z0 ~ N(0, σ²)、そのあと AR(1)（ρ=0.8、定常 σ）に ゆれながら 動く。
//   ドラッグ: 正解の しかくの 左上（または ほかの かど）の マスの 中心 → 反対の かどの マスの 中心。離したとき 置かれた しかくが 狙いと 同じか
//     ok = 同じ / wrong = ちがう しかくが 置かれた（誤爆）/ none = 何も 置かれない（不発）
//   タップ: 置いてある しかくの 中の マスを 狙って タップ → 狙った マスの しかくだけが はずれたか
import { launch } from './pw.mjs';
const [url = 'http://localhost:5401', list = '1-1,3-3,5-3,7-5', count = '300'] = process.argv.slice(2);
const SIGMAS = (process.env.SIGMAS ?? '5,7').split(',').map(Number);
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const SAVE = process.env.SAVEKEY ?? 'shikaku:save:v2';
const { readFileSync } = await import('node:fs');
const worlds = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8'));
const levels = Object.fromEntries(worlds.flatMap((w) => w.levels.map((l) => [l.id, l])));

const b = await launch();
const ctx = await b.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const pg = await ctx.newPage();
await pg.goto(`${url}/?mute#/`);
await pg.evaluate(() => { const d = {}; for (let w = 1; w <= 8; w++) for (let l = 1; l <= 5; l++) d[`${w}-${l}`] = { stars: 1 }; localStorage.setItem('shikaku:v1', JSON.stringify(d)); });
const cdp = await ctx.newCDPSession(pg);
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
const RHO = 0.8, K = Math.sqrt(1 - RHO * RHO);
/** 点の 列を 順に なぞる。ぶれは AR(1)。 pts: [[x,y],…]（最初が 押す 位置、最後が 離す 位置）。 */
const stroke = async (pts, sigma, r) => {
  let zx = gauss(r) * sigma, zy = gauss(r) * sigma;
  await touch('touchStart', pts[0][0] + zx, pts[0][1] + zy);
  for (let i = 1; i < pts.length; i++) {
    zx = RHO * zx + K * sigma * gauss(r); zy = RHO * zy + K * sigma * gauss(r);
    await touch('touchMove', pts[i][0] + zx, pts[i][1] + zy);
  }
  await touch('touchEnd', 0, 0);
};
const line = (a, b) => {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(4, Math.ceil(d / 8)); // 指が 毎秒 500px ほどで 動き、60Hz で イベントが 来る ≒ 8px ごと
  const out = [];
  for (let i = 0; i <= n; i++) out.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
  // 離す前に 少し とどまる（同じ 位置の 点を 2 つ）
  out.push(out[out.length - 1], out[out.length - 1]);
  return out;
};
const out = {};
for (const id of list.split(',')) {
  if (out.__last) console.log(JSON.stringify(out[out.__last]));
  const l = levels[id];
  await pg.goto(`${url}/?mute#/play/${id}`);
  await pg.evaluate((k) => localStorage.removeItem(k), SAVE);
  await pg.reload();
  await pg.waitForSelector('.board');
  await pg.waitForTimeout(300);
  const geo = await pg.evaluate(() => { const bd = document.querySelector('.board'), r = bd.getBoundingClientRect(); return { x: r.left, y: r.top, t: +bd.dataset.t }; });
  const { t } = geo;
  const cx = (c) => geo.x + (c + 0.5) * t;
  const cy = (c) => geo.y + (c + 0.5) * t;
  const placedNow = () => pg.evaluate((tt) => [...document.querySelectorAll('[data-role=rect]')].map((e) => [Math.round((+e.getAttribute('x') - 2) / tt), Math.round((+e.getAttribute('y') - 2) / tt), Math.round((+e.getAttribute('width') + 4) / tt), Math.round((+e.getAttribute('height') + 4) / tt)].join(',')), t);
  const reset = () => pg.evaluate(() => document.querySelector('.retry-btn').click());
  const multi = l.sol.filter((r) => r[2] * r[3] >= 2);
  out.__last = id;
  out[id] = { size: `${l.w}x${l.h}`, t, drag: {}, tap: {} };
  for (const sigma of SIGMAS) {
    const r = mulberry(4321 + sigma + l.w * 100);
    let ok = 0, wrong = 0, none = 0;
    const N = +count;
    for (let a = 0; a < N; a++) {
      const rc = multi[Math.floor(r() * multi.length)];
      // 4 つの かどから ランダムに 始めて 反対の かどへ
      const fx = r() < 0.5, fy = r() < 0.5;
      const sx = fx ? rc[0] : rc[0] + rc[2] - 1, ex = fx ? rc[0] + rc[2] - 1 : rc[0];
      const sy = fy ? rc[1] : rc[1] + rc[3] - 1, ey = fy ? rc[1] + rc[3] - 1 : rc[1];
      await stroke(line([cx(sx), cy(sy)], [cx(ex), cy(ey)]), sigma, r);
      await pg.waitForTimeout(4);
      const pl = await placedNow();
      const want = rc.join(',');
      if (pl.length === 1 && pl[0] === want) ok++;
      else if (pl.length === 0) none++;
      else wrong++;
      await reset();
    }
    out[id].drag[sigma] = { N, ok, wrong, none, okPct: +(100 * ok / N).toFixed(1), wrongPct: +(100 * wrong / N).toFixed(1), nonePct: +(100 * none / N).toFixed(1) };
  }
  // タップで はずす: 正解の しかくを 全部 置いた 状態（1 つだけ あけて おく）で、ランダムな マスを 狙って タップ
  {
    const hole = l.sol.findIndex((r) => r[2] * r[3] >= 2);
    const s = l.sol.map((r, k) => (k === hole ? '-' : r.join('.'))).join(';');
    await pg.evaluate(([k, id2, v]) => { const o = JSON.parse(localStorage.getItem(k) || '{}'); o[id2] = { s: v, h: 0 }; localStorage.setItem(k, JSON.stringify(o)); }, [SAVE, id, s]);
    await pg.reload();
    await pg.waitForSelector('.board');
    await pg.waitForTimeout(300);
    const own = new Array(l.w * l.h).fill(-1);
    l.sol.forEach((r, k) => { for (let y = r[1]; y < r[1] + r[3]; y++) for (let x = r[0]; x < r[0] + r[2]; x++) own[y * l.w + x] = k; });
    const cells = []; for (let m = 0; m < own.length; m++) if (own[m] !== hole && !(l.sol[own[m]][2] * l.sol[own[m]][3] === 1)) cells.push(m);
    const undo = () => pg.evaluate(() => document.querySelector('.undo-btn').click());
    for (const sigma of SIGMAS) {
      const r = mulberry(777 + sigma + l.w * 100);
      let ok = 0, wrong = 0, none = 0;
      const N = +count;
      for (let a = 0; a < N; a++) {
        const m = cells[Math.floor(r() * cells.length)];
        const before = await placedNow();
        const pts = [[cx(m % l.w), cy(Math.floor(m / l.w))]];
        for (let i = 0; i < 6; i++) pts.push(pts[0]);
        await stroke(pts, sigma, r);
        await pg.waitForTimeout(4);
        const after = await placedNow();
        const gone = before.filter((v) => !after.includes(v));
        const want = l.sol[own[m]].join(',');
        if (gone.length === 1 && gone[0] === want) ok++;
        else if (gone.length === 0) none++;
        else wrong++;
        if (gone.length) await undo();
      }
      out[id].tap[sigma] = { N, ok, wrong, none, okPct: +(100 * ok / N).toFixed(1), wrongPct: +(100 * wrong / N).toFixed(1), nonePct: +(100 * none / N).toFixed(1) };
    }
  }
}

console.log(JSON.stringify(out[out.__last]));
await b.close();

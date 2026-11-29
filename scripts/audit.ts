// 監査（npm test）。実装 A（src/logic.ts: 候補を 手筋で へらす + 深さ優先）と、まったく別の 実装 B
// （この ファイル: 左上の 空きマスから しかくを 敷きつめる 探索 + 2 次元の 累積和）が 一致することを 確かめる。
//   一致させるもの: 解の数（1）・解・でたらめ成功率（∏ 各ねこの 置きかたの 数）
// そのうえで 面の 並び・各ワールド 1 面目の 手筋の 必須性・2〜5 面目の 手筋・ヒント完走（空から・途中から・まちがいの あと）・
// まちがい検出に 誤報が ないこと・予算を しぼった 生成でも 最終段が 効くこと・（--full で 全面、通常は 一部）決定的に 同じ 面が できること を 測る。
import { readFileSync } from 'node:fs';
import {
  tierText, checkRect, deadEnd, hintFor, humanSolve, makePuz, newSt, propagate, puzOf, randomLog10, rectCells, solveAll, solved, tierOf,
  type LevelDef, type Placed, type Rect,
} from '../src/logic.ts';
import { mulberry32 } from '../src/rng.ts';
import { build, type Spec } from './gen-core.ts';
import { PLAN, SEED, logTarget } from './plan.ts';

const worlds = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8')) as { levels: LevelDef[] }[];
const fails: string[] = [];
const ok = (cond: boolean, msg: string): void => {
  if (!cond) fails.push(msg);
};
const full = process.argv.includes('--full');

// ====== 実装 B ======
/** 全部の 解（しかくの 配列）。上限 cap。左上から みて 最初の 空きマスを 左上の かどに する しかくを 試す */
function solveB(w: number, h: number, c: number[], cap = 2): number[][][] {
  const S: number[][] = Array.from({ length: h + 1 }, () => new Array(w + 1).fill(0));
  const R: number[][] = Array.from({ length: h + 1 }, () => new Array(w + 1).fill(0)); // いわ（c < 0）の 累積和
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      S[y + 1]![x + 1] = S[y]![x + 1]! + S[y + 1]![x]! - S[y]![x]! + (c[y * w + x]! > 0 ? 1 : 0);
      R[y + 1]![x + 1] = R[y]![x + 1]! + R[y + 1]![x]! - R[y]![x]! + (c[y * w + x]! < 0 ? 1 : 0);
    }
  const cnt = (x: number, y: number, rw: number, rh: number): number => S[y + rh]![x + rw]! - S[y]![x + rw]! - S[y + rh]![x]! + S[y]![x]!;
  const rocks = (x: number, y: number, rw: number, rh: number): number => R[y + rh]![x + rw]! - R[y]![x + rw]! - R[y + rh]![x]! + R[y]![x]!;
  const used = new Uint8Array(w * h);
  c.forEach((v, m) => {
    if (v < 0) used[m] = 1;
  });
  const out: number[][][] = [];
  const cur: number[][] = [];
  const rec = (from: number): void => {
    if (out.length >= cap) return;
    let m = from;
    while (m < w * h && used[m]) m++;
    if (m === w * h) {
      out.push(cur.map((r) => r.slice()));
      return;
    }
    const x = m % w;
    const y = Math.floor(m / w);
    for (let rw = 1; x + rw <= w; rw++) {
      if (used[y * w + x + rw - 1]) break;
      for (let rh = 1; y + rh <= h; rh++) {
        let free = true;
        for (let xx = x; xx < x + rw; xx++) if (used[(y + rh - 1) * w + xx]) free = false;
        if (!free) break;
        if (cnt(x, y, rw, rh) !== 1 || rocks(x, y, rw, rh) !== 0) continue;
        let v = 0;
        for (let yy = y; yy < y + rh; yy++) for (let xx = x; xx < x + rw; xx++) if (c[yy * w + xx]! > 0) v = c[yy * w + xx]!;
        if (v !== rw * rh) continue;
        for (let yy = y; yy < y + rh; yy++) for (let xx = x; xx < x + rw; xx++) used[yy * w + xx] = 1;
        cur.push([x, y, rw, rh]);
        rec(m + 1);
        cur.pop();
        for (let yy = y; yy < y + rh; yy++) for (let xx = x; xx < x + rw; xx++) used[yy * w + xx] = 0;
        if (out.length >= cap) return;
      }
    }
  };
  rec(0);
  return out;
}
/** log10 ∏ 各ねこの 置きかたの 数。すべての 長方形を 数えあげる */
function prodB(w: number, h: number, c: number[]): number {
  let lg = 0;
  for (let m = 0; m < w * h; m++) {
    if (c[m]! <= 0) continue;
    let n = 0;
    for (let x0 = 0; x0 < w; x0++)
      for (let x1 = x0; x1 < w; x1++)
        for (let y0 = 0; y0 < h; y0++)
          for (let y1 = y0; y1 < h; y1++) {
            if ((x1 - x0 + 1) * (y1 - y0 + 1) !== c[m]) continue;
            if (m % w < x0 || m % w > x1 || Math.floor(m / w) < y0 || Math.floor(m / w) > y1) continue;
            let others = 0;
            for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (c[y * w + x] && y * w + x !== m) others++;
            if (!others) n++;
          }
    lg += Math.log10(n);
  }
  return lg;
}
const sortR = (rs: number[][]): string => rs.map((r) => r.join(',')).sort().join(';');
const spec = (wi: number, j: number): Spec => {
  const pl = PLAN[wi]!;
  const [w, h] = pl.sizes[j]!;
  return { w, h, tier: pl.tier, seed: SEED(wi, j), want: pl.want?.[j], walls: pl.walls, logT: logTarget(w, h, pl.walls) + (j - 2) * 0.1 };
};
const budget = (wi: number): { caps: [number, number]; k: number } => {
  const t = PLAN[wi]!.tier;
  return { caps: t >= 5 ? [900, 5000] : t >= 3 ? [500, 4000] : [200, 2000], k: t >= 5 ? 8 : 6 };
};

// ====== 面の 検査 ======
ok(worlds.length === 8, `ワールドは 8 つ（${worlds.length}）`);
const wMean: { rock: number; log: number; area: number; tier: number[]; trial: number[] }[] = [];
const seenBoards = new Set<string>();
worlds.forEach((wd, wi) => {
  ok(wd.levels.length === 5, `W${wi + 1} は 5 面`);
  const want = Math.min(wi + 1, 5);
  let lg = 0;
  let ar = 0;
  const tiers: number[] = [];
  const trials: number[] = [];
  const rocks: number[] = [];
  wd.levels.forEach((l, j) => {
    const tag = l.id;
    ok(l.id === `${wi + 1}-${j + 1}`, `${tag}: 番号`);
    ok(l.c.length === l.w * l.h && l.w <= 10 && l.h <= 10, `${tag}: 盤の 大きさ`);
    const key = l.c.join(',');
    ok(!seenBoards.has(key), `${tag}: 同じ 盤が ある`);
    seenBoards.add(key);
    const p = puzOf(l);
    const nRock = l.c.filter((v) => v < 0).length;
    rocks.push(nRock);
    ok(p.vals.reduce((a, b) => a + b, 0) === l.w * l.h - nRock, `${tag}: 数字の 合計 ≠ マスの 数（いわ ${nRock}）`);
    ok(wi < 5 ? nRock === 0 : nRock >= 1, `${tag}: いわの 数 ${nRock}（W1〜W5 は 0、W6〜W8 は 1 以上）`);
    const A = solveAll(p, 2);
    ok(A.length === 1, `${tag}: 実装 A の 解の 数 = ${A.length}`);
    const B = solveB(l.w, l.h, l.c, 2);
    ok(B.length === 1, `${tag}: 実装 B の 解の 数 = ${B.length}`);
    if (A.length === 1 && B.length === 1) {
      const aRects = A[0]!.map((ci, k) => [p.cands[k]![ci]!.x, p.cands[k]![ci]!.y, p.cands[k]![ci]!.w, p.cands[k]![ci]!.h]);
      ok(sortR(aRects) === sortR(B[0]!), `${tag}: A と B の 解が ちがう`);
      ok(sortR(l.sol) === sortR(B[0]!), `${tag}: levels.json の 解が ちがう`);
      l.sol.forEach((r, k) => {
        const rc: Rect = { x: r[0]!, y: r[1]!, w: r[2]!, h: r[3]! };
        ok(checkRect(p, rc).ok && rectCells(rc, l.w).includes(p.cells[k]!), `${tag}: sol[${k}] が ねこ ${k} の しかくでは ない`);
      });
    }
    const la = randomLog10(p);
    const lb = prodB(l.w, l.h, l.c);
    ok(Math.abs(la - lb) < 1e-9, `${tag}: でたらめ成功率が A と B で ちがう（${la.toFixed(3)} / ${lb.toFixed(3)}）`);
    lg += la;
    ar += l.w * l.h;
    const tier = tierOf(p, 5);
    tiers.push(tier);
    ok(tier === want, `${tag}: 手筋の 段 ${tier}（目標 ${want}）`);
    if (j === 0 && want > 1) ok(propagate(p, newSt(p), want - 1) !== 'solved', `${tag}: 1 面目が 1 つ 前の 段で 解ける（手筋が 必須でない）`);
    const hs = humanSolve(p, 5);
    ok(hs.ok, `${tag}: 手筋だけで 解けない`);
    trials.push(hs.trace.filter((s) => s.tier >= 4).length);
    if (wi >= 1 && j >= 1) ok(hs.trace.some((s) => s.tier === want), `${tag}: ワールドの 手筋を 1 度も 使わない`);
    // ヒント完走
    const solR = (k: number): Rect => ({ x: l.sol[k]![0]!, y: l.sol[k]![1]!, w: l.sol[k]![2]!, h: l.sol[k]![3]! });
    const play = (placed: Placed, label: string): void => {
      for (let it = 0; it < p.n + 2 && !solved(placed); it++) {
        const hint = hintFor(p, l, placed);
        if (hint.kind !== 'move') {
          ok(false, `${tag}: ${label}: ヒントが ${hint.kind}`);
          return;
        }
        const tx = tierText(hint.tier, p.vals[hint.clue]!, p.vals[hint.by]!);
        ok(tx.length > 8 && !/undefined|NaN/.test(tx), `${tag}: ヒント文が おかしい（段 ${hint.tier}）: ${tx}`);
        const q = solR(hint.clue);
        ok(!placed[hint.clue] && hint.rect.x === q.x && hint.rect.y === q.y && hint.rect.w === q.w && hint.rect.h === q.h, `${tag}: ${label}: ヒントが 正解の しかくでは ない`);
        placed[hint.clue] = q;
        ok(!deadEnd(p, placed), `${tag}: ${label}: 正しい 途中で 「おけない」と 誤報`);
      }
      ok(solved(placed), `${tag}: ${label}: 完走しない`);
      ok(hintFor(p, l, placed).kind === 'done', `${tag}: ${label}: 終わっても done でない`);
    };
    play(new Array(p.n).fill(null), '空から');
    const rnd = mulberry32(l.w * 1000 + l.h * 10 + j + wi);
    const part: Placed = new Array(p.n).fill(null);
    for (let k = 0; k < p.n; k++) if (rnd() < 0.5) part[k] = solR(k);
    ok(!deadEnd(p, part), `${tag}: 正しい 途中（半分）で 誤報`);
    play(part, '途中から');
    const k0 = Math.floor(rnd() * p.n);
    const wrong = p.cands[k0]!.find((q) => !(q.x === l.sol[k0]![0] && q.y === l.sol[k0]![1] && q.w === l.sol[k0]![2] && q.h === l.sol[k0]![3]));
    if (wrong) {
      const pl: Placed = new Array(p.n).fill(null);
      pl[k0] = { x: wrong.x, y: wrong.y, w: wrong.w, h: wrong.h };
      const hh = hintFor(p, l, pl);
      ok(hh.kind === 'mistake' && hh.clue === k0, `${tag}: まちがいを 先に 指さない`);
      pl[k0] = null;
      play(pl, 'まちがいの あと');
    }
  });
  wMean.push({ rock: rocks.reduce((a, b) => a + b, 0) / 5, log: lg / 5, area: ar / 5, tier: tiers, trial: trials });
});
for (let i = 1; i < wMean.length; i++) {
  ok(wMean[i]!.log > wMean[i - 1]!.log, `でたらめ成功率が ワールド ${i} → ${i + 1} で 下がらない（-log10 ${wMean[i - 1]!.log.toFixed(2)} → ${wMean[i]!.log.toFixed(2)}）`);
  if (i >= 6) ok(wMean[i]!.rock > wMean[i - 1]!.rock, `いわの 平均が ワールド ${i} → ${i + 1} で ふえない（${wMean[i - 1]!.rock} → ${wMean[i]!.rock}）`);
  ok(wMean[i]!.area >= wMean[i - 1]!.area, `盤の ひろさが ワールド ${i} → ${i + 1} で へる`);
}

// ====== 予算を しぼった 生成でも 最終段が 効く ======
for (const tier of [3, 5]) {
  const sp: Spec = { w: 7, h: 7, tier, seed: 777 + tier, logT: 6 };
  const b = build(sp, { caps: [1, 1], k: 1 });
  const p = makePuz(b.w, b.h, b.c);
  ok(solveAll(p, 2).length === 1 && solveB(b.w, b.h, b.c, 2).length === 1, `予算 1 の 生成（段 ${tier}）で 唯一解に ならない`);
  console.log(`予算 1 の 生成（段 ${tier}）: 梯子 ${b.rung} で 唯一解の 面を 返した（段 ${b.tier}）`);
}

// ====== 決定性（--full で 全面、通常は W1〜W4 の 先頭 2 面）======
{
  const seen = new Set<string>();
  let n = 0;
  PLAN.forEach((_pl, wi) => {
    if (!full && wi > 3) return;
    for (let j = 0; j < (full ? 5 : 2); j++) {
      const b = build(spec(wi, j), budget(wi), full ? seen : new Set());
      seen.add(b.c.join(''));
      n++;
      ok(b.c.join(',') === worlds[wi]!.levels[j]!.c.join(','), `${wi + 1}-${j + 1}: 同じ 種から 同じ 面が できない`);
    }
  });
  console.log(`決定性: ${n} 面を 作りなおして 一致を 確認`);
}

// ====== 報告 ======
console.log('\nW  盤の ひろさ  いわ  段      ためす回数   -log10(でたらめ成功率)  でたらめ成功率');
wMean.forEach((m, i) => console.log(`W${i + 1}  ${m.area.toFixed(1).padStart(5)}    ${m.rock.toFixed(1).padStart(4)}  ${m.tier.join('')}  ${m.trial.join(',').padEnd(14)} ${m.log.toFixed(2).padStart(6)}               1 / ${Math.pow(10, m.log).toExponential(1)}`));
if (fails.length) {
  console.error(`\n× ${fails.length} 件\n` + fails.slice(0, 40).join('\n'));
  process.exit(1);
}
console.log(`\n○ すべて 合格（${worlds.reduce((n, w) => n + w.levels.length, 0)} 面）${full ? '（決定性: 全面）' : ''}`);

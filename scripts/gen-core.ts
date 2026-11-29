// 面の 生成（逆向き: 先に 盤を 長方形に わけて、各 長方形の 中に ねこを 1 匹 置く。唯一解に なるまで 置き場を 直す）。
import { makePuz, solveAll, tierOf, type Puz } from '../src/logic.ts';

export interface Cand {
  w: number;
  h: number;
  c: number[];
  sol: number[][]; // 分割（ねこの 並びに そろえる 前）
  tier: number;
}
export interface Prm {
  w: number;
  h: number;
  mean: number; // 長方形の 面積の めやす
  sd: number;
  maxA: number;
  p1: number; // 面積 1 の 重み（小さく すると 1 が へる）
  walls?: number; // 「いわ」（どの しかくにも 入らない マス）の 数の めやす（W6〜W8）。実際の 数は 重みで ゆれる
}

/** 盤を 長方形に わける。 [x, y, 幅, 高さ][] */
export function partition(rnd: () => number, prm: Prm): number[][] & { own: Int16Array } {
  const { w, h } = prm;
  const own = new Int16Array(w * h).fill(-1);
  const rects: number[][] = [];
  // いわ: 先に 置く（own = -2）。数は めやすの まわりで ゆれる（重み。ハード条件では ない）
  if (prm.walls) {
    const n = Math.max(1, Math.round(prm.walls * (0.6 + rnd() * 0.8)));
    for (let i = 0; i < n; i++) own[Math.floor(rnd() * w * h)] = -2;
  }
  for (let m = 0; m < w * h; m++) {
    if (own[m]! !== -1) continue;
    const x = m % w;
    const y = Math.floor(m / w);
    const opts: { rw: number; rh: number; wt: number }[] = [];
    let maxW = 0;
    while (x + maxW < w && own[y * w + x + maxW]! === -1) maxW++;
    for (let rw = 1; rw <= maxW; rw++) {
      for (let rh = 1; y + rh <= h; rh++) {
        let free = true;
        for (let xx = x; xx < x + rw; xx++) if (own[(y + rh - 1) * w + xx]! !== -1) free = false;
        if (!free) break;
        const a = rw * rh;
        if (a > prm.maxA) break;
        let wt = Math.exp(-((a - prm.mean) ** 2) / (2 * prm.sd * prm.sd));
        if (a === 1) wt *= prm.p1;
        opts.push({ rw, rh, wt: wt + 1e-6 });
      }
    }
    let tot = 0;
    for (const o of opts) tot += o.wt;
    let r = rnd() * tot;
    let pick = opts[opts.length - 1]!;
    for (const o of opts) {
      r -= o.wt;
      if (r <= 0) {
        pick = o;
        break;
      }
    }
    for (let yy = y; yy < y + pick.rh; yy++) for (let xx = x; xx < x + pick.rw; xx++) own[yy * w + xx] = rects.length;
    rects.push([x, y, pick.rw, pick.rh]);
  }
  return Object.assign(rects, { own });
}

const sameRect = (a: number[], b: number[]): boolean => a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];

/** 唯一解の 面を 作る。うまく いかなければ null */
export function attempt(rnd: () => number, prm: Prm, fixIters = 80): { c: number[]; rects: number[][]; p: Puz } | null {
  const { w, h } = prm;
  const rects = partition(rnd, prm);
  const wallAt = (m: number): boolean => rects.own[m] === -2;
  const pos = rects.map((r) => (r[1]! + Math.floor(rnd() * r[3]!)) * w + r[0]! + Math.floor(rnd() * r[2]!));
  for (let it = 0; it < fixIters; it++) {
    const c: number[] = Array.from({ length: w * h }, (_, m) => (wallAt(m) ? -1 : 0));
    rects.forEach((r, i) => (c[pos[i]!] = r[2]! * r[3]!));
    const p = makePuz(w, h, c);
    const sols = solveAll(p, 2);
    if (sols.length === 1) return { c, rects: [...rects], p };
    // 2 つめの 解と ちがう しかくを 1 つ えらんで、ねこの 位置を ずらす
    const alt = sols[1]!;
    const diff: number[] = [];
    rects.forEach((r, i) => {
      const k = p.clueAt[pos[i]!]!;
      const q = p.cands[k]![alt[k]!]!;
      if (!sameRect(r, [q.x, q.y, q.w, q.h])) diff.push(i);
    });
    if (!diff.length) return null;
    const i = diff[Math.floor(rnd() * diff.length)]!;
    const r = rects[i]!;
    pos[i] = (r[1]! + Math.floor(rnd() * r[3]!)) * w + r[0]! + Math.floor(rnd() * r[2]!);
  }
  return null;
}

export function evaluate(a: { c: number[]; rects: number[][]; p: Puz }, max = 5): { tier: number } {
  return { tier: tierOf(a.p, max) };
}

const STEP_W = [0, 0, 0, 3, 10, 30];
/** 難しさの 評価。目標の 段 T に ちかいほど 高く、T の 段の 手筋の 回数が 多いほど 少し 高い（大きく はずれると 低い） */
export function score(p: Puz, T: number): { tier: number; g: number; hard: number } {
  const tier = tierOf(p, 5);
  const { trace } = humanSolveFor(p, Math.min(tier, 5));
  let n = 0;
  let hard = 0;
  for (const s of trace) {
    if (s.tier === T) n++;
    hard += STEP_W[s.tier]!;
  }
  const g = tier === T ? 1000 + Math.min(n, 6) : tier < T ? tier * 100 + hard : 500 - (tier - T) * 300;
  return { tier, g, hard };
}
import { humanSolve } from '../src/logic.ts';
const humanSolveFor = humanSolve;

/** ねこの 位置を 動かして 目標の 段に ちかづける（山のぼり）。唯一解は 保つ。 */
export function climb(rnd: () => number, a: { c: number[]; rects: number[][]; p: Puz }, w: number, h: number, T: number, iters: number): { c: number[]; rects: number[][]; p: Puz; tier: number } {
  let cur = a;
  let sc = score(cur.p, T);
  for (let it = 0; it < iters && sc.g < 1000 + (T >= 4 ? 1 : 0); it++) {
    const i = Math.floor(rnd() * cur.rects.length);
    const r = cur.rects[i]!;
    if (r[2]! * r[3]! === 1) continue;
    const c = cur.c.slice();
    const old = c.findIndex((v, m) => v > 0 && m % w >= r[0]! && m % w < r[0]! + r[2]! && Math.floor(m / w) >= r[1]! && Math.floor(m / w) < r[1]! + r[3]!);
    const m = (r[1]! + Math.floor(rnd() * r[3]!)) * w + r[0]! + Math.floor(rnd() * r[2]!);
    if (m === old) continue;
    c[old] = 0;
    c[m] = r[2]! * r[3]!;
    const p = makePuz(w, h, c);
    if (solveAll(p, 2).length !== 1) continue;
    const s2 = score(p, T);
    if (s2.g >= sc.g) {
      cur = { c, rects: cur.rects, p };
      sc = s2;
    }
  }
  return { ...cur, tier: sc.tier };
}

// ---------------------------------------------------------------- 面の 仕様と 生成（段階的に ゆるめる 梯子。最終段は かならず 成功）
export interface Spec {
  w: number;
  h: number;
  tier: number; // 目標の 段（その 段の 手筋が ちょうど 必要）
  seed: number;
  want?: number; // 段 4・5 の 「ためす」 回数の めやす
  logT: number; // でたらめ成功率の 目標（-log10）
  walls?: number; // いわの 数の めやす
}
export interface Built {
  w: number;
  h: number;
  c: number[];
  sol: number[][];
  tier: number;
  log10: number;
  trial: number; // 段 4 以上の 手筋の 回数
  rung: number;
}
export interface Budget {
  caps: [number, number]; // 段を ちょうど 満たす 試行回数（梯子 0 / 1）の 上限
  k: number;
}
import { hash2, mulberry32 } from '../src/rng.ts';
import { randomLog10 } from '../src/logic.ts';

export function pack(w: number, c: number[], rects: number[][]): number[][] {
  const out: number[][] = [];
  c.forEach((v, m) => {
    if (v <= 0) return;
    const x = m % w;
    const y = Math.floor(m / w);
    out.push(rects.find((r) => x >= r[0]! && x < r[0]! + r[2]! && y >= r[1]! && y < r[1]! + r[3]!)!);
  });
  return out;
}

export function build(sp: Spec, bud: Budget, seen: Set<string> = new Set()): Built {
  const rnd = mulberry32(hash2(sp.seed, 20261130));
  const cands: Built[] = [];
  const mk = (a: { c: number[]; rects: number[][]; p: Puz }, tier: number, rung: number): Built => {
    const tr = humanSolve(a.p, 5).trace;
    return { w: sp.w, h: sp.h, c: a.c, sol: pack(sp.w, a.c, a.rects), tier, log10: randomLog10(a.p), trial: tr.filter((s) => s.tier >= 4).length, rung };
  };
  const gen = (): { c: number[]; rects: number[][]; p: Puz } | null => {
    const prm: Prm = { w: sp.w, h: sp.h, mean: 3.5 + rnd() * 5, sd: 2.5 + rnd() * 1.5, maxA: 14, p1: 0.08 + rnd() * 0.3, walls: sp.walls };
    return attempt(rnd, prm);
  };
  const trier = sp.tier >= 3;
  let tries = 0;
  // 梯子 0・1: tier が ちょうど 目標
  for (let rung = 0; rung < 2 && cands.length < (rung ? 1 : bud.k); rung++) {
    const cap = bud.caps[rung]!;
    while (tries < (rung ? bud.caps[0]! + cap : cap) && cands.length < bud.k) {
      tries++;
      let a = gen();
      if (!a) continue;
      let tier: number;
      if (trier) {
        const r = climb(rnd, a, sp.w, sp.h, sp.tier, 160);
        a = r;
        tier = r.tier;
      } else tier = tierOf(a.p, 5);
      if (tier !== sp.tier) continue;
      const key = a.c.join('');
      if (seen.has(key)) continue;
      cands.push(mk(a, tier, rung));
    }
    if (cands.length) break;
  }
  // 梯子 2: 目標より 1 段 やさしい まで 許す
  for (let i = 0; !cands.length && i < 400; i++) {
    const a = gen();
    if (!a) continue;
    const tier = tierOf(a.p, 5);
    if (tier > sp.tier || tier < sp.tier - 1 || seen.has(a.c.join(''))) continue;
    cands.push(mk(a, tier, 2));
  }
  // 梯子 3（最終段）: 唯一解の 面なら なんでも よい。唯一解が 出るまで 作る
  while (!cands.length) {
    const a = gen();
    if (!a) continue;
    cands.push(mk(a, tierOf(a.p, 5), 3));
  }
  // 重み: でたらめ成功率の 目標に ちかい ものを えらぶ（ためす 回数の めやすも 弱く 効かせる）
  let best = cands[0]!;
  let bs = 1e9;
  for (const c of cands) {
    const s = Math.abs(c.log10 - sp.logT) + (sp.want === undefined ? 0 : 0.35 * Math.abs(c.trial - sp.want));
    if (s < bs) {
      bs = s;
      best = c;
    }
  }
  return best;
}

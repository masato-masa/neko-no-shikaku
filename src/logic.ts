// ねこのしかく — 論理（実装 A）。
// 盤を 長方形に わける。数字の ねこが 1 匹ずつ 入り、長方形の 面積 = その 数字。
// 「ねこごとの 置きかた（候補）」を 持ち、手筋で 候補を へらして 解く。独立の 検算 B は scripts/audit.ts。
//
// 手筋（段）。小さい 段から 順に 使う:
//   1 ここしか ない     … 置きかたが 1 通りしか ない ねこ
//   2 このマスは この子だけ … あるマスを おおえる ねこが 1 匹だけ → その子の しかくは そのマスを ふくむ
//   3 かならず とおる    … どの 置きかたでも ふくむ マスは、ほかの ねこの しかくに できない
//   4 ためして おけなくなる … 置いて みると、ほかの ねこの 置き場が なくなる（ここしか ないを くりかえす 先まで）
//   5 ためして あまる     … 置いて みると、だれにも おおえない マスが できる

export interface LevelDef {
  id: string; // '1-1' 〜 '8-5'
  w: number;
  h: number;
  /** 盤の マスごとの 数字（0 = ねこが いない、-1 = いわ: どの しかくにも 入らない）。長さ w*h */
  c: number[];
  /** 正解の しかく [x, y, 幅, 高さ]。ねこ（左上から 右下の 順）と 同じ 並び */
  sol: number[][];
}

export interface Cand {
  x: number;
  y: number;
  w: number;
  h: number;
  cells: number[];
}
export interface Puz {
  w: number;
  h: number;
  n: number;
  cells: number[]; // ねこの マス（左上から 右下の 順）
  vals: number[];
  cands: Cand[][];
  clueAt: Int16Array; // マス → ねこ の 番号（なければ -1）
  rock: Uint8Array; // マス → いわなら 1
}

export const TIER_NAME = ['ここ', 'ここしか ない', 'このマスは この子だけ', 'かならず とおる マス', 'ためして おけなくなる', 'ためして あまる'];
/** ヒントの 理由の 文。n = 置く ねこの 数字、by = 理由に 使った ねこの 数字 */
export const tierText = (tier: number, n: number, by: number): string =>
  [
    `「${n}」の ねこは、ここに おく しかくに きめよう`,
    `「${n}」の ねこが おける 形は、ここだけ`,
    `ひかった マスを おおえる ねこは「${by}」だけ。だから その しかくは ここを ふくむ`,
    'ひかった マスは、どの おきかたでも ふくまれる。ほかの ねこは ここを つかえない',
    `「${by}」の ねこを ひかった ところに おくと、ほかの ねこの おき場が なくなる。だから そこは ちがう`,
    `「${by}」の ねこを ひかった ところに おくと、だれにも おおえない マスが できる。だから そこは ちがう`,
  ][tier]!;
export const WORLD_TEXT: { name: string; teach: string }[] = [
  { name: 'ここしか ない', teach: '数字は その ねこの しかくの マスの 数。おける 形が 1 つだけの ねこから きめよう' },
  { name: 'このマスは この子だけ', teach: 'あるマスを おおえる ねこが 1 匹しか いないなら、その子の しかくは そのマスを ふくむ' },
  { name: 'かならず とおる マス', teach: 'どの 形でも かならず ふくむ マスが ある。そこは ほかの ねこは つかえない' },
  { name: 'ためして おけなくなる', teach: '「ここに おいたら？」と ためす。ほかの ねこの おき場が なくなったら、その 置きかたは ちがう' },
  { name: 'ためして あまる', teach: 'ためして おき場は あっても、だれにも おおえない マスが できる 置きかたも ちがう。あまりに 気をつけよう' },
  { name: 'いわの にわ', teach: 'はいいろの「いわ」は しかくに できない マス。いわを よけて、手筋は 同じ。ためす 回数も ふえるよ' },
  { name: 'いわの おおにわ', teach: 'いわが ふえて 盤も ひろく。いわの となりは おけない 形が ふえるので、そこから 考えよう' },
  { name: 'ねこの おおにわ', teach: '最後の 盤。いわも ためすも 使って、自分で 手筋を 見つけよう' },
];

const key = (x: number, y: number, w: number, h: number): number => x | (y << 8) | (w << 16) | (h << 24);
export const rectKey = key;

export function makePuz(w: number, h: number, c: number[]): Puz {
  const clueAt = new Int16Array(w * h).fill(-1);
  const cells: number[] = [];
  const vals: number[] = [];
  const rock = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (c[i]! < 0) rock[i] = 1;
  for (let i = 0; i < w * h; i++)
    if (c[i]! > 0) {
      clueAt[i] = cells.length;
      cells.push(i);
      vals.push(c[i]!);
    }
  const cands: Cand[][] = cells.map((cell, k) => {
    const cx = cell % w;
    const cy = Math.floor(cell / w);
    const v = vals[k]!;
    const out: Cand[] = [];
    for (let rw = 1; rw <= v; rw++) {
      if (v % rw) continue;
      const rh = v / rw;
      if (rw > w || rh > h) continue;
      for (let x0 = Math.max(0, cx - rw + 1); x0 <= Math.min(cx, w - rw); x0++) {
        for (let y0 = Math.max(0, cy - rh + 1); y0 <= Math.min(cy, h - rh); y0++) {
          const cs: number[] = [];
          let ok = true;
          for (let y = y0; y < y0 + rh && ok; y++)
            for (let x = x0; x < x0 + rw; x++) {
              const m = y * w + x;
              if (c[m] && m !== cell) { // ほかの ねこ・いわ
                ok = false;
                break;
              }
              cs.push(m);
            }
          if (ok) out.push({ x: x0, y: y0, w: rw, h: rh, cells: cs });
        }
      }
    }
    return out;
  });
  return { w, h, n: cells.length, cells, vals, cands, clueAt, rock };
}
const cache = new WeakMap<LevelDef, Puz>();
export function puzOf(l: LevelDef): Puz {
  let p = cache.get(l);
  if (!p) cache.set(l, (p = makePuz(l.w, l.h, l.c)));
  return p;
}

/** 正解の しかくが 候補の 何番目か */
export const solIndex = (p: Puz, k: number, r: number[]): number => p.cands[k]!.findIndex((q) => q.x === r[0] && q.y === r[1] && q.w === r[2] && q.h === r[3]);

/** でたらめ成功率の 対数（10 を 底）。各ねこが 候補から でたらめに 1 つ 選んで ぴったり 正解に なる 確率 = 1 / ∏ 候補数 */
export const randomLog10 = (p: Puz): number => p.cands.reduce((s, c) => s + Math.log10(c.length), 0);

// ---------------------------------------------------------------- 推論の 状態
export interface St {
  alive: number[][]; // ねこごとの 残っている 候補（cands の 添字）
  fixed: Int16Array; // ねこごとの 確定した 候補（なければ -1）
  owner: Int16Array; // マス → 確定した ねこ（なければ -1）
}
export const newSt = (p: Puz): St => ({ alive: p.cands.map((c) => c.map((_, i) => i)), fixed: new Int16Array(p.n).fill(-1), owner: new Int16Array(p.w * p.h).fill(-1) });
const cloneSt = (s: St): St => ({ alive: s.alive.map((a) => a.slice()), fixed: s.fixed.slice(), owner: s.owner.slice() });

export function fixClue(p: Puz, s: St, k: number, ci: number): void {
  s.alive[k] = [ci];
  s.fixed[k] = ci;
  for (const m of p.cands[k]![ci]!.cells) s.owner[m] = k;
}
/** 確定した しかくと かさなる 候補を 捨てる。ある ねこの 候補が 0 に なったら false */
function prune(p: Puz, s: St): boolean {
  for (let k = 0; k < p.n; k++) {
    if (s.fixed[k]! >= 0) continue;
    const cs = p.cands[k]!;
    s.alive[k] = s.alive[k]!.filter((ci) => cs[ci]!.cells.every((m) => s.owner[m]! < 0));
    if (!s.alive[k]!.length) return false;
  }
  return true;
}
/** だれにも おおえない マスが あれば true（矛盾） */
function zeroCell(p: Puz, s: St): boolean {
  const seen = new Uint8Array(p.w * p.h);
  for (let k = 0; k < p.n; k++) {
    if (s.fixed[k]! >= 0) continue;
    for (const ci of s.alive[k]!) for (const m of p.cands[k]![ci]!.cells) seen[m] = 1;
  }
  for (let m = 0; m < seen.length; m++) if (s.owner[m]! < 0 && !seen[m] && !p.rock[m]) return true;
  return false;
}

export interface Step {
  tier: number;
  kind: 'fix' | 'elim';
  clue: number; // 対象の ねこ
  cand: number; // fix: 確定した 候補 / elim(段 4・5): すてた 候補 / ほか: -1
  why: number[]; // 理由の マス
}

type Prop = 'contra' | 'solved' | 'stuck';

function nextStep(p: Puz, s: St, maxTier: number): Step | null {
  // 段 1: 置きかたが 1 通り
  for (let k = 0; k < p.n; k++) {
    if (s.fixed[k]! >= 0 || s.alive[k]!.length !== 1) continue;
    const ci = s.alive[k]![0]!;
    fixClue(p, s, k, ci);
    return { tier: 1, kind: 'fix', clue: k, cand: ci, why: [p.cells[k]!] };
  }
  if (maxTier < 2) return null;
  // 段 2: マスを おおえる ねこが 1 匹だけ
  {
    const who = new Int16Array(p.w * p.h).fill(-1); // -1 だれも / -2 2 匹いじょう / k
    for (let k = 0; k < p.n; k++) {
      if (s.fixed[k]! >= 0) continue;
      const mark = new Set<number>();
      for (const ci of s.alive[k]!) for (const m of p.cands[k]![ci]!.cells) mark.add(m);
      for (const m of mark) who[m] = who[m] === -1 ? k : -2;
    }
    for (let m = 0; m < who.length; m++) {
      const k = who[m]!;
      if (k < 0 || s.owner[m]! >= 0) continue;
      const keep = s.alive[k]!.filter((ci) => p.cands[k]![ci]!.cells.includes(m));
      if (keep.length < s.alive[k]!.length) {
        s.alive[k] = keep;
        return { tier: 2, kind: 'elim', clue: k, cand: -1, why: [m] };
      }
    }
  }
  if (maxTier < 3) return null;
  // 段 3: かならず とおる マス
  for (let k = 0; k < p.n; k++) {
    if (s.fixed[k]! >= 0 || s.alive[k]!.length < 2) continue;
    const cs = p.cands[k]!;
    let common = cs[s.alive[k]![0]!]!.cells.slice();
    for (const ci of s.alive[k]!) common = common.filter((m) => cs[ci]!.cells.includes(m));
    if (!common.length) continue;
    for (let j = 0; j < p.n; j++) {
      if (j === k || s.fixed[j]! >= 0) continue;
      const keep = s.alive[j]!.filter((ci) => !p.cands[j]![ci]!.cells.some((m) => common.includes(m)));
      if (keep.length < s.alive[j]!.length) {
        s.alive[j] = keep;
        return { tier: 3, kind: 'elim', clue: j, cand: -1, why: common };
      }
    }
  }
  // 段 4・5: ためして ぶつかる
  for (let t = 4; t <= Math.min(5, maxTier); t++) {
    for (let k = 0; k < p.n; k++) {
      if (s.fixed[k]! >= 0 || s.alive[k]!.length < 2) continue;
      for (const ci of s.alive[k]!) {
        const tr = cloneSt(s);
        fixClue(p, tr, k, ci);
        if (propagate(p, tr, 1, undefined, t === 5) === 'contra') {
          s.alive[k] = s.alive[k]!.filter((x) => x !== ci);
          return { tier: t, kind: 'elim', clue: k, cand: ci, why: p.cands[k]![ci]!.cells };
        }
      }
    }
  }
  return null;
}

/** maxTier までの 手筋で 進める だけ 進める */
export function propagate(p: Puz, s: St, maxTier: number, trace?: Step[], cellCheck = true): Prop {
  for (;;) {
    if (!prune(p, s) || (cellCheck && zeroCell(p, s))) return 'contra';
    let done = true;
    for (let k = 0; k < p.n; k++) if (s.fixed[k]! < 0) done = false;
    if (done) return 'solved';
    const st = nextStep(p, s, maxTier);
    if (!st) return 'stuck';
    trace?.push(st);
  }
}

/** 空の 盤から 段 t までで 解けるか。解ける 最小の 段（解けなければ 6） */
export function tierOf(p: Puz, max = 5): number {
  for (let t = 1; t <= max; t++) if (propagate(p, newSt(p), t) === 'solved') return t;
  return max + 1;
}
export function humanSolve(p: Puz, tier: number): { ok: boolean; trace: Step[] } {
  const trace: Step[] = [];
  const r = propagate(p, newSt(p), tier, trace);
  return { ok: r === 'solved', trace };
}

// ---------------------------------------------------------------- 解の 数（深さ優先）
export function solveAll(p: Puz, limit = 2): number[][] {
  const out: number[][] = [];
  const rec = (s: St): void => {
    if (out.length >= limit) return;
    if (!prune(p, s) || zeroCell(p, s)) return;
    let best = -1;
    let bl = 1e9;
    for (let k = 0; k < p.n; k++) {
      if (s.fixed[k]! >= 0) continue;
      if (s.alive[k]!.length < bl) {
        bl = s.alive[k]!.length;
        best = k;
      }
    }
    if (best < 0) {
      out.push(Array.from(s.fixed));
      return;
    }
    for (const ci of s.alive[best]!) {
      const t = cloneSt(s);
      fixClue(p, t, best, ci);
      rec(t);
      if (out.length >= limit) return;
    }
  };
  rec(newSt(p));
  return out;
}

// ---------------------------------------------------------------- 遊び中の 判定
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Placed = (Rect | null)[]; // ねこごとの 置いた しかく

export const rectCells = (r: Rect, w: number): number[] => {
  const o: number[] = [];
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) o.push(y * w + x);
  return o;
};
export type Check = { ok: true; clue: number } | { ok: false; why: 'none' | 'many' | 'area' | 'rock'; n: number };
/** 引いた しかくが 使える か（ねこ 1 匹・面積が 数字と 同じ） */
export function checkRect(p: Puz, r: Rect): Check {
  let found = -1;
  let cnt = 0;
  for (let y = r.y; y < r.y + r.h; y++)
    for (let x = r.x; x < r.x + r.w; x++) {
      if (p.rock[y * p.w + x]) return { ok: false, why: 'rock', n: 0 };
      const k = p.clueAt[y * p.w + x]!;
      if (k >= 0) {
        cnt++;
        found = k;
      }
    }
  if (cnt === 0) return { ok: false, why: 'none', n: 0 };
  if (cnt > 1) return { ok: false, why: 'many', n: cnt };
  if (r.w * r.h !== p.vals[found]!) return { ok: false, why: 'area', n: p.vals[found]! };
  return { ok: true, clue: found };
}
export const solved = (placed: Placed): boolean => placed.every((r) => r !== null);

/** 置いた しかくから 推論の 状態を 作る。矛盾（どこかが 置けなくなった）なら null */
export function stFromPlaced(p: Puz, placed: Placed): St | null {
  const s = newSt(p);
  for (let k = 0; k < p.n; k++) {
    const r = placed[k];
    if (!r) continue;
    const ci = p.cands[k]!.findIndex((q) => q.x === r.x && q.y === r.y && q.w === r.w && q.h === r.h);
    if (ci < 0) return null;
    fixClue(p, s, k, ci);
  }
  if (!prune(p, s) || zeroCell(p, s)) return null;
  return s;
}
/** 置いた しかくの せいで 詰んで いるか */
export const deadEnd = (p: Puz, placed: Placed): boolean => stFromPlaced(p, placed) === null;

export type Hint =
  | { kind: 'done' }
  | { kind: 'mistake'; clue: number }
  | { kind: 'move'; clue: number; rect: Rect; tier: number; why: number[]; by: number };

export function hintFor(p: Puz, level: LevelDef, placed: Placed): Hint {
  for (let k = 0; k < p.n; k++) {
    const r = placed[k];
    const q = level.sol[k]!;
    if (r && (r.x !== q[0] || r.y !== q[1] || r.w !== q[2] || r.h !== q[3])) return { kind: 'mistake', clue: k };
  }
  const todo = placed.findIndex((r) => r === null);
  if (todo < 0) return { kind: 'done' };
  const s = stFromPlaced(p, placed);
  const toRect = (k: number, q: number[]): Rect => ({ x: q[0]!, y: q[1]!, w: q[2]!, h: q[3]! });
  if (s) {
    let tier = 1;
    let why: number[] = [];
    let by = -1;
    for (;;) {
      if (!prune(p, s)) break;
      const st = nextStep(p, s, 5);
      if (!st) break;
      if (st.kind === 'fix') {
        if (placed[st.clue]) continue; // すでに 置いてある 分は とばす（ここでは 起きない）
        const c = p.cands[st.clue]![st.cand]!;
        return { kind: 'move', clue: st.clue, rect: { x: c.x, y: c.y, w: c.w, h: c.h }, tier: Math.max(tier, 1), why: why.length ? why : st.why, by: by >= 0 ? by : st.clue };
      }
      if (st.tier >= tier) {
        tier = st.tier;
        why = st.why;
        by = st.clue;
      }
    }
  }
  return { kind: 'move', clue: todo, rect: toRect(todo, level.sol[todo]!), tier: 0, why: [p.cells[todo]!], by: todo };
}

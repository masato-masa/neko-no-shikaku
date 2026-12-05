import { getLevel, nextLevelId, worldIndexOf, ALL_LEVELS } from '../../levels.ts';
import { TIER_NAME, WORLD_TEXT, tierText, checkRect, deadEnd, hintFor, puzOf, rectCells, solved, type Hint, type Placed, type Puz, type Rect } from '../../logic.ts';
import { PALETTE, catHead } from '../art.ts';
import { iconBack, iconGear, iconHelp, iconHint, iconReset, iconUndo } from '../icons.ts';
import { openHelpSheet, openSettingsSheet } from '../sheets.ts';
import { sfx } from '../sfx.ts';
import type { Deps } from '../types.ts';


/** 画面の見出し用: 全ステージを通した番号（1 始まり） */
const stageNo = (id: string): number => ALL_LEVELS.findIndex((l) => l.id === id) + 1;
const stars = (n: number): string => [0, 1, 2].map((i) => `<span class="star${i < n ? ' on' : ''}">★</span>`).join('');
const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const MAX_T = 78; // 1 マスの最大（px）
const MIN_T = 24; // 1 マスの最小
const TAP_PX = 7; // これ以上（盤が ひろいと マスの 18% 以上）動いたら ドラッグ
const TAP_EX = 0.85; // ドラッグでも、動いた はばが マスの この 割合 未満で 始めの マスに もどったら タップ（指の ぶれ）。それより 大きく 出て もどれば とりけし
const AMB = 0.3; // 始め・終わりの 位置が マスの さかいから この 割合 いない なら、となりの マスの 可能性も 見て 置ける しかくを さがす
const DEAD = 0.07; // マスの さかい（左右・上下）の この 割合は タップしても 何もしない（となりの マスの 誤爆を 防ぐ）
const STICK = 0.24; // ドラッグ中は、となりの マスへ この 割合 以上 はみ出すまで 今の マスに とどまる
const SVGNS = 'http://www.w3.org/2000/svg';

const ser = (pl: Placed): string => pl.map((r) => (r ? `${r.x}.${r.y}.${r.w}.${r.h}` : '-')).join(';');
function de(p: Puz, s: string): Placed | null {
  const parts = s.split(';');
  if (parts.length !== p.n) return null;
  const out: Placed = [];
  const used = new Set<number>();
  for (let k = 0; k < p.n; k++) {
    if (parts[k] === '-') {
      out.push(null);
      continue;
    }
    const [x, y, w, h] = parts[k]!.split('.').map(Number) as [number, number, number, number];
    if (![x, y, w, h].every((v) => Number.isInteger(v)) || x < 0 || y < 0 || w < 1 || h < 1 || x + w > p.w || y + h > p.h) return null;
    const r = { x, y, w, h };
    const c = checkRect(p, r);
    if (!c.ok || c.clue !== k) return null;
    for (const m of rectCells(r, p.w)) {
      if (used.has(m)) return null;
      used.add(m);
    }
    out.push(r);
  }
  return out;
}

export function renderGame(root: HTMLElement, levelId: string, deps: Deps): () => void {
  const def = getLevel(levelId);
  if (!def) {
    deps.go({ screen: 'home' });
    return () => {};
  }
  const level = def;
  const W = level.w;
  const H = level.h;
  const N = W * H;
  const wi = worldIndexOf(level.id);
  const next = nextLevelId(level.id);
  const noMotion = reduced();
  const p: Puz = puzOf(level);

  // しかくの 色: 正解の となりあう しかくが かならず ちがう 色に なる ように、正解の 並びから 貪欲に 決める
  const colorOf: number[] = (() => {
    const own = new Int16Array(N).fill(-1);
    level.sol.forEach((r, k) => {
      for (let y = r[1]!; y < r[1]! + r[3]!; y++) for (let x = r[0]!; x < r[0]! + r[2]!; x++) own[y * W + x] = k;
    });
    const adj: Set<number>[] = p.cells.map(() => new Set());
    for (let m = 0; m < N; m++) {
      for (const n of [m + 1 < N && m % W < W - 1 ? m + 1 : -1, m + W < N ? m + W : -1]) {
        if (n >= 0 && own[n] !== own[m] && own[n]! >= 0 && own[m]! >= 0) {
          adj[own[m]!]!.add(own[n]!);
          adj[own[n]!]!.add(own[m]!);
        }
      }
    }
    const col: number[] = new Array(p.n).fill(-1);
    for (let k = 0; k < p.n; k++) {
      const bad = new Set([...adj[k]!].map((j) => col[j]!));
      let c = 0;
      while (bad.has(c) && c < PALETTE.length - 1) c++;
      col[k] = c;
    }
    return col;
  })();

  // ---- 状態 ----
  let placed: Placed = new Array(p.n).fill(null);
  let undoStack: string[] = [];
  let stash: { cur: string; undo: string[] } | null = null;
  let cleared = false;
  let disposed = false;
  let hintsUsed = 0;
  let curHint: Hint | null = null;
  let hintTimer = 0;
  let noteTimer = 0;
  let overlayTimer = 0;
  let t = 40;
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number): void => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
  };

  // ---- DOM ----
  root.innerHTML = `
    <div class="app game-screen">
      <header class="header">
        <div class="header-row">
          <div class="header-left"><button class="icon-btn back-btn" type="button" aria-label="戻る">${iconBack()}</button></div>
          <h1 class="title">ステージ ${stageNo(level.id)}</h1>
          <div class="header-actions">
            <button class="icon-btn help-btn" type="button" aria-label="遊びかた">${iconHelp()}</button>
            <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
          </div>
        </div>
        <div class="status-bar">
          <span class="stat"><span class="stat-num put-n">0</span><span class="stat-label">/ ${p.n}</span></span>
        </div>
      </header>
      <div class="board-wrap"><div class="stage"><svg class="board" xmlns="${SVGNS}" role="img" aria-label="盤。指でなぞって、猫を 1 匹含む四角を作る。四角をタップではずす"></svg></div></div>
      <p class="msg" aria-live="polite"></p>
      <p class="sr-only" aria-live="polite"></p>
      <footer class="footer tools">
        <button class="tool undo-btn" type="button" aria-label="一つ戻す" disabled>${iconUndo()}</button>
        <button class="tool retry-btn" type="button" aria-label="やり直し">${iconReset()}</button>
        <button class="tool hint-btn" type="button" aria-label="ヒント">${iconHint()}</button>
      </footer>
      <div class="overlay game-message" hidden>
        <div class="sheet message-card">
          <p class="message-title">全部四角になった！</p>
          <p class="message-stars"></p>
          <p class="message-sub"></p>
          <div class="message-buttons">
            <button class="sheet-btn next-btn" type="button">次へ</button>
            <button class="sheet-btn quiet again-btn" type="button">もう一度</button>
            <button class="sheet-btn quiet select-btn" type="button">ステージへ</button>
          </div>
        </div>
      </div>
    </div>`;
  const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;
  const wrap = q('.board-wrap');
  const stage = q('.stage');
  const board = root.querySelector<SVGSVGElement>('.board')!;
  const msgEl = q('.msg');
  const srEl = q('.sr-only');
  const undoBtn = q<HTMLButtonElement>('.undo-btn');
  if (!next) q('.next-btn').setAttribute('hidden', '');

  const mk = (tag: string, attrs: Record<string, string | number>, parent?: Element): SVGElement => {
    const e = document.createElementNS(SVGNS, tag);
    for (const [a, v] of Object.entries(attrs)) e.setAttribute(a, String(v));
    parent?.appendChild(e);
    return e;
  };
  // レイヤー: 床 → しかく → ねこ → まえぶれ（ドラッグ中）→ ヒント
  const gBg = mk('g', { class: 'l-bg' }, board);
  const gRc = mk('g', { class: 'l-rc', 'pointer-events': 'none' }, board);
  const gCat = mk('g', { class: 'l-cat', 'pointer-events': 'none' }, board);
  const gPv = mk('g', { class: 'l-pv', 'pointer-events': 'none' }, board);
  const gHint = mk('g', { class: 'l-hint', 'pointer-events': 'none' }, board);
  const rr = (): number => Math.max(5, t * 0.2);

  const drawFloor = (): void => {
    gBg.replaceChildren();
    for (let i = 0; i < N; i++) {
      const r = Math.floor(i / W);
      const c = i % W;
      if (p.rock[i]) {
        mk('rect', { x: c * t + 1, y: r * t + 1, width: t - 2, height: t - 2, rx: Math.max(4, t * 0.14), fill: '#a39a8a', 'data-role': 'rock', 'data-cell': i }, gBg);
        mk('path', { d: `M${c * t + t * 0.2} ${r * t + t * 0.72} Q${c * t + t * 0.3} ${r * t + t * 0.28} ${c * t + t * 0.55} ${r * t + t * 0.3} Q${c * t + t * 0.82} ${r * t + t * 0.34} ${c * t + t * 0.8} ${r * t + t * 0.72} Z`, fill: '#c9c1b2', stroke: '#7e7566', 'stroke-width': Math.max(1.5, t * 0.05), 'stroke-linejoin': 'round' }, gBg);
        mk('path', { d: `M${c * t + t * 0.38} ${r * t + t * 0.4} Q${c * t + t * 0.5} ${r * t + t * 0.34} ${c * t + t * 0.6} ${r * t + t * 0.42}`, fill: 'none', stroke: '#e9e3d7', 'stroke-width': Math.max(1.5, t * 0.05), 'stroke-linecap': 'round' }, gBg);
        continue;
      }
      mk('rect', { x: c * t + 1, y: r * t + 1, width: t - 2, height: t - 2, rx: Math.max(4, t * 0.14), fill: (r + c) % 2 ? '#f0e6cf' : '#f7f0de' }, gBg);
    }
  };
  let freshRect = -1;
  const drawRects = (): void => {
    gRc.replaceChildren();
    placed.forEach((r, k) => {
      if (!r) return;
      const pal = PALETTE[colorOf[k]!]!;
      mk('rect', { x: r.x * t + 2, y: r.y * t + 2, width: r.w * t - 4, height: r.h * t - 4, rx: rr(), fill: pal[0], 'fill-opacity': 0.95, stroke: pal[1], 'stroke-width': Math.max(2, t * 0.07), class: `rc${k === freshRect && !noMotion ? ' fresh' : ''}`, 'data-role': 'rect', 'data-clue': k }, gRc);
    });
  };
  const drawCats = (): void => {
    gCat.replaceChildren();
    p.cells.forEach((cell, k) => {
      const x = (cell % W) * t;
      const y = Math.floor(cell / W) * t;
      const done = !!placed[k];
      const g = mk('g', { class: `cat${done ? ' done' : ''}`, 'data-role': 'cat', 'data-clue': k }, gCat) as SVGGElement;
      g.style.transform = `translate(${x}px, ${y}px)`;
      const svg = catHead(p.vals[k]!, done ? PALETTE[colorOf[k]!]![2] : '#fffaf0', 'cat-art').replace('<svg ', `<svg width="${t - 4}" height="${t - 4}" x="2" y="2" `);
      g.innerHTML = `<g class="cat-in">${svg}</g>`;
    });
  };

  // ---- ドラッグ中の まえぶれ ----
  const drawPreview = (r: Rect | null, label = true): void => {
    gPv.replaceChildren();
    if (!r) return;
    const c = checkRect(p, r);
    const col = c.ok ? PALETTE[colorOf[c.clue]!]! : (['#e6e1f0', '#9a90b5', '#9a90b5'] as const);
    mk('rect', { x: r.x * t + 2, y: r.y * t + 2, width: r.w * t - 4, height: r.h * t - 4, rx: rr(), fill: col[0], 'fill-opacity': c.ok ? 0.85 : 0.6, stroke: col[1], 'stroke-width': Math.max(2, t * 0.07), 'stroke-dasharray': c.ok ? '' : '6 4', 'data-role': 'preview', 'data-ok': c.ok ? 1 : 0 }, gPv);
    if (label) {
      const a = r.w * r.h;
      const fs = Math.max(11, t * 0.38);
      const tw = String(a).length * fs * 0.62 + 10;
      const lx = Math.min(r.x * t + r.w * t - 3, W * t - 2) - tw;
      const ly = r.y * t + r.h * t - 3 - fs - 2;
      mk('rect', { x: lx, y: ly, width: tw, height: fs + 4, rx: (fs + 4) / 2, fill: c.ok ? '#2f9e63' : '#7d7596', 'data-role': 'preview-area' }, gPv);
      const tx = mk('text', { x: lx + tw / 2, y: ly + fs + 0.5, 'text-anchor': 'middle', 'font-size': fs, 'font-weight': 800, fill: '#fff', 'font-family': 'system-ui,sans-serif' }, gPv);
      tx.textContent = String(a);
    }
  };

  // ---- ヒント表示 ----
  const clearHint = (): void => {
    window.clearTimeout(hintTimer);
    curHint = null;
    gHint.replaceChildren();
  };
  const drawHint = (): void => {
    gHint.replaceChildren();
    const h = curHint;
    if (!h || h.kind === 'done') return;
    const col = '#ff9d2e';
    if (h.kind === 'mistake') {
      const r = placed[h.clue]!;
      mk('rect', { x: r.x * t + 2, y: r.y * t + 2, width: r.w * t - 4, height: r.h * t - 4, rx: rr(), fill: col, 'fill-opacity': 0.3, stroke: col, 'stroke-width': 4, class: 'hint-ring', 'data-role': 'hint-mistake', 'data-clue': h.clue }, gHint);
      return;
    }
    for (const c of h.why) mk('rect', { x: (c % W) * t + 3, y: Math.floor(c / W) * t + 3, width: t - 6, height: t - 6, rx: Math.max(4, t * 0.14), fill: 'none', stroke: col, 'stroke-width': 3, 'stroke-dasharray': '6 5', class: 'hint-ring', 'data-role': 'hint-why', 'data-cell': c }, gHint);
    const r = h.rect;
    mk('rect', { x: r.x * t + 2, y: r.y * t + 2, width: r.w * t - 4, height: r.h * t - 4, rx: rr(), fill: col, 'fill-opacity': 0.25, stroke: col, 'stroke-width': 4, class: 'hint-ring', 'data-role': 'hint-target', 'data-x': r.x, 'data-y': r.y, 'data-w': r.w, 'data-h': r.h }, gHint);
  };

  // ---- レイアウト（盤の大きさは JS が決める。操作では 1px も動かない）----
  const layout = (): void => {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    t = Math.max(MIN_T, Math.min(MAX_T, Math.floor(Math.min(w / W, h / H))));
    stage.style.width = `${W * t}px`;
    stage.style.height = `${H * t}px`;
    board.setAttribute('width', String(W * t));
    board.setAttribute('height', String(H * t));
    board.setAttribute('viewBox', `0 0 ${W * t} ${H * t}`);
    board.dataset.t = String(t);
    drawFloor();
    drawRects();
    drawCats();
    drawHint();
  };

  // ---- 表示 ----
  const baseMsg = (): string => (level.id.endsWith('-1') ? WORLD_TEXT[wi]!.teach : level.id === '1-2' ? '指でなぞって四角をつくろう。四角をタップではずす' : '');
  const setMsg = (text: string, note = false, ms = 0): void => {
    window.clearTimeout(noteTimer);
    msgEl.textContent = text;
    msgEl.classList.toggle('note', note);
    if (ms) noteTimer = window.setTimeout(() => setMsg(baseMsg()), ms);
  };
  const refresh = (): void => {
    const nPut = placed.filter((r) => r).length;
    q('.put-n').textContent = String(nPut);
    undoBtn.disabled = (undoStack.length === 0 && !stash) || cleared;
    drawRects();
    drawCats();
  };
  const persist = (): void => {
    if (cleared) return;
    if (!placed.some((r) => r) && hintsUsed === 0) deps.store.dropSave(level.id);
    else deps.store.setProgress(level.id, { s: ser(placed), h: hintsUsed });
  };

  // ---- クリア ----
  const win = (): void => {
    cleared = true;
    clearHint();
    window.clearTimeout(noteTimer);
    setMsg('');
    const stn = deps.store.record(level.id, hintsUsed);
    refresh();
    board.classList.add('solved');
    root.classList.add('is-cleared');
    gCat.querySelectorAll<SVGGElement>('.cat-in').forEach((g, i) => {
      g.classList.add('win');
      g.style.setProperty('--wd', `${(i % 8) * 60 + 300}ms`);
    });
    later(() => sfx.clear(), noMotion ? 0 : 400);
    if (!noMotion) {
      for (let i = 0; i < 14; i++) {
        const sp = document.createElement('i');
        sp.className = 'spark';
        sp.style.left = `${6 + Math.random() * 88}%`;
        sp.style.top = `${6 + Math.random() * 88}%`;
        sp.style.animationDelay = `${0.4 + Math.random() * 0.5}s`;
        sp.textContent = '✦';
        stage.appendChild(sp);
      }
    }
    srEl.textContent = '全部四角になったよ';
    overlayTimer = window.setTimeout(() => {
      if (disposed) return;
      q('.message-stars').innerHTML = stars(stn);
      q('.message-sub').textContent = hintsUsed ? `ヒント ${hintsUsed} 回` : 'ヒントなし';
      q('.game-message').hidden = false;
    }, noMotion ? 300 : 1400);
  };

  // ---- 書きこみ ----
  const snap = (): void => {
    undoStack.push(ser(placed));
    if (undoStack.length > 300) undoStack.shift();
    stash = null;
  };
  const ownerAt = (cell: number): number => {
    const x = cell % W;
    const y = Math.floor(cell / W);
    return placed.findIndex((r) => r && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
  };
  /** しかくを 置く（かさなる ほかの しかくは はずれる）。置けなければ 理由を 出して false */
  const commit = (r: Rect): boolean => {
    const c = checkRect(p, r);
    if (!c.ok) {
      if (c.why === 'none') setMsg('猫がいない四角だよ', true, 2400);
      else if (c.why === 'many') setMsg(`猫が ${c.n} 匹はいってるよ。1 匹だけにしよう`, true, 2400);
      else if (c.why === 'rock') setMsg('岩のマスは四角にできないよ', true, 2400);
      else setMsg(`この猫は ${c.n} マス。いまは ${r.w * r.h} マスだよ`, true, 2400);
      sfx.wrong();
      return false;
    }
    if (curHint) clearHint();
    snap();
    const cells = new Set(rectCells(r, W));
    placed.forEach((o, k) => {
      if (o && k !== c.clue && rectCells(o, W).some((m) => cells.has(m))) placed[k] = null;
    });
    placed[c.clue] = r;
    freshRect = c.clue;
    refresh();
    freshRect = -1;
    persist();
    if (solved(placed)) {
      win();
      return true;
    }
    sfx.place();
    if (deadEnd(p, placed)) setMsg('どこかの猫が置けなくなったよ。さいきんの四角を消してみよう', true);
    else if (msgEl.classList.contains('note')) setMsg(baseMsg());
    return true;
  };

  // ---- ポインタ ----
  // しかくは「はじめの マス」と「いまの マス」の 2 つで きまる。タップ = しかくを はずす（数字 1 の ねこは 1 マスを つくる）/
  // 7px 動いたら ドラッグ。前の 位置から 今の 位置まで 補間して、となりへ はみ出すまで 今の マスに とどまる（ぶれ止め）。
  // はじめの マスに もどれば とりけし（指を はなしても 何も おきない）。
  interface Down {
    id: number;
    x: number;
    y: number;
    start: number; // ドラッグ用の はじめの マス
    sx: number; // 押した 位置（盤の 座標）
    sy: number;
    dragging: boolean;
    lx: number;
    ly: number;
    cur: number;
    last: string;
    ex: number; // 押した 位置から いちばん 遠く 動いた きょり
    mx: number; // 動きの 平均（ぶれを ならす）
    my: number;
    n: number;
  }
  let down: Down | null = null;
  const posOf = (ev: PointerEvent): { x: number; y: number } => {
    const r = board.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };
  const inBoard = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W * t && y < H * t;
  const plainCell = (x: number, y: number): number => (inBoard(x, y) ? Math.floor(y / t) * W + Math.floor(x / t) : -1);
  const tapCell = (x: number, y: number): number => {
    const c = plainCell(x, y);
    if (c < 0) return -1;
    const dz = t * DEAD;
    const fx = x - Math.floor(x / t) * t;
    const fy = y - Math.floor(y / t) * t;
    const cx = c % W;
    const cy = Math.floor(c / W);
    if ((cx > 0 && fx < dz) || (cx < W - 1 && fx > t - dz) || (cy > 0 && fy < dz) || (cy < H - 1 && fy > t - dz)) return -1;
    return c;
  };
  const stickAxis = (v: number, prev: number, max: number): number => {
    const m = t * STICK;
    if (v >= prev * t - m && v < (prev + 1) * t + m) return prev;
    return Math.max(0, Math.min(max - 1, Math.floor(v / t)));
  };
  const rectOf = (a: number, b: number): Rect => {
    const x0 = Math.min(a % W, b % W);
    const x1 = Math.max(a % W, b % W);
    const y0 = Math.min(Math.floor(a / W), Math.floor(b / W));
    const y1 = Math.max(Math.floor(a / W), Math.floor(b / W));
    return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  };
  /** 位置 v（px）が マス c の さかいの そば なら、となりの マスも 入れた 候補 */
  const near = (v: number, c: number, max: number): number[] => {
    const o = [c];
    if (v - c * t < AMB * t && c > 0) o.push(c - 1);
    if ((c + 1) * t - v < AMB * t && c < max - 1) o.push(c + 1);
    return o;
  };
  /** 引いた しかくが 使えない とき、始め・終わりが さかいの そばなら となりの マスで 使える しかくが ないか 見る（いちばん ちかい 1 つ）。
   *  使える ものが あれば それ、なければ 引いた まま。1 マスの ままなら（とりけし・タップ）そのまま。 */
  const resolve = (d: Down): Rect => {
    const prim = rectOf(d.start, d.cur);
    if (prim.w * prim.h === 1 || checkRect(p, prim).ok) return prim;
    const ex = Math.max(0, Math.min(W * t - 1, d.lx));
    const ey = Math.max(0, Math.min(H * t - 1, d.ly));
    let best: Rect | null = null;
    let bd = Infinity;
    for (const a of near(d.sx, d.start % W, W))
      for (const b of near(d.sy, Math.floor(d.start / W), H))
        for (const c of near(ex, d.cur % W, W))
          for (const e of near(ey, Math.floor(d.cur / W), H)) {
            const r = rectOf(b * W + a, e * W + c);
            if (r.w * r.h === 1 || !checkRect(p, r).ok) continue;
            const dist = Math.abs(d.sx - (a + 0.5) * t) + Math.abs(d.sy - (b + 0.5) * t) + Math.abs(ex - (c + 0.5) * t) + Math.abs(ey - (e + 0.5) * t);
            if (dist < bd) {
              bd = dist;
              best = r;
            }
          }
    return best ?? prim;
  };
  const onDown = (ev: PointerEvent): void => {
    if (cleared || down || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const { x, y } = posOf(ev);
    const start = plainCell(x, y);
    if (start < 0) return;
    ev.preventDefault();
    try {
      board.setPointerCapture(ev.pointerId);
    } catch {
      /* 無視 */
    }
    down = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, start, sx: x, sy: y, dragging: false, lx: x, ly: y, cur: start, last: '', ex: 0, mx: x, my: y, n: 1 };
  };
  const feed = (d: Down, x: number, y: number): void => {
    if (!inBoard(x, y)) {
      // 盤の そとへ はみ出しても、いちばん ちかい マスに とどめる
      x = Math.max(0, Math.min(W * t - 1, x));
      y = Math.max(0, Math.min(H * t - 1, y));
    }
    d.cur = stickAxis(y, Math.floor(d.cur / W), H) * W + stickAxis(x, d.cur % W, W);
  };
  const onMove = (ev: PointerEvent): void => {
    const d = down;
    if (!d || ev.pointerId !== d.id) return;
    const { x, y } = posOf(ev);
    d.n++;
    d.mx += (x - d.mx) / d.n;
    d.my += (y - d.my) / d.n;
    d.ex = Math.max(d.ex, Math.hypot(x - d.sx, y - d.sy));
    if (!d.dragging) {
      if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) <= Math.max(TAP_PX, t * 0.18)) return;
      d.dragging = true;
      if (curHint) clearHint();
    }
    // 前の 位置から 今の 位置まで 経路を 補間して、通った マスを 取りこぼさない
    const dist = Math.hypot(x - d.lx, y - d.ly);
    const steps = Math.max(1, Math.ceil(dist / (t / 4)));
    for (let k = 1; k <= steps; k++) feed(d, d.lx + ((x - d.lx) * k) / steps, d.ly + ((y - d.ly) * k) / steps);
    d.lx = x;
    d.ly = y;
    const r = resolve(d);
    const key = `${r.x}.${r.y}.${r.w}.${r.h}`;
    if (key !== d.last) {
      d.last = key;
      drawPreview(r.w * r.h === 1 ? null : r);
      sfx.drag(r.w * r.h);
    }
  };
  const onUp = (ev: PointerEvent): void => {
    const d = down;
    if (!d || ev.pointerId !== d.id) return;
    down = null;
    let cell = tapCell(d.mx, d.my); // タップ: 動きを ならした 位置の マス
    if (d.dragging) {
      const r = resolve(d);
      drawPreview(null);
      if (r.w * r.h > 1) {
        if (!commit(r)) {
          drawPreview(r, true);
          later(() => drawPreview(null), 260);
        }
        return;
      }
      if (d.ex >= t * TAP_EX) {
        // 大きく 出て 始めの マスに もどった = とりけし。ただし 数字 1 の ねこの 上なら 1 マスの しかく
        const k = p.clueAt[d.start]!;
        if (k >= 0 && p.vals[k] === 1 && !placed[k]) commit(r);
        return;
      }
      // 小さな ぶれで 7px を こえただけ = タップ
    }
    if (cell < 0) {
      // さかい線の そば: となりの マスと 持ち主が 同じ しかくの 中なら どちらでも 同じ なので はずす。ちがえば どちらか わからないので 何もしない
      const c0 = plainCell(d.mx, d.my);
      const own0 = c0 >= 0 ? ownerAt(c0) : -1;
      const cx = c0 % W;
      const cy = Math.floor(c0 / W);
      const nb = [near(d.mx, cx, W), near(d.my, cy, H)];
      const same = own0 >= 0 && nb[0]!.every((a) => nb[1]!.every((b) => ownerAt(b * W + a) === own0));
      if (!same) return;
      cell = c0;
    }
    if (curHint) clearHint();
    const k = ownerAt(cell);
    if (k >= 0) {
      snap();
      placed[k] = null;
      refresh();
      persist();
      sfx.erase();
      if (msgEl.classList.contains('note') && !deadEnd(p, placed)) setMsg(baseMsg());
      return;
    }
    const c = p.clueAt[cell]!;
    if (c >= 0 && p.vals[c] === 1) commit({ x: cell % W, y: Math.floor(cell / W), w: 1, h: 1 });
    else if (c >= 0) setMsg(`この猫は ${p.vals[c]} マス。指でなぞって四角をつくろう`, true, 2400);
    else if (p.rock[cell]) setMsg('岩のマスだよ。四角にはできない', true, 2000);
  };
  const onCancel = (ev: PointerEvent): void => {
    if (down && ev.pointerId === down.id) {
      down = null;
      drawPreview(null);
    }
  };

  const restore = (s: string): void => {
    placed = de(p, s) ?? new Array(p.n).fill(null);
    refresh();
    persist();
    if (deadEnd(p, placed)) setMsg('どこかの猫が置けなくなったよ。さいきんの四角を消してみよう', true);
    else setMsg(baseMsg());
  };
  const undo = (): void => {
    if (cleared) return;
    clearHint();
    if (undoStack.length) restore(undoStack.pop()!);
    else if (stash) {
      const sh = stash;
      undoStack = sh.undo;
      stash = null;
      restore(sh.cur);
    } else return;
    sfx.back();
  };
  const retry = (): void => {
    if (cleared) return;
    clearHint();
    if (!placed.some((r) => r)) return;
    stash = { cur: ser(placed), undo: undoStack };
    undoStack = [];
    sfx.back();
    restore(new Array(p.n).fill('-').join(';'));
  };
  const doHint = (): void => {
    if (cleared) return;
    clearHint();
    const h = hintFor(p, level, placed);
    if (h.kind === 'done') return;
    sfx.hint();
    hintsUsed++;
    curHint = h;
    drawHint();
    if (h.kind === 'mistake') setMsg('この四角は違うよ。はずしてみよう', true);
    else setMsg(h.tier === 0 ? tierText(0, p.vals[h.clue]!, 0) : `${TIER_NAME[h.tier]} ― ${tierText(h.tier, p.vals[h.clue]!, p.vals[h.by]!)}`, true);
    persist();
    hintTimer = window.setTimeout(() => {
      clearHint();
      setMsg(baseMsg());
    }, 12000);
  };

  // もどすを おしつづけると 連続で もどる
  let holdTimer = 0;
  let holdRepeat = false;
  const stopHold = (): void => {
    window.clearTimeout(holdTimer);
    window.clearInterval(holdTimer);
  };
  const onHoldDown = (ev: PointerEvent): void => {
    if (!(ev.target as HTMLElement).closest('.undo-btn') || undoBtn.disabled) return;
    holdRepeat = false;
    stopHold();
    holdTimer = window.setTimeout(() => {
      holdRepeat = true;
      undo();
      holdTimer = window.setInterval(() => {
        if (undoBtn.disabled) stopHold();
        else undo();
      }, 110);
    }, 420);
  };

  const onClick = (ev: Event): void => {
    const el = ev.target as HTMLElement;
    if (el.closest('.undo-btn') && holdRepeat) {
      holdRepeat = false;
      return;
    }
    if (el.closest('.back-btn')) deps.go({ screen: 'select' });
    else if (el.closest('.help-btn')) openHelpSheet();
    else if (el.closest('.settings-btn')) openSettingsSheet();
    else if (el.closest('.undo-btn')) undo();
    else if (el.closest('.retry-btn')) retry();
    else if (el.closest('.hint-btn')) doHint();
    else if (el.closest('.next-btn') && next) deps.go({ screen: 'play', levelId: next });
    else if (el.closest('.again-btn')) deps.go({ screen: 'play', levelId: level.id });
    else if (el.closest('.select-btn')) deps.go({ screen: 'select' });
  };
  const noCtx = (ev: Event): void => ev.preventDefault();
  root.addEventListener('click', onClick);
  root.addEventListener('pointerdown', onHoldDown);
  root.addEventListener('pointerup', stopHold);
  root.addEventListener('pointercancel', stopHold);
  root.addEventListener('pointerleave', stopHold);
  board.addEventListener('pointerdown', onDown);
  board.addEventListener('pointermove', onMove);
  board.addEventListener('pointerup', onUp);
  board.addEventListener('pointercancel', onCancel);
  board.addEventListener('contextmenu', noCtx);
  document.addEventListener('gesturestart', noCtx);
  const ro = new ResizeObserver(() => layout());
  ro.observe(wrap);
  window.addEventListener('orientationchange', layout);

  // ---- 開始（途中保存が あれば 戻す）----
  const saved = deps.store.progress(level.id);
  if (saved) {
    const pl = de(p, saved.s);
    if (pl && !solved(pl)) {
      placed = pl;
      hintsUsed = saved.h;
    }
  }
  layout();
  refresh();
  setMsg(deadEnd(p, placed) ? 'どこかの猫が置けなくなったよ。さいきんの四角を消してみよう' : baseMsg(), deadEnd(p, placed));

  return () => {
    disposed = true;
    window.clearTimeout(hintTimer);
    window.clearTimeout(noteTimer);
    window.clearTimeout(overlayTimer);
    for (const id of timers) window.clearTimeout(id);
    ro.disconnect();
    window.removeEventListener('orientationchange', layout);
    document.removeEventListener('gesturestart', noCtx);
    root.removeEventListener('click', onClick);
    root.removeEventListener('pointerdown', onHoldDown);
    root.removeEventListener('pointerup', stopHold);
    root.removeEventListener('pointercancel', stopHold);
    root.removeEventListener('pointerleave', stopHold);
    stopHold();
  };
}

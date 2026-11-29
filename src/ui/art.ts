// 絵はすべてコード製の SVG（画像ファイルは持たない）。
// ねこ = 耳つきの 丸い 頭に 数字。しかくに 入ると 色が つく。

const INK = '#4a3340';
const EDGE = '#8a6a3a';

/** しかくの 色（となりあう しかくで 色が かわる ように 面ごとに わりふる）: [うすい 地, こい ふち, ねこの 頭] */
export const PALETTE: [string, string, string][] = [
  ['#ffd9b8', '#e8975a', '#ffb77a'],
  ['#cfe8c6', '#6fb36a', '#9fd496'],
  ['#cfe0f7', '#6a9ad8', '#9cbff0'],
  ['#f5d3ec', '#cf79b5', '#eba8d6'],
  ['#fff0b0', '#d9b32c', '#fbdb62'],
  ['#d9d2f5', '#8a79cf', '#b8abea'],
  ['#c9ede8', '#4fb2a6', '#86d6cb'],
  ['#f9c9c9', '#df7474', '#f2a0a0'],
];

const wrap = (body: string, cls = ''): string => `<svg viewBox="0 0 100 100" aria-hidden="true" class="${cls}">${body}</svg>`;

/** ねこの 頭（数字つき）。done = しかくに 入った（色つき）。 */
export function catHead(n: number | string, fill = '#fffaf0', cls = 'cat-art'): string {
  const s = String(n);
  const fs = s.length >= 2 ? 40 : 52;
  return wrap(
    `<path d="M14 52 L19 11 L47 31 Z M86 52 L81 11 L53 31 Z" fill="${fill}" stroke="${EDGE}" stroke-width="5" stroke-linejoin="round" />` +
      `<path d="M22 38 L24 22 L36 31 Z M78 38 L76 22 L64 31 Z" fill="#ffc6cf" />` +
      `<ellipse cx="50" cy="60" rx="41" ry="34" fill="${fill}" stroke="${EDGE}" stroke-width="5" />` +
      `<text x="50" y="${s.length >= 2 ? 73 : 77}" text-anchor="middle" font-size="${fs}" font-weight="800" fill="${INK}" font-family="system-ui,-apple-system,'Hiragino Sans','Yu Gothic',sans-serif">${s}</text>`,
    cls,
  );
}
/** ねこの 頭の 中身だけ（ほかの SVG へ 埋める用） */
export const inner = (svg: string): string => svg.replace(/^<svg[^>]*>|<\/svg>$/g, '');

/** あそびかた用: 5×3 の 小さな 盤（3 つの しかく） */
export function demoBoard(): string {
  const cs = 30;
  const W = cs * 5;
  const H = cs * 3;
  const rects: [number, number, number, number, number, number, number][] = [
    // x, y, w, h, 色, ねこの x, ねこの y
    [0, 0, 2, 3, 0, 0, 1],
    [2, 0, 3, 1, 1, 3, 0],
    [2, 1, 3, 2, 2, 4, 2],
  ];
  let o = '';
  for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) o += `<rect x="${c * cs + 1}" y="${r * cs + 1}" width="${cs - 2}" height="${cs - 2}" rx="5" fill="${(r + c) % 2 ? '#f0e6cf' : '#f7f0de'}" />`;
  for (const [x, y, w, h, ci, cx, cy] of rects) {
    const pal = PALETTE[ci]!;
    o += `<rect x="${x * cs + 2}" y="${y * cs + 2}" width="${w * cs - 4}" height="${h * cs - 4}" rx="7" fill="${pal[0]}" fill-opacity=".9" stroke="${pal[1]}" stroke-width="2.4" />`;
    o += `<g transform="translate(${cx * cs + 2} ${cy * cs + 2}) scale(${(cs - 4) / 100})">${inner(catHead(w * h, pal[2]))}</g>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" class="demo" aria-hidden="true">${o}</svg>`;
}

/** アプリアイコン: 3 つの しかくと ねこ */
export function iconSvg(): string {
  const cs = 26;
  const ox = 11;
  const oy = 11;
  const rects: [number, number, number, number, number, number, number][] = [
    [0, 0, 2, 3, 0, 0, 1],
    [2, 0, 1, 3, 1, 2, 1],
    [3, 0, 0, 0, 2, 0, 0],
  ];
  void rects;
  const R: [number, number, number, number, number, number, number][] = [
    [0, 0, 2, 2, 0, 1, 1],
    [2, 0, 1, 2, 1, 2, 0],
    [0, 2, 3, 1, 2, 2, 2],
  ];
  let o = `<rect width="100" height="100" fill="#f6f5ef" />`;
  o += `<rect x="${ox - 5}" y="${oy - 2}" width="${cs * 3 + 10}" height="${cs * 3 + 4}" rx="12" fill="#efe5cc" stroke="#d4c6a4" stroke-width="3" />`;
  for (const [x, y, w, h, ci, cx, cy] of R) {
    const pal = PALETTE[ci]!;
    o += `<rect x="${ox + x * cs + 1.5}" y="${oy + y * cs + 1.5}" width="${w * cs - 3}" height="${h * cs - 3}" rx="8" fill="${pal[0]}" stroke="${pal[1]}" stroke-width="3" />`;
    o += `<g transform="translate(${ox + cx * cs + 1} ${oy + cy * cs + 1}) scale(${(cs - 2) / 100})">${inner(catHead(w * h, pal[2]))}</g>`;
  }
  return o;
}

/** ホームの絵: 4×4 の 盤。しかくが ならぶ（ねこが ときどき はねる） */
export function heroHtml(): string {
  const t = 70;
  const R: [number, number, number, number, number, number, number][] = [
    [0, 0, 2, 2, 0, 1, 1],
    [2, 0, 2, 1, 1, 3, 0],
    [2, 1, 1, 3, 2, 2, 2],
    [3, 1, 1, 2, 4, 3, 1],
    [0, 2, 2, 2, 3, 0, 3],
    [3, 3, 1, 1, 5, 3, 3],
  ];
  let bg = '';
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) bg += `<rect x="${c * t + 3}" y="${r * t + 3}" width="${t - 6}" height="${t - 6}" rx="10" fill="${(r + c) % 2 ? '#efe5cc' : '#f7f0de'}" />`;
  let pcs = '';
  R.forEach(([x, y, w, h, ci, cx, cy], i) => {
    const pal = PALETTE[ci]!;
    pcs += `<rect x="${x * t + 4}" y="${y * t + 4}" width="${w * t - 8}" height="${h * t - 8}" rx="14" fill="${pal[0]}" stroke="${pal[1]}" stroke-width="4" />`;
    pcs += `<g transform="translate(${cx * t + 5} ${cy * t + 5}) scale(${(t - 10) / 100})"><g class="hf" style="animation-delay:${(i % 3) * 0.5}s">${inner(catHead(w * h, pal[2]))}</g></g>`;
  });
  return `<div class="hero" role="img" aria-label="ねこが 入った しかくが ならぶ 盤の絵"><svg class="hero-svg" viewBox="0 0 ${t * 4} ${t * 4}">${bg}${pcs}</svg></div>`;
}

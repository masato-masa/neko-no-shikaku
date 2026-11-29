// 盤（幅×高さ）。ワールドごとに 手筋の 段が 上がり、W6〜W8 は 盤が ひろがる
export const PLAN: { sizes: [number, number][]; tier: number; want?: number[]; walls?: number }[] = [
  { sizes: [[4, 4], [4, 5], [5, 5], [5, 5], [5, 6]], tier: 1 },
  { sizes: [[5, 5], [5, 6], [6, 6], [6, 6], [6, 7]], tier: 2 },
  { sizes: [[6, 6], [6, 7], [7, 7], [7, 7], [7, 8]], tier: 3 },
  { sizes: [[6, 7], [7, 7], [7, 8], [8, 8], [8, 8]], tier: 4 },
  { sizes: [[7, 7], [7, 8], [8, 8], [8, 8], [8, 9]], tier: 5 },
  { sizes: [[8, 8], [8, 9], [9, 9], [9, 9], [9, 9]], tier: 5, want: [2, 3, 4, 5, 6], walls: 2 },
  { sizes: [[9, 9], [8, 10], [9, 10], [9, 10], [10, 10]], tier: 5, want: [4, 6, 8, 10, 12], walls: 4 },
  { sizes: [[9, 10], [10, 10], [10, 10], [10, 10], [10, 10]], tier: 5, want: [8, 11, 14, 17, 20], walls: 6 },
];
/** でたらめ成功率の 目標（-log10）。盤の 面積から */
export const logTarget = (w: number, h: number, walls = 0): number => 0.13 * (w * h - walls) - 0.8;
export const SEED = (wi: number, j: number): number => wi * 10 + j + 1;


// 面を 作って src/levels.json に 書く。  npm run levels
// 面の番号（ワールド・面）→ 種 → 同じ 盤。 条件に 合う 候補を K 個 集めて、でたらめ成功率が 目標に ちかい ものを 選ぶ。
//   引数なし: 全ワールド / 数字(1〜8): そのワールドだけ → scripts/lv-w<n>.tmp.json / combine: 8 つを 合わせて levels.json へ
import { readFileSync, writeFileSync } from 'node:fs';
import { build, type Spec } from './gen-core.ts';
import { PLAN, SEED, logTarget } from './plan.ts';

const arg = process.argv[2] ?? '';
{
  if (arg === 'combine') {
    const all = [1, 2, 3, 4, 5, 6, 7, 8].map((w) => JSON.parse(readFileSync(new URL(`./lv-w${w}.tmp.json`, import.meta.url), 'utf8')));
    writeFileSync(new URL('../src/levels.json', import.meta.url), JSON.stringify(all));
    console.log('combined');
  } else {
    const seen = new Set<string>();
    for (let wi = 0; wi < PLAN.length; wi++) {
      if (/^[1-8]$/.test(arg) && Number(arg) !== wi + 1) continue;
      const pl = PLAN[wi]!;
      const levels: unknown[] = [];
      for (let j = 0; j < 5; j++) {
        const [w, h] = pl.sizes[j]!;
        const sp: Spec = { w, h, tier: pl.tier, seed: SEED(wi, j), want: pl.want?.[j], walls: pl.walls, logT: logTarget(w, h, pl.walls) + (j - 2) * 0.1 };
        const t0 = Date.now();
        const b = build(sp, { caps: pl.tier >= 5 ? [900, 5000] : pl.tier >= 3 ? [500, 4000] : [200, 2000], k: pl.tier >= 5 ? 8 : 6 }, seen);
        seen.add(b.c.join(''));
        levels.push({ id: `${wi + 1}-${j + 1}`, w: b.w, h: b.h, c: b.c, sol: b.sol });
        console.log(`${wi + 1}-${j + 1} ${w}x${h} tier${b.tier} log${b.log10.toFixed(1)} trial${b.trial} rung${b.rung} ${Date.now() - t0}ms`);
      }
      writeFileSync(new URL(`./lv-w${wi + 1}.tmp.json`, import.meta.url), JSON.stringify({ name: '', levels }));
    }
  }
}

# ねこのしかく（neko-no-shikaku）

シカク系パズル（数字のねこが入る長方形に盤をわける。全 40 面・8 ワールド）。仕様・検証は README.md。全アプリ共通の進め方は C:\claude\CLAUDE.md。

- ヘッダー・シート・ホームは shared-ui（`src/styles/shared/`・`src/ui/shared/` は生成物。直接編集しない）。
- 面は `npm run levels` で作る（`scripts/build-levels.ts` → `src/levels.json`）。パラメータを変えたら `npm test`（audit）を必ず流す。
- 論理は `src/logic.ts`（実装 A）、独立の検算は `scripts/audit.ts`（実装 B）。
- 保存キーの接頭辞は `shikaku:`。公開は `npm run deploy`（gh-pages）。

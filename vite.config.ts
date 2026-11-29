import { defineConfig } from 'vite';

// GitHub Pages のプロジェクトページは /neko-no-shikaku/ 配下。本番ビルドだけベースパスを付ける。
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/neko-no-shikaku/' : '/',
}));

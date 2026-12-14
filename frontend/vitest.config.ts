import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

// 注意: Nuxt 4.5 は Vite 8(rolldown)を使うが、Vitest はまだ Vite 8 に非対応のため
// @nuxt/test-utils の nuxt ランタイム環境は利用できない。
// ここでは Vitest 同梱の Vite(7 系, rollup) + @vitejs/plugin-vue で
// SFC をトランスフォームし、Nuxt のコンポーザブルはテスト側でモックする。
// Nuxt がビルド時に置き換える import.meta.server / client は Vitest では決まらない(define でも置き換わらない)ため、
// app/ 配下のソースだけグローバル変数の判定に書き換え、テスト側で
// globalThis.__NUXT_TEST_SERVER__ = true / false として切り替えられるようにする(既定はクライアント)
const nuxtImportMeta: Plugin = {
  name: 'nuxt-import-meta-for-test',
  transform(code, id) {
    if (!id.replaceAll('\\', '/').includes('/app/') || !code.includes('import.meta.')) return
    return code
      .replaceAll('import.meta.server', '(globalThis.__NUXT_TEST_SERVER__ === true)')
      .replaceAll('import.meta.client', '(globalThis.__NUXT_TEST_SERVER__ !== true)')
  },
}

export default defineConfig({
  plugins: [vue(), nuxtImportMeta],
  test: {
    environment: 'happy-dom',
    // テストファイルが無い状態でも npm test を失敗させない
    passWithNoTests: true,
  },
})

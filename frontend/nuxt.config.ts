// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-01-01',
  devtools: { enabled: true },
  // WindowsではlocalhostがIPv6(::1)にのみバインドされることがあり、
  // backend(127.0.0.1)とホスト名を揃えるためにIPv4を明示する
  devServer: {
    host: '127.0.0.1',
  },
  modules: [
    '@nuxt/ui',
    '@pinia/nuxt',
    // 開発サーバーの初回表示を速くするための設定（本番ビルドには影響しない）
    // Nuxt UI は reka-ui を transpile 対象に入れるため、dev の SSR で reka-ui の約570ファイルが
    // 1つずつ Vite で変換され、初回表示に数十秒かかっていた。dev の SSR 側だけ対象から外し Node に直接読ませる
    // ※ transpile 自体を消すとブラウザ側の依存の扱いも変わり、ドロップダウン等が動かなくなるので SSR 設定だけを触る
    (_options, nuxt) => {
      if (!nuxt.options.dev) return
      nuxt.hook('vite:extendConfig', (config, { isServer }) => {
        const noExternal = config.ssr?.noExternal
        if (!isServer || !Array.isArray(noExternal)) return
        config.ssr!.noExternal = noExternal.filter(p => !(p instanceof RegExp && p.test('reka-ui')))
      })
    },
  ],
  ui: {
    // ダークモードには対応していないため、ブラウザ/OSの設定に関わらず常にライトモードで表示する
    // (Nuxt UI 同梱の @nuxtjs/color-mode を無効化し、<html> に dark クラスが付与されないようにする)
    colorMode: false,
  },
  css: ['~/assets/css/main.css'],
  runtimeConfig: {
    public: {
      // 環境変数 NUXT_PUBLIC_API_BASE で上書き可能
      // Cookie(SameSite=Lax)を使う認証の都合上、backendと同じホスト名(127.0.0.1)に揃える
      apiBase: 'http://127.0.0.1:5000',
    },
  },
  routeRules: {
    // /register ページは作成せず、/login の新規登録タブに統合しているため
    '/register': { redirect: '/login?tab=register' },
  },
})

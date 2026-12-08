// アプリ起動時にCookieのaccess_tokenからログイン状態を復元し、ログインしていればカートも取得する
// SSR側でも実行することで、リロード直後の最初のHTMLからログイン状態・ヘッダーのカートの件数を正しく反映させる
export default defineNuxtPlugin(async () => {
  const authStore = useAuthStore()
  // カートのstoreは作るときに Nuxt のコンテキストを使うため、await より前に取っておく
  const cartStore = useCartStore()

  await authStore.fetchMe()
  if (!authStore.isLoggedIn) return

  // カートの取得に失敗しても画面の表示は止めない(カート画面を開いたときに取り直し、エラーはそこでトーストに出す)
  await cartStore.fetch().catch(() => {})
})

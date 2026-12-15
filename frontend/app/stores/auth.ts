export interface AuthUser {
  user_id: string
  username: string
  email: string | null
}

// ログイン状態(user, isLoggedIn)と、バックエンドAPIとやり取りする認証アクションをまとめるstore
export const useAuthStore = defineStore('auth', () => {
  const user = ref<AuthUser | null>(null)
  const isLoggedIn = computed(() => user.value !== null)

  function apiBase() {
    return useRuntimeConfig().public.apiBase
  }

  // カートのstoreは作るときに Nuxt のコンテキストを使うため、各アクションの最初(await より前)で取る
  // (カートのstoreもこのstoreを使うので、このstoreを作る段階では呼ばない)

  // ログインしたユーザーのカートを取得する。失敗してもログイン自体は成功しているので、エラーにはしない
  // (カート画面を開いたときに取り直し、エラーはそこでトーストに出す)
  async function loadCart(cartStore: ReturnType<typeof useCartStore>) {
    await cartStore.fetch().catch(() => {})
  }

  async function login(userId: string, password: string) {
    const cartStore = useCartStore()
    // ログイン画面に前のアカウントの状態が残っていても、別ユーザーへ引き継がない。
    // 取得中だった前ユーザーのリクエストも reset 内の世代番号で無効になる。
    cartStore.reset()
    const result = await $fetch<AuthUser>('/api/auth/login', {
      baseURL: apiBase(),
      method: 'POST',
      credentials: 'include',
      body: { user_id: userId, password },
    })
    user.value = {
      user_id: result.user_id,
      username: result.username,
      email: result.email,
    }
    await loadCart(cartStore)
  }

  async function signup(userId: string, username: string, password: string, email?: string) {
    const cartStore = useCartStore()
    cartStore.reset()
    await $fetch('/api/auth/signup', {
      baseURL: apiBase(),
      method: 'POST',
      credentials: 'include',
      body: { user_id: userId, username, password, email: email || undefined },
    })
    await fetchMe()
    if (isLoggedIn.value) await loadCart(cartStore)
  }

  // ログアウトしたら、前のユーザーのカートが見えないようにカートのstoreも空にする
  async function logout() {
    const cartStore = useCartStore()
    await $fetch('/api/auth/logout', {
      baseURL: apiBase(),
      method: 'POST',
      credentials: 'include',
    })
    user.value = null
    cartStore.reset()
  }

  // Cookieのaccess_tokenからログイン状態を復元する(アプリ起動時などに呼ぶ想定)
  // SSR中はブラウザのCookieが自動送信されないため、受信したリクエストのCookieヘッダーを明示的に転送する
  async function fetchMe() {
    const cartStore = useCartStore()
    const previousUserId = user.value?.user_id
    try {
      const currentUser = await $fetch<AuthUser>('/api/auth/me', {
        baseURL: apiBase(),
        credentials: 'include',
        headers: useRequestHeaders(['cookie']),
      })
      // CookieのユーザーがPiniaに残っているユーザーと異なる場合は、前ユーザーのカートを破棄する。
      if (previousUserId && previousUserId !== currentUser.user_id) cartStore.reset()
      user.value = currentUser
    } catch {
      user.value = null
      cartStore.reset()
    }
  }

  return { user, isLoggedIn, login, signup, logout, fetchMe }
})

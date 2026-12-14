import { getErrorStatus } from '../utils/cart'

// お気に入りに登録した商品のIDを、お気に入りAPI(GET/POST/DELETE /api/favorites)と同期して保持するstore
// エラーは画面に出さずに呼び出し元へ投げる(トーストを出すかどうかは各画面で決める)
export const useFavoriteStore = defineStore('favorite', () => {
  // await の後は Nuxt のコンテキストが失われることがあるため、store を作った時点で取っておく
  const nuxtApp = useNuxtApp()
  const authStore = useAuthStore()

  const ids = ref<string[]>([])
  /** GET /api/favorites の取得中かどうか */
  const loading = ref(false)
  /** 登録・解除の送信中の chatbot_id(連打防止に使う) */
  const pendingIds = ref<string[]>([])

  // 取得を始めるたび・reset のたびに進め、古い取得の結果で上書きしないようにする
  let fetchSeq = 0

  // ログアウトや期限切れでユーザーが変わったら、前のユーザーのお気に入りが残らないように空にする
  watch(() => authStore.user?.user_id, reset, { flush: 'sync' })

  function has(id: string) {
    return ids.value.includes(id)
  }

  function isPending(id: string) {
    return pendingIds.value.includes(id)
  }

  function request<T>(path: string, options: { method?: 'GET' | 'POST' | 'DELETE'; body?: Record<string, unknown> } = {}) {
    return nuxtApp.runWithContext(() =>
      $fetch<T>(path, {
        baseURL: useRuntimeConfig().public.apiBase,
        credentials: 'include',
        headers: useRequestHeaders(['cookie']),
        ...options,
      }),
    )
  }

  // 401(ログインの期限切れなど)のときは、ログイン状態を消してログイン画面へ移す
  function handleUnauthorized(error: unknown) {
    if (getErrorStatus(error) !== 401) return
    authStore.user = null
    nuxtApp.runWithContext(() => navigateTo('/login'))
  }

  /** お気に入りを取得する。GET /api/favorites */
  async function fetch() {
    const seq = ++fetchSeq
    loading.value = true
    try {
      const result = await request<{ chatbot_id: string }[]>('/api/favorites')
      if (seq !== fetchSeq) return
      ids.value = result.map((item) => item.chatbot_id)
    } catch (error) {
      if (seq !== fetchSeq) return
      handleUnauthorized(error)
      throw error
    } finally {
      if (seq === fetchSeq) loading.value = false
    }
  }

  // 登録・解除で共通の流れ。alreadyDoneStatus は、すでに目的の状態になっていることを表すステータスで、成功として扱う
  async function change(id: string, favorite: boolean, send: () => Promise<unknown>, alreadyDoneStatus: number) {
    if (isPending(id)) return
    const userId = authStore.user?.user_id
    pendingIds.value = [...pendingIds.value, id]
    try {
      try {
        await send()
      } catch (error) {
        if (getErrorStatus(error) !== alreadyDoneStatus) {
          handleUnauthorized(error)
          throw error
        }
      }
      // 送信中にログアウトなどでユーザーが変わっていたら、結果を反映しない
      if (authStore.user?.user_id !== userId) return
      const others = ids.value.filter((other) => other !== id)
      ids.value = favorite ? [...others, id] : others
      // 変更前の一覧で上書きされないよう、取得中だったら取り直す
      if (loading.value) fetch().catch(() => {})
    } finally {
      pendingIds.value = pendingIds.value.filter((pendingId) => pendingId !== id)
    }
  }

  /** お気に入りに登録する。POST /api/favorites(409 はすでに登録済みなので成功として扱う) */
  function add(id: string) {
    return change(id, true, () => request('/api/favorites', { method: 'POST', body: { chatbot_id: id } }), 409)
  }

  /** お気に入りから外す。DELETE /api/favorites/<chatbot_id>(404 はすでに外れているので成功として扱う) */
  function remove(id: string) {
    return change(id, false, () => request(`/api/favorites/${encodeURIComponent(id)}`, { method: 'DELETE' }), 404)
  }

  /** APIは呼ばずにストアだけを空にする */
  function reset() {
    fetchSeq++
    ids.value = []
    loading.value = false
    pendingIds.value = []
  }

  return { ids, loading, pendingIds, has, isPending, fetch, add, remove, reset }
})
